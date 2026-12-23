'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  FileQuestion,
  Globe,
  Monitor,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Upload,
} from 'lucide-react'
import {
  evaluateDeterministicSafety,
  combineSafetyAndGoalStatus,
} from '@/lib/guardian-agent/orchestrator/verifier'
import { getLocalizedRetailerLinks } from '@/lib/guardian-agent/basket-optimizer'
import {
  canApproveShortlist,
  createApprovalRecord,
  isApprovalValidForSnapshot,
  type ApprovalRecord,
  type PersistenceLifecycleState,
} from '@/lib/guardian-agent/approval'
import { APP_VERSION } from '@/packages/shared/contracts/version'
import { QRCodeSVG } from 'qrcode.react'
import {
  applyScanFailure,
  applyScanResult,
  beginNewScanSession,
  createEmptyScanState,
  createScanRequestId,
  type IsolatedProductScanState,
} from '@scansafe/shared/analysis/scan-session'
import { SmartBasketPanel } from '@/components/SmartBasketPanel'
import { SmartSwapPanel, type ApprovedSwapPayload } from '@/components/SmartSwapPanel'
import type { SwapProductInput } from '@/lib/guardian-agent/smart-swap-engine'
import { assessPackagingImageFile, type ImageQualityResult } from '@scansafe/shared/analysis/image-quality'
import {
  appendSessionEvents,
  applyApprovedSwapToBasket,
  clearBasket,
  computeBasketTotals,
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
  validateBasketQuantityMutation,
  type ShoppingSessionMode,
  type UnifiedShoppingSession,
} from '@scansafe/shared/analysis/shopping-session'
import { UndoInteractionGuard, UNDO_LOCK_WINDOW_MS } from '@scansafe/shared/analysis/undo-guard'
import { runGuardianSmartSwap } from '@/lib/guardian-agent/smart-swap-engine'
import { optimizeSmartBasket } from '@/lib/guardian-agent/basket-optimizer'
import {
  SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
  SYNTHETIC_SWAP_PASS1,
  SYNTHETIC_SWAP_PASS2,
} from '@/data/dubai-smart-swap-fixtures'
import type { Constraint, Currency, ProductEvidence } from '@/lib/guardian-agent/orchestrator/types'

type ScenarioKey =
  | 'dubai_chocolate'
  | 'family_basket'
  | 'missing_evidence'
  | 'replanning'
  | 'real_scan'
  | 'smart_swap'
  | 'dubai_mission'

const RULE_LABELS: Record<string, { en: string; ar: string }> = {
  egg: { en: 'Avoid eggs', ar: 'تجنب البيض' },
  peanut: { en: 'Avoid peanuts', ar: 'تجنب الفول السوداني' },
  milk: { en: 'Avoid milk / dairy', ar: 'تجنب الحليب / الألبان' },
  gluten: { en: 'Avoid gluten', ar: 'تجنب الجلوتين' },
  halal: { en: 'Requires halal verification', ar: 'يتطلب التحقق من الحلال' },
  swaminarayan: { en: 'Swaminarayan observance', ar: 'قواعد سوامينارايان' },
  jain: { en: 'Strict Jain observance', ar: 'قواعد جاين الصارمة' },
}

const REPLAN_SOURCE_1: ProductEvidence[] = [
  {
    id: 'S1-1',
    name: 'Source 1 — Classic Milk Chocolate',
    ingredients: 'cocoa butter, cocoa mass, sugar, whole milk powder',
    allergenStatement: 'Contains: Milk.',
    labelComplete: true,
    evidenceSource: 'Primary Authorized Catalog (Pass 1)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 22,
    currency: 'AED',
  },
  {
    id: 'S1-2',
    name: 'Source 1 — Egg Cream Truffle',
    ingredients: 'cocoa, sugar, milk, egg yolk',
    allergenStatement: 'Contains: Milk, Egg.',
    labelComplete: true,
    evidenceSource: 'Primary Authorized Catalog (Pass 1)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 18,
    currency: 'AED',
  },
  {
    id: 'S1-3',
    name: 'Source 1 — Peanut Crunch Bar',
    ingredients: 'cocoa, sugar, milk, roasted peanuts',
    allergenStatement: 'Contains: Milk, Peanuts.',
    labelComplete: true,
    evidenceSource: 'Primary Authorized Catalog (Pass 1)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 16,
    currency: 'AED',
  },
  {
    id: 'S1-4',
    name: 'Source 1 — Luxury Reserve Bar',
    ingredients: 'cocoa mass, cocoa butter, cane sugar',
    allergenStatement: 'No declared major allergens on synthetic pack.',
    labelComplete: true,
    evidenceSource: 'Primary Authorized Catalog (Pass 1)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 75,
    currency: 'AED',
  },
]

const REPLAN_SOURCE_2: ProductEvidence[] = [
  {
    id: 'S2-1',
    name: 'Source 2 — Oat Milk Chocolate Bar',
    ingredients: 'cocoa mass, cocoa butter, oat powder, cane sugar',
    allergenStatement: 'Contains: Oats.',
    labelComplete: true,
    evidenceSource: 'Secondary Authorized Catalog (Pass 2)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 28,
    currency: 'AED',
  },
  {
    id: 'S2-2',
    name: 'Source 2 — Sea Salt Dark Chocolate',
    ingredients: 'cocoa solids, cocoa butter, sugar, sea salt',
    allergenStatement: 'No declared major allergens on synthetic pack.',
    labelComplete: true,
    evidenceSource: 'Secondary Authorized Catalog (Pass 2)',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record.'],
    price: 34,
    currency: 'AED',
  },
]

const DUBAI_CHOCOLATE_FIXTURES: ProductEvidence[] = [
  {
    id: 'A',
    name: 'Classic Milk Chocolate Bar (Product A)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa butter, cocoa mass, sugar, whole milk powder',
    allergenStatement: 'Contains: Milk.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record for Dubai budget & safety verification.'],
    price: 21,
    currency: 'AED',
    sugarsPer100g: 42,
    categoriesDeclared: ['chocolate'],
  },
  {
    id: 'B',
    name: 'Hazelnut Cream Chocolate (Product B)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa mass, sugar, milk powder, egg albumin, vanilla',
    allergenStatement: 'Contains: Milk, Egg.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record for Dubai budget & safety verification.'],
    price: 20,
    currency: 'AED',
    sugarsPer100g: 48,
    categoriesDeclared: ['chocolate'],
  },
  {
    id: 'C',
    name: 'Caramel Sea Salt Chocolate (Product C)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa butter, cocoa mass, sugar, milk solids',
    allergenStatement: 'Contains: Milk. May contain peanuts.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record for Dubai budget & safety verification.'],
    price: 30,
    currency: 'AED',
    sugarsPer100g: 45,
    categoriesDeclared: ['chocolate'],
  },
  {
    id: 'D',
    name: 'Reserve Single-Origin Chocolate (Product D)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa mass, cocoa butter, cane sugar, milk powder',
    allergenStatement: 'Contains: Milk.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Synthetic demonstration record for Dubai budget & safety verification.'],
    price: 60,
    currency: 'AED',
    sugarsPer100g: 28,
    categoriesDeclared: ['chocolate'],
  },
  {
    id: 'E',
    name: 'Imported Dark Chocolate (Product E — No Price)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa mass, sugar, cocoa butter',
    allergenStatement: 'No declared major allergens on visible pack.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Price missing; cannot satisfy strict budget without verified price.'],
    price: undefined,
    currency: 'AED',
    sugarsPer100g: 24,
    categoriesDeclared: ['chocolate'],
  },
  {
    id: 'F',
    name: 'Export Chocolate Bar (Product F — INR Price)',
    brand: 'Synthetic Demo',
    ingredients: 'Cocoa mass, cocoa butter, sugar, milk powder',
    allergenStatement: 'Contains: Milk.',
    labelComplete: true,
    evidenceSource: 'SYNTHETIC_FIXTURE — Dubai Chocolate Challenge',
    sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: 'SYNTHETIC_FIXTURE',
    evidenceLimitations: ['Currency mismatch (INR vs AED); never silently relabeled.'],
    price: 10,
    currency: 'INR',
    sugarsPer100g: 40,
    categoriesDeclared: ['chocolate'],
  },
]

const STATUS_AR: Record<string, string> = {
  candidate: 'مرشح مؤهل',
  excluded: 'مستبعد',
  needs_review: 'يحتاج مراجعة',
}

