'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import Header from '@/components/Header'
import { compressImageFile } from '@/lib/image-compress'
import { ensurePersistentSession, supabase } from '@/lib/supabase'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import { stripDietaryQueryModifiers } from '@/lib/guardian-agent/orchestrator/planner'
import { getLocalizedRetailerLinks } from '@/lib/guardian-agent/basket-optimizer'
import { parseMoneyBudgetQuery } from '@scansafe/shared/money/currency'
import { APP_VERSION } from '@scansafe/shared/contracts/version'
import { createScanRequestId } from '@scansafe/shared/analysis/scan-session'
import { SmartBasketPanel } from '@/components/SmartBasketPanel'
import { ConnectedSessionBasketCard } from '@/components/ConnectedSessionBasketCard'
import { SmartSwapPanel, type ApprovedSwapPayload } from '@/components/SmartSwapPanel'
import type { SwapProductInput } from '@/lib/guardian-agent/smart-swap-engine'
import {
  applyApprovedSwapToBasket,
  clearBasket,
  createInitialShoppingSession,
  loadStoredSession,
  removeBasketItem,
  saveStoredSession,
  setSessionScannedProduct,
  switchSessionMode,
  undoLastReplacementWithValidation,
  updateBasketQuantityWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
  type ShoppingSessionMode,
  type UnifiedShoppingSession,
} from '@scansafe/shared/analysis/shopping-session'
import { UndoInteractionGuard, UNDO_LOCK_WINDOW_MS } from '@scansafe/shared/analysis/undo-guard'
import type { Constraint, ProductEvidence } from '@/lib/guardian-agent/orchestrator/types'
import type { User } from '@supabase/supabase-js'
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  Database,
  Globe,
  History,
  Lock,
  RefreshCw,
  FileText,
  Sliders,
  ChevronDown,
  ChevronUp,
  Info,
  Camera,
  Upload,
  ShoppingBag,
  ExternalLink,
  X,
  Check,
  Sparkles,
  Bot,
  Ban
} from 'lucide-react'

const ALLERGEN_OPTIONS = [
  { id: 'halal', label: 'Halal (No Pork/Gelatin/Alcohol)' },
  { id: 'jain', label: 'Jain Diet (No Onion/Garlic/Roots)' },
  { id: 'swaminarayan', label: 'Swaminarayan (No Onion/Garlic/Hing)' },
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree Nuts' },
  { id: 'milk', label: 'Milk / Dairy' },
  { id: 'egg', label: 'Eggs' },
  { id: 'soy', label: 'Soy' },
  { id: 'wheat', label: 'Wheat' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'sesame', label: 'Sesame' },
  { id: 'crustacean', label: 'Crustaceans' },
  { id: 'fish', label: 'Fish' },
  { id: 'mustard', label: 'Mustard' },
  { id: 'celery', label: 'Celery' },
  { id: 'lupin', label: 'Lupin' },
  { id: 'mollusc', label: 'Molluscs' },
  { id: 'sulphite', label: 'Sulphites' }
] as const

const GOAL_PRESETS = [
  'Find Halal-safe, peanut-free snacks under 25 AED',
  'Find Swaminarayan-safe snacks (no onion, garlic, or hing) under 250 INR',
  'Find strict Jain snacks (no onion, garlic, potato, or roots) under 250 INR',
  'Compare dairy-free protein bars with clean ingredient declarations',
  'Identify gluten-free snack options with zero cross-contact warnings'
]

const SAMPLE_EVIDENCE_PACK = [
  {
    id: 'sample_masala_chips',
    name: 'Masala Cream & Onion Chips',
    ingredients: 'Potato, Edible Vegetable Oil, Salt, Onion Powder, Garlic Powder, Milk Solids',
    allergenStatement: 'Contains: Milk Solids. Manufactured in facility handling peanuts.',
    labelComplete: true,
    evidenceSource: 'Sample Package Panel #1 (Masala Chips)',
    price: 40,
    currency: 'INR' as 'INR' | 'AED' | 'USD' | 'GBP' | ''
  },
  {
    id: 'sample_salted_potato_chips',
    name: 'Classic Salted Potato Wafers',
    ingredients: 'Potato, Sunflower Oil, Iodised Salt',
    allergenStatement: 'No declared allergens on visible package.',
    labelComplete: true,
    evidenceSource: 'Sample Package Panel #2 (Plain Salted Wafers)',
    price: 35,
    currency: 'INR' as 'INR' | 'AED' | 'USD' | 'GBP' | ''
  },
  {
    id: 'sample_roasted_makhana',
    name: 'Roasted Makhana (Fox Nuts) — Rock Salt',
    ingredients: 'Popped Lotus Seeds (Makhana), Olive Oil, Rock Salt (Sendha Namak), Black Pepper',
    allergenStatement: 'No declared allergens or animal byproducts on package.',
    labelComplete: true,
    evidenceSource: 'Sample Package Panel #3 (Roasted Makhana)',
    price: 120,
    currency: 'INR' as 'INR' | 'AED' | 'USD' | 'GBP' | ''
  }
]

const blankProduct = (defaultCurrency: 'INR' | 'AED' | 'USD' | 'GBP' | '' = 'INR') => ({
  id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `prod_${Math.random().toString(36).substring(7)}`,
  name: '',
  brand: '',
  barcode: '',
  quantityText: '',
  ingredients: '',
  allergenStatement: '',
  labelComplete: true,
  evidenceSource: 'User-provided package panel',
  price: undefined as number | undefined,
  currency: defaultCurrency
})

type ManualProduct = ReturnType<typeof blankProduct>

interface StepLog {
  id: number
  tool: string
  status: 'completed' | 'failed' | 'skipped' | 'pending' | 'running'
  description: string
  at: string
  durationMs: number
}

interface EvaluatedProductItem {
  id: string
  name: string
  brand?: string
  price: number | null
  currency: 'INR' | 'AED' | 'USD' | 'GBP'
  evidenceSource: string
  sourceType: string
  status: 'candidate' | 'excluded' | 'needs_review'
  reasons: string[]
  allergenHits?: string[]
  precautionaryNotice?: boolean
  conflictingClaims?: boolean
  uncertaintyScore?: number
  sourceUrl?: string
  gtin?: string
  ingredients?: string
  allergenStatement?: string
  labelComplete?: boolean
  quantityText?: string
  imageUrl?: string
}

interface AgentResult {
  runId: string
  mode: string
  sourceMode: string
  plan: string[]
  products: EvaluatedProductItem[]
  shortlist: string[]
  steps: StepLog[]
  saved: boolean
  retrievalError: string | null
  retrievalErrors?: string[]
  uncertainties?: string[]
  safety: string
  limitations: string[]
}

interface HistoryTask {
  run_id: string
  goal: string
  shortlist: string[]
  created_at: string
}

