'use client'

import React, { useState, useEffect, useRef, useMemo } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import type { User } from '@supabase/supabase-js'
import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Bot,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  FileText,
  GitCompare,
  Globe,
  Home,
  LogIn,
  Maximize2,
  RefreshCw,
  ScanBarcode,
  ScanLine,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Upload,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { supabase, ensurePersistentSession } from '@/lib/supabase'
import { compressImageFile } from '@/lib/image-compress'
import {
  createSpeechController,
  prefetchSpeechAudio,
  startSpeechPlayback,
  stopSpeechPlayback,
} from '@/lib/tts-player'
import type { Constraint } from '@/lib/guardian-agent/orchestrator/types'
import {
  evaluateProductForFamily,
  hydrateFamilyMemberRow,
  loadLocalFamilyProfiles,
  persistFamilyMember,
  removeFamilyMember,
  syncFamilyProfilesFromCloud,
  type FamilyMemberProfile,
} from '@/lib/family-shield'
import {
  assessLabelImageQuality,
  cropAndNormalizeLabelImage,
  VISION_PIPELINE_STAGES,
  type ImageQualityReport,
} from '@/lib/vision-pipeline'
import { rankVerifiedSmartSwaps } from '@/lib/smart-swap'
import {
  APP_LANGUAGES,
  DEMO_PRODUCT_REGISTRY,
  formatNutrientMetric,
  mapApiAnalysisToAppProduct,
  SCAN_DIET_PROFILE_OPTIONS,
  type AppProductRecord,
} from '@/lib/app-preview-data'
import { ScanSafeShieldMark } from '@/components/ScanSafeWordmark'
import { IngredientSheetModal } from '@/components/IngredientSheetModal'
import {
  AppComparePanel,
  AppGuardianPanel,
  AppHomePanel,
  AppScoreRing,
  AppVaultPricingPanel,
  type NutritionLogEntry,
  type ShoppingListItem,
} from '@/components/AppWebsitePanels'

class TactileAudio {
  private ctx: AudioContext | null = null
  public enabled = true

  private ensure() {
    if (!this.ctx && typeof window !== 'undefined') {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AC) this.ctx = new AC()
    }
  }

  tap() {
    if (!this.enabled) return
    try {
      this.ensure()
      if (!this.ctx) return
      if (this.ctx.state === 'suspended') this.ctx.resume()
      const now = this.ctx.currentTime
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.connect(gain)
      gain.connect(this.ctx.destination)
      osc.type = 'sine'
      osc.frequency.setValueAtTime(240, now)
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.018)
      gain.gain.setValueAtTime(0.02, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018)
      osc.start(now)
      osc.stop(now + 0.018)
    } catch {}
  }
}

const audio = new TactileAudio()

type AppTab = 'home' | 'scan' | 'guardian' | 'compare' | 'vault'
type ReportDetailTab = 'ingredients' | 'nutrition' | 'additives' | 'swaps'