export default function ChampionshipDemoPage() {
  const [scenario, setScenario] = useState<ScenarioKey>('dubai_chocolate')
  const [arabic, setArabic] = useState(false)
  const [presentationMode, setPresentationMode] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const scenariosRef = useRef<HTMLDivElement>(null)

  // Scenario A state
  const [chocBudget, setChocBudgetRaw] = useState(50)
  const [chocOperator, setChocOperatorRaw] = useState<'lte' | 'lt'>('lte')
  const [chocCurrency] = useState<Currency>('AED')
  const [chocConstraints, setChocConstraints] = useState<Constraint[]>(['egg', 'peanut'])
  const [activeApproval, setActiveApproval] = useState<ApprovalRecord | null>(null)
  const [lifecycleState, setLifecycleState] = useState<PersistenceLifecycleState>('unapproved')
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([])
  const [lastInvalidatedApprovalId, setLastInvalidatedApprovalId] = useState<string | null>(null)
  const [approvalError, setApprovalError] = useState<string | null>(null)

  // Scenario C state
  const [missingEvidenceResolved, setMissingEvidenceResolved] = useState(false)

  // Scenario D state (post-verification replanning with explicit top-N shortlist separation)
  const [replanBudget, setReplanBudget] = useState(50)
  const [replanTargetQty, setReplanTargetQty] = useState(3)
  const [replanTriggered, setReplanTriggered] = useState(true)

  // Scenario E state — strictly isolated per-product evidence.
  // Budget, currency, and restrictions ALL come from the single canonical `shoppingSession`!
  const [scanState, setScanState] = useState<IsolatedProductScanState>(() => createEmptyScanState('init'))
  const [scanBusy, setScanBusy] = useState(false)
  const [basketMutationError, setBasketMutationError] = useState<string | null>(null)
  const [basketMutationErrorPair, setBasketMutationErrorPair] = useState<{ en: string; ar: string } | null>(null)
  const [undoLocked, setUndoLocked] = useState(false)
  const [imageQuality, setImageQuality] = useState<ImageQualityResult | null>(null)
  const activeScanAbortRef = useRef<AbortController | null>(null)
  const activeScanReqIdRef = useRef<string>('init')
  const undoGuardRef = useRef<UndoInteractionGuard | null>(null)
  useEffect(() => {
    const guard = new UndoInteractionGuard(UNDO_LOCK_WINDOW_MS, () => {
      setUndoLocked(false)
    })
    undoGuardRef.current = guard
    return () => {
      guard.dispose()
      if (undoGuardRef.current === guard) {
        undoGuardRef.current = null
      }
    }
  }, [])
  const fileRef = useRef<HTMLInputElement>(null)

  // ONE Canonical Unified Shopping Session shared by Scenarios E -> F -> G (persisted & migrated from 2.3.1!)
  const [shoppingSession, setShoppingSession] = useState<UnifiedShoppingSession>(() =>
    createInitialShoppingSession('LIVE_MODE', 'AED', null, [])
  )
  const shoppingSessionRef = useRef<UnifiedShoppingSession>(shoppingSession)
  useEffect(() => {
    shoppingSessionRef.current = shoppingSession
  }, [shoppingSession])

  const sessionHydratedRef = useRef(false)
  useEffect(() => {
    const saved = loadStoredSession()
    if (saved) {
      setShoppingSession(saved)
      shoppingSessionRef.current = saved
    }
    sessionHydratedRef.current = true
  }, [])
  useEffect(() => {
    if (sessionHydratedRef.current) {
      saveStoredSession(shoppingSession)
    }
  }, [shoppingSession])

  // Derived aliases reading directly from canonical `shoppingSession` (ZERO conflicting state!)
  const scanBudget = shoppingSession.maxBudget !== null ? String(shoppingSession.maxBudget) : ''
  const scanShoppingCurrency = shoppingSession.currency
  const scanConstraints = shoppingSession.constraints

  const setScanBudget = (val: string) => {
    const trimmed = val.trim()
    if (trimmed === '') {
      setShoppingSession((prev) => updateSessionBudget(prev, { maxBudget: null }))
      return
    }
    const n = Number(trimmed)
    if (Number.isFinite(n) && n >= 0) {
      setShoppingSession((prev) => updateSessionBudget(prev, { maxBudget: n }))
    }
  }
  const setScanShoppingCurrency = (cur: Currency) => {
    setShoppingSession((prev) => updateSessionBudget(prev, { currency: cur }))
  }
  const setScanConstraints = (updater: Constraint[] | ((prev: Constraint[]) => Constraint[])) => {
    setShoppingSession((prev) => {
      const next = typeof updater === 'function' ? updater(prev.constraints) : updater
      return updateSessionConstraints(prev, next)
    })
  }

  const basketTotals = useMemo(() => computeBasketTotals(shoppingSession), [shoppingSession])

  const existingBasketOtherMinor = useMemo(() => {
    return shoppingSession.basket.reduce((acc, item) => {
      if (item.unitPrice !== null && item.currency === shoppingSession.currency) {
        return acc + Math.round(item.unitPrice * 100) * item.quantity
      }
      return acc
    }, 0)
  }, [shoppingSession.basket, shoppingSession.currency])

  const scannedOriginalForSwap: SwapProductInput | null = useMemo(() => {
    if (!scanState.name.trim() && !scanState.ingredients.trim()) {
      return shoppingSession.activeScannedProduct
    }
    return {
      id: `scan_${scanState.requestId}`,
      barcode: scanState.barcode || undefined,
      name: scanState.name.trim() || 'Scanned Product',
      brand: scanState.brand.trim() || undefined,
      ingredients: scanState.ingredients.trim(),
      allergenStatement: scanState.allergenStatement.trim(),
      labelComplete: scanState.labelComplete,
      evidenceSource: scanState.evidenceSource || 'User Scanned / Manual Label',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: scanState.labelComplete ? 'MANUALLY_PROVIDED' : 'UNVERIFIED_COMMUNITY_OCR',
      evidenceLimitations: scanState.labelComplete ? [] : ['Label completeness not yet confirmed by shopper.'],
      quantityText: scanState.quantityText || undefined,
      imageUrl: scanState.imagePreviewUrl || undefined,
      price: scanState.price ?? undefined,
      currency: scanState.priceCurrency || undefined,
      priceProvenance: scanState.price !== null ? 'USER_CONFIRMED_PRICE' : 'PRICE_UNKNOWN',
    }
  }, [scanState, shoppingSession.activeScannedProduct])

  const handleApproveSwapToBasket = (payload: ApprovedSwapPayload): { ok: boolean; rejectionMessages?: string[] } => {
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

  const handleSwapModeChange = (nextMode: ShoppingSessionMode) => {
    setBasketMutationError(null)
    setBasketMutationErrorPair(null)
    setShoppingSession((prev) => switchSessionMode(prev, nextMode))
  }

  const handleUndoLastReplacement = () => {
    const current = shoppingSessionRef.current
    if (current.replacementHistory.length === 0) return
    const targetRecord = current.replacementHistory[0]
    const guard = undoGuardRef.current
    if (!guard) return

    const binding = {
      sessionId: current.sessionId,
      revision: current.revision,
      targetReplacementOpId: targetRecord.opId,
      opId: `undo_${targetRecord.opId}`,
    }

    const acquired = guard.tryAcquire(binding)
    if (!acquired.allowed || !acquired.opId) {
      return
    }

    setUndoLocked(true)
    const res = undoLastReplacementWithValidation(current, {
      opId: acquired.opId,
      expectedSessionId: binding.sessionId,
      expectedReplacementOpId: binding.targetReplacementOpId,
      expectedSessionRevision: binding.revision,
    })

    if (!res.applied) {
      if (res.mode === 'BLOCKED') {
        const enMsg = res.explanation || res.rejectionMessages.join(' ') || 'Cannot undo under your current restrictions and budget.'
        const arMsg = res.explanationAr || res.rejectionMessagesAr.join(' ') || 'لا يمكن التراجع وفق القيود والميزانية الحالية.'
        setBasketMutationErrorPair({ en: enMsg, ar: arMsg })
        setBasketMutationError(arabic ? arMsg : enMsg)
      }
      return
    }

    setBasketMutationErrorPair(null)
    setBasketMutationError(null)
    shoppingSessionRef.current = res.session
    setShoppingSession(res.session)
  }

  const activeBasketErrorMessage = basketMutationErrorPair
    ? (arabic ? basketMutationErrorPair.ar : basketMutationErrorPair.en)
    : basketMutationError

  const clearScenarioEProduct = () => {
    activeScanAbortRef.current?.abort()
    activeScanAbortRef.current = null
    const nextId = createScanRequestId('clear')
    activeScanReqIdRef.current = nextId
    setScanBusy(false)
    setImageQuality(null)
    setScanState(createEmptyScanState(nextId))
    setShoppingSession((prev) => setSessionScannedProduct(prev, null))
  }

  const invalidateActiveApproval = () => {
    setActiveApproval((prev) => {
      if (prev) setLastInvalidatedApprovalId(prev.approvalId)
      return null
    })
    setLifecycleState('unapproved')
  }

  const setChocBudget = (next: number, op?: 'lte' | 'lt') => {
    const nextOp = op ?? chocOperator
    if (next !== chocBudget || nextOp !== chocOperator) invalidateActiveApproval()
    setChocBudgetRaw(next)
    if (op) setChocOperatorRaw(op)
  }

  const toggleChocConstraint = (c: Constraint) => {
    invalidateActiveApproval()
    setChocConstraints((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
  }

  const startDemo = () => {
    setScenario('dubai_chocolate')
    scenariosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const resetAll = () => {
    setScenario('dubai_chocolate')
    setChocBudgetRaw(50)
    setChocOperatorRaw('lte')
    setChocConstraints(['egg', 'peanut'])
    setMissingEvidenceResolved(false)
    invalidateActiveApproval()
    setLastInvalidatedApprovalId(null)
    setApprovalHistory([])
    setApprovalError(null)
    setReplanBudget(50)
    setReplanTargetQty(3)
    setReplanTriggered(true)
    clearScenarioEProduct()
    const fresh = createInitialShoppingSession('LIVE_MODE', 'AED', null, [])
    shoppingSessionRef.current = fresh
    setShoppingSession(fresh)
    setResetKey((k) => k + 1)
  }

  // Scenario A live evaluation through canonical verifier + merger
  const chocEval = useMemo(() => {
    const rows = DUBAI_CHOCOLATE_FIXTURES.map((item) => {
      const safety = evaluateDeterministicSafety(item, chocConstraints, chocBudget, chocCurrency, chocOperator)
      const isChoc = /\b(?:chocolate|cocoa|cacao)\b/i.test(`${item.name} ${item.ingredients}`)
      const relStatus = isChoc ? 'MATCH' : 'NEEDS_REVIEW'
      const finalStatus = combineSafetyAndGoalStatus(safety, relStatus, false, chocBudget)
      return { item, safety, finalStatus }
    })
    const shortlist = rows
      .filter((r) => r.finalStatus === 'candidate')
      .sort((a, b) => (a.safety.price ?? Infinity) - (b.safety.price ?? Infinity) || a.item.id.localeCompare(b.item.id))
      .slice(0, 3)
    const excluded = rows.filter((r) => r.finalStatus === 'excluded')
    const needsReview = rows.filter((r) => r.finalStatus === 'needs_review')
    return { rows, shortlist, excluded, needsReview }
  }, [chocBudget, chocOperator, chocCurrency, chocConstraints])

  // Scenario A immutable snapshot
  const currentApprovalSnapshot = useMemo(
    () => ({
      userId: 'demo-reviewer',
      runId: 'championship-scenario-a',
      goal: `Dubai Chocolate ${chocOperator === 'lt' ? 'under' : 'up to'} ${chocBudget} ${chocCurrency}`,
      productIds: DUBAI_CHOCOLATE_FIXTURES.map((p) => p.id),
      evidenceVersions: [`v${APP_VERSION}`],
      constraints: chocConstraints,
      familyProfileVersion: 'v1',
      budget: chocBudget,
      budgetOperator: chocOperator,
      budgetScope: 'per_item' as const,
      currency: chocCurrency,
      shortlist: chocEval.shortlist.map((s) => s.item.id),
    }),
    [chocConstraints, chocBudget, chocOperator, chocCurrency, chocEval.shortlist]
  )

  const approvalIsActive = useMemo(
    () => isApprovalValidForSnapshot(activeApproval, currentApprovalSnapshot),
    [activeApproval, currentApprovalSnapshot]
  )

  // Scenario C live missing evidence -> resolved evidence
  const missingScenarioProduct: ProductEvidence = useMemo(
    () =>
      missingEvidenceResolved
        ? {
            id: 'MC-1',
            name: arabic
              ? 'رقائق الحمص المتبلة (مع اللوحة الخلفية)'
              : 'Spiced Chickpea Crisp Pack (Back Panel Attached)',
            brand: 'Synthetic Demo',
            ingredients: 'Chickpeas, olive oil, cumin, black salt, black pepper',
            allergenStatement: 'No declared major allergens on synthetic pack.',
            labelComplete: true,
            evidenceSource: 'SYNTHETIC_FIXTURE — Complete Back Panel',
            sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
            verificationStatus: 'SYNTHETIC_FIXTURE',
            evidenceLimitations: ['Synthetic demonstration record.'],
            price: 18,
            currency: 'AED',
          }
        : {
            id: 'MC-1',
            name: arabic
              ? 'رقائق الحمص المتبلة (صورة أمامية فقط)'
              : 'Spiced Chickpea Crisp Pack (Front-Only Photo)',
            brand: 'Synthetic Demo',
            ingredients: '',
            allergenStatement: '',
            labelComplete: false,
            evidenceSource: 'SYNTHETIC_FIXTURE — Missing Ingredients & Price',
            sourceType: 'SYNTHETIC_BENCHMARK_FIXTURE',
            verificationStatus: 'SYNTHETIC_FIXTURE',
            evidenceLimitations: ['Front-of-pack photo only; missing back-panel ingredients, allergens, and price.'],
            price: undefined,
            currency: 'AED',
          },
    [missingEvidenceResolved, arabic]
  )

  const missingEval = useMemo(
    () => evaluateDeterministicSafety(missingScenarioProduct, ['swaminarayan', 'peanut'], 25, 'AED', 'lte'),
    [missingScenarioProduct]
  )

  // Scenario D: Real post-verification autonomous replanning with explicit Top-N ranking & separation
  const replanResult = useMemo(() => {
    const pass1 = REPLAN_SOURCE_1.map((item) => ({
      item,
      eval: evaluateDeterministicSafety(item, ['egg', 'peanut'], replanBudget, 'AED', 'lte'),
    }))
    const pass1Candidates = pass1.filter((x) => x.eval.status === 'candidate')
    const needReplan = pass1Candidates.length < replanTargetQty && replanTriggered
    const pass2 = needReplan
      ? REPLAN_SOURCE_2.map((item) => ({
          item,
          eval: evaluateDeterministicSafety(item, ['egg', 'peanut'], replanBudget, 'AED', 'lte'),
        }))
      : []
    const seen = new Set<string>()
    const combined = [...pass1, ...pass2].filter((entry) => {
      if (seen.has(entry.item.id)) return false
      seen.add(entry.item.id)
      return true
    })
    const rankedEligible = combined
      .filter((x) => x.eval.status === 'candidate')
      .sort(
        (a, b) =>
          (a.eval.price ?? Number.MAX_SAFE_INTEGER) - (b.eval.price ?? Number.MAX_SAFE_INTEGER) ||
          a.item.id.localeCompare(b.item.id)
      )
    const finalRecommended = rankedEligible.slice(0, replanTargetQty)
    const additionalAlternatives = rankedEligible.slice(replanTargetQty)
    const excluded = combined.filter((x) => x.eval.status === 'excluded')
    const needsReview = combined.filter((x) => x.eval.status === 'needs_review')
    return {
      pass1,
      pass1Candidates,
      needReplan,
      pass2,
      combined,
      rankedEligible,
      finalRecommended,
      additionalAlternatives,
      excluded,
      needsReview,
    }
  }, [replanBudget, replanTargetQty, replanTriggered])

  // Scenario E: Real manual / OCR product evaluation (NEVER carries over prior price or shopping currency!)
  const realScanEval = useMemo(() => {
    if (
      !scanState.name.trim() &&
      !scanState.ingredients.trim() &&
      !scanState.allergenStatement.trim() &&
      scanState.price === null
    ) {
      return null
    }
    const budgetNum =
      scanBudget.trim() && Number.isFinite(Number(scanBudget)) && Number(scanBudget) > 0
        ? Number(scanBudget)
        : undefined
    const product: ProductEvidence = {
      id: scanState.requestId,
      name: scanState.name.trim() || 'User-Submitted Product',
      brand: scanState.brand.trim() || undefined,
      ingredients: scanState.ingredients.trim(),
      allergenStatement: scanState.allergenStatement.trim(),
      labelComplete: scanState.labelComplete && scanState.ingredients.trim().length > 0,
      evidenceSource: scanState.evidenceSource || 'User-Supplied Label Evidence (Championship Scenario E)',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: ['Always verify the physical manufacturer label before consuming.'],
      // NEVER default missing price to 0, NEVER stamp shopping currency onto unverified product evidence!
      price: scanState.price !== null ? scanState.price : undefined,
      currency: scanState.priceCurrency ?? undefined,
    }
    return evaluateDeterministicSafety(product, scanConstraints, budgetNum, scanShoppingCurrency, 'lte')
  }, [scanState, scanBudget, scanShoppingCurrency, scanConstraints])

  const handleRealImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    // Cancel any previous in-flight OCR request & advance active requestId IMMEDIATELY
    activeScanAbortRef.current?.abort()
    const controller = new AbortController()
    activeScanAbortRef.current = controller
    const reqId = createScanRequestId('upload')
    activeScanReqIdRef.current = reqId

    // Immediately clear ALL previous product-specific evidence (price, currency, name, ingredients, allergens, preview, errors)
    setScanBusy(true)
    setImageQuality(null)
    setScanState(
      beginNewScanSession(
        reqId,
        null,
        arabic ? 'جاري فحص جودة الصورة وقراءة الملصق...' : 'Checking image quality & uploading label to ScanSafe Vision OCR API...'
      )
    )

    try {
      // Client-side sharpness / glare / exposure assessment (non-blocking advisory check)
      assessPackagingImageFile(file).then((q) => {
        if (activeScanReqIdRef.current === reqId && q) setImageQuality(q)
      }).catch(() => {})

      const reader = new FileReader()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Could not read file'))
        reader.readAsDataURL(file)
      })
      if (activeScanReqIdRef.current !== reqId || controller.signal.aborted) return

      // Stage preview ONLY for this requestId
      setScanState((curr) =>
        curr.requestId === reqId ? { ...curr, imagePreviewUrl: dataUrl } : curr
      )

      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ image: dataUrl, filename: file.name, isSample: false }),
      })
      const json = await res.json().catch(() => ({}))
      if (activeScanReqIdRef.current !== reqId || controller.signal.aborted) return

      if (res.ok && json?.analysis) {
        const a = json.analysis
        const ingText = Array.isArray(a.ingredients)
          ? a.ingredients
              .map((i: { name?: string } | string) => (typeof i === 'string' ? i : i.name || ''))
              .filter(Boolean)
              .join(', ')
          : String(a.ingredients || '')
        const allergenText = Array.isArray(a.allergens_declared)
          ? a.allergens_declared.join(', ')
          : ''

        const verifiedPrice = typeof a.price === 'number' && Number.isFinite(a.price) && a.price >= 0 ? a.price : null
        const verifiedCurrency = typeof a.currency === 'string' && a.currency.trim() ? a.currency.trim().toUpperCase() : null
        const dynamicPriceMsg =
          verifiedPrice !== null && verifiedCurrency
            ? arabic
              ? `تم استخراج النص والسعر (${verifiedCurrency} ${verifiedPrice}). يرجى تأكيد اكتمال الملصق قبل الاعتماد.`
              : `Label extracted via /api/analyze with explicit price ${verifiedCurrency} ${verifiedPrice}. Confirm label completeness before relying on this result.`
            : arabic
            ? 'تم استخراج النص من الملصق. السعر غير متاح (PRICE_MISSING) واكتمال الملصق يتطلب تأكيدك.'
            : 'Label extracted via /api/analyze. No verified price was returned (PRICE_MISSING until entered), and label completeness requires your confirmation.'

        setScanState((curr) =>
          applyScanResult(
            activeScanReqIdRef.current,
            reqId,
            {
              name: a.product_name || 'Scanned Product',
              brand: a.brand || '',
              ingredients: ingText,
              allergenStatement: allergenText,
              barcode: a.barcode || null,
              quantityText: a.serving_size || null,
              // OCR never carries over prior product price; only accept explicit price on this response
              price: verifiedPrice,
              priceCurrency: verifiedCurrency,
              imagePreviewUrl: dataUrl,
              evidenceSource: `Vision OCR (${file.name})`,
              // P0 invariant: never auto-mark label complete solely because OCR succeeded
              userConfirmedComplete: false,
              statusMessage: dynamicPriceMsg,
            },
            curr
          ).state
        )
      } else if (res.status === 401) {
        setScanState((curr) =>
          applyScanFailure(
            activeScanReqIdRef.current,
            reqId,
            arabic
              ? 'يلزم تسجيل الدخول لاستخدام OCR السحابي، أو يمكنك إدخال المكونات يدويًا أدناه بدون حساب.'
              : 'Sign in is required for cloud Vision OCR (/api/analyze). Previous product evidence was cleared; enter ingredients manually below without logging in.',
            curr
          ).state
        )
      } else {
        setScanState((curr) =>
          applyScanFailure(
            activeScanReqIdRef.current,
            reqId,
            String(
              json?.message ||
                json?.error ||
                (arabic ? 'تعذر قراءة الصورة. أدخل النص يدويًا.' : 'Could not extract text automatically. Previous product evidence was cleared; enter ingredients manually below.')
            ),
            curr
          ).state
        )
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || activeScanReqIdRef.current !== reqId) return
      setScanState((curr) =>
        applyScanFailure(
          activeScanReqIdRef.current,
          reqId,
          arabic
            ? 'فشل الاتصال بخدمة التحليل. تم مسح بيانات المنتج السابق؛ استخدم الإدخال اليدوي.'
            : 'OCR service unavailable. Previous product evidence was cleared; enter label text manually below.',
          curr
        ).state
      )
    } finally {
      if (activeScanReqIdRef.current === reqId) {
        setScanBusy(false)
      }
    }
  }

  return (
    <div
      dir={arabic ? 'rtl' : 'ltr'}
      className={`min-h-screen bg-black text-white selection:bg-emerald-500/30 ${presentationMode ? 'text-[15.5px]' : ''}`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-emerald-950/60 bg-black/90 backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {!presentationMode && (
              <Link
                href="/guardian/agent"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/60 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-950/60 transition shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{arabic ? 'وكيل Guardian' : 'Guardian Agent'}</span>
              </Link>
            )}
            <div className="leading-tight min-w-0">
              <div className="font-black tracking-wide text-sm sm:text-base whitespace-nowrap">
                SCAN<span className="text-emerald-400">SAFE</span>{' '}
                <span className="text-xs font-bold text-emerald-400/85">v{APP_VERSION}</span>
              </div>
              <p className="text-[9.5px] sm:text-[10px] tracking-[0.14em] uppercase text-zinc-400 truncate">
                {arabic ? 'بطولة دبي — النسخة النهائية' : 'Dubai Championship — Final Edition'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={() => setPresentationMode((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                presentationMode
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : 'border-emerald-900/60 bg-zinc-950 text-emerald-100 hover:border-emerald-500/60'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {arabic ? (presentationMode ? 'إنهاء العرض' : 'وضع العرض') : presentationMode ? 'Exit Present' : 'Present'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setArabic((a) => !a)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800/60 bg-zinc-950 px-3 py-1.5 text-xs font-bold text-emerald-100 hover:border-emerald-500/60 transition cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-400" />
              {arabic ? 'English' : 'العربية (RTL)'}
            </button>
            <button
              type="button"
              onClick={resetAll}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/60 px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {arabic ? 'إعادة ضبط العرض' : 'Reset Demo'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Hero */}
        <section className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              {arabic
                ? 'بيانات تجريبية اصطناعية معلنة بوضوح · محرك حتمي حقيقي'
                : 'Clearly Labeled Synthetic Data · Real Deterministic Engine'}
            </div>
            <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
              {arabic
                ? `وكيل ScanSafe Guardian ${APP_VERSION} — إثبات بطولة دبي`
                : `ScanSafe Guardian AI ${APP_VERSION} — Dubai Championship Proof`}
            </h1>
            <p className="text-sm text-zinc-400 leading-relaxed">
              {arabic
                ? 'يعمل كل سيناريو مباشرة عبر المحرك الرسمي (evaluateDeterministicSafety + optimizeSmartBasket) بدون أي نتائج ثابتة مسبقًا أو تحويل عملات صامت. لا يتطلب تسجيل دخول.'
                : 'Public judge sandbox executing ScanSafe’s real deterministic verifier and Smart Basket optimizer — zero login required, zero hardcoded shortlists, zero silent currency relabeling.'}
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={startDemo}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-4 py-2 text-xs font-black transition cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {arabic ? 'ابدأ العرض التفاعلي' : 'Start Demo'}
              </button>
              <button
                type="button"
                onClick={() => setScenario('real_scan')}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-zinc-900 hover:border-emerald-500 text-emerald-100 px-4 py-2 text-xs font-bold transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                {arabic ? 'فحص منتج حقيقي' : 'Try Real Product Check'}
              </button>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 shrink-0 items-center text-center">
            <div className="rounded-2xl border border-emerald-900/50 bg-zinc-900 px-3 py-3">
              <p className="text-lg font-black text-emerald-400">v{APP_VERSION}</p>
              <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                {arabic ? 'الإصدار' : 'Release'}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-900/50 bg-zinc-900 px-3 py-3">
              <p className="text-lg font-black text-emerald-300">AED</p>
              <p className="text-[10px] uppercase tracking-wider text-zinc-400">
                {arabic ? 'وحدات صغرى' : 'Minor Units'}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-900/50 bg-white p-2 flex flex-col items-center justify-center" title="Scan to open https://scansafe.co.in/championship">
              <QRCodeSVG value="https://scansafe.co.in/championship" size={56} level="M" />
              <span className="text-[8px] font-black text-black mt-0.5 uppercase tracking-wider">Judge QR</span>
            </div>
          </div>
        </section>

        {/* Scenario Switcher (A–G) */}
        <div ref={scenariosRef} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 scroll-mt-20">
          {[
            {
              key: 'dubai_chocolate' as ScenarioKey,
              title: arabic ? 'أ — شوكولاتة دبي' : 'A — Dubai Choc',
              desc: arabic ? '50 / 65 / 19 + حد 21' : 'AED 50, 65, 19, <21',
              Icon: ShieldCheck,
            },
            {
              key: 'family_basket' as ScenarioKey,
              title: arabic ? 'ب — سلة العائلة' : 'B — Smart Basket',
              desc: arabic ? 'بحث محدود دقيق' : 'Exact AED optimizer',
              Icon: ShoppingBasket,
            },
            {
              key: 'missing_evidence' as ScenarioKey,
              title: arabic ? 'ج — نقص الأدلة' : 'C — Missing Data',
              desc: arabic ? 'رفض التخمين' : 'Fail-closed AI',
              Icon: FileQuestion,
            },
            {
              key: 'replanning' as ScenarioKey,
              title: arabic ? 'د — إعادة التخطيط' : 'D — Replanning',
              desc: arabic ? '3 + بديل إضافي' : 'Top-3 + alternatives',
              Icon: Sparkles,
            },
            {
              key: 'real_scan' as ScenarioKey,
              title: arabic ? 'هـ — منتج حقيقي' : 'E — Real Scan',
              desc: arabic ? 'OCR / إدخال يدوي' : 'Upload / manual check',
              Icon: Camera,
            },
            {
              key: 'smart_swap' as ScenarioKey,
              title: arabic ? 'و — البديل الذكي' : 'F — Smart Swap',
              desc: arabic ? 'مقارنة وحفظ معتمد' : 'Flagship swap flow',
              Icon: Sparkles,
            },
            {
              key: 'dubai_mission' as ScenarioKey,
              title: arabic ? 'ز — مهمة دبي' : 'G — Family Mission',
              desc: arabic ? '3 بسكويت ضمن 100' : '3 biscuits ≤ AED 100',
              Icon: ShoppingBasket,
            },
          ].map(({ key, title, desc, Icon }) => {
            const active = scenario === key
            return (
              <button
                key={key}
                type="button"
                onClick={() => setScenario(key)}
                className={`text-start rounded-2xl border p-4 transition cursor-pointer ${
                  active
                    ? 'border-emerald-500 bg-zinc-900 shadow-[0_0_0_1px_rgba(16,185,129,0.25)]'
                    : 'border-emerald-950/70 bg-zinc-950 hover:border-emerald-800/70'
                }`}
              >
                <div className="flex items-center gap-2 mb-1.5">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-emerald-400' : 'text-zinc-400'}`} />
                  <span className="font-bold text-sm">{title}</span>
                </div>
                <p className="text-xs text-zinc-400">{desc}</p>
              </button>
            )
          })}
        </div>

        {/* Persistent Compact Guardian Mission Summary Bar (Single Source of Truth across E / F / G) */}
        <div className="rounded-2xl border border-emerald-500/30 bg-zinc-950/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-zinc-300">
            <span>
              <strong className="text-emerald-400">{arabic ? 'تجنب:' : 'Avoiding:'}</strong>{' '}
              {shoppingSession.constraints.length > 0
                ? shoppingSession.constraints.map((c) => c.replace('_', ' ')).join(', ')
                : arabic ? 'لا توجد قيود' : 'None'}
            </span>
            <span>
              <strong className="text-emerald-400">{arabic ? 'الميزانية:' : 'Budget:'}</strong>{' '}
              {shoppingSession.maxBudget !== null
                ? `${shoppingSession.currency} ${shoppingSession.maxBudget.toFixed(2)}`
                : arabic ? 'غير محددة' : 'Unset'}
            </span>
            <span>
              <strong className="text-emerald-400">{arabic ? 'المتبقي:' : 'Remaining:'}</strong>{' '}
              {basketTotals.remainingBudget !== null
                ? `${shoppingSession.currency} ${basketTotals.remainingBudget.toFixed(2)}`
                : '—'}
            </span>
            <span>
              <strong className="text-emerald-400">{arabic ? 'الوضع:' : 'Mode:'}</strong> {shoppingSession.mode}
            </span>
            <span className="text-zinc-500">Rev #{shoppingSession.revision}</span>
          </div>
          {basketTotals.totalItems > 0 && (
            <button
              type="button"
              onClick={() => setScenario('dubai_mission')}
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300 cursor-pointer"
            >
              {arabic ? `السلة (${basketTotals.totalItems})` : `Basket (${basketTotals.totalItems})`}
              {basketTotals.flaggedItemCount > 0 ? ` · ${basketTotals.flaggedItemCount} flagged` : ''}
            </button>
          )}
        </div>

        {/* ==================== SCENARIO A ==================== */}
        {scenario === 'dubai_chocolate' && (
          <section className="space-y-6">
            <div className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-extrabold">
                    {arabic ? 'إعدادات تحدي شوكولاتة دبي' : 'Live Budget, Operator & Restriction Controls'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {arabic
                      ? 'قارن بين "أقل من AED 21" (صارم <) و"حتى AED 21" (شامل ≤) لإثبات الدقة بالوحدات الصغرى.'
                      : 'Compare strict "Under AED 21" (<) vs inclusive "Up to AED 21" (≤) and watch the shortlist recompute live.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[19, 50, 65].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setChocBudget(b, 'lte')}
                      className={`rounded-xl px-3.5 py-2 text-xs font-black border transition cursor-pointer ${
                        chocBudget === b && chocOperator === 'lte'
                          ? 'bg-emerald-500 border-emerald-500 text-black'
                          : 'border-emerald-800/70 bg-zinc-900 text-emerald-100 hover:border-emerald-500/60'
                      }`}
                    >
                      {arabic ? `حتى AED ${b}` : `Up to AED ${b}`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setChocBudget(21, 'lt')}
                    className={`rounded-xl px-3 py-2 text-xs font-black border transition cursor-pointer ${
                      chocBudget === 21 && chocOperator === 'lt'
                        ? 'bg-emerald-500 border-emerald-500 text-black'
                        : 'border-emerald-800/70 bg-zinc-900 text-emerald-100 hover:border-emerald-500/60'
                    }`}
                  >
                    {arabic ? 'أقل من AED 21' : 'Under AED 21'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setChocBudget(21, 'lte')}
                    className={`rounded-xl px-3 py-2 text-xs font-black border transition cursor-pointer ${
                      chocBudget === 21 && chocOperator === 'lte'
                        ? 'bg-emerald-500 border-emerald-500 text-black'
                        : 'border-emerald-800/70 bg-zinc-900 text-emerald-100 hover:border-emerald-500/60'
                    }`}
                  >
                    {arabic ? 'حتى AED 21' : 'Up to AED 21'}
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={chocBudget}
                    onChange={(e) => setChocBudget(Math.max(1, Number(e.target.value) || 1))}
                    aria-label={arabic ? 'الميزانية بالدرهم الإماراتي' : 'Budget in AED'}
                    className="w-20 rounded-xl border border-emerald-800/70 bg-black px-3 py-2 text-xs font-bold text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-zinc-400 font-semibold">
                  {arabic ? 'القيود الإلزامية:' : 'Mandatory restrictions:'}
                </span>
                {(['egg', 'peanut', 'milk', 'halal'] as Constraint[]).map((c) => {
                  const on = chocConstraints.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleChocConstraint(c)}
                      className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer ${
                        on
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-emerald-900 text-zinc-400'
                      }`}
                    >
                      {arabic ? RULE_LABELS[c]?.ar || c : RULE_LABELS[c]?.en || c}
                    </button>
                  )
                })}
              </div>

              {/* Outcome KPI strip */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                    {arabic ? 'القائمة المختصرة' : 'Shortlist'}
                  </p>
                  <p className="text-2xl font-black mt-1">
                    {chocEval.shortlist.length === 0
                      ? arabic
                        ? 'لا يوجد'
                        : 'None'
                      : chocEval.shortlist.map((x) => x.item.id).join(', ')}
                  </p>
                </div>
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-red-300 font-bold">
                    {arabic ? 'مستبعد' : 'Excluded'}
                  </p>
                  <p className="text-2xl font-black mt-1">
                    {chocEval.excluded.length === 0
                      ? arabic
                        ? 'لا يوجد'
                        : 'None'
                      : chocEval.excluded.map((x) => x.item.id).join(', ')}
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                  <p className="text-[10px] uppercase tracking-wider text-amber-300 font-bold">
                    {arabic ? 'يحتاج مراجعة' : 'Needs Review'}
                  </p>
                  <p className="text-2xl font-black mt-1">
                    {chocEval.needsReview.length === 0
                      ? arabic
                        ? 'لا يوجد'
                        : 'None'
                      : chocEval.needsReview.map((x) => x.item.id).join(', ')}
                  </p>
                </div>
              </div>
            </div>

            {/* Product-by-product trace */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {chocEval.rows.map(({ item, safety, finalStatus }) => (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    finalStatus === 'candidate'
                      ? 'border-emerald-500/40 bg-zinc-900'
                      : finalStatus === 'excluded'
                      ? 'border-red-500/35 bg-red-950/20'
                      : 'border-amber-500/35 bg-amber-950/20'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        ID {item.id} ·{' '}
                        {item.price !== undefined
                          ? `${item.currency} ${item.price}`
                          : arabic
                          ? 'السعر مفقود'
                          : 'Price Missing'}
                      </p>
                      <h3 className="text-sm font-extrabold mt-0.5">{item.name}</h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase border ${
                        finalStatus === 'candidate'
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                          : finalStatus === 'excluded'
                          ? 'bg-red-500/15 text-red-300 border-red-500/40'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                      }`}
                    >
                      {finalStatus === 'candidate' ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : finalStatus === 'excluded' ? (
                        <ShieldAlert className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {arabic ? STATUS_AR[finalStatus] || finalStatus : finalStatus.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    {arabic ? 'فحص الميزانية:' : 'Budget check:'}{' '}
                    <strong className="text-white">{safety.budgetStatus}</strong> ·{' '}
                    {arabic ? 'فحص الحساسية:' : 'Allergen check:'}{' '}
                    <strong className="text-white">{safety.allergenStatus}</strong>
                  </p>
                  <ul className="space-y-1 text-xs text-emerald-50/85">
                    {safety.reasons.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                    {getLocalizedRetailerLinks(item.name, 'AED')
                      .slice(0, 3)
                      .map((st) => (
                        <a
                          key={st.label}
                          href={st.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${st.colorClass}`}
                          title="Retailer Search Link (live inventory not fetched)"
                        >
                          {st.label} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                  </div>
                </div>
              ))}
            </div>

            {/* User-Approved Demo Action */}
            <div className="rounded-2xl border border-emerald-800/60 bg-zinc-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-zinc-400 space-y-1">
                {approvalIsActive && activeApproval ? (
                  <span className="text-emerald-300 font-bold inline-flex items-center gap-1.5">
                    <ClipboardCheck className="w-4 h-4 shrink-0" />
                    {arabic
                      ? `معتمد ومخزّن محليًا (${activeApproval.approvalId}) للقائمة [${activeApproval.snapshot.shortlist.join(', ')}] ${chocOperator === 'lt' ? 'أقل من' : 'حتى'} AED ${activeApproval.snapshot.budget} (${activeApproval.snapshotHash.slice(0, 12)}).`
                      : `Approved · Locally staged (${activeApproval.approvalId}) for [${activeApproval.snapshot.shortlist.join(', ')}] ${chocOperator === 'lt' ? 'under' : 'up to'} AED ${activeApproval.snapshot.budget} (snapshot ${activeApproval.snapshotHash.slice(0, 12)}).`}
                  </span>
                ) : lastInvalidatedApprovalId ? (
                  <span className="text-amber-300 font-bold inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    {arabic
                      ? `تم إلغاء الموافقة السابقة ${lastInvalidatedApprovalId} بسبب تغيير الميزانية أو القيود. يلزم اعتماد جديد.`
                      : `Previous approval ${lastInvalidatedApprovalId} invalidated and cleared when inputs changed. Returning to AED 50 never revives old approval — fresh approval required.`}
                  </span>
                ) : approvalError ? (
                  <span className="text-red-300 font-bold inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    {approvalError}
                  </span>
                ) : (
                  <span>
                    {arabic
                      ? `الحالة: ${lifecycleState === 'unapproved' ? 'غير معتمد' : lifecycleState}. ترتبط الموافقة بلقطة غير قابلة للتعديل تنتهي صلاحيتها تلقائيًا.`
                      : `Status: ${lifecycleState.replace(/_/g, ' ')}. Approval binds to an immutable snapshot of budget, operator, currency, restrictions, and shortlist.`}
                  </span>
                )}
                {approvalHistory.length > 0 && (
                  <p className="text-[11px] text-zinc-400/80">
                    {arabic
                      ? `سجل الموافقات غير القابل للتعديل: ${approvalHistory.length} (الأحدث: ${approvalHistory[0].approvalId}).`
                      : `Immutable approval history: ${approvalHistory.length} record(s) (latest: ${approvalHistory[0].approvalId}).`}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={chocEval.shortlist.length === 0}
                onClick={() => {
                  const check = canApproveShortlist(currentApprovalSnapshot.shortlist)
                  if (!check.ok) {
                    setApprovalError(check.reason || 'Cannot approve empty shortlist.')
                    return
                  }
                  setApprovalError(null)
                  setLastInvalidatedApprovalId(null)
                  const rec = createApprovalRecord(currentApprovalSnapshot)
                  setActiveApproval(rec)
                  setLifecycleState('locally_staged')
                  setApprovalHistory((prev) => [rec, ...prev])
                }}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-black px-4 py-2 text-xs font-black transition cursor-pointer shrink-0"
              >
                {arabic
                  ? chocEval.shortlist.length === 0
                    ? 'لا توجد عناصر مؤهلة للاعتماد'
                    : 'اعتماد وحفظ محليًا'
                  : chocEval.shortlist.length === 0
                  ? 'No Eligible Items to Approve'
                  : 'Approve & Stage Shortlist'}
              </button>
            </div>
          </section>
        )}

        {/* ==================== SCENARIO B (REUSES SHARED SmartBasketPanel!) ==================== */}
        {scenario === 'family_basket' && (
          <SmartBasketPanel key={`basket-${resetKey}`} arabic={arabic} currency="AED" initialBudget={150} />
        )}

        {/* ==================== SCENARIO C ==================== */}
        {scenario === 'missing_evidence' && (
          <section className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold">
                  {arabic ? 'تحدي نقص الأدلة — الذكاء الاصطناعي المسؤول' : 'Missing Evidence Challenge — Fail-Closed Responsible AI'}
                </h2>
                <p className="text-xs text-zinc-400">
                  {arabic
                    ? 'فحص قيود سوامينارايان + الفول السوداني بميزانية حتى AED 25.'
                    : 'Checking Swaminarayan + Peanut restrictions with a budget up to AED 25.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMissingEvidenceResolved((v) => !v)}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-4 py-2 text-xs font-black cursor-pointer"
              >
                {arabic
                  ? missingEvidenceResolved
                    ? 'العودة إلى الصورة الأمامية فقط'
                    : 'توفير اللوحة الخلفية الكاملة والسعر'
                  : missingEvidenceResolved
                  ? 'Revert to Front-Only Photo'
                  : 'Supply Complete Back Panel & Price'}
              </button>
            </div>

            <div
              className={`rounded-2xl border p-5 space-y-3 ${
                missingEval.status === 'candidate'
                  ? 'border-emerald-500/40 bg-zinc-900'
                  : 'border-amber-500/40 bg-amber-950/20'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-base font-black">{missingScenarioProduct.name}</p>
                  <p className="text-xs text-zinc-400">{missingScenarioProduct.evidenceSource}</p>
                </div>
                <span
                  className={`rounded-full px-3 py-1 text-xs font-black uppercase border ${
                    missingEval.status === 'candidate'
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                      : 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  }`}
                >
                  {arabic ? STATUS_AR[missingEval.status] || missingEval.status : missingEval.status.replace('_', ' ')}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {arabic ? 'فحص الحساسية:' : 'Allergen status:'}{' '}
                <strong className="text-white">{missingEval.allergenStatus}</strong> ·{' '}
                {arabic ? 'فحص الميزانية:' : 'Budget status:'}{' '}
                <strong className="text-white">{missingEval.budgetStatus}</strong> ·{' '}
                {arabic ? 'درجة عدم اليقين:' : 'Uncertainty:'}{' '}
                <strong className="text-white">{Math.round(missingEval.uncertaintyScore * 100)}%</strong>
              </p>
              <ul className="space-y-1 text-xs text-emerald-50/90">
                {missingEval.reasons.map((r, i) => (
                  <li key={i}>• {r}</li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* ==================== SCENARIO D: EXPLICIT TOP-N SEPARATION ==================== */}
        {scenario === 'replanning' && (
          <section className="space-y-6">
            <div className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">
                    {arabic ? 'إعادة التخطيط الذاتي وفصل أفضل 3 توصيات' : 'Scenario D — Post-Verification Autonomous Replanning'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {arabic ? (
                      <>الهدف: العثور على <strong>{replanTargetQty}</strong> شوكولاتة بدون بيض أو فول سوداني حتى <strong>AED {replanBudget}</strong>. أعاد المصدر 1 عدد 4 منتجات، واجتاز <strong>{replanResult.pass1Candidates.length}</strong> فقط التحقق.</>
                    ) : (
                      <>Goal: Find <strong>{replanTargetQty}</strong> eggless, peanut-free chocolates up to <strong>AED {replanBudget}</strong>. Source 1 returns 4 items, but only <strong>{replanResult.pass1Candidates.length}</strong> pass deterministic verification.</>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {[35, 50, 80].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setReplanBudget(b)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-black border cursor-pointer ${
                        replanBudget === b
                          ? 'bg-emerald-500 border-emerald-500 text-black'
                          : 'border-emerald-800/60 text-emerald-100'
                      }`}
                    >
                      {arabic ? `حتى AED ${b}` : `Up to AED ${b}`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setReplanTriggered((v) => !v)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer ${
                      replanTriggered
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-emerald-900 text-zinc-400'
                    }`}
                  >
                    {arabic
                      ? replanTriggered
                        ? 'إعادة التخطيط التلقائي: مفعل'
                        : 'إعادة التخطيط التلقائي: متوقف'
                      : replanTriggered
                      ? 'Auto-Replan ON'
                      : 'Auto-Replan OFF'}
                  </button>
                </div>
              </div>

              {/* Accurate Candidate Summary Strip */}
              <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs sm:text-sm font-bold text-emerald-200">
                {arabic
                  ? `${replanResult.rankedEligible.length} مرشح(ين) مؤهلين · ${replanResult.finalRecommended.length} موصى بها · ${replanResult.additionalAlternatives.length} بديل(بدائل) إضافية`
                  : `${replanResult.rankedEligible.length} eligible candidates found · ${replanResult.finalRecommended.length} recommended · ${replanResult.additionalAlternatives.length} additional alternative${replanResult.additionalAlternatives.length === 1 ? '' : 's'}`}
              </div>

              {/* Truthful Execution Activity Timeline */}
              <div className="rounded-2xl border border-emerald-900/50 bg-black p-4 space-y-2 text-xs">
                <p className="font-bold text-emerald-300 uppercase tracking-wider text-[10px]">
                  {arabic ? 'الجدول الزمني الفعلي للتنفيذ' : 'Actual Execution Timeline'}
                </p>
                <p>
                  • <strong>{arabic ? 'المرحلة 1 (الكتالوج الأساسي):' : 'Pass 1 (Primary Authorized Catalog):'}</strong>{' '}
                  {arabic
                    ? `تم فحص ${replanResult.pass1.length} منتجات → ${replanResult.pass1Candidates.length} مؤهل (المطلوب ${replanTargetQty}).`
                    : `Evaluated ${replanResult.pass1.length} items → ${replanResult.pass1Candidates.length} eligible (target ${replanTargetQty}).`}
                </p>
                {replanResult.needReplan ? (
                  <>
                    <p>
                      • <strong className="text-amber-300">{arabic ? 'اكتشاف نقص:' : 'Shortfall Detected:'}</strong>{' '}
                      {arabic
                        ? `تم تفعيل إعادة التخطيط للمصدر الثاني دون تخفيف قيود الحساسية أو رفع الميزانية.`
                        : `Triggered bounded replanning to Secondary Authorized Catalog without relaxing egg/peanut rules or budget.`}
                    </p>
                    <p>
                      • <strong>{arabic ? 'المرحلة 2 (الكتالوج الثانوي):' : 'Pass 2 (Secondary Authorized Catalog):'}</strong>{' '}
                      {arabic
                        ? `تم فحص ${replanResult.pass2.length} منتجات إضافية → ${replanResult.rankedEligible.length} مؤهل إجمالاً (${replanResult.finalRecommended.length} موصى بها، ${replanResult.additionalAlternatives.length} بديل إضافي).`
                        : `Evaluated ${replanResult.pass2.length} additional items → ${replanResult.rankedEligible.length} eligible candidates found (${replanResult.finalRecommended.length} recommended, ${replanResult.additionalAlternatives.length} additional alternative${replanResult.additionalAlternatives.length === 1 ? '' : 's'}).`}
                    </p>
                  </>
                ) : (
                  <p>
                    •{' '}
                    {replanResult.pass1Candidates.length >= replanTargetQty
                      ? arabic
                        ? 'إعادة التخطيط غير مطلوبة (تم استيفاء الهدف في المرحلة 1).'
                        : 'Replanning not needed (target met in Pass 1).'
                      : arabic
                      ? 'تم تعطيل إعادة التخطيط بواسطة المستخدم.'
                      : 'Replanning disabled by user toggle.'}
                  </p>
                )}
                {replanResult.finalRecommended.length < replanTargetQty && (
                  <p className="text-amber-300">
                    •{' '}
                    {arabic
                      ? `لم يصل سوى ${replanResult.finalRecommended.length} منتجات مؤهلة؛ لم يتم تخفيف أي قيد.`
                      : `Shortfall honest disclosure: only ${replanResult.finalRecommended.length} of ${replanTargetQty} requested items qualified under current rules and budget.`}
                  </p>
                )}
              </div>

              {/* 1. Final Recommended Shortlist (Top N) */}
              <div className="space-y-2.5">
                <h3 className="text-sm font-extrabold text-emerald-300">
                  {arabic
                    ? `التوصيات النهائية المختارة (${replanResult.finalRecommended.length})`
                    : `Final Recommended Shortlist (${replanResult.finalRecommended.length})`}
                </h3>
                {replanResult.finalRecommended.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {arabic ? 'لا توجد توصيات مؤهلة ضمن الميزانية الحالية.' : 'No eligible candidates qualified under this budget.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {replanResult.finalRecommended.map(({ item, eval: ev }, rankIdx) => (
                      <div key={item.id} className="rounded-2xl border border-emerald-500/50 bg-zinc-900 p-4 space-y-1.5">
                        <div className="flex justify-between gap-2 text-[10px] font-black uppercase text-emerald-300">
                          <span>#{rankIdx + 1} · {item.id} · AED {item.price}</span>
                          <span>{arabic ? 'موصى به' : 'RECOMMENDED'}</span>
                        </div>
                        <p className="text-sm font-bold">{item.name}</p>
                        <p className="text-[11px] text-zinc-400">
                          {arabic ? `الترتيب حسب أقل سعر ضمن المؤهلين: ${ev.reasons[0]}` : `Ranked by lowest verified price: ${ev.reasons[0]}`}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Additional Eligible Alternatives */}
              {replanResult.additionalAlternatives.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <h3 className="text-sm font-extrabold text-emerald-200">
                    {arabic
                      ? `بدائل مؤهلة إضافية (${replanResult.additionalAlternatives.length})`
                      : `Additional Eligible Alternatives (${replanResult.additionalAlternatives.length})`}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {replanResult.additionalAlternatives.map(({ item, eval: ev }) => (
                      <div key={item.id} className="rounded-2xl border border-emerald-800/70 bg-zinc-950 p-4 space-y-1.5">
                        <div className="flex justify-between gap-2 text-[10px] font-bold uppercase text-emerald-300">
                          <span>{item.id} · AED {item.price}</span>
                          <span>{arabic ? 'بديل إضافي' : 'ALTERNATIVE'}</span>
                        </div>
                        <p className="text-sm font-bold">{item.name}</p>
                        <p className="text-[11px] text-zinc-400">{ev.reasons[0]}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. Excluded Products */}
              {replanResult.excluded.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <h3 className="text-sm font-extrabold text-red-300">
                    {arabic
                      ? `منتجات مستبعدة (${replanResult.excluded.length})`
                      : `Excluded Products (${replanResult.excluded.length})`}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {replanResult.excluded.map(({ item, eval: ev }) => (
                      <div key={item.id} className="rounded-2xl border border-red-500/35 bg-red-950/20 p-4 space-y-1.5">
                        <div className="flex justify-between gap-2 text-[10px] font-bold uppercase text-red-300">
                          <span>{item.id} · AED {item.price}</span>
                          <span>{arabic ? 'مستبعد' : 'EXCLUDED'}</span>
                        </div>
                        <p className="text-sm font-bold">{item.name}</p>
                        <p className="text-[11px] text-red-200/80">{ev.reasons[0]}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 4. Needs More Evidence */}
              {replanResult.needsReview.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <h3 className="text-sm font-extrabold text-amber-300">
                    {arabic
                      ? `يحتاج أدلة إضافية (${replanResult.needsReview.length})`
                      : `Needs More Evidence (${replanResult.needsReview.length})`}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {replanResult.needsReview.map(({ item, eval: ev }) => (
                      <div key={item.id} className="rounded-2xl border border-amber-500/35 bg-amber-950/20 p-4 space-y-1.5">
                        <div className="flex justify-between gap-2 text-[10px] font-bold uppercase text-amber-300">
                          <span>{item.id} · AED {item.price}</span>
                          <span>{arabic ? 'مراجعة' : 'NEEDS REVIEW'}</span>
                        </div>
                        <p className="text-sm font-bold">{item.name}</p>
                        <p className="text-[11px] text-amber-200/80">{ev.reasons[0]}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== SCENARIO E: REAL PRODUCT SCAN ==================== */}
        {scenario === 'real_scan' && (
          <section className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-extrabold">
                  {arabic ? 'فحص منتج حقيقي — OCR أو إدخال يدوي' : 'Scenario E — Real Product Label Verification'}
                </h2>
                <p className="text-xs text-zinc-400">
                  {arabic
                    ? 'ارفع صورة ملصق حقيقي (يتطلب تسجيل الدخول لـ OCR السحابي) أو الصق المكونات للتحقق الحتمي الفوري.'
                    : 'Upload a real package photo (calls /api/analyze when signed in) or paste label ingredients verbatim for instant deterministic verification — zero fabricated results.'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={clearScenarioEProduct}
                  className="rounded-xl border border-emerald-800/70 bg-zinc-900 hover:border-emerald-500/60 text-emerald-100 px-3 py-2 text-xs font-bold cursor-pointer"
                >
                  {arabic ? 'مسح المنتج' : 'Clear Product'}
                </button>
                <button
                  type="button"
                  disabled={scanBusy}
                  onClick={() => fileRef.current?.click()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black px-4 py-2 text-xs font-black cursor-pointer shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  {arabic ? 'رفع صورة ملصق' : 'Upload Label Photo'}
                </button>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleRealImageUpload} />
              </div>
            </div>

            {imageQuality && (
              <div
                className={`rounded-xl border p-3 text-xs space-y-1 ${
                  imageQuality.status === 'retake'
                    ? 'border-red-500/40 bg-red-950/25 text-red-200'
                    : imageQuality.status === 'warn'
                    ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                    : 'border-emerald-500/40 bg-emerald-950/20 text-emerald-200'
                }`}
              >
                <p className="font-bold">
                  Image Quality: {imageQuality.status.toUpperCase()} ({imageQuality.metrics.width}×{imageQuality.metrics.height}px · sharpness {imageQuality.metrics.sharpnessScore.toFixed(0)} · glare {Math.round(imageQuality.metrics.glareRatio * 100)}%)
                </p>
                <p>{imageQuality.guidance}</p>
                {imageQuality.issues.map((iss, idx) => (
                  <p key={idx} className="text-[11px] opacity-90">• {iss}</p>
                ))}
              </div>
            )}

            {(scanState.statusMessage || scanState.errorMessage) && (
              <div
                className={`rounded-xl border p-3 text-xs ${
                  scanState.errorMessage
                    ? 'border-amber-500/40 bg-amber-950/25 text-amber-200'
                    : 'border-emerald-800/70 bg-zinc-900 text-emerald-100'
                }`}
              >
                {scanState.errorMessage || scanState.statusMessage}
              </div>
            )}

            {/* User-level shopping budget & currency (preserved across product scans) */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-900/50 bg-black p-3 text-xs">
              <span className="font-bold text-zinc-400">
                {arabic ? 'ميزانية التسوق:' : 'Shopping budget:'}
              </span>
              <input
                type="number"
                min={1}
                value={scanBudget}
                onChange={(e) => setScanBudget(e.target.value)}
                aria-label={arabic ? 'ميزانية التسوق' : 'Shopping budget'}
                className="w-20 rounded-lg border border-emerald-900/60 bg-zinc-950 px-2.5 py-1 text-xs font-bold text-white"
              />
              <select
                value={scanShoppingCurrency}
                onChange={(e) => setScanShoppingCurrency(e.target.value as Currency)}
                aria-label={arabic ? 'عملة الميزانية' : 'Shopping budget currency'}
                className="rounded-lg border border-emerald-900/60 bg-zinc-950 px-2.5 py-1 text-xs font-bold text-white"
              >
                <option value="AED">AED</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
              </select>
              <span className="text-[11px] text-zinc-400">
                {arabic
                  ? 'رفع صورة جديدة يمسح سعر المنتج السابق فورًا لمنع تداخل الأسعار.'
                  : 'Uploading a new product immediately clears previous price, currency, brand, ingredients & preview.'}
              </span>
            </div>

            {scanState.imagePreviewUrl && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={scanState.imagePreviewUrl}
                  alt="Uploaded label preview"
                  className="h-14 w-14 rounded-lg object-cover border border-emerald-800/70"
                />
                <span className="text-[11px] text-zinc-400">
                  {arabic ? 'معاينة الصورة الحالية' : `Active scan ID: ${scanState.requestId}`}
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                value={scanState.name}
                onChange={(e) => setScanState((curr) => ({ ...curr, name: e.target.value, verificationStatus: 'manual' }))}
                placeholder={arabic ? 'اسم المنتج' : 'Product name'}
                className="sm:col-span-2 rounded-xl border border-emerald-900/60 bg-black px-3 py-2 text-xs text-white"
              />
              <input
                type="number"
                value={scanState.price ?? ''}
                onChange={(e) => {
                  const val = e.target.value.trim()
                  const num = val === '' ? null : Number(val)
                  setScanState((curr) => ({
                    ...curr,
                    price: num !== null && Number.isFinite(num) && num >= 0 ? num : null,
                    verificationStatus: 'manual',
                  }))
                }}
                placeholder={arabic ? 'سعر المنتج (إن وجد)' : 'Product price (optional)'}
                className="rounded-xl border border-emerald-900/60 bg-black px-3 py-2 text-xs text-white"
              />
              <select
                value={scanState.priceCurrency ?? ''}
                onChange={(e) =>
                  setScanState((curr) => ({
                    ...curr,
                    priceCurrency: (e.target.value || null) as Currency | null,
                    verificationStatus: 'manual',
                  }))
                }
                aria-label={arabic ? 'عملة سعر المنتج' : 'Product price currency'}
                className="rounded-xl border border-emerald-900/60 bg-black px-3 py-2 text-xs text-white"
              >
                <option value="">{arabic ? 'العملة غير مؤكدة' : 'Currency unverified'}</option>
                <option value="AED">AED</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
              </select>
            </div>

            <textarea
              rows={3}
              value={scanState.ingredients}
              onChange={(e) => setScanState((curr) => ({ ...curr, ingredients: e.target.value, verificationStatus: 'manual' }))}
              placeholder={arabic ? 'الصق قائمة المكونات كما هي مطبوعة على العبوة...' : 'Paste ingredients verbatim from the package label...'}
              className="w-full rounded-xl border border-emerald-900/60 bg-black px-3 py-2 text-xs text-white"
            />
            <textarea
              rows={2}
              value={scanState.allergenStatement}
              onChange={(e) => setScanState((curr) => ({ ...curr, allergenStatement: e.target.value, verificationStatus: 'manual' }))}
              placeholder={arabic ? 'بيان الحساسية (مثل: قد يحتوي على فول سوداني)' : 'Allergen / advisory statement (e.g. Contains milk. May contain peanuts.)'}
              className="w-full rounded-xl border border-emerald-900/60 bg-black px-3 py-2 text-xs text-white"
            />

            <div className="flex flex-wrap items-center gap-2 text-xs">
                {['egg', 'peanut', 'milk', 'gluten', 'soy', 'tree_nut', 'halal', 'swaminarayan', 'jain'].map((rawC) => {
                  const c = rawC as Constraint
                  const on = scanConstraints.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() =>
                        setScanConstraints((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
                      }
                      className={`rounded-full px-3 py-1 text-xs font-bold border cursor-pointer ${
                        on ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-emerald-900 text-zinc-400'
                      }`}
                    >
                      {arabic ? RULE_LABELS[c]?.ar || c : RULE_LABELS[c]?.en || c.replace('_', ' ')}
                    </button>
                  )
                })}
              <label className="inline-flex items-center gap-1.5 text-zinc-400 ms-auto cursor-pointer">
                <input
                  type="checkbox"
                  checked={scanState.labelComplete}
                  onChange={(e) => setScanState((curr) => ({ ...curr, labelComplete: e.target.checked }))}
                />
                {arabic ? 'أؤكد أن الملصق كامل وواضح' : 'I confirm label is complete & readable'}
              </label>
            </div>

            {realScanEval && (
              <div
                className={`rounded-2xl border p-4 space-y-2 ${
                  realScanEval.status === 'candidate'
                    ? 'border-emerald-500/40 bg-zinc-900'
                    : realScanEval.status === 'excluded'
                    ? 'border-red-500/35 bg-red-950/20'
                    : 'border-amber-500/35 bg-amber-950/20'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-sm">{realScanEval.name}</p>
                  <span className="text-xs font-black uppercase">
                    {arabic ? STATUS_AR[realScanEval.status] || realScanEval.status : realScanEval.status.replace('_', ' ')}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">
                  {arabic ? 'الميزانية:' : 'Budget:'} <strong className="text-white">{realScanEval.budgetStatus}</strong> ·{' '}
                  {arabic ? 'الحساسية:' : 'Allergen:'} <strong className="text-white">{realScanEval.allergenStatus}</strong>
                </p>
                <ul className="text-xs space-y-1 text-emerald-50/90">
                  {realScanEval.reasons.map((r, i) => (
                    <li key={i}>• {r}</li>
                  ))}
                </ul>
                {scannedOriginalForSwap && (
                  <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShoppingSession((prev) => ({
                          ...switchSessionMode(prev, 'LIVE_MODE'),
                          activeScannedProduct: scannedOriginalForSwap,
                        }))
                        setScenario('smart_swap')
                      }}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-3.5 py-2 text-xs font-black cursor-pointer"
                    >
                      {arabic ? 'ابحث عن بدائل ذكية لهذا المنتج ←' : 'Find Live Smart Swaps for This Product →'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* ==================== SCENARIO F: GUARDIAN SMART SWAP 2.0 (SINGLE CANONICAL SESSION) ==================== */}
        {scenario === 'smart_swap' && (
          <SmartSwapPanel
            key={`swap-${resetKey}`}
            arabic={arabic}
            controlledMode={shoppingSession.mode}
            controlledCurrency={shoppingSession.currency}
            controlledMaxBudget={shoppingSession.maxBudget}
            controlledItemBudgetCap={shoppingSession.itemBudgetCap}
            controlledConstraints={shoppingSession.constraints}
            sessionId={shoppingSession.sessionId}
            sessionRevision={shoppingSession.revision}
            existingBasketOtherMinor={existingBasketOtherMinor}
            onConstraintsChange={(next) => setScanConstraints(next)}
            onBudgetChange={(next) => setShoppingSession((prev) => updateSessionBudget(prev, { maxBudget: next }))}
            onCurrencyChange={(next) => setScanShoppingCurrency(next)}
            onAgentEvents={(evts) => setShoppingSession((prev) => appendSessionEvents(prev, evts))}
            scannedOriginalProduct={scannedOriginalForSwap}
            onApproveSwapToBasket={handleApproveSwapToBasket}
            onModeChange={handleSwapModeChange}
            onRequestScanOriginal={() => setScenario('real_scan')}
            onOpenBasket={() => setScenario('dubai_mission')}
            onUndoLastReplacement={handleUndoLastReplacement}
            undoDisabled={undoLocked}
            undoError={activeBasketErrorMessage}
            canUndo={shoppingSession.replacementHistory.length > 0}
          />
        )}

        {/* ==================== SCENARIO G: LIVE CONNECTED BASKET + DUBAI MISSION ==================== */}
        {scenario === 'dubai_mission' && (() => {
          const missionSwap = runGuardianSmartSwap({
            runId: 'dubai-mission-231',
            mode: 'GUIDED_DEMO',
            originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
            pass1Candidates: SYNTHETIC_SWAP_PASS1,
            pass2Candidates: SYNTHETIC_SWAP_PASS2,
            constraints: ['egg', 'peanut'],
            currency: 'AED',
            maxBudget: 100,
            budgetOperator: 'lte',
            targetCount: 3,
            enableReplanning: true,
          })
          const missionBasket = optimizeSmartBasket({
            products: missionSwap.recommended.map((r) => r.product),
            members: [
              { id: 'p1', name: 'Parent 1', constraints: ['egg'] },
              { id: 'p2', name: 'Parent 2', constraints: ['peanut'] },
            ],
            totalBudget: 100,
            currency: 'AED',
            targetItemCount: 3,
            preferLowSugar: false,
          })
          return (
            <div className="space-y-6">
              {/* Connected Persistent Shopping Session Basket */}
              <section className="rounded-3xl border border-emerald-500/40 bg-zinc-950 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span data-testid="basket-revision" className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-950/30 px-3 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                      {shoppingSession.mode} · Revision #{shoppingSession.revision}
                    </span>
                    <h2 className="text-lg font-black text-white mt-1">
                      {arabic ? 'سلة التسوق المتصلة (محفوظة تلقائيًا)' : 'Connected Shopping Basket (Persisted Across Refresh)'}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {shoppingSession.replacementHistory.length > 0 && (
                      <button
                        type="button"
                        data-testid="undo-last-swap-btn"
                        disabled={undoLocked}
                        aria-busy={undoLocked}
                        onKeyDown={(e) => {
                          if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
                            e.preventDefault()
                            e.stopPropagation()
                          }
                        }}
                        onClick={handleUndoLastReplacement}
                        className="rounded-xl border border-zinc-700 hover:border-amber-500/50 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                      >
                        {arabic ? 'تراجع عن آخر استبدال' : 'Undo Last Swap'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setScenario('smart_swap')}
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-1.5 font-black cursor-pointer"
                    >
                      {arabic ? 'العودة إلى البدائل الذكية' : 'Back to Smart Swap'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'العناصر' : 'Items'}</p>
                    <p className="text-xl font-black text-white mt-0.5">{basketTotals.totalItems}</p>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'الإجمالي المؤكد' : 'Verified Total'}</p>
                    <p className="text-xl font-black text-emerald-400 mt-0.5">{shoppingSession.currency} {basketTotals.verifiedTotal.toFixed(2)}</p>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'توفير السلة الحالي' : 'Current Verified Savings'}</p>
                    <p className="text-xl font-black text-emerald-300 mt-0.5">{shoppingSession.currency} {basketTotals.verifiedSavings.toFixed(2)}</p>
                    {basketTotals.historicalSavingsTotal > 0 && basketTotals.historicalSavingsTotal !== basketTotals.verifiedSavings && (
                      <p className="text-[9.5px] text-zinc-500 mt-0.5">
                        Audit history: {shoppingSession.currency} {basketTotals.historicalSavingsTotal.toFixed(2)} (inactive)
                      </p>
                    )}
                  </div>
                  <div className={`rounded-2xl border p-3.5 ${basketTotals.overBudgetBy !== null ? 'border-red-500/50 bg-red-950/20' : 'border-zinc-800 bg-black'}`}>
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'المتبقي' : 'Remaining'}</p>
                    <p className={`text-xl font-black mt-0.5 ${basketTotals.overBudgetBy !== null ? 'text-red-300' : 'text-white'}`}>
                      {basketTotals.remainingBudget !== null
                        ? `${shoppingSession.currency} ${basketTotals.remainingBudget.toFixed(2)}`
                        : 'Unset'}
                    </p>
                  </div>
                </div>

                {basketTotals.overBudgetBy !== null && (
                  <div className="rounded-xl border border-red-500/40 bg-red-950/25 px-3.5 py-2 text-xs font-bold text-red-200">
                    Budget exceeded by {shoppingSession.currency} {basketTotals.overBudgetBy.toFixed(2)} — remove an item, reduce quantity, or raise your budget. Existing items are never silently deleted.
                  </div>
                )}

                {activeBasketErrorMessage && (
                  <div role="alert" data-testid="basket-mutation-error" className="rounded-xl border border-amber-500/45 bg-amber-950/25 px-3.5 py-2 text-xs font-bold text-amber-200">
                    {activeBasketErrorMessage}
                  </div>
                )}

                {shoppingSession.basket.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {arabic
                      ? 'سلتك المتصلة فارغة الآن. اعتمد بديلاً من السيناريو F (Smart Swap) لتحديث هذه السلة فورًا.'
                      : 'Your connected basket is empty. Approve a replacement in Scenario F (Smart Swap) to populate & persist this basket automatically.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {shoppingSession.basket.map((item) => {
                      const incCheck = validateBasketQuantityMutation(shoppingSession, item.productId, item.quantity + 1)
                      return (
                        <div
                          key={item.productId}
                          className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                            item.flaggedForReviewReasons?.length
                              ? 'border-amber-500/50 bg-amber-950/20'
                              : 'border-emerald-500/30 bg-black'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-white">{item.name}</p>
                            <p className="text-[11px] text-zinc-400">
                              {item.unitPrice != null && item.currency ? `${item.currency} ${item.unitPrice.toFixed(2)} each` : 'PRICE_MISSING'} · {item.priceStatus}
                              {item.replacedFromName ? ` · Replaced "${item.replacedFromName}"` : ''}
                            </p>
                            {item.flaggedForReviewReasons?.map((fr, idx) => (
                              <p key={idx} className="text-[11px] font-bold text-amber-300 mt-0.5">
                                ⚠ {fr}
                              </p>
                            ))}
                            {!incCheck.ok && incCheck.message && (
                              <p className="text-[10.5px] font-semibold text-amber-300/90 mt-0.5">
                                {incCheck.message}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${item.name}`}
                              onClick={() => {
                                setBasketMutationError(null)
                                const res = updateBasketQuantityWithValidation(shoppingSessionRef.current, item.productId, -1)
                                shoppingSessionRef.current = res.session
                                setShoppingSession(res.session)
                              }}
                              className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 cursor-pointer"
                            >
                              −
                            </button>
                            <span className="font-black text-white w-5 text-center">{item.quantity}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${item.name}`}
                              disabled={!incCheck.ok}
                              title={incCheck.ok ? 'Add 1 unit' : incCheck.message}
                              onClick={() => {
                                const res = updateBasketQuantityWithValidation(shoppingSessionRef.current, item.productId, 1)
                                if (!res.applied) {
                                  setBasketMutationError(res.message || 'Adding another unit violates your budget.')
                                  return
                                }
                                setBasketMutationError(null)
                                shoppingSessionRef.current = res.session
                                setShoppingSession(res.session)
                              }}
                              className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setBasketMutationError(null)
                                const next = removeBasketItem(shoppingSessionRef.current, item.productId)
                                shoppingSessionRef.current = next
                                setShoppingSession(next)
                              }}
                              className="rounded border border-red-500/30 text-red-300 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      )
                    })}
                    {shoppingSession.basket.length > 0 && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setBasketMutationError(null)
                            const next = clearBasket(shoppingSessionRef.current)
                            shoppingSessionRef.current = next
                            setShoppingSession(next)
                          }}
                          className="text-[11px] font-semibold text-zinc-400 hover:text-red-300 cursor-pointer underline"
                        >
                          Clear Basket
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {shoppingSession.replacementHistory.length > 0 && (
                  <div className="pt-2 border-t border-zinc-800 space-y-1 text-[11px] text-zinc-400">
                    <p data-testid="basket-history-count" className="text-[10px] font-bold uppercase text-emerald-400">Replacement History ({shoppingSession.replacementHistory.length})</p>
                    {shoppingSession.replacementHistory.slice(0, 5).map((r) => (
                      <p key={r.opId}>
                        • Replaced <strong>{r.originalName}</strong> → <strong className="text-emerald-300">{r.replacementName}</strong>
                        {r.savingsAmount !== null && r.currency ? ` (saved ${r.currency} ${r.savingsAmount.toFixed(2)})` : ''} · {r.approvalId}
                      </p>
                    ))}
                  </div>
                )}
              </section>

              {/* Clearly Labeled Guided Dubai Family Mission Reference Demo */}
              <section className="rounded-3xl border border-emerald-900/50 bg-zinc-950 p-6 space-y-5">
                <div className="space-y-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-950/20 px-3 py-0.5 text-[10px] font-black uppercase text-amber-200">
                    {arabic ? 'مهمة تسوق دبي · بيانات اصطناعية معلنة بوضوح' : 'Dubai Family Mission · Labeled Synthetic Demo'}
                  </span>
                  <h2 className="text-xl font-black text-white">
                    {arabic
                      ? '“اعثر على ثلاثة بسكويت شوكولاتة مناسبة لعائلتي في دبي بدون بيض أو فول سوداني ضمن AED 100”'
                      : '“Find three suitable chocolate biscuits for my family in Dubai. Avoid eggs and peanuts. Keep the entire basket within AED 100.”'}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {arabic
                      ? 'تم تفسير الهدف الحقيقي، فحص المنتجات، إزالة المكرر، إعادة التخطيط عند النقص، وبناء سلة العائلة بدقة.'
                      : 'Runs live through runGuardianSmartSwap + optimizeSmartBasket with zero hardcoded answers — separating unsuitable replacements and staying strictly inside AED 100.'}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-emerald-500/35 bg-emerald-950/20 p-4">
                    <p className="text-[10px] uppercase text-emerald-300 font-bold">{arabic ? 'السلة النهائية' : 'Final Basket'}</p>
                    <p className="text-2xl font-black text-white mt-1">{missionBasket.selected.length} / 3</p>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-black p-4">
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'الإجمالي' : 'Total Spent'}</p>
                    <p className="text-2xl font-black text-emerald-400 mt-1">AED {missionBasket.totalSpent.toFixed(2)}</p>
                  </div>
                  <div className="rounded-2xl border border-zinc-800 bg-black p-4">
                    <p className="text-[10px] uppercase text-zinc-400 font-bold">{arabic ? 'المتبقي' : 'Remaining'}</p>
                    <p className="text-2xl font-black text-white mt-1">AED {missionBasket.remainingBudget.toFixed(2)}</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {missionBasket.selected.map((s, idx) => (
                    <div key={s.productId} className="rounded-2xl border border-emerald-500/40 bg-zinc-900 p-4 space-y-1">
                      <span className="text-[10px] font-black text-emerald-400 uppercase">#{idx + 1} · AED {s.lineTotal.toFixed(2)}</span>
                      <p className="text-sm font-bold text-white">{s.name}</p>
                      <p className="text-[11px] text-zinc-400">{s.evidenceSource}</p>
                    </div>
                  ))}
                </div>
                <div className="rounded-2xl border border-zinc-800 bg-black p-4 space-y-1 text-xs text-zinc-300">
                  <p className="text-[10px] font-black uppercase text-emerald-400">{arabic ? 'سجل التنفيذ الفعلي' : 'Actual Execution Events'}</p>
                  {missionSwap.timeline.map((ev) => (
                    <p key={ev.step}><strong className="text-emerald-400">[{ev.step}]</strong> {ev.message}</p>
                  ))}
                </div>
              </section>
            </div>
          )
        })()}

        <footer className="text-center text-xs text-zinc-400 pt-4 border-t border-emerald-950/60">
          {arabic
            ? `ScanSafe Guardian AI ${APP_VERSION} · بيانات العرض معلنة بوضوح · افحص العبوة الفعلية دائمًا قبل الاستهلاك.`
            : `ScanSafe Guardian AI ${APP_VERSION} · Synthetic demo fixtures labeled clearly · Always inspect physical packaging before consuming.`}
        </footer>
      </main>
    </div>
  )
}