export default function GuardianAgentPage() {
  const [user, setUser] = useState<User | null>(null)
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'agent' | 'basket' | 'swap'>('agent')
  const [goal, setGoalRaw] = useState('Find Swaminarayan-safe snacks (no onion, garlic, or hing) up to 250 INR')
  const [constraints, setConstraintsRaw] = useState<string[]>(['swaminarayan'])
  const [budget, setBudgetRaw] = useState('250')
  const [currency, setCurrencyRaw] = useState<'INR' | 'AED' | 'USD' | 'GBP'>('INR')
  
  // Research Tools Configuration
  const [allowInternalCatalog, setAllowInternalCatalog] = useState(true)
  const [allowPublicOffCatalog, setAllowPublicOffCatalog] = useState(true)
  const [allowPartnerCatalog, setAllowPartnerCatalog] = useState(false)

  // Affirmative Consent Gate
  const [approveSave, setApproveSave] = useState(false)

  // Unified Canonical Shopping Session shared across Autonomous Agent <-> Smart Swap <-> Smart Basket
  const [shoppingSession, setShoppingSession] = useState<UnifiedShoppingSession>(() =>
    createInitialShoppingSession('LIVE_MODE', 'INR', 250, ['swaminarayan'])
  )
  const shoppingSessionRef = useRef<UnifiedShoppingSession>(shoppingSession)
  const hydratedScopeRef = useRef<string | null>(null)
  const [hydratedScope, setHydratedScope] = useState<string | null>(null)
  const [undoLocked, setUndoLocked] = useState(false)
  const [swapUndoError, setSwapUndoError] = useState<string | null>(null)
  const undoGuardRef = useRef<UndoInteractionGuard | null>(null)

  const currentScopeKey = user?.id ? `user:${user.id}` : 'guest'
  const isHydratingSession = hydratedScope !== currentScopeKey

  useEffect(() => {
    shoppingSessionRef.current = shoppingSession
  }, [shoppingSession])

  useEffect(() => {
    const guard = new UndoInteractionGuard(UNDO_LOCK_WINDOW_MS, () => setUndoLocked(false))
    undoGuardRef.current = guard
    return () => {
      guard.dispose()
      if (undoGuardRef.current === guard) undoGuardRef.current = null
    }
  }, [])

  // Hydrate scoped session BEFORE allowing Effect 2 to persist (prevents null->user.id overwrite race on reload!)
  useEffect(() => {
    const saved = loadStoredSession(user?.id ?? null)
    const current = shoppingSessionRef.current
    const hasFreshUnsavedWork = current.activeScannedProduct !== null || current.basket.length > 0
    if (saved) {
      const merged =
        hasFreshUnsavedWork && !saved.activeScannedProduct
          ? { ...saved, activeScannedProduct: current.activeScannedProduct, revision: saved.revision + 1 }
          : saved
      setShoppingSession(merged)
      shoppingSessionRef.current = merged
      setCurrencyRaw(merged.currency)
      setBudgetRaw(merged.maxBudget !== null ? String(merged.maxBudget) : '')
      setConstraintsRaw(merged.constraints)
    }
    hydratedScopeRef.current = currentScopeKey
    setHydratedScope(currentScopeKey)
  }, [currentScopeKey, user?.id])

  useEffect(() => {
    if (hydratedScope === currentScopeKey && hydratedScopeRef.current === currentScopeKey) {
      saveStoredSession(shoppingSession, user?.id ?? null, true)
    }
  }, [shoppingSession, user?.id, hydratedScope, currentScopeKey])

  // Review fix: clear affirmative save approval on ANY material edit & sync canonical session!
  const setGoal = (val: string) => { setApproveSave(false); setGoalRaw(val) }
  const setBudget = (val: string) => {
    setApproveSave(false)
    setBudgetRaw(val)
    const trimmed = val.trim()
    const num = trimmed === '' ? null : Number(trimmed)
    if (trimmed === '' || (num !== null && Number.isFinite(num) && num >= 0)) {
      setShoppingSession(prev => {
        const next = updateSessionBudget(prev, { maxBudget: num })
        shoppingSessionRef.current = next
        return next
      })
    }
  }
  const setConstraints = (updater: string[] | ((prev: string[]) => string[])) => {
    setApproveSave(false)
    setConstraintsRaw(prev => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      setShoppingSession(curr => {
        const updated = updateSessionConstraints(curr, next as Constraint[])
        shoppingSessionRef.current = updated
        return updated
      })
      return next
    })
  }
  const setCurrency = (next: 'INR' | 'AED' | 'USD' | 'GBP') => {
    setApproveSave(false)
    setCurrencyRaw(next)
    setShoppingSession(prev => {
      const updated = updateSessionBudget(prev, { currency: next })
      shoppingSessionRef.current = updated
      return updated
    })
    // Sync ONLY untouched blank rows to the newly selected currency; NEVER overwrite entered evidence!
    setProducts(curr =>
      curr.map(p =>
        !p.name.trim() && !p.ingredients.trim() && !p.allergenStatement.trim() && p.price === undefined
          ? { ...p, currency: next }
          : p
      )
    )
  }

  const transferProductToSmartSwap = (p: {
    id: string
    name: string
    brand?: string
    barcode?: string
    ingredients?: string
    allergenStatement?: string
    labelComplete?: boolean
    evidenceSource?: string
    sourceType?: ProductEvidence['sourceType']
    verificationStatus?: ProductEvidence['verificationStatus']
    evidenceLimitations?: string[]
    price?: number | null
    currency?: 'INR' | 'AED' | 'USD' | 'GBP' | null
  }) => {
    const swapOriginal: SwapProductInput = {
      id: p.id || `agent_${Date.now()}`,
      barcode: p.barcode || undefined,
      name: p.name || 'Uploaded Product',
      brand: p.brand || undefined,
      ingredients: p.ingredients || '',
      allergenStatement: p.allergenStatement || '',
      labelComplete: Boolean(p.labelComplete && (p.ingredients || '').trim()),
      evidenceSource: p.evidenceSource || 'Guardian Autonomous Agent Evidence',
      sourceType: p.sourceType || 'USER_UPLOADED_LABEL',
      verificationStatus: p.verificationStatus || 'MANUALLY_PROVIDED',
      evidenceLimitations: p.evidenceLimitations || [],
      price: typeof p.price === 'number' && Number.isFinite(p.price) ? p.price : undefined,
      currency: p.currency || undefined,
      priceProvenance: typeof p.price === 'number' ? 'USER_CONFIRMED_PRICE' : 'PRICE_UNKNOWN',
    }
    const parsedBudget = budget.trim() === '' ? null : Number(budget)
    let next = setSessionScannedProduct(shoppingSessionRef.current, swapOriginal)
    next = updateSessionConstraints(next, constraints as Constraint[])
    next = updateSessionBudget(next, {
      currency,
      maxBudget: parsedBudget !== null && Number.isFinite(parsedBudget) && parsedBudget >= 0 ? parsedBudget : shoppingSessionRef.current.maxBudget,
    })
    shoppingSessionRef.current = next
    setShoppingSession(next)
    setSwapUndoError(null)
    setActiveWorkspaceTab('swap')
  }

  const handleAgentApproveSwapToBasket = (payload: ApprovedSwapPayload): { ok: boolean; rejectionMessages?: string[] } => {
    const res = applyApprovedSwapToBasket(shoppingSessionRef.current, {
      opId: payload.opId,
      approvalId: payload.approvalId,
      expectedSessionRevision: payload.expectedSessionRevision,
      approvalExpiresAt: payload.approvalExpiresAt,
      original: payload.original,
      replacement: payload.replacement,
      replacementPrice: payload.replacementPrice,
      replacementCurrency: payload.replacementCurrency,
      priceStatus: payload.priceStatus,
      priceSource: payload.priceSource,
      quantity: payload.quantity,
    })
    if (res.applied) {
      shoppingSessionRef.current = res.session
      setShoppingSession(res.session)
      return { ok: true }
    }
    return { ok: false, rejectionMessages: res.rejectionMessages }
  }

  const handleAgentUndoLastReplacement = () => {
    const current = shoppingSessionRef.current
    if (current.replacementHistory.length === 0 || !undoGuardRef.current) return
    const target = current.replacementHistory[0]
    const acq = undoGuardRef.current.tryAcquire({
      sessionId: current.sessionId,
      revision: current.revision,
      targetReplacementOpId: target.opId,
      opId: `undo_${target.opId}`,
    })
    if (!acq.allowed || !acq.opId) return
    setUndoLocked(true)
    const res = undoLastReplacementWithValidation(current, {
      opId: acq.opId,
      expectedSessionId: current.sessionId,
      expectedReplacementOpId: target.opId,
      expectedSessionRevision: current.revision,
    })
    if (!res.applied) {
      if (res.mode === 'BLOCKED') setSwapUndoError(res.explanation || res.rejectionMessages.join(' '))
      return
    }
    setSwapUndoError(null)
    shoppingSessionRef.current = res.session
    setShoppingSession(res.session)
  }

  const handleAgentBasketQtyDelta = (productId: string, delta: number) => {
    setShoppingSession(prev => {
      const res = updateBasketQuantityWithValidation(prev, productId, delta)
      if (!res.applied) {
        if (delta > 0) setSwapUndoError(res.message || 'Adding another unit exceeds your shopping budget.')
        return prev
      }
      setSwapUndoError(null)
      shoppingSessionRef.current = res.session
      return res.session
    })
  }

  const handleAgentBasketRemove = (productId: string) => {
    setSwapUndoError(null)
    setShoppingSession(prev => {
      const next = removeBasketItem(prev, productId)
      shoppingSessionRef.current = next
      return next
    })
  }

  const handleAgentBasketClear = () => {
    setSwapUndoError(null)
    setShoppingSession(prev => {
      const next = clearBasket(prev)
      shoppingSessionRef.current = next
      return next
    })
  }

  // Evidence Inputs
  const [showManualEvidence, setShowManualEvidence] = useState(false)
  const [products, setProducts] = useState<ManualProduct[]>([blankProduct()])

  // State
  const [result, setResult] = useState<AgentResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [historyTasks, setHistoryTasks] = useState<HistoryTask[]>([])
  const [showHistory, setShowHistory] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(false)

  // Camera & Photo Extraction State
  const [isCameraOpen, setIsCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isOcrProcessing, setIsOcrProcessing] = useState(false)
  const [ocrStatusText, setOcrStatusText] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const ocrAbortRef = useRef<AbortController | null>(null)
  const ocrReqIdRef = useRef<string>('')
  const resultsSectionRef = useRef<HTMLElement>(null)

  const startCamera = async () => {
    setCameraError(null)
    setIsCameraOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      })
      streamRef.current = stream
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch(e => console.error('Video play error:', e))
        }
      }, 100)
    } catch (err: any) {
      console.error('Camera access error:', err)
      setCameraError('Unable to access device camera. Please allow camera permissions or upload an image.')
    }
  }

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }
    setIsCameraOpen(false)
  }

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return
    const video = videoRef.current
    const canvas = canvasRef.current
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const base64 = canvas.toDataURL('image/jpeg', 0.85)
    stopCamera()
    processImageEvidence(base64, 'Live Camera Snapshot')
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    try {
      const base64 = await compressImageFile(file)
      processImageEvidence(base64, file.name)
    } catch {
      // ignore invalid file
    }
  }

  const processImageEvidence = async (base64Image: string, sourceName: string) => {
    ocrAbortRef.current?.abort()
    const controller = new AbortController()
    ocrAbortRef.current = controller
    const reqId = createScanRequestId('agent_ocr')
    ocrReqIdRef.current = reqId

    setIsOcrProcessing(true)
    setOcrStatusText('Reading packaging label via Vision OCR...')
    try {
      const activeSession = await Promise.race([
        ensurePersistentSession(),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 4000))
      ]).catch(() => null)
      if (ocrReqIdRef.current !== reqId || controller.signal.aborted) return

      const authHeader: Record<string, string> = {}
      if (activeSession?.access_token) {
        authHeader['Authorization'] = `Bearer ${activeSession.access_token}`
      }
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        signal: controller.signal,
        body: JSON.stringify({
          image: base64Image,
          filename: sourceName,
          isSample: false
        })
      })
      const data = await res.json()
      if (ocrReqIdRef.current !== reqId || controller.signal.aborted) return

      if (res.ok && data.success && data.analysis) {
        const a = data.analysis
        const ingText = Array.isArray(a.ingredients)
          ? a.ingredients.map((i: any) => typeof i === 'string' ? i : i.name).join(', ')
          : (a.ingredients || '')
        const allergensText = Array.isArray(a.allergens_declared) && a.allergens_declared.length > 0
          ? a.allergens_declared.join(', ')
          : (Array.isArray(a.allergens) ? a.allergens.join(', ') : '')

        const newProd: ManualProduct = {
          id: `photo_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          name: a.product_name || 'Scanned Food Product',
          brand: a.brand || '',
          barcode: a.barcode ? String(a.barcode) : '',
          quantityText: a.serving_size || '',
          ingredients: ingText || '',
          allergenStatement: allergensText ? `Contains / May Contain: ${allergensText}` : '',
          // P0 invariant: never auto-mark an uploaded label complete solely because OCR succeeded
          labelComplete: false,
          evidenceSource: `Packaging Photo (${sourceName})`,
          price: typeof a.price === 'number' && Number.isFinite(a.price) && a.price >= 0 ? a.price : undefined,
          currency: typeof a.currency === 'string' && ['AED', 'USD', 'GBP', 'INR'].includes(a.currency.toUpperCase())
            ? (a.currency.toUpperCase() as 'AED' | 'USD' | 'GBP' | 'INR')
            : ''
        }

        setApproveSave(false)
        setProducts(curr => {
          const hasOnlyBlank = curr.length === 1 && !curr[0].name && !curr[0].ingredients
          if (hasOnlyBlank) return [newProd]
          return [...curr, newProd]
        })
        setShowManualEvidence(true)
        // Sync scanned product immediately into UnifiedShoppingSession so switching directly to Smart Swap preserves it
        const syncedSwapOriginal: SwapProductInput = {
          id: newProd.id,
          barcode: newProd.barcode || undefined,
          name: newProd.name,
          brand: newProd.brand || undefined,
          quantityText: newProd.quantityText || undefined,
          ingredients: newProd.ingredients,
          allergenStatement: newProd.allergenStatement,
          labelComplete: false,
          evidenceSource: newProd.evidenceSource,
          sourceType: 'USER_UPLOADED_LABEL',
          verificationStatus: 'MANUALLY_PROVIDED',
          evidenceLimitations: ['Extracted via Vision OCR; confirm label completeness & shelf price before approving.'],
          price: newProd.price,
          currency: newProd.currency || undefined,
          priceProvenance: newProd.price !== undefined ? 'OCR_EXTRACTED_UNCONFIRMED' : 'PRICE_UNKNOWN',
        }
        setShoppingSession(prev => {
          const updated = setSessionScannedProduct(prev, syncedSwapOriginal)
          shoppingSessionRef.current = updated
          return updated
        })
        setOcrStatusText(`Extracted "${a.product_name || 'Product'}" — synced to Shopping Session. Verify label completeness, price, and currency before running.`)
      } else {
        const fallbackProd: ManualProduct = {
          id: `photo_${Date.now()}`,
          name: 'Package Photo Evidence',
          brand: '',
          barcode: '',
          quantityText: '',
          ingredients: '',
          allergenStatement: '',
          labelComplete: false,
          evidenceSource: `Uploaded Photo (${sourceName})`,
          price: undefined,
          currency: ''
        }
        setApproveSave(false)
        setProducts(curr => [...curr, fallbackProd])
        setShowManualEvidence(true)
        setOcrStatusText(
          res.status === 401
            ? 'Sign in for AI Vision OCR photo extraction, or enter ingredients manually below.'
            : (data?.message || data?.error || 'Could not auto-read label; added manual entry below.')
        )
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || ocrReqIdRef.current !== reqId) return
      console.warn('Vision OCR failed:', err)
      const fallbackProd: ManualProduct = {
        id: `photo_${Date.now()}`,
        name: 'Captured Packaging Photo',
        brand: '',
        barcode: '',
        quantityText: '',
        ingredients: '',
        allergenStatement: '',
        labelComplete: false,
        evidenceSource: `Photo (${sourceName})`,
        price: undefined,
        currency: ''
      }
      setApproveSave(false)
      setProducts(curr => [...curr, fallbackProd])
      setShowManualEvidence(true)
      setOcrStatusText('Vision OCR unavailable; added manual evidence entry below.')
    } finally {
      if (ocrReqIdRef.current === reqId) {
        setIsOcrProcessing(false)
      }
    }
  }

  useEffect(() => {
    const syncAuthAndHistory = () => {
      ensurePersistentSession().then((session) => {
        const currentUser = session?.user ?? null
        setUser(currentUser)
        if (currentUser) {
          fetchHistory(session?.access_token)
        }
      })
    }

    syncAuthAndHistory()
    window.addEventListener('focus', syncAuthAndHistory)

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        setUser(session.user)
        fetchHistory(session.access_token)
      } else if (event === 'SIGNED_OUT') {
        setUser(null)
        setHistoryTasks([])
      }
    })

    return () => {
      window.removeEventListener('focus', syncAuthAndHistory)
      subscription.unsubscribe()
    }
  }, [])

  async function fetchHistory(token?: string) {
    setHistoryLoading(true)
    try {
      const headers: Record<string, string> = {}
      const accessToken = token || (await ensurePersistentSession())?.access_token
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`
      }
      const res = await fetch('/api/guardian/history', { headers })
      if (res.ok) {
        const data = await res.json()
        if (data.tasks) setHistoryTasks(data.tasks)
      }
    } catch {
      // Ignored if offline or not logged in
    } finally {
      setHistoryLoading(false)
    }
  }

  const updateProduct = (id: string, patch: Partial<ManualProduct>) => {
    setApproveSave(false)
    setProducts(current => {
      const updatedList = current.map(p => p.id === id ? { ...p, ...patch } : p)
      const activeId = shoppingSessionRef.current.activeScannedProduct?.id
      const targetRow = updatedList.find(p => p.id === id)
      if (targetRow && (updatedList.length === 1 || activeId === id)) {
        const nextScanned: SwapProductInput | null =
          targetRow.name.trim() || targetRow.ingredients.trim()
            ? {
                id: targetRow.id,
                barcode: targetRow.barcode?.trim() || undefined,
                name: targetRow.name.trim() || 'Uploaded Product',
                brand: targetRow.brand?.trim() || undefined,
                quantityText: targetRow.quantityText?.trim() || undefined,
                ingredients: targetRow.ingredients,
                allergenStatement: targetRow.allergenStatement,
                labelComplete: Boolean(targetRow.labelComplete && targetRow.ingredients.trim()),
                evidenceSource: targetRow.evidenceSource || 'Guardian Agent Evidence',
                sourceType: 'USER_UPLOADED_LABEL',
                verificationStatus: 'MANUALLY_PROVIDED',
                evidenceLimitations: [],
                price: typeof targetRow.price === 'number' && Number.isFinite(targetRow.price) ? targetRow.price : undefined,
                currency: targetRow.currency ? (targetRow.currency as 'INR' | 'AED' | 'USD' | 'GBP') : undefined,
                priceProvenance: typeof targetRow.price === 'number' ? 'USER_CONFIRMED_PRICE' : 'PRICE_UNKNOWN',
              }
            : null
        setShoppingSession(prev => {
          const next = setSessionScannedProduct(prev, nextScanned)
          shoppingSessionRef.current = next
          return next
        })
      }
      return updatedList
    })
  }

  const toggleConstraint = (id: string) => {
    setConstraints(prev =>
      prev.includes(id) ? prev.filter(c => c !== id) : [...prev, id]
    )
  }

  const loadSampleEvidencePack = () => {
    setApproveSave(false)
    setProducts(SAMPLE_EVIDENCE_PACK.map(item => ({ brand: '', barcode: '', quantityText: '', ...item })))
    setShowManualEvidence(true)
    setError('')
  }

  async function runLocalDeterministicEvaluation(
    manualPayload: ManualProduct[] | undefined,
    advisoryReason: string,
    modeLabel: string,
    planNote: string
  ): Promise<AgentResult> {
    const runStarted = Date.now()
    const typedConstraints = constraints as Constraint[]
    const budgetNum = budget && Number.isFinite(Number(budget)) && Number(budget) > 0 ? Number(budget) : undefined
    const extractedQuery = stripDietaryQueryModifiers(goal, typedConstraints) || 'snacks'

    let sourceItems: ProductEvidence[] = []
    let sourceLabel = 'USER_SUPPLIED_EVIDENCE_ONLY'

    if (manualPayload && manualPayload.length > 0) {
      sourceItems = manualPayload.map(p => ({
        ...p,
        // Preserve exact per-product currency (undefined if unspecified — NEVER overwrite with shopping currency!)
        currency: p.currency ? (p.currency as 'INR' | 'AED' | 'USD' | 'GBP') : undefined,
        sourceType: 'USER_UPLOADED_LABEL' as const,
        verificationStatus: 'MANUALLY_PROVIDED' as const,
        evidenceLimitations: ['Evaluated locally in browser from user-supplied packaging text.']
      }))
    } else {
      sourceLabel = 'NO_EVIDENCE_AVAILABLE'
      if (allowPublicOffCatalog) {
        try {
          const q = extractedQuery
          const proxyRes = await fetch(
            `/api/guardian/public-search?q=${encodeURIComponent(q)}&currency=${encodeURIComponent(currency)}`
          )
          if (proxyRes.ok) {
            const proxyJson = await proxyRes.json()
            if (Array.isArray(proxyJson?.products) && proxyJson.products.length > 0) {
              sourceItems = proxyJson.products
              sourceLabel = 'CATALOG_EVIDENCE_ONLY'
            }
          }
        } catch {
          // Never silently fabricate sample products when a live search fails
        }
      }
    }

    const parsedBudgetQuery = parseMoneyBudgetQuery(goal, currency)
    const budgetOperator: 'lt' | 'lte' = parsedBudgetQuery.found ? parsedBudgetQuery.operator : 'lte'
    const evaluated = sourceItems.map(item =>
      evaluateDeterministicSafety(item, typedConstraints, budgetNum, currency, budgetOperator)
    )
    const shortlistIds = evaluated.filter(e => e.status === 'candidate').map(e => e.id).slice(0, 5)
    const nowIso = new Date().toISOString()

    return {
      runId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `local_${Date.now()}`,
      mode: modeLabel,
      sourceMode: sourceLabel,
      plan: [
        `Decompose goal "${goal}" and ${typedConstraints.length} restriction(s)`,
        planNote,
        'Filter excluded ingredients, cross-contact warnings, and budget ceiling',
        'Rank safe shortlist without fabricating unverified products'
      ],
      products: evaluated.map(ev => ({
        id: ev.id,
        name: ev.name,
        brand: ev.brand,
        price: ev.price,
        currency: ev.currency,
        evidenceSource: ev.evidenceSource,
        sourceType: ev.sourceType,
        status: ev.status,
        reasons: ev.reasons,
        allergenHits: ev.allergenHits,
        precautionaryNotice: ev.precautionaryNotice,
        conflictingClaims: ev.conflictingClaims,
        uncertaintyScore: ev.uncertaintyScore,
        sourceUrl: ev.sourceUrl,
        gtin: ev.gtin,
        ingredients: ev.ingredients,
        allergenStatement: ev.allergenStatement,
        labelComplete: ev.labelComplete,
      })),
      shortlist: shortlistIds,
      steps: [
        {
          id: 1,
          tool: 'goal_decomposer',
          status: 'completed',
          description: `Parsed query "${extractedQuery}" with ${typedConstraints.length} strict rule(s).`,
          at: nowIso,
          durationMs: 2
        },
        {
          id: 2,
          tool: 'deterministic_verifier',
          status: 'completed',
          description: `Evaluated ${evaluated.length} product(s) deterministically (${advisoryReason}).`,
          at: nowIso,
          durationMs: Math.max(1, Date.now() - runStarted)
        }
      ],
      saved: false,
      retrievalError: advisoryReason,
      safety: 'Deterministic rules verified in browser. Inspect physical product packaging before consumption.',
      limitations: [
        advisoryReason,
        'Absence of detected tokens in readable evidence never certifies zero cross-contact.'
      ]
    }
  }

  async function handleRunAgent() {
    setError('')
    setResult(null)
    setBusy(true)

    try {
      const activeSession = await Promise.race([
        ensurePersistentSession(),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 4000))
      ]).catch(() => null)

      let manualPayload: ManualProduct[] | undefined = undefined
      if (showManualEvidence) {
        const validProducts = products.filter(
          p => p.name.trim() || p.ingredients.trim() || p.allergenStatement.trim()
        )
        if (validProducts.length > 0) {
          if (validProducts.some(p => !p.name.trim() || !p.evidenceSource.trim())) {
            throw new Error('Each entered product needs a valid name and evidence reference source.')
          }
          manualPayload = validProducts
        }
      }

      if (!activeSession?.user) {
        if (approveSave) {
          throw new Error('Please sign in first to save agent runs to your Supabase vault, or uncheck vault saving to test immediately.')
        }
        const guestResult = await runLocalDeterministicEvaluation(
          manualPayload,
          'Guest preview mode: evaluated deterministically in your browser (sign in for cloud Gemini planner & vault persistence).',
          'GUEST_DETERMINISTIC_PREVIEW',
          'Guest mode: execute deterministic verification + Open Food Facts lookup in browser'
        )
        setResult(guestResult)
        setTimeout(() => resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
        return
      }

      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (activeSession?.access_token) {
        headers['Authorization'] = `Bearer ${activeSession.access_token}`
      }

      const response = await fetch('/api/guardian/agent', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          goal,
          constraints,
          budget: budget ? Number(budget) : undefined,
          budgetOperator: parseMoneyBudgetQuery(goal, currency).found ? parseMoneyBudgetQuery(goal, currency).operator : 'lte',
          currency,
          allowCatalogSearch: allowPartnerCatalog,
          allowInternalCatalog,
          allowPublicOffCatalog,
          allowPartnerCatalog,
          products: manualPayload?.map(p => ({
            ...p,
            currency: p.currency || undefined
          })),
          maxResults: 5,
          approvedActions: approveSave ? ['save_shortlist'] : []
        })
      })

      const rawText = await response.text()
      let data: any = null
      try {
        data = rawText ? JSON.parse(rawText) : {}
      } catch {
        throw new Error(`Server returned status ${response.status}. Please try again.`)
      }

      if (response.status === 503) {
        const fallbackResult = await runLocalDeterministicEvaluation(
          manualPayload,
          'Cloud rate-limit/vault tables (schema_guardian.sql) are not installed in Supabase yet — verification ran deterministically in your browser (cloud vault saving disabled).',
          'CLIENT_DETERMINISTIC_FALLBACK',
          `Cloud coordination unavailable (HTTP 503): execute deterministic verification locally in browser`
        )
        setResult(fallbackResult)
        setTimeout(() => resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
        return
      }

      if (!response.ok) {
        throw new Error(data.error || 'Guardian autonomous execution failed.')
      }
      setResult(data)
      setTimeout(() => resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120)
      if (approveSave && data.saved) {
        fetchHistory(activeSession?.access_token)
      }
    } catch (err: any) {
      setError(err instanceof Error ? err.message : 'Unable to complete agent execution.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative min-h-screen bg-black text-zinc-100 selection:bg-emerald-500 selection:text-white overflow-x-clip">
      {/* Tech dot-grid backdrop & ambient floating orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage: 'radial-gradient(rgba(16,185,129,0.24) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.08, 1], opacity: [0.16, 0.24, 0.16] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-36 -left-32 h-[420px] w-[420px] rounded-full bg-emerald-500/20 blur-[130px]"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.1, 1], opacity: [0.12, 0.2, 0.12] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
        className="pointer-events-none fixed -bottom-40 -right-32 h-[440px] w-[440px] rounded-full bg-cyan-500/15 blur-[140px]"
      />

      <div className="relative z-10">
        <Header />
        <main className="mx-auto max-w-5xl space-y-8 px-4 py-10">
        
        {/* Navigation & Header */}
        <div className="border-b border-zinc-800/80 pb-6">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <Link
              href="/guardian"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:text-emerald-300 transition"
            >
              ← Back to Guardian Evidence Auditor
            </Link>
            <div className="flex items-center gap-2.5">
              {!user && (
                <>
                  <Link
                    href="/championship"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
                  >
                    Dubai Demo
                  </Link>
                  <Link
                    href="/auth"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-black text-black hover:bg-emerald-500 transition"
                  >
                    Sign In for Cloud AI
                  </Link>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowHistory(!showHistory)
                  if (!showHistory) fetchHistory()
                }}
                className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white border border-zinc-800 bg-[#0B0D10]/85 rounded-xl px-3.5 py-1.5 transition cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-emerald-400" />
                {showHistory ? 'Hide History' : `Task History (${historyTasks.length})`}
              </button>
            </div>
          </div>

          <div className="mt-5 rounded-[28px] p-[1px] bg-gradient-to-br from-emerald-400/50 via-cyan-400/25 to-zinc-900 shadow-[0_30px_90px_rgba(16,185,129,0.14)]">
            <div className="relative rounded-[27px] bg-[#070A0E]/95 p-6 sm:p-8 backdrop-blur-2xl overflow-hidden">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_65%)]" />
              <div className="relative z-10">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300 border border-emerald-500/30">
                      <Bot className="w-3.5 h-3.5 text-emerald-400" />
                      ScanSafe Guardian AI · v{APP_VERSION}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-300 border border-amber-500/30">
                      <Sparkles className="w-3 h-3" /> Pro &amp; Super Cockpit
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-400 uppercase tracking-widest font-mono">
                    Deterministic Rules · Fail-Closed
                  </span>
                </div>

                <h1 className="text-3xl sm:text-4xl font-black tracking-[-0.03em] text-white mt-4">
                  Autonomous Food Research &amp;{' '}
                  <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                    Safety Agent
                  </span>
                </h1>
                <p className="text-zinc-400 text-sm max-w-3xl mt-2.5 leading-relaxed">
                  Give Guardian a shopping goal and budget. It researches authorized food catalogs, enforces deterministic checks against up to 15 simultaneous restrictions (including Jain roots, Swaminarayan onion/garlic/hing, and 15 clinical allergens), and shortlists only evidence-backed products.
                </p>

                {/* Live Telemetry Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-white/10">
                  <div className="rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">Active Rules</div>
                    <div className="text-base font-black text-emerald-400 mt-0.5">{constraints.length} Selected</div>
                  </div>
                  <div className="rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">Catalog Feeds</div>
                    <div className="text-base font-black text-white mt-0.5">
                      {[allowInternalCatalog, allowPublicOffCatalog, allowPartnerCatalog].filter(Boolean).length} Enabled
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">Budget Ceiling</div>
                    <div className="text-base font-black text-cyan-300 mt-0.5">
                      {budget ? `${budget} ${currency}` : 'Unlimited'}
                    </div>
                  </div>
                  <div className="rounded-xl bg-black/50 border border-white/10 px-3.5 py-2.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">Evidence Deck</div>
                    <div className="text-base font-black text-white mt-0.5">
                      {showManualEvidence ? `${products.length} Custom` : 'Catalog Auto'}
                    </div>
                  </div>
                </div>

                {/* What Guardian Agent Does & Why Users Upgrade */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
                  <div className="rounded-2xl border border-white/10 bg-black/45 p-4">
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold mb-1.5">
                      <Search className="w-4 h-4" /> 1. Multi-Product Discovery
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Researches entire food categories and price caps in one run instead of checking labels manually one by one.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/45 p-4">
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold mb-1.5">
                      <Ban className="w-4 h-4" /> 2. Cultural &amp; Allergen Firewall
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Separates Jain (no onion, garlic, potato/roots) vs. Swaminarayan (no onion, garlic, hing) plus 15 allergen &amp; cross-contact rules.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-black/45 p-4">
                    <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold mb-1.5">
                      <ShieldCheck className="w-4 h-4" /> 3. Verified Shortlists &amp; Buy Links
                    </div>
                    <p className="text-[11px] text-zinc-400 leading-relaxed">
                      Outputs an auditable report showing exactly which items you can or cannot eat, why, and direct links within budget.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Mode Switcher: Autonomous Agent | Smart Basket 2.2.2 */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('agent')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold border transition cursor-pointer ${
              activeWorkspaceTab === 'agent'
                ? 'bg-emerald-500 border-emerald-500 text-black'
                : 'bg-zinc-900/80 border-emerald-900/60 text-emerald-100 hover:border-emerald-500/50'
            }`}
          >
            <Bot className="w-4 h-4" />
            Autonomous Agent
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('basket')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold border transition cursor-pointer ${
              activeWorkspaceTab === 'basket'
                ? 'bg-emerald-500 border-emerald-500 text-black'
                : 'bg-zinc-900/80 border-emerald-900/60 text-emerald-100 hover:border-emerald-500/50'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            Smart Basket v{APP_VERSION}
          </button>
          <button
            type="button"
            onClick={() => setActiveWorkspaceTab('swap')}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold border transition cursor-pointer ${
              activeWorkspaceTab === 'swap'
                ? 'bg-emerald-500 border-emerald-500 text-black'
                : 'bg-zinc-900/80 border-emerald-900/60 text-emerald-100 hover:border-emerald-500/50'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            Smart Swap v{APP_VERSION}
          </button>
        </div>

        {activeWorkspaceTab === 'basket' && (
          <div className="space-y-6">
            <ConnectedSessionBasketCard
              session={shoppingSession}
              arabic={false}
              undoLocked={undoLocked}
              errorMessage={swapUndoError}
              backToSwapLabel="Back to Smart Swap"
              emptyHint="Your connected shopping basket is empty. Approve an eligible replacement in Smart Swap to populate & persist this basket across tabs and refresh."
              onUndoLastReplacement={handleAgentUndoLastReplacement}
              onQtyDelta={handleAgentBasketQtyDelta}
              onRemoveItem={handleAgentBasketRemove}
              onClearBasket={handleAgentBasketClear}
              onBackToSwap={() => setActiveWorkspaceTab('swap')}
            />
            <SmartBasketPanel
              currency={shoppingSession.currency}
              initialBudget={shoppingSession.maxBudget ?? (shoppingSession.currency === 'INR' ? 500 : 150)}
            />
          </div>
        )}

        {activeWorkspaceTab === 'swap' && (
          <div className="space-y-4">
            {(() => {
              const validRows = products.filter(p => p.name.trim() || p.ingredients.trim())
              if (validRows.length > 1 && !shoppingSession.activeScannedProduct) {
                return (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-4 space-y-2 text-xs">
                    <p className="font-bold text-amber-200">
                      Multiple uploaded/entered products detected ({validRows.length}). Select which original product you want to replace:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {validRows.map(mp => (
                        <button
                          key={mp.id}
                          type="button"
                          onClick={() =>
                            transferProductToSmartSwap({
                              id: mp.id,
                              name: mp.name || 'Uploaded Product',
                              brand: mp.brand || undefined,
                              barcode: mp.barcode || undefined,
                              ingredients: mp.ingredients,
                              allergenStatement: mp.allergenStatement,
                              labelComplete: Boolean(mp.labelComplete && mp.ingredients.trim()),
                              evidenceSource: mp.evidenceSource,
                              price: mp.price,
                              currency: mp.currency || undefined,
                            })
                          }
                          className="rounded-xl border border-emerald-500/40 bg-black px-3 py-1.5 font-bold text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                        >
                          Select &ldquo;{mp.name || 'Product'}&rdquo;
                        </button>
                      ))}
                    </div>
                  </div>
                )
              }
              return null
            })()}
          <SmartSwapPanel
            currency={shoppingSession.currency}
            defaultMode="LIVE_PRODUCT"
            controlledMode={shoppingSession.mode}
            controlledCurrency={shoppingSession.currency}
            controlledMaxBudget={shoppingSession.maxBudget}
            controlledItemBudgetCap={shoppingSession.itemBudgetCap}
            controlledConstraints={shoppingSession.constraints}
            sessionId={shoppingSession.sessionId}
            sessionRevision={shoppingSession.revision}
            existingBasketOtherMinor={shoppingSession.basket.reduce((acc, item) => {
              if (item.unitPrice !== null && item.currency === shoppingSession.currency) {
                return acc + Math.round(item.unitPrice * 100) * item.quantity
              }
              return acc
            }, 0)}
            scannedOriginalProduct={
              shoppingSession.activeScannedProduct ||
              (() => {
                const validRows = products.filter(p => p.name.trim() || p.ingredients.trim())
                // Only auto-select when there is an unambiguous single product; avoid guessing when multiple exist
                if (validRows.length !== 1) return null
                const mp = validRows[0]
                return {
                  id: mp.id,
                  barcode: mp.barcode?.trim() || undefined,
                  name: mp.name || 'Uploaded Product',
                  brand: mp.brand?.trim() || undefined,
                  quantityText: mp.quantityText?.trim() || undefined,
                  ingredients: mp.ingredients || '',
                  allergenStatement: mp.allergenStatement || '',
                  labelComplete: Boolean(mp.labelComplete && mp.ingredients.trim()),
                  evidenceSource: mp.evidenceSource || 'Guardian Agent Evidence',
                  sourceType: 'USER_UPLOADED_LABEL' as const,
                  verificationStatus: 'MANUALLY_PROVIDED' as const,
                  evidenceLimitations: [],
                  price: mp.price,
                  currency: mp.currency || undefined,
                  priceProvenance: typeof mp.price === 'number' ? ('USER_CONFIRMED_PRICE' as const) : ('PRICE_UNKNOWN' as const),
                }
              })()
            }
            onConstraintsChange={(next) => setConstraints(next)}
            onBudgetChange={(next) => setBudget(next !== null ? String(next) : '')}
            onCurrencyChange={(next) => setCurrency(next)}
            onModeChange={(nextMode: ShoppingSessionMode) => {
              const updated = switchSessionMode(shoppingSessionRef.current, nextMode)
              shoppingSessionRef.current = updated
              setShoppingSession(updated)
            }}
            onApproveSwapToBasket={handleAgentApproveSwapToBasket}
            onUndoLastReplacement={handleAgentUndoLastReplacement}
            undoDisabled={undoLocked}
            undoError={swapUndoError}
            canUndo={shoppingSession.replacementHistory.length > 0}
            isHydratingSession={isHydratingSession}
            onOpenBasket={() => setActiveWorkspaceTab('basket')}
            onRequestScanOriginal={() => setActiveWorkspaceTab('agent')}
          />
          </div>
        )}

        {/* Task History Drawer (If toggled) */}
        {activeWorkspaceTab === 'agent' && showHistory && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-zinc-200 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-400" />
                Persistent Agent Vault (Supabase RLS)
              </h2>
              {historyLoading && <span className="text-xs text-zinc-500">Loading...</span>}
            </div>
            {historyTasks.length === 0 ? (
              <p className="text-xs text-zinc-500">
                No saved agent runs found. Sign in and check &quot;I approve saving this shortlist&quot; to persist tasks securely.
              </p>
            ) : (
              <div className="divide-y divide-zinc-800 max-h-60 overflow-y-auto">
                {historyTasks.map(t => (
                  <div key={t.run_id} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-medium text-zinc-300">{t.goal}</p>
                      <p className="text-zinc-500 text-[11px] font-mono mt-0.5">
                        {new Date(t.created_at).toLocaleString()} • {t.shortlist?.length || 0} candidate(s)
                      </p>
                    </div>
                    <span className="text-emerald-400 font-mono text-[11px] bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-900/40">
                      ID: {t.run_id.slice(0, 8)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeWorkspaceTab === 'agent' && (
        <>
        {/* Step 1: Goal & Objectives */}
        <section className="rounded-3xl p-[1px] bg-gradient-to-b from-white/15 to-zinc-900/90 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
          <div className="rounded-[23px] bg-[#080B0F]/95 p-6 sm:p-7 backdrop-blur-xl space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-400">
                1
              </span>
              <h2 className="text-lg font-bold text-white">Define Research Objective</h2>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider block">
                Natural Language Goal
              </label>
              <textarea
                aria-label="Natural Language Goal"
                rows={2}
                maxLength={500}
                className="w-full rounded-xl border border-white/10 bg-black/70 p-3.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-emerald-500 focus:outline-none transition"
                value={goal}
                onChange={e => setGoal(e.target.value)}
                placeholder="e.g. Find peanut-free oat breakfast options under 300 INR"
              />
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="text-[11px] text-zinc-500 self-center font-mono">Presets:</span>
                {GOAL_PRESETS.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setGoal(preset)
                      if (preset.includes('AED')) {
                        setCurrency('AED')
                        setBudget('25')
                        setConstraints(['halal', 'peanut'])
                      } else if (preset.includes('Jain')) {
                        setCurrency('INR')
                        setBudget('250')
                        setConstraints(['jain'])
                      } else if (preset.includes('Swaminarayan')) {
                        setCurrency('INR')
                        setBudget('250')
                        setConstraints(['swaminarayan'])
                      }
                    }}
                    className="rounded-xl bg-white/[0.04] border border-white/10 px-3 py-1.5 text-[11px] text-zinc-300 hover:text-white hover:border-emerald-500/40 transition cursor-pointer"
                  >
                    {preset.slice(0, 38)}...
                  </button>
                ))}
              </div>
            </div>

            {/* Constraints Selector */}
            <div className="space-y-2.5 pt-4 border-t border-white/10">
              <label className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider block">
                Active Restricted Dietary Criteria ({constraints.length} Selected)
              </label>
              <div className="flex flex-wrap gap-2">
                {ALLERGEN_OPTIONS.map(c => {
                  const active = constraints.includes(c.id)
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => toggleConstraint(c.id)}
                      className={`rounded-xl px-3.5 py-2 text-xs font-bold transition border cursor-pointer ${
                        active
                          ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500 shadow-[0_0_18px_rgba(16,185,129,0.2)]'
                          : 'bg-black/60 text-zinc-400 border-white/10 hover:border-white/25 hover:text-zinc-200'
                      }`}
                    >
                      {active && '✓ '}
                      {c.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Budget & Currency */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-white/10">
              <div>
                <label className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">
                  Budget Ceiling (Per Item)
                </label>
                <input
                  type="number"
                  min="1"
                  aria-label="Budget Ceiling"
                  className="w-full rounded-xl border border-white/10 bg-black/70 p-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  value={budget}
                  onChange={e => setBudget(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs font-mono font-semibold text-zinc-400 uppercase tracking-wider block mb-1.5">
                  Currency
                </label>
                <select
                  aria-label="Currency"
                  className="w-full rounded-xl border border-white/10 bg-black/70 p-3 text-sm text-zinc-100 focus:border-emerald-500 focus:outline-none"
                  value={currency}
                  onChange={e => setCurrency(e.target.value as typeof currency)}
                >
                  <option value="INR">INR (₹ - Indian Rupee)</option>
                  <option value="AED">AED (د.إ - UAE Dirham)</option>
                  <option value="USD">USD ($ - US Dollar)</option>
                  <option value="GBP">GBP (£ - British Pound)</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Step 2: Research Tools & Authorized Catalogs */}
        <section className="rounded-3xl p-[1px] bg-gradient-to-b from-white/15 to-zinc-900/90 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
          <div className="rounded-[23px] bg-[#080B0F]/95 p-6 sm:p-7 backdrop-blur-xl space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-400">
                2
              </span>
              <h2 className="text-lg font-bold text-white">Authorized Research Sources &amp; Evidence</h2>
            </div>
            <p className="text-xs text-zinc-400">
              Select permitted information sources. If no verified evidence is returned by a tool, the agent reports that fact rather than hallucinating products.
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {/* Tool 1 */}
              <label className={`cursor-pointer rounded-2xl border p-4 transition flex flex-col justify-between ${
                allowInternalCatalog ? 'border-emerald-500/60 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.12)]' : 'border-white/10 bg-black/50'
              }`}>
                <div className="flex items-start justify-between">
                  <Database className={`w-5 h-5 ${allowInternalCatalog ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  <input
                    type="checkbox"
                    className="rounded border-zinc-700 bg-zinc-900 text-[#059669] focus:ring-0"
                    checked={allowInternalCatalog}
                    onChange={e => setAllowInternalCatalog(e.target.checked)}
                  />
                </div>
                <div className="mt-3">
                  <h3 className="text-xs font-bold text-white">ScanSafe Reviewed Catalog</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Curated internal database with verified package panels.</p>
                </div>
              </label>

              {/* Tool 2 */}
              <label className={`cursor-pointer rounded-2xl border p-4 transition flex flex-col justify-between ${
                allowPublicOffCatalog ? 'border-emerald-500/60 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.12)]' : 'border-white/10 bg-black/50'
              }`}>
                <div className="flex items-start justify-between">
                  <Globe className={`w-5 h-5 ${allowPublicOffCatalog ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  <input
                    type="checkbox"
                    className="rounded border-zinc-700 bg-zinc-900 text-[#059669] focus:ring-0"
                    checked={allowPublicOffCatalog}
                    onChange={e => setAllowPublicOffCatalog(e.target.checked)}
                  />
                </div>
                <div className="mt-3">
                  <h3 className="text-xs font-bold text-white">Open Food Facts API</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Crowdsourced public food knowledgebase (read-only).</p>
                </div>
              </label>

              {/* Tool 3 */}
              <label className={`cursor-pointer rounded-2xl border p-4 transition flex flex-col justify-between ${
                allowPartnerCatalog ? 'border-emerald-500/60 bg-emerald-950/25 shadow-[0_0_20px_rgba(16,185,129,0.12)]' : 'border-white/10 bg-black/50'
              }`}>
                <div className="flex items-start justify-between">
                  <Lock className={`w-5 h-5 ${allowPartnerCatalog ? 'text-emerald-400' : 'text-zinc-500'}`} />
                  <input
                    type="checkbox"
                    className="rounded border-zinc-700 bg-zinc-900 text-[#059669] focus:ring-0"
                    checked={allowPartnerCatalog}
                    onChange={e => setAllowPartnerCatalog(e.target.checked)}
                  />
                </div>
                <div className="mt-3">
                  <h3 className="text-xs font-bold text-white">Partner Manufacturer Feed</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">Signed partner integration via HTTPS connector.</p>
                </div>
              </label>
            </div>

          {/* User Provided Evidence Accordion */}
          <div className="pt-2 space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  setApproveSave(false)
                  setShowManualEvidence(!showManualEvidence)
                }}
                className="flex-1 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:text-white transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-emerald-400" />
                  Provide Specific Physical Package Evidence ({products.length} Item{products.length > 1 ? 's' : ''})
                </span>
                {showManualEvidence ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={loadSampleEvidencePack}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-300 transition cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Load Sample 3-Product Audit
              </button>
            </div>

            {showManualEvidence && (
              <div className="mt-3 space-y-3 rounded-lg border border-zinc-800 bg-zinc-950/80 p-4">
                <p className="text-xs text-amber-300/90 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 flex-shrink-0" />
                  Supply both the ingredient panel and allergen declaration verbatim, or snap a photo of the package to auto-extract with Vision OCR.
                </p>

                {/* CAMERA & PHOTO UPLOAD TOOLBAR */}
                <div className="rounded-xl border border-emerald-500/30 bg-zinc-900/80/80 p-3.5 flex flex-col sm:flex-row items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                      <Camera className="w-5 h-5" />
                    </span>
                    <div>
                      <h4 className="text-xs font-bold text-white">Take Photo or Upload Packaging Image</h4>
                      <p className="text-[11px] text-zinc-400">
                        ScanSafe Vision OCR reads the label and auto-populates product name, ingredients, and allergens.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                    <button
                      type="button"
                      onClick={startCamera}
                      disabled={isOcrProcessing}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-500 disabled:opacity-50 text-black px-3.5 py-2 text-xs font-bold transition shadow-sm"
                    >
                      <Camera className="w-4 h-4 text-black" />
                      Take Photo
                    </button>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isOcrProcessing}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-zinc-200 px-3.5 py-2 text-xs font-bold transition"
                    >
                      <Upload className="w-4 h-4 text-zinc-400" />
                      Upload Image
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={handleFileUpload}
                    />
                  </div>
                </div>

                {(isOcrProcessing || ocrStatusText) && (
                  <div className="rounded-lg border border-emerald-500/40 bg-zinc-900 p-3 flex items-center gap-2.5 text-xs text-emerald-300">
                    {isOcrProcessing && <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin shrink-0" />}
                    <span>{ocrStatusText || 'Extracting ingredients from packaging image via Vision OCR...'}</span>
                  </div>
                )}

                {products.map((p, idx) => (
                  <div key={p.id} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-200">Item #{idx + 1}</span>
                      {products.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setApproveSave(false)
                            setProducts(curr => curr.filter(x => x.id !== p.id))
                          }}
                          className="text-[11px] text-rose-400 hover:text-rose-300"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        placeholder="Product Name"
                        className="rounded border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100"
                        value={p.name}
                        onChange={e => updateProduct(p.id, { name: e.target.value })}
                      />
                      <input
                        type="number"
                        placeholder="Price"
                        className="rounded border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100"
                        value={p.price ?? ''}
                        onChange={e => updateProduct(p.id, { price: e.target.value ? Number(e.target.value) : undefined })}
                      />
                      <select
                        aria-label={`Currency for item ${idx + 1}`}
                        value={p.currency}
                        onChange={e => updateProduct(p.id, { currency: e.target.value as 'INR' | 'AED' | 'USD' | 'GBP' | '' })}
                        className="rounded border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100"
                      >
                        <option value="AED">AED</option>
                        <option value="USD">USD</option>
                        <option value="GBP">GBP</option>
                        <option value="INR">INR</option>
                        <option value="">Unspecified</option>
                      </select>
                    </div>

                    <textarea
                      rows={2}
                      placeholder="Ingredients verbatim as printed on package"
                      className="w-full rounded border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100"
                      value={p.ingredients}
                      onChange={e => updateProduct(p.id, { ingredients: e.target.value })}
                    />

                    <textarea
                      rows={1}
                      placeholder="Allergen statement or precautionary warning (e.g. Contains: milk; May contain peanuts)"
                      className="w-full rounded border border-zinc-800 bg-zinc-950 p-2 text-xs text-zinc-100"
                      value={p.allergenStatement}
                      onChange={e => updateProduct(p.id, { allergenStatement: e.target.value })}
                    />

                    <div className="flex items-center justify-between flex-wrap gap-2 pt-1 text-[11px]">
                      <input
                        placeholder="Evidence reference (e.g. Photo ID, Manufacturer URL)"
                        className="rounded border border-zinc-800 bg-zinc-950 p-1.5 text-xs text-zinc-100 flex-1 min-w-[200px]"
                        value={p.evidenceSource}
                        onChange={e => updateProduct(p.id, { evidenceSource: e.target.value })}
                      />
                      <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={p.labelComplete}
                          onChange={e => updateProduct(p.id, { labelComplete: e.target.checked })}
                          className="rounded border-zinc-700 bg-zinc-900 text-[#059669]"
                        />
                        Label is complete and readable
                      </label>
                    </div>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => {
                    setApproveSave(false)
                    setProducts(curr => [...curr, blankProduct(currency)])
                  }}
                  className="rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:border-white/30 transition cursor-pointer"
                >
                  + Add Another Evidence Record
                </button>
              </div>
            )}
          </div>
          </div>
        </section>

        {/* Step 3: Affirmative Consent & Execution Control */}
        <section className="rounded-3xl p-[1px] bg-gradient-to-b from-emerald-500/35 via-white/10 to-zinc-900/90 shadow-[0_20px_60px_rgba(0,0,0,0.45)]">
          <div className="rounded-[23px] bg-[#080B0F]/95 p-6 sm:p-7 backdrop-blur-xl space-y-5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-400">
                3
              </span>
              <h2 className="text-lg font-bold text-white">Execution Authorization &amp; Launch</h2>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={approveSave}
                  onChange={e => setApproveSave(e.target.checked)}
                  className="mt-1 rounded border-zinc-700 bg-zinc-900 text-[#059669] focus:ring-0"
                />
                <div className="text-xs">
                  <span className="font-semibold text-zinc-200 block">
                    Affirmative Consent: Authorize persisting shortlisted tasks to account vault
                  </span>
                  <span className="text-zinc-400 block mt-0.5">
                    Guardian will only record execution tasks in Supabase when this box is affirmatively checked. Unauthenticated runs never write to the database.
                  </span>
                </div>
              </label>
            </div>

            <div className="pt-1 flex items-center justify-between flex-wrap gap-4">
              <button
                type="button"
                onClick={handleRunAgent}
                disabled={busy || !constraints.length}
                className="rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-cyan-400 hover:brightness-110 text-black font-black px-8 py-3.5 text-sm transition shadow-[0_0_32px_rgba(16,185,129,0.35)] disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2.5 cursor-pointer"
              >
                {busy ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Executing Autonomous Tools...
                  </>
                ) : (
                  <>
                    <Sliders className="w-4 h-4" />
                    Run Autonomous Guardian Agent
                  </>
                )}
              </button>

              <span className="text-xs text-zinc-400 font-mono">
                Deterministic Rules Engine · Fail-Closed
              </span>
            </div>

            {error && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-950/35 p-4 text-xs text-rose-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                  <span>{error}</span>
                </div>
                {error.toLowerCase().includes('sign in') && (
                  <Link
                    href="/auth"
                    className="rounded-lg bg-rose-500 hover:bg-rose-400 px-3 py-1.5 text-xs font-black text-white transition"
                  >
                    Sign In Now
                  </Link>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Step 4: Results & Trace Output */}
        {result && (
          <section ref={resultsSectionRef} aria-live="polite" className="space-y-6 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <span className="text-xs font-mono text-emerald-400 uppercase tracking-widest">
                  Autonomous Plan Completed
                </span>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
                  Agent Audit Report
                </h2>
              </div>
              <div className="text-right text-xs font-mono text-zinc-400 bg-black/60 border border-white/10 rounded-xl px-3.5 py-2">
                <p>Run: <strong className="text-white">{result.runId.slice(0, 8)}</strong></p>
                <p>Source: <strong className="text-emerald-300">{result.sourceMode}</strong></p>
              </div>
            </div>

            {/* Result Telemetry KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-white/10 bg-[#080B0F]/90 p-4">
                <div className="text-[10px] font-mono uppercase text-zinc-500">Screened</div>
                <div className="text-2xl font-black text-white mt-0.5">{result.products.length}</div>
              </div>
              <div className="rounded-2xl border border-emerald-500/35 bg-zinc-900/80/80 p-4">
                <div className="text-[10px] font-mono uppercase text-emerald-300">Safe Candidates</div>
                <div className="text-2xl font-black text-emerald-400 mt-0.5">{result.shortlist.length}</div>
              </div>
              <div className="rounded-2xl border border-rose-500/35 bg-rose-950/20 p-4">
                <div className="text-[10px] font-mono uppercase text-rose-300">Cannot Eat</div>
                <div className="text-2xl font-black text-rose-400 mt-0.5">
                  {result.products.filter(p => p.status === 'excluded').length}
                </div>
              </div>
              <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-4">
                <div className="text-[10px] font-mono uppercase text-amber-300">Needs Review</div>
                <div className="text-2xl font-black text-amber-400 mt-0.5">
                  {result.products.filter(p => p.status === 'needs_review').length}
                </div>
              </div>
            </div>

            {/* Structured Execution Plan Stages */}
            <div className="rounded-2xl border border-white/10 bg-[#080B0F]/90 p-5 space-y-3">
              <h3 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider">
                Autonomous State Machine Plan
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                {result.plan.map((stepDesc, sIdx) => (
                  <div key={sIdx} className="flex items-start gap-2.5 text-zinc-300 bg-black/55 p-3 rounded-xl border border-white/10">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-0.5 flex-shrink-0" />
                    <span>{stepDesc}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Retrieval Error Warning if any */}
            {result.retrievalError && (
              <div className="rounded-lg border border-amber-800/60 bg-amber-950/30 p-3.5 text-xs text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <strong>Source Retrieval Advisory:</strong> {result.retrievalError}
                  <p className="text-[11px] text-amber-300/80 mt-1">
                    Zero fake candidate records were synthesized. Safety guarantees preserved.
                  </p>
                </div>
              </div>
            )}

            {/* Excluded / Cannot Eat Verdict Box */}
            {result.products.some(p => p.status === 'excluded') && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-5 space-y-2.5">
                <h3 className="text-sm font-black uppercase tracking-wide text-rose-200 flex items-center gap-2">
                  <Ban className="w-4 h-4 text-rose-400" />
                  Cannot Eat — Excluded Products ({result.products.filter(p => p.status === 'excluded').length})
                </h3>
                <div className="space-y-2 text-xs">
                  {result.products
                    .filter(p => p.status === 'excluded')
                    .map(p => (
                      <div key={p.id} className="rounded-lg border border-rose-500/25 bg-black/40 p-3">
                        <span className="font-bold text-white">{p.name}</span>
                        <span className="text-rose-200/90 ml-2">
                          — {p.reasons.find(r => r.startsWith('Excluded')) || p.reasons[0] || 'Contains restricted ingredients.'}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}

            {/* Shortlist Card */}
            <div className="rounded-xl border border-emerald-900/60 bg-zinc-900/80/80 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  Verified Candidate Shortlist ({result.shortlist.length})
                </h3>
                <span className="text-xs text-zinc-400 font-mono">
                  Saved to vault: {result.saved ? '✓ YES' : 'NO (Unapproved or Unauthenticated)'}
                </span>
              </div>

              {result.shortlist.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {result.shortlist.map(id => {
                    const matched = result.products.find(p => p.id === id)
                    const prodName = matched?.name || id
                    return (
                      <div key={id} className="rounded-xl bg-zinc-900/90 border border-emerald-500/40 p-4 space-y-2.5 text-xs shadow-md">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <strong className="text-zinc-100 font-bold text-sm block">{prodName}</strong>
                            {matched?.price !== null && matched?.price !== undefined && (
                              <p className="text-emerald-400 text-xs font-mono font-bold mt-0.5">
                                {matched.price} {matched.currency}
                              </p>
                            )}
                          </div>
                          <span className="text-[10px] uppercase font-bold text-emerald-400 bg-emerald-950/90 px-2 py-0.5 rounded border border-emerald-800 shrink-0">
                            Verified Candidate
                          </span>
                        </div>

                        {/* GO TO PRODUCT / BUY LINKS (Region-aware by currency) */}
                        <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-zinc-800">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1 mr-1">
                            <ShoppingBag className="w-3 h-3 text-emerald-400" /> Go to Product:
                          </span>
                          {getLocalizedRetailerLinks(prodName, currency).map(store => (
                            <a
                              key={store.label}
                              href={store.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold transition hover:opacity-90 ${store.colorClass}`}
                            >
                              {store.label} <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          ))}
                          {matched?.sourceUrl && (
                            <a
                              href={matched.sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold transition"
                            >
                              Source Data <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-zinc-400 italic">
                  No products satisfied all deterministic safety and budget criteria.
                </p>
              )}
            </div>

            {/* All Evaluated Products Grid */}
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-zinc-200">
                Evidence Evaluation Breakdown ({result.products.length} Products Screened)
              </h3>
              <div className="grid grid-cols-1 gap-3">
                {result.products.map(p => {
                  const isCandidate = p.status === 'candidate'
                  const isExcluded = p.status === 'excluded'

                  return (
                    <article
                      key={p.id}
                      className={`rounded-xl border p-4 space-y-2.5 transition ${
                        isCandidate
                          ? 'border-emerald-800/60 bg-zinc-900/60'
                          : isExcluded
                          ? 'border-rose-900/40 bg-zinc-900/40'
                          : 'border-amber-800/50 bg-zinc-900/50'
                      }`}
                    >
                      <div className="flex items-start justify-between flex-wrap gap-2">
                        <div>
                          <h4 className="font-bold text-zinc-100 text-sm flex items-center gap-2">
                            {p.name}
                            {p.price !== null && (
                              <span className="text-xs font-mono font-normal text-zinc-400">
                                ({p.price} {p.currency})
                              </span>
                            )}
                          </h4>
                          <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                            Source: {p.sourceType} • {p.evidenceSource}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {p.uncertaintyScore !== undefined && (
                            <span className="text-[11px] font-mono text-zinc-400 border border-zinc-800 px-2 py-0.5 rounded">
                              Uncertainty: {Math.round(p.uncertaintyScore * 100)}%
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                              isCandidate
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                                : isExcluded
                                ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                : 'bg-amber-950 text-amber-300 border border-amber-800'
                            }`}
                          >
                            {p.status.replace('_', ' ')}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-1 text-xs text-zinc-300 bg-zinc-950/60 p-2.5 rounded-lg border border-zinc-800/50">
                        {p.reasons.map((r, rIdx) => (
                          <p key={rIdx} className="flex items-start gap-1.5">
                            <span className="text-zinc-500">•</span>
                            <span>{r}</span>
                          </p>
                        ))}
                      </div>

                      {/* GO TO PRODUCT / BUY LINKS (Region-aware by currency) */}
                      <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-zinc-800/60">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1 mr-1">
                          <ShoppingBag className="w-3 h-3 text-emerald-400" /> Go to Product:
                        </span>
                        {getLocalizedRetailerLinks(p.name, p.currency || currency).map(store => (
                          <a
                            key={store.label}
                            href={store.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold transition hover:opacity-90 ${store.colorClass}`}
                          >
                            {store.label} <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            const matchedManual = products.find(
                              mp => mp.id === p.id || mp.name.trim().toLowerCase() === p.name.trim().toLowerCase()
                            )
                            const fullIngredients = p.ingredients || matchedManual?.ingredients || ''
                            const fullStmt = p.allergenStatement || matchedManual?.allergenStatement || ''
                            const isComplete = p.labelComplete ?? Boolean(matchedManual?.labelComplete)
                            transferProductToSmartSwap({
                              id: p.id,
                              name: p.name,
                              brand: p.brand || matchedManual?.brand || undefined,
                              barcode: p.gtin || matchedManual?.barcode || undefined,
                              ingredients: fullIngredients,
                              allergenStatement: fullStmt,
                              labelComplete: Boolean(isComplete && fullIngredients.trim()),
                              evidenceSource: p.evidenceSource,
                              sourceType: (matchedManual ? 'USER_UPLOADED_LABEL' : p.sourceType) as ProductEvidence['sourceType'],
                              price: p.price ?? matchedManual?.price,
                              currency: ((p.currency || matchedManual?.currency || '') || undefined) as 'INR' | 'AED' | 'USD' | 'GBP' | undefined,
                            })
                          }}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500 hover:bg-emerald-400 text-black px-2.5 py-0.5 text-[10px] font-black transition cursor-pointer"
                        >
                          <Sparkles className="w-2.5 h-2.5" />
                          Find Smart Swaps for This Product
                        </button>
                        {p.sourceUrl && (
                          <a
                            href={p.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold transition"
                          >
                            Source Data <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>

            {/* Trace Steps Log */}
            <details className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
              <summary className="cursor-pointer text-xs font-bold text-zinc-300 uppercase tracking-wider flex items-center justify-between">
                <span>Execution Trace & Tool Logs ({result.steps.length} Actions)</span>
                <span className="text-zinc-500 font-normal">Click to toggle audit trail</span>
              </summary>
              <ol className="mt-3 space-y-2 text-xs font-mono">
                {result.steps.map(s => (
                  <li key={s.id} className="p-2 rounded bg-zinc-950 border border-zinc-800 flex items-start justify-between gap-3">
                    <div>
                      <span className={`font-bold uppercase text-[10px] px-1.5 py-0.5 rounded mr-2 ${
                        s.status === 'completed'
                          ? 'bg-emerald-950 text-emerald-300'
                          : s.status === 'failed'
                          ? 'bg-rose-950 text-rose-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}>
                        {s.tool}
                      </span>
                      <span className="text-zinc-300">{s.description}</span>
                    </div>
                    <span className="text-zinc-500 text-[11px] flex-shrink-0">
                      {s.durationMs}ms
                    </span>
                  </li>
                ))}
              </ol>
            </details>

            {/* Medical & Toxicological Safety Disclaimer */}
            <div className="rounded-xl border border-amber-900/50 bg-amber-950/20 p-4 space-y-2 text-xs text-amber-200">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="w-4 h-4 text-amber-400" />
                Deterministic Verification Notice
              </div>
              <p>{result.safety}</p>
              <div className="space-y-1 text-zinc-400 text-[11px] pt-1">
                {result.limitations.map((lim, limIdx) => (
                  <p key={limIdx}>• {lim}</p>
                ))}
              </div>
            </div>
          </section>
        )}
        </>
        )}

      </main>

      {/* LIVE CAMERA VIEWFINDER MODAL */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-950 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Capture Food Package Label</h3>
              </div>
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cameraError ? (
              <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 space-y-3">
                <p>{cameraError}</p>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white px-3 py-1.5 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-zinc-800 bg-black flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    autoPlay
                    muted
                    className="h-full w-full object-cover"
                  />
                  {/* Framing Crosshair Overlay */}
                  <div className="absolute inset-6 border-2 border-dashed border-emerald-500/60 rounded-lg pointer-events-none flex flex-col justify-between p-2">
                    <span className="text-[10px] uppercase font-mono tracking-wider text-emerald-400 bg-black/60 px-1.5 py-0.5 rounded self-start">
                      Align Ingredients & Allergen Box
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 bg-black/60 px-1.5 py-0.5 rounded self-end">
                      ScanSafe High-Res Capture
                    </span>
                  </div>
                </div>

                <canvas ref={canvasRef} className="hidden" />

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-500 text-white px-4 py-2.5 text-xs font-bold transition shadow-lg shadow-emerald-500/20"
                  >
                    <Camera className="w-4 h-4 text-black" />
                    Snap Photo & Extract Evidence
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