export default function ScanSafeAppPage() {
  const [isPhoneFrame, setIsPhoneFrame] = useState(true)
  const [activeTab, setActiveTab] = useState<AppTab>('home')
  const [isLightTheme, setIsLightTheme] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [isDemoMode, setIsDemoMode] = useState(false)

  // Real Auth & Profile State (zero fake defaults)
  const [user, setUser] = useState<User | null>(null)
  const [accessToken, setAccessToken] = useState<string | null>(null)
  const [profile, setProfile] = useState<{ plan?: string; plan_type?: string; scan_credits?: number } | null>(null)

  // Live Registry & Offline Vault Cache (Clean empty start!)
  const [liveRegistry, setLiveRegistry] = useState<Record<string, AppProductRecord>>({})
  const [recentIds, setRecentIds] = useState<string[]>([])
  const [savedItems, setSavedItems] = useState<Array<{ savedId: string; product: AppProductRecord }>>([])
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberProfile[]>([])
  const [nutritionLogs, setNutritionLogs] = useState<NutritionLogEntry[]>([])
  const [shoppingList, setShoppingList] = useState<ShoppingListItem[]>([])
  const [shoppingBudget, setShoppingBudget] = useState('1500')

  // Active Language & Feedback Toast
  const [selectedLang, setSelectedLang] = useState<string>(() => {
    if (typeof window !== 'undefined') return localStorage.getItem('scansafe_lang') || 'en'
    return 'en'
  })
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  // Vision 2.0 Scanner State
  const [scanDietPrefs, setScanDietPrefs] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('scansafe_dietary_profile')
        if (saved) {
          const parsed = JSON.parse(saved)
          return Array.from(new Set([...(parsed.allergies || []), ...(parsed.conditions || [])]))
        }
      } catch {}
    }
    return []
  })
  const [showAllDietFilters, setShowAllDietFilters] = useState(false)
  const [frontPreviewUrl, setFrontPreviewUrl] = useState<string | null>(null)
  const [backPreviewUrl, setBackPreviewUrl] = useState<string | null>(null)
  const [frontQuality, setFrontQuality] = useState<ImageQualityReport | null>(null)
  const [uploadedFileName, setUploadedFileName] = useState('')
  const [seenHashes, setSeenHashes] = useState<Set<string>>(new Set())
  const [barcodeInput, setBarcodeInput] = useState('')
  const [showBarcodeDrawer, setShowBarcodeDrawer] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [pipelineStep, setPipelineStep] = useState(0)
  const [scanError, setScanError] = useState<string | null>(null)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraNotice, setCameraNotice] = useState<string | null>(null)

  // Report View State
  const [activeProductId, setActiveProductId] = useState<string | null>(null)
  const [showReportView, setShowReportView] = useState<boolean>(false)
  const [reportTab, setReportTab] = useState<ReportDetailTab>('ingredients')
  const [showDetailsDrawer, setShowDetailsDrawer] = useState(false)
  const [selectedIngredientModal, setSelectedIngredientModal] = useState<string | null>(null)
  const [isEditingExtracted, setIsEditingExtracted] = useState(false)
  const [editedIngredientsText, setEditedIngredientsText] = useState('')
  const [confirmProductIdentity, setConfirmProductIdentity] = useState(false)

  // Guardian AI State
  const [agentGoal, setAgentGoal] = useState('')
  const [agentConstraints, setAgentConstraints] = useState<Constraint[]>([])
  const [agentBudget, setAgentBudget] = useState('')
  const [agentCurrency, setAgentCurrency] = useState<'INR' | 'AED' | 'USD' | 'GBP'>('INR')

  // Audio & Refs
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [isLoadingAudio, setIsLoadingAudio] = useState(false)
  const speechControllerRef = useRef(createSpeechController())
  const frontFileRef = useRef<HTMLInputElement>(null)
  const backFileRef = useRef<HTMLInputElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const mainScrollRef = useRef<HTMLElement>(null)
  // Idempotent operation key for retries (reused across identical failed retry)
  const activeOpKeyRef = useRef<string | null>(null)

  const currentProduct: AppProductRecord | null = activeProductId ? liveRegistry[activeProductId] || null : null

  useEffect(() => {
    audio.enabled = soundEnabled
  }, [soundEnabled])

  useEffect(() => {
    mainScrollRef.current?.scrollTo({ top: 0 })
  }, [activeTab, showReportView])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsPhoneFrame(false)
    }
    // Load local offline cache of nutrition logs & shopping list & guest family profiles
    if (typeof window !== 'undefined') {
      try {
        const cachedFam = loadLocalFamilyProfiles(null)
        if (cachedFam.length > 0) setFamilyMembers(cachedFam)
        const cachedLogs = localStorage.getItem('scansafe_nutrition_logs_local')
        if (cachedLogs) setNutritionLogs(JSON.parse(cachedLogs))
        const cachedShop = localStorage.getItem('scansafe_shopping_list_local')
        if (cachedShop) setShoppingList(JSON.parse(cachedShop))
      } catch {}
    }
    return () => {
      stopSpeechPlayback(speechControllerRef.current)
    }
  }, [])

  // Hydrate Real User Account, Profile, Scans, Saved Vault, Family Profiles, Logs
  useEffect(() => {
    let active = true

    const hydrateUserAccount = async (authUser: User, token?: string | null) => {
      if (!active) return
      setUser(authUser)
      if (token) setAccessToken(token)

      try {
        await fetch('/api/profile/ensure', { method: 'POST' }).catch(() => {})
        const { data: prof } = await supabase
          .from('profiles')
          .select('plan, plan_type, scan_credits, dietary_profile')
          .eq('id', authUser.id)
          .maybeSingle()

        if (active && prof) {
          setProfile(prof)
          if (prof.dietary_profile) {
            const merged = Array.from(
              new Set([...(prof.dietary_profile.allergies || []), ...(prof.dietary_profile.conditions || [])])
            )
            if (merged.length > 0) setScanDietPrefs(merged)
          }
        }

        // Hydrate real scan history
        const { data: scans } = await supabase
          .from('scans')
          .select('id, barcode, result_json, image_url')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false })
          .limit(12)

        if (active && Array.isArray(scans) && scans.length > 0) {
          const additions: Record<string, AppProductRecord> = {}
          const ids: string[] = []
          for (const row of scans) {
            if (row?.result_json && !String(row.barcode || '').startsWith('COMPARE:')) {
              const mapped = mapApiAnalysisToAppProduct(row.result_json, {
                scanId: row.id,
                barcode: row.barcode,
                imageUrl: row.image_url,
              })
              additions[mapped.id] = mapped
              ids.push(mapped.id)
            }
          }
          if (ids.length > 0) {
            setLiveRegistry((prev) => ({ ...prev, ...additions }))
            setRecentIds((prev) => Array.from(new Set([...ids, ...prev])))
          }
        }

        // Hydrate real saved products with their exact Supabase row IDs for DELETE support
        const savedRes = await fetch('/api/saved').catch(() => null)
        if (savedRes && savedRes.ok) {
          const savedJson = await savedRes.json().catch(() => ({}))
          if (active && Array.isArray(savedJson?.items)) {
            const loadedSaved: Array<{ savedId: string; product: AppProductRecord }> = []
            const additions: Record<string, AppProductRecord> = {}
            for (const row of savedJson.items) {
              if (row?.result_json) {
                const mapped = mapApiAnalysisToAppProduct(row.result_json, {
                  savedRecordId: row.id,
                  barcode: row.barcode,
                })
                additions[mapped.id] = mapped
                loadedSaved.push({ savedId: row.id, product: mapped })
              }
            }
            setLiveRegistry((prev) => ({ ...prev, ...additions }))
            setSavedItems(loadedSaved)
          }
        }

        // Hydrate multi-restriction family profiles cleanly (NO silent coercion to milk!)
        const famList = await syncFamilyProfilesFromCloud(authUser.id)
        if (active) setFamilyMembers(famList)

        // Hydrate consumed nutrition logs (separate from scan history)
        const logsRes = await fetch('/api/nutrition-logs').catch(() => null)
        if (logsRes && logsRes.ok) {
          const logsJson = await logsRes.json().catch(() => ({}))
          if (active && Array.isArray(logsJson?.logs) && logsJson.logs.length > 0) {
            setNutritionLogs(logsJson.logs)
          }
        }

        // Hydrate shopping list
        const shopRes = await fetch('/api/shopping-lists').catch(() => null)
        if (shopRes && shopRes.ok) {
          const shopJson = await shopRes.json().catch(() => ({}))
          if (active && Array.isArray(shopJson?.lists) && shopJson.lists[0]?.items) {
            setShoppingList(shopJson.lists[0].items)
            if (shopJson.lists[0].budget) setShoppingBudget(String(shopJson.lists[0].budget))
          }
        }
      } catch {}
    }

    ensurePersistentSession()
      .then((session) => {
        if (session?.user) hydrateUserAccount(session.user, session.access_token)
      })
      .catch(() => {})

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        hydrateUserAccount(session.user, session.access_token)
      } else if (event === 'SIGNED_OUT') {
        setUser(null)
        setAccessToken(null)
        setProfile(null)
        setSavedItems([])
        setRecentIds([])
        setFamilyMembers([])
        setNutritionLogs([])
      }
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (showReportView && currentProduct) {
      prefetchSpeechAudio(currentProduct.voiceBrief, selectedLang, 'Aoede')
    }
  }, [activeProductId, showReportView, selectedLang, currentProduct])

  const showToast = (msg: string) => {
    setToastMsg(msg)
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3200)
  }

  // Toggle explicit Demo Mode (ONLY when explicitly requested by user)
  const handleToggleDemoMode = (enable: boolean) => {
    setIsDemoMode(enable)
    if (enable) {
      setLiveRegistry((prev) => ({ ...prev, ...DEMO_PRODUCT_REGISTRY }))
      const demoKeys = Object.keys(DEMO_PRODUCT_REGISTRY)
      setRecentIds((prev) => Array.from(new Set([...prev, ...demoKeys])))
      showToast('Demo Showcase enabled — sample fixtures loaded explicitly')
    } else {
      setLiveRegistry((prev) => {
        const next: Record<string, AppProductRecord> = {}
        for (const [k, v] of Object.entries(prev)) {
          if (!v.isDemoFixture) next[k] = v
        }
        return next
      })
      setRecentIds((prev) => prev.filter((id) => !DEMO_PRODUCT_REGISTRY[id]))
      if (activeProductId && DEMO_PRODUCT_REGISTRY[activeProductId]) {
        setActiveProductId(null)
        setShowReportView(false)
      }
      showToast('Demo Showcase turned off — showing only your real data')
    }
  }

  const toggleScanPref = (id: string) => {
    audio.tap()
    setScanDietPrefs((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
      try {
        const existing = JSON.parse(localStorage.getItem('scansafe_dietary_profile') || '{}')
        localStorage.setItem('scansafe_dietary_profile', JSON.stringify({ ...existing, conditions: next }))
      } catch {}
      return next
    })
  }

  const registerAndOpenProduct = (prod: AppProductRecord, toastTitle?: string) => {
    setLiveRegistry((prev) => ({ ...prev, [prod.id]: prod }))
    setActiveProductId(prod.id)
    setEditedIngredientsText(prod.ingredients.map((i) => i.name).join(', '))
    setIsEditingExtracted(false)
    setConfirmProductIdentity(false)
    setShowReportView(true)
    setReportTab('ingredients')
    setShowDetailsDrawer(false)
    setActiveTab('scan')
    setRecentIds((prev) => [prod.id, ...prev.filter((id) => id !== prod.id)].slice(0, 15))
    if (toastTitle) showToast(toastTitle)
  }

  // Real Demo Sample via POST /api/analyze (isDemo: true, 0 credits)
  const runGuestSampleAnalyze = async () => {
    audio.tap()
    setIsScanning(true)
    setPipelineStep(2)
    setScanError(null)
    setActiveTab('scan')
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`
      const res = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          isDemo: true,
          preferences: scanDietPrefs,
          idempotencyKey: `demo_sample_${Date.now()}`,
        }),
      })
      setPipelineStep(7)
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.success && data?.analysis) {
        const mapped = mapApiAnalysisToAppProduct(data.analysis, { scanId: data.scanId })
        registerAndOpenProduct(mapped, `Demo Sample Ready: ${mapped.name}`)
      } else {
        setScanError(data?.message || 'Unable to run sample analysis.')
      }
    } catch {
      setScanError('Network error while loading sample analysis.')
    } finally {
      setIsScanning(false)
      setPipelineStep(0)
    }
  }

  // Real Barcode Lookup via GET /api/products/lookup (0 Credits)
  const runLiveBarcodeLookup = async (barcodeValue: string) => {
    const clean = barcodeValue.trim()
    if (!clean) return
    audio.tap()
    setIsScanning(true)
    setPipelineStep(3)
    setScanError(null)
    setShowBarcodeDrawer(false)
    try {
      const res = await fetch(`/api/products/lookup?barcode=${encodeURIComponent(clean)}`)
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.found && data?.product) {
        const prod = data.product
        const mapped = mapApiAnalysisToAppProduct(
          {
            product_name: prod.product_name,
            brand: prod.brand,
            health_score: prod.health_score,
            health_score_reason: prod.health_score_reason,
            safety_level: prod.safety_level,
            description: prod.description || prod.raw_data?.description,
            ingredients: prod.ingredients,
            additives: prod.additives,
            allergens_declared: prod.allergens_declared,
            nutrition_facts: prod.nutrition_facts,
            evidence_images: prod.evidence_images,
            variant: prod.variant,
            pack_size: prod.pack_size,
          },
          { barcode: prod.barcode || clean }
        )
        registerAndOpenProduct(mapped, `Catalog Verified: ${mapped.name} (0 Credits)`)
      } else {
        setScanError(`Barcode "${clean}" was not found in catalog or Open Food Facts. Please snap or upload label photos instead.`)
      }
    } catch {
      setScanError('Network error looking up barcode.')
    } finally {
      setIsScanning(false)
      setPipelineStep(0)
    }
  }

  // Real Vision 2.0 Photo Scan via POST /api/analyze with Idempotent Retry Key + Crop + Quality Check
  const runLiveVisionAnalyze = async () => {
    if (!frontPreviewUrl) return
    audio.tap()
    setIsScanning(true)
    setScanError(null)
    setPipelineStep(1)

    // Reuse same operation idempotency key across retries of the same image
    if (!activeOpKeyRef.current) {
      activeOpKeyRef.current =
        typeof crypto !== 'undefined' && crypto.randomUUID ? `scan_${crypto.randomUUID()}` : `scan_${Date.now()}`
    }
    const opKey = activeOpKeyRef.current

    try {
      setPipelineStep(2)
      const preparedFront = await cropAndNormalizeLabelImage(frontPreviewUrl)

      setPipelineStep(4)
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': opKey,
      }
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`

      const res = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          image: preparedFront,
          preferences: scanDietPrefs,
          isDemo: false,
          filename: uploadedFileName || 'label.jpg',
          idempotencyKey: opKey,
        }),
      })
      setPipelineStep(8)
      const data = await res.json().catch(() => ({}))

      if (res.ok && data?.success && data?.analysis) {
        if (typeof data.remainingCredits === 'number') {
          setProfile((p) => (p ? { ...p, scan_credits: data.remainingCredits } : p))
        }
        const mapped = mapApiAnalysisToAppProduct(data.analysis, {
          scanId: data.scanId,
          imageUrl: preparedFront,
        })
        if (frontQuality?.perceptualHash) {
          setSeenHashes((prev) => new Set([...prev, frontQuality.perceptualHash]))
        }
        activeOpKeyRef.current = null
        setFrontPreviewUrl(null)
        setBackPreviewUrl(null)
        setFrontQuality(null)
        registerAndOpenProduct(mapped, `Vision 2.0 Complete: ${mapped.name}`)
      } else if (res.status === 401) {
        setScanError('Please sign in (Vault -> Account) to analyze custom label photos, or use Try Guest Sample.')
      } else {
        setScanError(data?.message || data?.error || 'Analysis could not complete. Your scan credits were not deducted.')
      }
    } catch {
      setScanError('Network timeout — tap Analyze Label to retry safely using the same operation ID (zero double charge).')
    } finally {
      setIsScanning(false)
      setPipelineStep(0)
    }
  }

  const handlePickedPhoto = async (e: React.ChangeEvent<HTMLInputElement>, side: 'front' | 'back') => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setScanError(null)
    try {
      const compressed = await compressImageFile(file)
      if (side === 'front') {
        activeOpKeyRef.current = null
        setUploadedFileName(file.name)
        setFrontPreviewUrl(compressed)
        const quality = await assessLabelImageQuality(compressed)
        setFrontQuality(quality)
        if (seenHashes.has(quality.perceptualHash)) {
          showToast('Duplicate photo detected — check recent scans to avoid spending extra credits')
        }
        setShowReportView(false)
        setActiveTab('scan')
      } else {
        setBackPreviewUrl(compressed)
        showToast('Back ingredient panel attached')
      }
    } catch {
      setScanError('Unable to decode selected image file.')
    }
  }

  const handleCameraStart = async () => {
    audio.tap()
    setCameraNotice(null)
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setCameraActive(true)
          return
        }
      }
      setCameraNotice('Camera permission unavailable — upload label photos instead.')
    } catch {
      setCameraNotice('Camera access blocked — upload label photos instead.')
    }
  }

  const captureCameraFrame = async () => {
    if (!videoRef.current || !canvasRef.current) return
    const v = videoRef.current
    const c = canvasRef.current
    c.width = v.videoWidth || 640
    c.height = v.videoHeight || 480
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.drawImage(v, 0, 0, c.width, c.height)
    const dataUrl = c.toDataURL('image/jpeg', 0.85)
    stopCamera()
    activeOpKeyRef.current = null
    setUploadedFileName('Camera Capture')
    setFrontPreviewUrl(dataUrl)
    const q = await assessLabelImageQuality(dataUrl)
    setFrontQuality(q)
  }

  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      const s = videoRef.current.srcObject as MediaStream
      s.getTracks().forEach((t) => t.stop())
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
  }

  // Real Persistent Save & Remove (POST / DELETE /api/saved with Rollback & Confirmed Toast ONLY)
  const existingSavedEntry = currentProduct
    ? savedItems.find(
        (s) =>
          s.product.id === currentProduct.id ||
          (currentProduct.barcode && s.product.barcode === currentProduct.barcode)
      )
    : undefined

  const handleToggleSaveCurrent = async (prod: AppProductRecord) => {
    audio.tap()
    if (!user) {
      showToast('Please sign in first to save products persistently across devices')
      return
    }
    const existing = savedItems.find(
      (s) => s.product.id === prod.id || (prod.barcode && s.product.barcode === prod.barcode)
    )

    if (existing) {
      // Optimistic removal with rollback on server error
      const snapshot = [...savedItems]
      setSavedItems((prev) => prev.filter((s) => s.savedId !== existing.savedId))
      try {
        const res = await fetch(`/api/saved?id=${encodeURIComponent(existing.savedId)}`, {
          method: 'DELETE',
          credentials: 'include',
        })
        if (!res.ok) {
          setSavedItems(snapshot)
          showToast('Failed to remove item from server')
          return
        }
        showToast('Removed from Vault')
      } catch {
        setSavedItems(snapshot)
        showToast('Network error removing saved item')
      }
      return
    }

    try {
      const res = await fetch('/api/saved', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: prod.barcode,
          product_name: prod.name,
          brand: prod.brand,
          pack_size: prod.category,
          result_json: prod.rawAnalysis || {
            product_name: prod.name,
            brand: prod.brand,
            health_score: prod.score,
            health_score_reason: prod.summaryReason,
            safety_level: prod.status,
            ingredients: prod.ingredients,
            additives: prod.additives,
            allergens_declared: prod.allergensDeclared,
          },
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.savedItem?.id) {
        showToast(data?.message || 'Unable to save product to server')
        return
      }
      setSavedItems((prev) => [{ savedId: data.savedItem.id, product: { ...prod, savedRecordId: data.savedItem.id } }, ...prev])
      showToast(data.alreadySaved ? 'Already in Vault' : 'Saved to Vault (0 Credits)')
    } catch {
      showToast('Network error saving product')
    }
  }

  const handleDeleteSavedItem = async (product: AppProductRecord) => {
    const entry = savedItems.find(
      (s) => s.product.id === product.id || (product.savedRecordId && s.savedId === product.savedRecordId)
    )
    if (!entry) return
    if (!user) {
      showToast('Please sign in first to manage saved items')
      return
    }
    const snapshot = [...savedItems]
    setSavedItems((prev) => prev.filter((s) => s.savedId !== entry.savedId))
    try {
      const res = await fetch(`/api/saved?id=${encodeURIComponent(entry.savedId)}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        setSavedItems(snapshot)
        showToast('Could not remove saved item from server')
        return
      }
      showToast('Removed from Saved Vault')
    } catch {
      setSavedItems(snapshot)
      showToast('Network error removing item')
    }
  }

  const handleLogConsumed = async (prod: AppProductRecord) => {
    audio.tap()
    const newEntry: NutritionLogEntry = {
      id: `log_${Date.now()}`,
      scan_id: prod.scanId || null,
      product_name: prod.name,
      brand: prod.brand,
      servings: 1,
      calories: prod.nutrition.calories,
      sugar_g: prod.nutrition.sugar,
      protein_g: prod.nutrition.protein,
      sodium_mg: prod.nutrition.sodium,
      fiber_g: prod.nutrition.fiber,
      saturated_fat_g: prod.nutrition.saturatedFat,
      logged_at: new Date().toISOString(),
    }

    if (user) {
      const res = await fetch('/api/nutrition-logs', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scan_id: prod.scanId && /^[0-9a-f-]{36}$/i.test(prod.scanId) ? prod.scanId : null,
          product_name: prod.name,
          brand: prod.brand,
          servings: 1,
          calories: prod.nutrition.calories,
          sugar_g: prod.nutrition.sugar,
          protein_g: prod.nutrition.protein,
          sodium_mg: prod.nutrition.sodium,
          fiber_g: prod.nutrition.fiber,
          saturated_fat_g: prod.nutrition.saturatedFat,
        }),
      }).catch(() => null)
      if (res && res.ok) {
        const d = await res.json().catch(() => ({}))
        if (d?.log) newEntry.id = d.log.id
      }
    }
    setNutritionLogs((prev) => {
      const next = [newEntry, ...prev]
      try {
        localStorage.setItem('scansafe_nutrition_logs_local', JSON.stringify(next.slice(0, 100)))
      } catch {}
      return next
    })
    showToast(`Logged 1 serving of "${prod.name}" as consumed`)
  }

  // Real Multi-Restriction Family Evaluation via evaluateProductForFamily (NO milk coercion!)
  const familyEvaluations = useMemo(() => {
    if (!currentProduct || familyMembers.length === 0) return []
    return evaluateProductForFamily(
      {
        id: currentProduct.id,
        name: currentProduct.name,
        ingredients: currentProduct.ingredients,
        allergensDeclared: currentProduct.allergensDeclared,
        panelStatus: currentProduct.panelStatus,
        rawAnalysis: currentProduct.rawAnalysis as any,
      },
      familyMembers
    )
  }, [currentProduct, familyMembers])

  // Smart Swaps 2.0 filtered against active constraints
  const rankedSwaps = useMemo(() => {
    if (!currentProduct) return { swaps: [], emptyReason: null }
    return rankVerifiedSmartSwaps({
      productName: currentProduct.name,
      categoryOrDescription: currentProduct.category,
      healthScore: currentProduct.score,
      hasHazardousAdditives: currentProduct.additives.some((a) => a.risk === 'HIGH'),
      activeRestrictions: [
        ...scanDietPrefs,
        ...familyMembers.flatMap((m) => [...m.allergies, ...m.dietaryPreferences]),
      ],
    })
  }, [currentProduct, scanDietPrefs, familyMembers])

  const allRegistryIds = Object.keys(liveRegistry)
  const recentProducts = recentIds.map((id) => liveRegistry[id]).filter(Boolean)
  const savedProductsList = savedItems.map((s) => s.product)
  const displayUserName = user?.email ? user.email.split('@')[0] : null
  const displayUserInitial = (user?.email?.[0] || 'S').toUpperCase()
  const displayPlanLabel = user ? (profile?.plan_type || profile?.plan || 'STANDARD').toUpperCase() : 'GUEST'
  const displayCredits = user ? profile?.scan_credits ?? 0 : 0

  const cardBg = isLightTheme ? 'bg-white border-slate-200' : 'bg-[#071710]/85 border-[#D1FAE5]/12'
  const subText = isLightTheme ? 'text-slate-600' : 'text-[#9BB8AA]'
  const headingText = isLightTheme ? 'text-[#040B08]' : 'text-white'

  const appShell = (
    <div
      className={`relative flex flex-col overflow-hidden select-none transition-colors ${
        isLightTheme ? 'ss-light bg-[#F3FAF6] text-[#040B08]' : 'bg-[#040B08] text-white'
      } ${
        isPhoneFrame
          ? 'w-full max-w-[420px] h-[860px] rounded-[46px] border-[8px] border-[#071710] shadow-[0_32px_100px_rgba(0,0,0,0.85)]'
          : 'w-full max-w-2xl flex-1 min-h-0 h-full mx-auto sm:border-x sm:border-[#D1FAE5]/10'
      }`}
    >
      <input ref={frontFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePickedPhoto(e, 'front')} />
      <input ref={backFileRef} type="file" accept="image/*" className="hidden" onChange={(e) => handlePickedPhoto(e, 'back')} />
      <canvas ref={canvasRef} className="hidden" />

      {/* HEADER */}
      <header
        className={`relative z-20 shrink-0 backdrop-blur-xl border-b px-4 py-3 flex items-center justify-between gap-2 ${
          isLightTheme ? 'bg-white/90 border-slate-200' : 'bg-[#040B08]/90 border-[#D1FAE5]/10'
        }`}
      >
        <button type="button" onClick={() => setActiveTab('home')} className="flex items-center gap-2 cursor-pointer">
          <ScanSafeShieldMark className="w-8 h-8" />
          <div className="flex items-center gap-1.5 leading-none">
            <span className={`text-sm font-black tracking-tight ${headingText}`}>
              SCAN<span className="text-[#10B981]">SAFE</span>
            </span>
            <span className="rounded-md bg-[#059669]/20 border border-[#10B981]/35 px-1.5 py-0.5 text-[8.5px] font-black text-[#10B981]">
              2.0
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Toggle audio"
            onClick={() => setSoundEnabled((v) => !v)}
            className={`w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer ${cardBg}`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5 text-[#10B981]" /> : <VolumeX className="w-3.5 h-3.5 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('vault')}
            className={`rounded-full border px-2.5 py-1 text-[10px] font-bold flex items-center gap-1 cursor-pointer ${cardBg} ${headingText}`}
          >
            <Globe className="w-3 h-3 text-[#10B981]" />
            <span>{selectedLang.toUpperCase()}</span>
          </button>

          {user ? (
            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              className="rounded-full border border-[#10B981]/35 bg-[#059669]/15 pl-1 pr-2.5 py-0.5 flex items-center gap-1.5 text-[10.5px] font-bold cursor-pointer"
            >
              <span className="w-5 h-5 rounded-full bg-[#059669] text-white font-black text-[9.5px] flex items-center justify-center">
                {displayUserInitial}
              </span>
              <span className={`max-w-[70px] truncate ${headingText}`}>{displayUserName}</span>
            </button>
          ) : (
            <Link
              href="/auth?next=/app"
              className="rounded-full bg-[#059669] hover:bg-[#10B981] px-2.5 py-1 text-[10.5px] font-bold text-white flex items-center gap-1"
            >
              <LogIn className="w-3 h-3" /> Sign In
            </Link>
          )}
        </div>
      </header>

      {/* TOP-DOCKED TOAST (never overlaps bottom input buttons) */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="pointer-events-auto absolute top-[66px] inset-x-4 z-40 mx-auto max-w-fit rounded-full border border-[#10B981]/50 bg-[#071710]/95 backdrop-blur-xl px-4 py-2 text-xs font-bold text-white shadow-2xl flex items-center gap-2"
          >
            <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
            <span>{toastMsg}</span>
            <button type="button" onClick={() => setToastMsg(null)} className="text-[#9BB8AA] hover:text-white cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* INGREDIENT TAP BOTTOM SHEET */}
      <IngredientSheetModal
        ingredientName={selectedIngredientModal}
        onClose={() => setSelectedIngredientModal(null)}
        familyMembers={familyMembers}
        activePrefs={scanDietPrefs}
        isLight={isLightTheme}
      />

      {/* MAIN SCROLLABLE VIEW */}
      <main ref={mainScrollRef} className="relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 py-4 space-y-4">
        {activeTab === 'home' && (
          <AppHomePanel
            userName={displayUserName}
            isSignedIn={Boolean(user)}
            planLabel={displayPlanLabel}
            creditsCount={displayCredits}
            isDemoMode={isDemoMode}
            onToggleDemoMode={handleToggleDemoMode}
            familyMembers={familyMembers}
            recentProducts={recentProducts}
            nutritionLogs={nutritionLogs}
            isRunningSample={isScanning}
            isLight={isLightTheme}
            onTrySampleDemo={runGuestSampleAnalyze}
            onTap={() => audio.tap()}
            onLaunchScanner={() => {
              setActiveTab('scan')
              setShowReportView(false)
            }}
            onOpenFamilyVault={() => setActiveTab('vault')}
            onInspectProduct={(id) => {
              setActiveProductId(id)
              setEditedIngredientsText((liveRegistry[id]?.ingredients || []).map((i) => i.name).join(', '))
              setShowReportView(true)
              setActiveTab('scan')
            }}
            onLaunchGuardianWithGoal={(g, c, cur, b) => {
              setAgentGoal(g)
              setAgentConstraints(c)
              setAgentCurrency(cur)
              setAgentBudget(b)
              setActiveTab('guardian')
            }}
          />
        )}

        {activeTab === 'scan' && (
          <div className="space-y-4">
            {/* TOP PRODUCT RAIL */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setShowReportView(false)}
                className={`rounded-full px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  !showReportView ? 'bg-[#059669] text-white' : `${cardBg} border text-[#10B981]`
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>+ New Scan</span>
              </button>
              {recentProducts.slice(0, 6).map((item) => {
                const selected = showReportView && activeProductId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveProductId(item.id)
                      setEditedIngredientsText(item.ingredients.map((i) => i.name).join(', '))
                      setShowReportView(true)
                      setReportTab('ingredients')
                    }}
                    className={`rounded-full px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 shrink-0 cursor-pointer border ${
                      selected ? 'bg-[#059669] border-[#10B981] text-white' : `${cardBg} ${headingText}`
                    }`}
                  >
                    <span className="max-w-[90px] truncate">{item.name}</span>
                    <span className="text-[9.5px] opacity-80">{item.score !== null ? item.score : '--'}</span>
                  </button>
                )
              })}
            </div>

            {showReportView && currentProduct ? (
              <div className="space-y-4">
                {/* VERDICT CARD (SEPARATING SAFETY STATUS & NUTRITION SCORE) */}
                <div className={`rounded-[26px] border p-4.5 space-y-4 ${cardBg}`}>
                  <div className="flex items-start gap-3.5">
                    <AppScoreRing score={currentProduct.score} status={currentProduct.status} size={72} isLight={isLightTheme} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-[10px] font-bold uppercase tracking-wider truncate ${subText}`}>
                          {currentProduct.brand} · {currentProduct.novaLabel}
                        </span>
                        {currentProduct.scanId && user && (
                          <a
                            href={`/api/export-pdf?scanId=${encodeURIComponent(currentProduct.scanId)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-full border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981] flex items-center gap-1 shrink-0"
                          >
                            <FileText className="w-3 h-3" /> PDF
                          </a>
                        )}
                      </div>
                      <h2 className={`text-lg font-black leading-tight ${headingText}`}>{currentProduct.name}</h2>
                      <div className="flex flex-wrap gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                            currentProduct.status === 'danger'
                              ? 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                              : currentProduct.status === 'insufficient_evidence'
                              ? 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                              : currentProduct.status === 'caution'
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                              : 'border-[#10B981]/40 bg-[#059669]/20 text-[#10B981]'
                          }`}
                        >
                          {currentProduct.status === 'danger' ? <ShieldAlert className="w-3 h-3" /> : <ShieldCheck className="w-3 h-3" />}
                          {currentProduct.statusTitle}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* EXPLICIT SCORE UNAVAILABLE NOTICE */}
                  {currentProduct.score === null && (
                    <div className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-3 flex items-start gap-2 text-xs text-amber-200">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">Unable to calculate a reliable score.</div>
                        <p className="text-[11px] opacity-90">
                          {currentProduct.scoreUnavailableReason}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* NULL-SAFE MACRO SNAPSHOT (NEVER SUBSTITUTES 0 FOR MISSING) */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    {[
                      { label: 'Calories', val: formatNutrientMetric(currentProduct.nutrition.calories, '') },
                      { label: 'Sugar', val: formatNutrientMetric(currentProduct.nutrition.sugar, 'g') },
                      { label: 'Protein', val: formatNutrientMetric(currentProduct.nutrition.protein, 'g') },
                      { label: 'Sodium', val: formatNutrientMetric(currentProduct.nutrition.sodium, 'mg') },
                    ].map((m) => (
                      <div key={m.label} className={`rounded-xl border px-1.5 py-2 ${isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/65 border-white/10'}`}>
                        <div className={`text-[9px] font-semibold ${subText}`}>{m.label}</div>
                        <div className={`text-xs font-black tabular-nums mt-0.5 truncate ${headingText}`}>{m.val}</div>
                      </div>
                    ))}
                  </div>

                  {/* PRODUCT IDENTITY CONFIRMATION CHECK */}
                  <label className={`flex items-center gap-2 text-[11px] cursor-pointer ${subText}`}>
                    <input
                      type="checkbox"
                      checked={confirmProductIdentity}
                      onChange={(e) => setConfirmProductIdentity(e.target.checked)}
                    />
                    <span>I confirm the physical package matches &ldquo;{currentProduct.name}&rdquo;</span>
                  </label>

                  {/* FAMILY SHIELD PER-MEMBER DETERMINISTIC EVALUATIONS */}
                  {familyEvaluations.length > 0 && (
                    <div className={`rounded-2xl border p-3 space-y-1.5 ${isLightTheme ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/65 border-white/10'}`}>
                      <div className={`text-[10.5px] font-bold uppercase tracking-wider text-[#10B981]`}>
                        Family Shield Deterministic Screen
                      </div>
                      {familyEvaluations.map((ev) => (
                        <div key={ev.memberId} className="flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <span className={`font-bold ${headingText}`}>{ev.memberName}: </span>
                            <span className={`text-[11px] ${subText}`}>{ev.summary}</span>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[9.5px] font-black shrink-0 ${
                              ev.status === 'conflict_detected'
                                ? 'bg-rose-500/20 text-rose-300'
                                : ev.status === 'insufficient_evidence' || ev.status === 'needs_review'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {ev.status === 'conflict_detected'
                              ? 'Conflict'
                              : ev.status === 'insufficient_evidence'
                              ? 'Incomplete'
                              : ev.status === 'needs_review'
                              ? 'Review'
                              : 'No Conflict'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* ACTIONS */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (isSpeaking) {
                          stopSpeechPlayback(speechControllerRef.current)
                          setIsSpeaking(false)
                        } else {
                          setIsSpeaking(true)
                          startSpeechPlayback({
                            controller: speechControllerRef.current,
                            text: currentProduct.voiceBrief,
                            lang: selectedLang,
                            voice: 'Aoede',
                            onLoadingChange: setIsLoadingAudio,
                            onEnd: () => {
                              setIsSpeaking(false)
                              setIsLoadingAudio(false)
                            },
                            onError: () => {
                              setIsSpeaking(false)
                              setIsLoadingAudio(false)
                            },
                          })
                        }
                      }}
                      className="rounded-xl bg-[#059669] hover:bg-[#10B981] py-2.5 px-3 text-xs font-black text-white flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                      <span>{isLoadingAudio ? 'Loading…' : isSpeaking ? 'Stop Audio' : 'Speak Result'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleSaveCurrent(currentProduct)}
                      className={`rounded-xl border py-2.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                        existingSavedEntry ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]' : `${cardBg} ${headingText}`
                      }`}
                    >
                      {existingSavedEntry ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                      <span>{existingSavedEntry ? 'Saved' : 'Save Item'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleLogConsumed(currentProduct)}
                      className={`rounded-xl border py-2 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${cardBg} ${headingText}`}
                    >
                      <Utensils className="w-3.5 h-3.5 text-[#10B981]" /> Log Consumed
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsEditingExtracted((v) => !v)}
                      className={`rounded-xl border py-2 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer ${cardBg} ${headingText}`}
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#10B981]" /> Edit Label Text
                    </button>
                  </div>

                  {isEditingExtracted && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <textarea
                        rows={2}
                        value={editedIngredientsText}
                        onChange={(e) => setEditedIngredientsText(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-black/50 p-2.5 text-xs text-white outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const updatedIngs = editedIngredientsText
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                            .map((name) => ({ name, status: 'SAFE' as const, note: 'Edited by user' }))
                          const updated: AppProductRecord = {
                            ...currentProduct,
                            ingredients: updatedIngs,
                            panelStatus: updatedIngs.length > 0 ? 'extracted' : 'missing',
                          }
                          setLiveRegistry((prev) => ({ ...prev, [updated.id]: updated }))
                          setIsEditingExtracted(false)
                          showToast('Updated ingredient list re-evaluated for Family Shield')
                        }}
                        className="rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                      >
                        Apply &amp; Re-Verify Family
                      </button>
                    </div>
                  )}
                </div>

                {/* BREAKDOWN TABS */}
                <div className={`grid grid-cols-4 gap-1 rounded-2xl border p-1 ${cardBg}`}>
                  {[
                    { id: 'ingredients', label: 'Ingredients' },
                    { id: 'nutrition', label: 'Nutrition' },
                    { id: 'additives', label: `Additives (${currentProduct.additives.length})` },
                    { id: 'swaps', label: `Swaps (${rankedSwaps.swaps.length})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReportTab(t.id as ReportDetailTab)}
                      className={`rounded-xl py-2 px-1 text-[10.5px] font-bold cursor-pointer truncate ${
                        reportTab === t.id ? 'bg-[#059669] text-white' : subText
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {reportTab === 'ingredients' && (
                  <div className="space-y-2">
                    <div className={`text-[11px] px-1 ${subText}`}>
                      Tap any ingredient below for origin, aliases, and safety intelligence:
                    </div>
                    {currentProduct.ingredients.length === 0 ? (
                      <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>
                        No ingredients were extracted from this label.
                      </div>
                    ) : (
                      currentProduct.ingredients.map((ing, idx) => (
                        <button
                          key={`${ing.name}_${idx}`}
                          type="button"
                          onClick={() => setSelectedIngredientModal(ing.name)}
                          className={`w-full rounded-2xl border p-3.5 flex items-start justify-between gap-2.5 text-left cursor-pointer hover:border-[#10B981] ${cardBg}`}
                        >
                          <div className="min-w-0">
                            <div className={`text-xs font-bold ${headingText}`}>{ing.name}</div>
                            <div className={`text-[11px] mt-0.5 ${subText}`}>{ing.note}</div>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[9.5px] font-black shrink-0 ${
                              ing.status === 'SAFE'
                                ? 'bg-[#059669]/20 text-[#10B981]'
                                : ing.status === 'CAUTION'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {ing.status}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {reportTab === 'nutrition' && (
                  <div className={`rounded-[22px] border p-4 space-y-3 ${cardBg}`}>
                    <div>
                      <h4 className={`text-lg font-black uppercase ${headingText}`}>Nutrition Facts</h4>
                      <p className={`text-[11px] ${subText}`}>
                        Serving: {currentProduct.nutrition.servingLabel} · Basis: {currentProduct.nutrition.basis}
                      </p>
                    </div>
                    <div className="divide-y divide-white/10 text-xs">
                      {[
                        {
                          k: 'Calories',
                          s: formatNutrientMetric(currentProduct.nutrition.calories, ' kcal'),
                          p100: formatNutrientMetric(currentProduct.nutrition.caloriesPer100g, ' kcal'),
                        },
                        {
                          k: 'Total Sugar',
                          s: formatNutrientMetric(currentProduct.nutrition.sugar, 'g'),
                          p100: formatNutrientMetric(currentProduct.nutrition.sugarPer100g, 'g'),
                        },
                        {
                          k: 'Protein',
                          s: formatNutrientMetric(currentProduct.nutrition.protein, 'g'),
                          p100: formatNutrientMetric(currentProduct.nutrition.proteinPer100g, 'g'),
                        },
                        {
                          k: 'Dietary Fiber',
                          s: formatNutrientMetric(currentProduct.nutrition.fiber, 'g'),
                          p100: formatNutrientMetric(currentProduct.nutrition.fiberPer100g, 'g'),
                        },
                        {
                          k: 'Sodium',
                          s: formatNutrientMetric(currentProduct.nutrition.sodium, 'mg'),
                          p100: formatNutrientMetric(currentProduct.nutrition.sodiumPer100g, 'mg'),
                        },
                      ].map((row) => (
                        <div key={row.k} className="py-2.5 flex items-center justify-between gap-2">
                          <span className={`font-bold ${headingText}`}>{row.k}</span>
                          <div className="text-right font-mono text-[11px]">
                            <div className={headingText}>Serving: {row.s}</div>
                            <div className={subText}>
                              Per {currentProduct.nutrition.per100Unit}: {row.p100}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {reportTab === 'additives' && (
                  <div className="space-y-2">
                    {currentProduct.additives.length === 0 ? (
                      <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>
                        No chemical additives or E-codes listed on visible packaging.
                      </div>
                    ) : (
                      currentProduct.additives.map((ad, idx) => (
                        <div key={`${ad.code}_${idx}`} className={`rounded-2xl border p-3.5 space-y-1 ${cardBg}`}>
                          <div className="flex items-center justify-between">
                            <span className={`text-xs font-black ${headingText}`}>
                              {ad.code} — {ad.name}
                            </span>
                            <span className="rounded-full px-2 py-0.5 text-[9.5px] font-black bg-[#059669]/20 text-[#10B981]">
                              {ad.risk}
                            </span>
                          </div>
                          <p className={`text-[11px] ${subText}`}>{ad.note}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {reportTab === 'swaps' && (
                  <div className="space-y-2.5">
                    {rankedSwaps.swaps.length === 0 ? (
                      <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>
                        {rankedSwaps.emptyReason || 'No verified alternative available matching your constraints.'}
                      </div>
                    ) : (
                      rankedSwaps.swaps.map((sw) => (
                        <div key={sw.id} className={`rounded-2xl border p-4 space-y-2 ${cardBg}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-[10px] font-bold uppercase text-[#10B981]">{sw.brand}</span>
                              <h4 className={`text-sm font-black ${headingText}`}>{sw.name}</h4>
                            </div>
                            <span className="rounded-full bg-[#059669]/20 px-2.5 py-0.5 text-xs font-black text-[#10B981]">
                              {sw.health_score}/100
                            </span>
                          </div>
                          <p className={`text-xs ${subText}`}>{sw.why_better}</p>
                          <div className={`text-[10.5px] ${subText}`}>
                            ~₹{sw.estimated_price_inr} ({sw.pricePer100gInr} INR/100g) · Source: {sw.dataSource} ({sw.verifiedAt})
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* VISION 2.0 CAPTURE & BARCODE FLOW */
              <div className="space-y-4">
                <div className={`rounded-2xl border p-3.5 space-y-2.5 ${cardBg}`}>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <ScanBarcode className="w-5 h-5 text-[#10B981]" />
                      <div>
                        <div className={`text-xs font-bold ${headingText}`}>Barcode Lookup (0 Credits)</div>
                        <div className={`text-[10.5px] ${subText}`}>Reviewed Catalog + Open Food Facts</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowBarcodeDrawer((v) => !v)}
                      className="rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      {showBarcodeDrawer ? 'Close' : 'Enter Code'}
                    </button>
                  </div>

                  {showBarcodeDrawer && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault()
                        runLiveBarcodeLookup(barcodeInput)
                      }}
                      className="flex gap-2 pt-2 border-t border-white/10"
                    >
                      <input
                        type="text"
                        value={barcodeInput}
                        onChange={(e) => setBarcodeInput(e.target.value)}
                        placeholder="EAN/UPC barcode (e.g. 5449000000996)"
                        className={`flex-1 rounded-xl border px-3 py-2 text-xs outline-none ${
                          isLightTheme ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/15 text-white'
                        }`}
                      />
                      <button type="submit" className="rounded-xl bg-[#059669] px-3.5 py-2 text-xs font-black text-white cursor-pointer">
                        Lookup
                      </button>
                    </form>
                  )}
                </div>

                {scanError && (
                  <div className="rounded-2xl border border-rose-500/40 bg-rose-950/25 p-3.5 text-xs text-rose-200 flex items-start justify-between gap-2">
                    <span>{scanError}</span>
                    <button type="button" onClick={() => setScanError(null)} className="cursor-pointer">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className={`rounded-[26px] border p-5 space-y-4 ${cardBg}`}>
                  {isScanning ? (
                    <div className="py-8 space-y-3">
                      <div className="flex items-center justify-center gap-2 text-[#10B981] font-black text-sm">
                        <RefreshCw className="w-5 h-5 animate-spin" />
                        <span>Running ScanSafe Vision 2.0 Pipeline</span>
                      </div>
                      <div className="space-y-1">
                        {VISION_PIPELINE_STAGES.map((st) => (
                          <div
                            key={st.id}
                            className={`text-[11px] flex items-center gap-2 ${
                              st.id <= pipelineStep ? 'text-[#10B981] font-bold' : subText
                            }`}
                          >
                            <span>{st.id < pipelineStep ? '✓' : st.id === pipelineStep ? '●' : '○'}</span>
                            <span>
                              {st.id}. {st.label}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="text-center space-y-1">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#059669]/15 border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                          <ScanLine className="w-3 h-3" /> Front + Back Packaging OCR
                        </span>
                        <h3 className={`text-lg font-black ${headingText}`}>Scan Food Label</h3>
                        <p className={`text-xs ${subText}`}>Supports English, Hindi &amp; Gujarati packaging labels</p>
                      </div>

                      {cameraActive ? (
                        <div className="relative rounded-2xl overflow-hidden aspect-[4/3] bg-black flex items-end justify-center p-3">
                          <video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" />
                          <div className="relative z-10 flex gap-2">
                            <button type="button" onClick={stopCamera} className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-bold text-white cursor-pointer">
                              Cancel
                            </button>
                            <button type="button" onClick={captureCameraFrame} className="rounded-xl bg-[#059669] px-5 py-2 text-xs font-black text-white cursor-pointer">
                              Capture
                            </button>
                          </div>
                        </div>
                      ) : frontPreviewUrl ? (
                        <div className="space-y-3">
                          <div className="relative rounded-2xl border border-[#10B981]/40 bg-black/50 aspect-[4/3] overflow-hidden flex items-center justify-center">
                            <img src={frontPreviewUrl} alt="Ingredients panel preview" className="w-full h-full object-contain p-2" />
                            <button
                              type="button"
                              onClick={() => {
                                setFrontPreviewUrl(null)
                                setFrontQuality(null)
                              }}
                              className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-black/80 text-white flex items-center justify-center cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          {/* IMAGE QUALITY GUIDANCE */}
                          {frontQuality && (
                            <div
                              className={`rounded-xl border p-3 text-[11px] space-y-1 ${
                                frontQuality.ok
                                  ? 'border-[#10B981]/35 bg-[#059669]/10 text-[#D1FAE5]'
                                  : 'border-amber-500/45 bg-amber-950/25 text-amber-200'
                              }`}
                            >
                              <div className="font-bold">
                                Image Clarity Score: {frontQuality.score}/100 ({frontQuality.width}×{frontQuality.height})
                              </div>
                              {frontQuality.guidance.map((g) => (
                                <div key={g}>• {g}</div>
                              ))}
                            </div>
                          )}

                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => backFileRef.current?.click()}
                              className={`flex-1 rounded-xl border py-2.5 text-xs font-bold cursor-pointer ${cardBg} ${headingText}`}
                            >
                              {backPreviewUrl ? '✓ Front/Back Ready' : '+ Add Second Angle'}
                            </button>
                            <button
                              type="button"
                              onClick={runLiveVisionAnalyze}
                              className="flex-1 rounded-xl bg-[#059669] hover:bg-[#10B981] py-2.5 text-xs font-black text-white cursor-pointer"
                            >
                              Analyze Label
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div
                            onClick={() => frontFileRef.current?.click()}
                            className="rounded-2xl border border-dashed border-[#10B981]/40 bg-[#040B08]/50 px-4 py-7 text-center space-y-3 cursor-pointer"
                          >
                            <Upload className="w-6 h-6 text-[#10B981] mx-auto" />
                            <div>
                              <div className="text-sm font-bold text-white">Upload Label Photo</div>
                              <div className="text-[11px] text-[#9BB8AA]">Automatic quality, glare &amp; blur verification</div>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleCameraStart()
                              }}
                              className="rounded-xl bg-[#059669] px-5 py-2 text-xs font-black text-white inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Camera className="w-3.5 h-3.5" /> Open Camera
                            </button>
                          </div>
                          {cameraNotice && <p className="text-[11px] text-amber-300 text-center">{cameraNotice}</p>}
                        </div>
                      )}

                      <div className="border-t border-white/10 pt-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className={`text-xs font-bold ${headingText}`}>Your Health Profile ({scanDietPrefs.length})</span>
                          <button
                            type="button"
                            onClick={() => setShowAllDietFilters((v) => !v)}
                            className="text-[11px] font-bold text-[#10B981] cursor-pointer"
                          >
                            {showAllDietFilters ? 'Done' : 'Edit All'}
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(showAllDietFilters ? SCAN_DIET_PROFILE_OPTIONS : SCAN_DIET_PROFILE_OPTIONS.slice(0, 4)).map((opt) => {
                            const sel = scanDietPrefs.includes(opt.id)
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => toggleScanPref(opt.id)}
                                className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                                  sel
                                    ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]'
                                    : isLightTheme
                                    ? 'border-slate-200 text-slate-600'
                                    : 'border-white/10 text-[#9BB8AA]'
                                }`}
                              >
                                {sel ? '✓ ' : ''}
                                {opt.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'guardian' && (
          <AppGuardianPanel
            goal={agentGoal}
            onGoalChange={setAgentGoal}
            constraints={agentConstraints}
            onSetConstraints={setAgentConstraints}
            budget={agentBudget}
            onBudgetChange={setAgentBudget}
            currency={agentCurrency}
            onCurrencyChange={setAgentCurrency}
            isSignedIn={Boolean(user)}
            accessToken={accessToken}
            lang={selectedLang}
            familyMembers={familyMembers}
            activeProduct={currentProduct}
            isLight={isLightTheme}
            onNotify={showToast}
            onTap={() => audio.tap()}
          />
        )}

        {activeTab === 'compare' && (
          <AppComparePanel
            productRegistry={liveRegistry}
            allProductIds={allRegistryIds}
            familyMembers={familyMembers}
            isSignedIn={Boolean(user)}
            accessToken={accessToken}
            isLight={isLightTheme}
            onNotify={showToast}
            onTap={() => audio.tap()}
            onSelectInspect={(id) => {
              setActiveProductId(id)
              setShowReportView(true)
              setActiveTab('scan')
            }}
          />
        )}

        {activeTab === 'vault' && (
          <AppVaultPricingPanel
            userEmail={user?.email || null}
            userInitial={displayUserInitial}
            planLabel={displayPlanLabel}
            creditsCount={displayCredits}
            isSignedIn={Boolean(user)}
            savedProducts={savedProductsList}
            historyProducts={recentProducts}
            familyMembers={familyMembers}
            onSaveFamilyMember={async (m) => {
              const saved = await persistFamilyMember(user?.id, m)
              setFamilyMembers((prev) => [...prev.filter((x) => x.id !== saved.id), saved])
              showToast(`Saved ${saved.name} to Family Shield`)
            }}
            onDeleteFamilyMember={async (id) => {
              await removeFamilyMember(user?.id, id)
              setFamilyMembers((prev) => prev.filter((x) => x.id !== id))
              showToast('Removed family member profile')
            }}
            onDeleteSavedProduct={handleDeleteSavedItem}
            nutritionLogs={nutritionLogs}
            shoppingList={shoppingList}
            shoppingBudget={shoppingBudget}
            onUpdateShoppingBudget={setShoppingBudget}
            onAddShoppingItem={(item) => {
              setShoppingList((prev) => {
                const next = [item, ...prev]
                try {
                  localStorage.setItem('scansafe_shopping_list_local', JSON.stringify(next))
                } catch {}
                return next
              })
            }}
            onToggleShoppingItem={(id) => {
              setShoppingList((prev) => prev.map((it) => (it.id === id ? { ...it, purchased: !it.purchased } : it)))
            }}
            onDeleteShoppingItem={(id) => {
              setShoppingList((prev) => prev.filter((it) => it.id !== id))
            }}
            selectedLang={selectedLang}
            onSelectLang={(code) => {
              setSelectedLang(code)
              try {
                localStorage.setItem('scansafe_lang', code)
              } catch {}
              showToast(`Language updated to ${APP_LANGUAGES.find((l) => l.code === code)?.label || code}`)
            }}
            isLight={isLightTheme}
            onToggleTheme={() => setIsLightTheme((v) => !v)}
            reducedMotion={reducedMotion}
            onToggleReducedMotion={() => setReducedMotion((v) => !v)}
            onInspectProduct={(id) => {
              setActiveProductId(id)
              setShowReportView(true)
              setActiveTab('scan')
            }}
            onSignOut={async () => {
              await supabase.auth.signOut().catch(() => {})
              setUser(null)
              setAccessToken(null)
              setProfile(null)
              showToast('Signed out')
            }}
            onNotify={showToast}
            onTap={() => audio.tap()}
          />
        )}
      </main>

      {/* FIVE PRIMARY SCREENS BOTTOM DOCK */}
      <footer className={`relative z-20 shrink-0 px-3 pb-3 pt-1.5 ${isLightTheme ? 'bg-[#F3FAF6]/95' : 'bg-[#040B08]/95'}`}>
        <nav
          className={`rounded-[24px] border p-1.5 grid grid-cols-5 gap-1 ${
            isLightTheme ? 'bg-white border-slate-200 shadow-lg' : 'bg-[#071710]/95 border-[#D1FAE5]/12 shadow-[0_12px_36px_rgba(0,0,0,0.75)]'
          }`}
        >
          {[
            { id: 'home', label: 'Home', icon: Home },
            { id: 'scan', label: 'Scan', icon: Camera },
            { id: 'guardian', label: 'Guardian AI', icon: Bot },
            { id: 'compare', label: 'Compare', icon: GitCompare },
            { id: 'vault', label: 'Vault', icon: Bookmark },
          ].map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  audio.tap()
                  setActiveTab(tab.id as AppTab)
                }}
                className={`rounded-[18px] py-2 flex flex-col items-center justify-center gap-0.5 transition cursor-pointer ${
                  active
                    ? 'bg-[#059669] text-white'
                    : isLightTheme
                    ? 'text-slate-500 hover:text-slate-900'
                    : 'text-[#9BB8AA] hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="text-[9.5px] font-bold tracking-tight truncate">{tab.label}</span>
              </button>
            )
          })}
        </nav>
      </footer>
    </div>
  )

  return (
    <div
      className={`bg-[#020604] text-white flex flex-col items-center ${
        isPhoneFrame ? 'min-h-screen justify-center p-2 sm:p-5' : 'h-[100dvh] overflow-hidden p-0 sm:p-4'
      }`}
    >
      <div className="hidden sm:flex mb-3 flex-wrap items-center justify-center gap-2 text-[11px] shrink-0">
        <span className="rounded-full border border-[#10B981]/35 bg-[#071710] px-3 py-1 font-bold text-[#D1FAE5]">
          ScanSafe 2.0 · Mobile Preview
        </span>
        <button
          type="button"
          onClick={() => setIsPhoneFrame(!isPhoneFrame)}
          className="rounded-full border border-white/15 bg-[#071710] px-3 py-1 font-semibold text-[#D1FAE5] flex items-center gap-1.5 cursor-pointer"
        >
          {isPhoneFrame ? <Maximize2 className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
          <span>{isPhoneFrame ? 'Full Screen View' : 'Phone Frame View'}</span>
        </button>
      </div>
      {appShell}
    </div>
  )
}
