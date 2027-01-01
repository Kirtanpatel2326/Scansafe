'use client'

import React, { useEffect, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  DollarSign,
  ExternalLink,
  LifeBuoy,
  Package,
  RefreshCw,
  Search,
  ShieldAlert,
  ShoppingBasket,
  Sparkles,
  Undo2,
} from 'lucide-react'
import {
  runGuardianSmartSwap,
  type SmartSwapCandidate,
  type SwapProductInput,
} from '@/lib/guardian-agent/smart-swap-engine'
import { barcodesMatchIdentity } from '@/lib/guardian-agent/barcode'
import {
  canApproveShortlist,
  createApprovalRecord,
  isApprovalValidForSnapshot,
  type ApprovalRecord,
} from '@/lib/guardian-agent/approval'
import { validateFinalApprovalGate } from '@/lib/guardian-agent/approval-gate'
import { APP_VERSION } from '@scansafe/shared/contracts/version'
import {
  evaluateCanonicalProductEligibility,
  type GuardianEventRecord,
} from '@/lib/guardian-agent/rescue-engine'
import type { PublicSearchExecutionStatus } from '@/lib/guardian-agent/public-search-service'
import {
  SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
  SYNTHETIC_SWAP_PASS1,
  SYNTHETIC_SWAP_PASS2,
} from '@/data/dubai-smart-swap-fixtures'
import {
  createOperationId,
  type ShoppingSessionMode,
} from '@scansafe/shared/analysis/shopping-session'
import {
  formatPriceEvidenceDisplay,
  type PriceEvidence,
  type PriceEvidenceStatus,
} from '@/lib/guardian-agent/price-evidence'
import type { Constraint, Currency } from '@/lib/guardian-agent/orchestrator/types'

export interface ApprovedSwapPayload {
  opId: string
  approvalId: string
  expectedSessionRevision?: number
  approvalExpiresAt?: string
  original: SwapProductInput
  replacement: SwapProductInput
  replacementPrice: number | null
  replacementCurrency: Currency | null
  priceStatus: PriceEvidenceStatus
  priceSource: string
  quantity: number
}

export interface SmartSwapPanelProps {
  arabic?: boolean
  currency?: Currency
  defaultMode?: 'GUIDED_DEMO' | 'LIVE_PRODUCT' | 'OFFLINE_DEMO'
  /** Controlled canonical session props (when provided, SmartSwapPanel uses ZERO independent defaults!). */
  controlledCurrency?: Currency
  controlledMaxBudget?: number | null
  controlledItemBudgetCap?: number | null
  controlledConstraints?: Constraint[]
  controlledMode?: ShoppingSessionMode
  sessionId?: string
  sessionRevision?: number
  existingBasketOtherMinor?: number
  onConstraintsChange?: (next: Constraint[]) => void
  onBudgetChange?: (next: number | null) => void
  onCurrencyChange?: (next: Currency) => void
  onAgentEvents?: (events: GuardianEventRecord[]) => void
  /** Real product passed from Scenario E / scanner when available. Never overwritten with synthetic data in LIVE_PRODUCT mode. */
  scannedOriginalProduct?: SwapProductInput | null
  /** Callback invoked when user approves a replacement to update the real connected basket. Returns gate outcome! */
  onApproveSwapToBasket?: (payload: ApprovedSwapPayload) => { ok: boolean; rejectionMessages?: string[] } | void
  /** Callback to let parent sync mode switches cleanly and invalidate incompatible basket items. */
  onModeChange?: (mode: ShoppingSessionMode) => void
  onRequestScanOriginal?: () => void
  onOpenBasket?: () => void
  onUndoLastReplacement?: () => void
  undoDisabled?: boolean
  undoError?: string | null
  canUndo?: boolean
  /** True while parent is hydrating scoped session from storage/auth to avoid "No real original product loaded yet" flash. */
  isHydratingSession?: boolean
}

function formatPriceStatusBadge(status: PriceEvidenceStatus): string {
  switch (status) {
    case 'RETAILER_VERIFIED':
      return 'RETAILER VERIFIED'
    case 'USER_CONFIRMED':
      return 'USER CONFIRMED'
    case 'OCR_EXTRACTED_UNCONFIRMED':
      return 'OCR — CONFIRM PRICE'
    case 'HISTORICAL_PRICE':
      return 'HISTORICAL PRICE'
    case 'ESTIMATED_CONVERSION':
      return 'EST. CONVERSION'
    case 'PRICE_EXPIRED':
      return 'PRICE EXPIRED'
    case 'CURRENCY_MISMATCH':
      return 'CURRENCY MISMATCH'
    default:
      return 'PRICE MISSING'
  }
}

function toLocalMode(m?: ShoppingSessionMode): 'LIVE_PRODUCT' | 'GUIDED_DEMO' | 'OFFLINE_DEMO' {
  if (m === 'GUIDED_DEMO') return 'GUIDED_DEMO'
  if (m === 'OFFLINE_DEMO') return 'OFFLINE_DEMO'
  return 'LIVE_PRODUCT'
}

export function SmartSwapPanel({
  arabic = false,
  currency: initialCurrency = 'AED',
  defaultMode = 'LIVE_PRODUCT',
  controlledCurrency,
  controlledMaxBudget,
  controlledItemBudgetCap = null,
  controlledConstraints,
  controlledMode,
  sessionId = 'standalone_session',
  sessionRevision = 1,
  existingBasketOtherMinor = 0,
  onConstraintsChange,
  onBudgetChange,
  onCurrencyChange,
  onAgentEvents,
  scannedOriginalProduct = null,
  onApproveSwapToBasket,
  onModeChange,
  onRequestScanOriginal,
  onOpenBasket,
  onUndoLastReplacement,
  undoDisabled = false,
  undoError = null,
  canUndo = false,
  isHydratingSession = false,
}: SmartSwapPanelProps) {
  // Uncontrolled fallbacks used ONLY when rendered standalone without a parent session!
  const [localMode, setLocalMode] = useState<'LIVE_PRODUCT' | 'GUIDED_DEMO' | 'OFFLINE_DEMO'>(defaultMode)
  const [localCurrency, setLocalCurrency] = useState<Currency>(initialCurrency)
  const [localMaxBudget, setLocalMaxBudget] = useState<number | null>(null)
  const [localConstraints, setLocalConstraints] = useState<Constraint[]>([])

  // Canonical single source of truth: prefer controlled session props whenever supplied
  const mode = controlledMode ? toLocalMode(controlledMode) : localMode
  const currency = controlledCurrency ?? localCurrency
  const maxBudget = controlledMaxBudget !== undefined ? controlledMaxBudget : localMaxBudget
  const constraints = controlledConstraints !== undefined ? controlledConstraints : localConstraints

  const [budgetDraft, setBudgetDraft] = useState<string>(maxBudget !== null ? String(maxBudget) : '')
  const [swapQty, setSwapQty] = useState<number>(1)

  // Live product input / search state (completely isolated from synthetic fixtures!)
  const [liveQuery, setLiveQuery] = useState('chocolate biscuit')
  const [barcodeInput, setBarcodeInput] = useState('')
  const [liveOriginal, setLiveOriginal] = useState<SwapProductInput | null>(null)
  const [liveResults, setLiveResults] = useState<SwapProductInput[]>([])
  const [liveReplanLog, setLiveReplanLog] = useState<string[]>([])
  const [liveEvents, setLiveEvents] = useState<GuardianEventRecord[]>([])
  const [rescueActivated, setRescueActivated] = useState(false)
  const [rescuePasses, setRescuePasses] = useState<number[]>([])
  const [showEvidenceDrawer, setShowEvidenceDrawer] = useState(false)
  const [liveStatus, setLiveStatus] = useState<string>('')
  const [liveHonestSummary, setLiveHonestSummary] = useState<string>('')
  const [liveBusy, setLiveBusy] = useState(false)
  const [sourcesConsulted, setSourcesConsulted] = useState<string[]>([])
  const [serverDuplicatesRemoved, setServerDuplicatesRemoved] = useState<number>(0)
  const [serverTotalRaw, setServerTotalRaw] = useState<number>(0)
  const [allowAdjacentFormats, setAllowAdjacentFormats] = useState<boolean>(false)
  const [onlyReadyPriceLeads, setOnlyReadyPriceLeads] = useState<boolean>(false)
  const [executionStatus, setExecutionStatus] = useState<PublicSearchExecutionStatus | null>(null)
  const [completedSources, setCompletedSources] = useState<string[]>([])
  const [incompleteProviders, setIncompleteProviders] = useState<string[]>([])
  const [nextCursor, setNextCursor] = useState<number | null>(null)
  const [hasMoreResults, setHasMoreResults] = useState<boolean>(false)
  const [searchDurationMs, setSearchDurationMs] = useState<number | null>(null)
  const [liveStage, setLiveStage] = useState<string>('')

  // "Scan another product as an alternative" inline drawer state
  const [showAltScanner, setShowAltScanner] = useState(false)
  const [altName, setAltName] = useState('')
  const [altBrand, setAltBrand] = useState('')
  const [altBarcode, setAltBarcode] = useState('')
  const [altQuantity, setAltQuantity] = useState('')
  const [altIngredients, setAltIngredients] = useState('')
  const [altAllergenStmt, setAltAllergenStmt] = useState('')
  const [altPrecautionaryStmt, setAltPrecautionaryStmt] = useState('')
  const [altPrice, setAltPrice] = useState('')
  const [altCurrency, setAltCurrency] = useState<Currency>(currency)
  const [altLabelComplete, setAltLabelComplete] = useState(false)
  const [altOcrBusy, setAltOcrBusy] = useState(false)
  const [altLookupBusy, setAltLookupBusy] = useState(false)
  const [altError, setAltError] = useState<string | null>(null)

  // Inline "Verify / Confirm Price" overrides keyed by product ID
  const [priceOverrides, setPriceOverrides] = useState<
    Record<string, { amount: number; currency: Currency; source: string; observedAt: string }>
  >({})
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null)
  const [editingPriceVal, setEditingPriceVal] = useState('')
  const [editingPriceStore, setEditingPriceStore] = useState('')
  const [editingPriceCur, setEditingPriceCur] = useState<Currency>(currency)

  // Approval, rejection & idempotency state
  const [selectedSwapId, setSelectedSwapId] = useState<string | null>(null)
  const [activeApproval, setActiveApproval] = useState<ApprovalRecord | null>(null)
  const [invalidatedId, setInvalidatedId] = useState<string | null>(null)
  const [gateRejectionMsgs, setGateRejectionMsgs] = useState<string[]>([])
  const [approvedToBasketNotice, setApprovedToBasketNotice] = useState<string | null>(null)
  const lastApproveOpRef = useRef<{ snapshotHash: string; opId: string } | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const searchReqIdRef = useRef<number>(0)
  const lastScannedIdRef = useRef<string | null>(scannedOriginalProduct?.id ?? null)
  const cacheHydratedRef = useRef<boolean>(false)

  // Clear stale liveOriginal when parent supplies a newly scanned original product identity
  useEffect(() => {
    const incomingId = scannedOriginalProduct?.id ?? null
    if (incomingId && incomingId !== lastScannedIdRef.current) {
      lastScannedIdRef.current = incomingId
      setLiveOriginal(null)
      if (scannedOriginalProduct?.name) {
        const derived = (
          scannedOriginalProduct.categoriesDeclared?.[0] ||
          scannedOriginalProduct.name.split(/\s+/).slice(0, 3).join(' ')
        ).slice(0, 60)
        if (derived) setLiveQuery(derived)
      }
    }
  }, [scannedOriginalProduct])

  // Preserve live search results, pagination cursor & shelf-price overrides across tab switches
  useEffect(() => {
    if (typeof window === 'undefined' || !sessionId) return
    const key = `scansafe_swap_cache_${sessionId}`
    try {
      const raw = window.sessionStorage.getItem(key)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed.liveResults)) setLiveResults(parsed.liveResults)
        if (parsed.liveOriginal) setLiveOriginal(parsed.liveOriginal)
        if (parsed.priceOverrides) setPriceOverrides(parsed.priceOverrides)
        if (typeof parsed.liveQuery === 'string' && parsed.liveQuery) setLiveQuery(parsed.liveQuery)
        if (typeof parsed.nextCursor === 'number' || parsed.nextCursor === null) setNextCursor(parsed.nextCursor)
        if (typeof parsed.hasMoreResults === 'boolean') setHasMoreResults(parsed.hasMoreResults)
        if (parsed.executionStatus) setExecutionStatus(parsed.executionStatus)
        if (Array.isArray(parsed.completedSources)) setCompletedSources(parsed.completedSources)
        if (Array.isArray(parsed.incompleteProviders)) setIncompleteProviders(parsed.incompleteProviders)
        if (typeof parsed.liveHonestSummary === 'string') setLiveHonestSummary(parsed.liveHonestSummary)
      }
    } catch {
      // ignore invalid session cache
    }
    cacheHydratedRef.current = true
  }, [sessionId])

  useEffect(() => {
    if (!cacheHydratedRef.current || typeof window === 'undefined' || !sessionId) return
    const key = `scansafe_swap_cache_${sessionId}`
    try {
      window.sessionStorage.setItem(
        key,
        JSON.stringify({
          liveResults: liveResults.slice(0, 80),
          liveOriginal,
          priceOverrides,
          liveQuery,
          nextCursor,
          hasMoreResults,
          executionStatus,
          completedSources,
          incompleteProviders,
          liveHonestSummary,
        })
      )
    } catch {
      // ignore quota error
    }
  }, [
    sessionId,
    liveResults,
    liveOriginal,
    priceOverrides,
    liveQuery,
    nextCursor,
    hasMoreResults,
    executionStatus,
    completedSources,
    incompleteProviders,
    liveHonestSummary,
  ])

  const invalidate = () => {
    setActiveApproval((prev) => {
      if (prev) setInvalidatedId(prev.approvalId)
      return null
    })
    setApprovedToBasketNotice(null)
    setGateRejectionMsgs([])
    lastApproveOpRef.current = null
  }

  const setBudgetValue = (next: number | null) => {
    invalidate()
    if (onBudgetChange) onBudgetChange(next)
    else setLocalMaxBudget(next)
    setBudgetDraft(next !== null ? String(next) : '')
  }

  const setCurrencyValue = (next: Currency) => {
    invalidate()
    if (onCurrencyChange) onCurrencyChange(next)
    else setLocalCurrency(next)
  }

  const toggleRule = (c: Constraint) => {
    invalidate()
    const next = constraints.includes(c) ? constraints.filter((x) => x !== c) : [...constraints, c]
    if (onConstraintsChange) onConstraintsChange(next)
    else setLocalConstraints(next)
  }

  const switchMode = (next: 'LIVE_PRODUCT' | 'GUIDED_DEMO' | 'OFFLINE_DEMO') => {
    if (next === mode) return
    abortRef.current?.abort()
    invalidate()
    setSelectedSwapId(null)
    setLiveResults([])
    setLiveReplanLog([])
    setLiveEvents([])
    setRescueActivated(false)
    setRescuePasses([])
    setLiveStatus('')
    setSourcesConsulted([])
    setEditingPriceId(null)
    if (!controlledMode) setLocalMode(next)
    onModeChange?.(
      next === 'LIVE_PRODUCT' ? 'LIVE_MODE' : next === 'GUIDED_DEMO' ? 'GUIDED_DEMO' : 'OFFLINE_DEMO'
    )
  }

  const mapServerProduct = (p: Record<string, unknown>): SwapProductInput => {
    const pe = (p.priceEvidence && typeof p.priceEvidence === 'object' ? p.priceEvidence : null) as PriceEvidence | null
    const hasPrice = typeof p.price === 'number' && Number.isFinite(p.price) && p.price >= 0
    return {
      id: String(p.id || ''),
      barcode: p.barcode ? String(p.barcode) : undefined,
      name: String(p.name || 'Unnamed Product'),
      brand: p.brand ? String(p.brand) : undefined,
      imageUrl: typeof p.imageUrl === 'string' && p.imageUrl ? p.imageUrl : undefined,
      quantityText: typeof p.quantityText === 'string' && p.quantityText ? p.quantityText : undefined,
      ingredients: String(p.ingredients || ''),
      allergenStatement: String(p.allergenStatement || ''),
      labelComplete: Boolean(p.labelComplete),
      evidenceSource: String(p.evidenceSource || 'Open Food Facts (Crowdsourced Public Database)'),
      sourceType: (p.sourceType as SwapProductInput['sourceType']) || 'OPEN_FOOD_FACTS_CROWDSOURCED',
      verificationStatus: (p.verificationStatus as SwapProductInput['verificationStatus']) || 'CROWDSOURCED_COMMUNITY',
      evidenceLimitations: Array.isArray(p.evidenceLimitations)
        ? p.evidenceLimitations.map(String)
        : ['Crowdsourced public record — always verify the physical label.'],
      sourceUrl: typeof p.sourceUrl === 'string' ? p.sourceUrl : undefined,
      price: hasPrice ? (p.price as number) : undefined,
      currency: typeof p.currency === 'string' && p.currency ? (p.currency as Currency) : undefined,
      priceEvidence: pe,
      priceProvenance: hasPrice
        ? pe?.status === 'HISTORICAL_PRICE'
          ? 'HISTORICAL_PRICE'
          : pe?.status === 'CURRENCY_MISMATCH'
          ? 'CURRENCY_MISMATCH'
          : 'CATALOGUE_PRICE'
        : 'PRICE_UNKNOWN',
      availabilityStatus: 'AVAILABILITY_UNKNOWN',
      retrievedAt: p.retrievedAt ? String(p.retrievedAt) : undefined,
      sugarsPer100g: typeof p.sugarsPer100g === 'number' ? p.sugarsPer100g : undefined,
      categoriesDeclared: Array.isArray(p.categoriesDeclared) ? p.categoriesDeclared.map(String) : undefined,
    }
  }

  const runLiveBarcodeLookup = async () => {
    const clean = barcodeInput.replace(/\D/g, '')
    if (clean.length < 8) {
      setLiveStatus(arabic ? 'أدخل رمز باركود صالحًا (8 أرقام على الأقل).' : 'Enter a valid EAN/UPC barcode (at least 8 digits).')
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const myReqId = ++searchReqIdRef.current
    setLiveBusy(true)
    setLiveStage(arabic ? 'جاري البحث عن الباركود والتحقق من المصادر...' : 'Checking barcode metadata & Open Prices ledger...')
    invalidate()
    setLiveStatus(arabic ? `جاري البحث عن الباركود ${clean}...` : `Looking up barcode ${clean} via Open Food Facts & Open Prices...`)
    try {
      const res = await fetch(
        `/api/guardian/public-search?barcode=${encodeURIComponent(clean)}&currency=${encodeURIComponent(currency)}&sessionId=${encodeURIComponent(sessionId)}`,
        { signal: controller.signal }
      )
      const json = await res.json().catch(() => ({}))
      if (searchReqIdRef.current !== myReqId || controller.signal.aborted) return
      if (!res.ok || !Array.isArray(json?.products) || json.products.length === 0) {
        setLiveStatus(
          arabic
            ? `لم يتم العثور على الباركود ${clean}. أدخل التفاصيل يدويًا في السيناريو E.`
            : `Barcode ${clean} not found in Open Food Facts. Enter label details manually in Scenario E — zero synthetic products substituted.`
        )
        return
      }
      const mapped = mapServerProduct(json.products[0])
      // Preserve existing original product price when barcode lookup matches the SAME product identity!
      const priorOrig = liveOriginal || scannedOriginalProduct
      const mergedOrig =
        priorOrig &&
        barcodesMatchIdentity(priorOrig.barcode, mapped.barcode) &&
        mapped.price === undefined &&
        priorOrig.price !== undefined
          ? {
              ...mapped,
              price: priorOrig.price,
              currency: priorOrig.currency ?? mapped.currency,
              priceProvenance: priorOrig.priceProvenance ?? mapped.priceProvenance,
              priceEvidence: priorOrig.priceEvidence ?? mapped.priceEvidence,
            }
          : mapped
      setLiveOriginal(mergedOrig)
      setLiveReplanLog(Array.isArray(json.replanLog) ? json.replanLog.map(String) : [])
      const evts: GuardianEventRecord[] = Array.isArray(json.events) ? json.events : []
      setLiveEvents(evts)
      onAgentEvents?.(evts)
      setSourcesConsulted(Array.isArray(json.sourcesConsulted) ? json.sourcesConsulted.map(String) : [])
      const derivedQuery = (mapped.categoriesDeclared?.[0] || mapped.name.split(/\s+/).slice(0, 2).join(' ') || 'chocolate biscuit').slice(0, 50)
      setLiveQuery(derivedQuery)
      const curLabel = mapped.currency || mapped.priceEvidence?.originalCurrency || 'unverified currency'
      const priceLabel =
        mapped.price != null
          ? ` (${curLabel} ${mapped.price}${mapped.priceEvidence?.status ? ` · ${mapped.priceEvidence.status}` : ''})`
          : ' (PRICE_MISSING)'
      setLiveStatus(
        arabic
          ? `تم تحميل المنتج الأصلي "${mapped.name}"${priceLabel}. اضغط "بحث مباشر عن بدائل".`
          : `Loaded real product "${mapped.name}"${priceLabel}. Click "Search Live" or "Guardian Rescue" to discover alternatives.`
      )
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || searchReqIdRef.current !== myReqId) return
      setLiveStatus('Network error during barcode lookup. Zero synthetic products substituted.')
    } finally {
      if (searchReqIdRef.current === myReqId) {
        setLiveBusy(false)
        setLiveStage('')
      }
    }
  }

  const runLiveSearch = async (forceRescue = false, continuationCursor: number = 0) => {
    const q = liveQuery.trim()
    if (!q) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const myReqId = ++searchReqIdRef.current
    const isContinuation = continuationCursor > 0
    setLiveBusy(true)
    setLiveStage(
      forceRescue
        ? arabic
          ? 'قراءة الأدلة -> فحص القيود -> توسيع البحث والأسعار المحلية...'
          : 'Reading product evidence -> Checking dietary restrictions -> Searching relevant products & Open Prices...'
        : arabic
        ? 'البحث في الفهرس العام ومقارنة المكونات والأسعار...'
        : 'Searching relevant products -> Reviewing Open Prices & evaluating restrictions...'
    )
    setLiveStatus(
      isContinuation
        ? arabic
          ? `جاري تحميل دفعة بدائل إضافية (صفحة ${continuationCursor + 1})...`
          : `Searching more alternatives (page ${continuationCursor + 1}) without overwriting your current session...`
        : forceRescue
        ? arabic
          ? 'تفعيل وضع إنقاذ Guardian: بحث متعدد المراحل بدون تخفيف القيود...'
          : 'Activating GUARDIAN RESCUE MODE: running bounded multi-pass search & Open Prices without relaxing any restriction...'
        : arabic
        ? 'جاري البحث المباشر والتحقق ضد قيودك الفعلية...'
        : 'Querying Open Food Facts, internal catalog & Open Prices against your exact active restrictions...'
    )
    if (!isContinuation) {
      setLiveResults([])
      setLiveReplanLog([])
      setLiveEvents([])
      setRescueActivated(false)
      setRescuePasses([])
      setSelectedSwapId(null)
      setExecutionStatus(null)
      setCompletedSources([])
      setIncompleteProviders([])
      setNextCursor(null)
      setHasMoreResults(false)
      invalidate()
    }

    try {
      const qs = new URLSearchParams({
        q,
        currency,
        replan: '1',
        constraints: constraints.join(','),
        sessionId,
        cursor: String(continuationCursor),
      })
      if (forceRescue) qs.set('rescue', '1')
      if (allowAdjacentFormats) qs.set('allowAdjacent', '1')
      if (maxBudget !== null) qs.set('maxBudget', String(maxBudget))
      if (activeOriginalProduct?.brand) qs.set('brand', activeOriginalProduct.brand)

      const res = await fetch(`/api/guardian/public-search?${qs.toString()}`, {
        signal: controller.signal,
      })
      const json = await res.json().catch(() => ({}))
      // Guard against out-of-order stale async responses
      if (searchReqIdRef.current !== myReqId || controller.signal.aborted) return

      if (!res.ok || !Array.isArray(json?.products)) {
        setExecutionStatus((json?.executionStatus as PublicSearchExecutionStatus) || 'PROVIDER_UNAVAILABLE')
        setLiveStatus(
          arabic
            ? 'تعذر الاتصال بخدمة البحث المباشر. لن يتم استبدالها ببيانات تجريبية صامتة.'
            : 'Live catalog search unavailable or timed out cleanly. Zero synthetic products substituted.'
        )
        return
      }
      setSourcesConsulted(Array.isArray(json.sourcesConsulted) ? json.sourcesConsulted.map(String) : [])
      setCompletedSources(Array.isArray(json.completedSources) ? json.completedSources.map(String) : [])
      setIncompleteProviders(Array.isArray(json.incompleteProviders) ? json.incompleteProviders.map(String) : [])
      setExecutionStatus((json.executionStatus as PublicSearchExecutionStatus) || null)
      setHasMoreResults(Boolean(json.hasMore))
      setNextCursor(typeof json.nextCursor === 'number' ? json.nextCursor : null)
      setSearchDurationMs(typeof json.timingsMs?.totalMs === 'number' ? json.timingsMs.totalMs : null)
      setLiveReplanLog((prev) =>
        isContinuation
          ? [...prev, ...(Array.isArray(json.replanLog) ? json.replanLog.map(String) : [])]
          : Array.isArray(json.replanLog)
          ? json.replanLog.map(String)
          : []
      )
      setRescueActivated((prev) => (isContinuation ? prev || Boolean(json.rescueActivated) : Boolean(json.rescueActivated)))
      setRescuePasses((prev) => {
        const nextList: number[] = Array.isArray(json.rescuePassesExecuted) ? json.rescuePassesExecuted : []
        return isContinuation ? [...new Set([...prev, ...nextList])].sort((a, b) => a - b) : nextList
      })
      setServerDuplicatesRemoved((prev) =>
        isContinuation
          ? prev + (typeof json.duplicatesRemoved === 'number' ? json.duplicatesRemoved : 0)
          : typeof json.duplicatesRemoved === 'number'
          ? json.duplicatesRemoved
          : 0
      )
      setServerTotalRaw((prev) =>
        isContinuation
          ? prev + (typeof json.totalRaw === 'number' ? json.totalRaw : 0)
          : typeof json.totalRaw === 'number'
          ? json.totalRaw
          : 0
      )
      setLiveHonestSummary(typeof json.honestSummary === 'string' ? json.honestSummary : '')
      const evts: GuardianEventRecord[] = Array.isArray(json.events) ? json.events : []
      setLiveEvents((prev) => (isContinuation ? [...prev, ...evts] : evts))
      onAgentEvents?.(evts)

      const mapped: SwapProductInput[] = json.products.map(mapServerProduct)
      if (isContinuation) {
        setLiveResults((prev) => {
          const seen = new Set(prev.map((x) => x.id))
          const merged = [...prev]
          for (const item of mapped) {
            if (!seen.has(item.id)) {
              seen.add(item.id)
              merged.push(item)
            }
          }
          return merged
        })
      } else {
        setLiveResults(mapped)
      }

      if (mapped.length === 0 && !isContinuation) {
        setLiveStatus(
          json.executionStatus === 'PROVIDER_TIMEOUT' || json.executionStatus === 'PROVIDER_UNAVAILABLE'
            ? `Provider notice (${json.executionStatus}): ${json.honestSummary || 'External catalog timed out or unavailable cleanly.'}`
            : arabic
            ? `لم تُعثر على منتجات مطابقة للاستعلام "${q}".`
            : `0 live records returned for "${q}". Zero synthetic products substituted.`
        )
        return
      }
      setLiveStatus(
        arabic
          ? `تم جلب ${mapped.length} منتج(ات) (${json.executionStatus || 'COMPLETE'} · ${json.timingsMs?.totalMs ?? 0}ms).`
          : `Retrieved ${mapped.length} live product(s) [${json.executionStatus || 'COMPLETE'}] in ${
              typeof json.timingsMs?.totalMs === 'number' ? `${(json.timingsMs.totalMs / 1000).toFixed(2)}s` : 'bounded time'
            } (${json.duplicatesRemoved || 0} dupes removed, ${json.openPricesMatched || 0} Open Prices matched).`
      )
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError' || searchReqIdRef.current !== myReqId) return
      setExecutionStatus('PROVIDER_UNAVAILABLE')
      setLiveStatus(
        arabic
          ? 'فشل الاتصال بالشبكة أثناء البحث المباشر.'
          : 'Network error during live catalog lookup. Zero synthetic products substituted.'
      )
    } finally {
      if (searchReqIdRef.current === myReqId) {
        setLiveBusy(false)
        setLiveStage('')
      }
    }
  }

  const handleAltPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setAltOcrBusy(true)
    setAltError(null)
    try {
      const reader = new FileReader()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result || ''))
        reader.onerror = () => reject(new Error('Failed to read image'))
        reader.readAsDataURL(file)
      })
      const res = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: dataUrl, filename: file.name, isSample: false }),
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok && json?.analysis) {
        const a = json.analysis
        const ingText = Array.isArray(a.ingredients)
          ? a.ingredients.map((i: { name?: string } | string) => (typeof i === 'string' ? i : i.name || '')).filter(Boolean).join(', ')
          : String(a.ingredients || '')
        const allergensText = Array.isArray(a.allergens_declared) ? a.allergens_declared.join(', ') : ''
        if (a.product_name) setAltName(String(a.product_name))
        if (a.brand) setAltBrand(String(a.brand))
        if (a.barcode) setAltBarcode(String(a.barcode).replace(/\D/g, ''))
        if (a.serving_size || a.net_weight) setAltQuantity(String(a.net_weight || a.serving_size))
        if (ingText) setAltIngredients(ingText)
        if (allergensText) setAltAllergenStmt(allergensText)
        if (typeof a.may_contain === 'string' && a.may_contain.trim()) setAltPrecautionaryStmt(a.may_contain.trim())
        if (typeof a.price === 'number' && Number.isFinite(a.price)) setAltPrice(String(a.price))
        setAltLabelComplete(false) // P0 invariant: manual confirmation still required!
      } else {
        setAltError(res.status === 401 ? 'Sign in for Vision OCR, or enter alternative label fields manually.' : (json?.error || 'Could not auto-extract; enter label text manually.'))
      }
    } catch {
      setAltError('Unable to analyze image; enter label text manually below.')
    } finally {
      setAltOcrBusy(false)
    }
  }

  const runAltBarcodeLookup = async () => {
    const clean = altBarcode.replace(/\D/g, '')
    if (clean.length < 8) {
      setAltError('Enter an 8-14 digit barcode for the alternative product.')
      return
    }
    setAltLookupBusy(true)
    setAltError(null)
    try {
      const qs = new URLSearchParams({
        barcode: clean,
        currency,
        constraints: constraints.join(','),
      })
      const res = await fetch(`/api/guardian/public-search?${qs.toString()}`)
      const json = await res.json().catch(() => ({}))
      const list = Array.isArray(json.products) && json.products.length > 0
        ? json.products
        : Array.isArray(json.candidates)
        ? json.candidates
        : []
      if (!res.ok || list.length === 0) {
        setAltError(`No public record found for barcode ${clean}. Enter package details manually or upload label photo.`)
        return
      }
      const p = list[0]
      if (p.name) setAltName(String(p.name))
      if (p.brand) setAltBrand(String(p.brand))
      if (p.quantityText) setAltQuantity(String(p.quantityText))
      if (p.ingredients) setAltIngredients(String(p.ingredients))
      if (p.allergenStatement) setAltAllergenStmt(String(p.allergenStatement))
      setAltLabelComplete(false)
    } catch {
      setAltError('Network error during alternative barcode lookup; enter label details manually.')
    } finally {
      setAltLookupBusy(false)
    }
  }

  const submitScannedAlternative = () => {
    setAltError(null)
    if (!altName.trim() || !altIngredients.trim()) {
      setAltError('Enter both product name and ingredient list from the package.')
      return
    }
    const parsedPrice = altPrice.trim() ? Number(altPrice.trim()) : undefined
    if (altPrice.trim() && (parsedPrice === undefined || !Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setAltError('Price must be a valid non-negative number or blank.')
      return
    }
    const cleanBarcode = altBarcode.replace(/\D/g, '') || undefined
    const altId = `alt_scan_${Date.now()}`
    const cand: SwapProductInput = {
      id: altId,
      barcode: cleanBarcode,
      gtin: cleanBarcode,
      name: altName.trim(),
      brand: altBrand.trim() || undefined,
      quantityText: altQuantity.trim() || undefined,
      ingredients: altIngredients.trim(),
      allergenStatement: altAllergenStmt.trim() || 'No explicit allergen declaration recorded.',
      precautionaryStatement: altPrecautionaryStmt.trim() || undefined,
      labelComplete: altLabelComplete,
      evidenceSource: 'Shopper Second-Product Comparison Scan',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: altLabelComplete ? [] : ['Shopper did not confirm label completeness yet.'],
      price: parsedPrice,
      currency: parsedPrice !== undefined ? altCurrency : undefined,
      priceProvenance: parsedPrice !== undefined ? 'USER_CONFIRMED_PRICE' : 'PRICE_UNKNOWN',
      retrievedAt: new Date().toISOString(),
    }
    const decision = evaluateCanonicalProductEligibility(
      cand as unknown as Record<string, unknown>,
      constraints,
      currency,
      maxBudget ?? undefined,
      {
        originalProduct: activeOriginalProduct || undefined,
        allowAdjacentFormats,
      }
    )
    setLiveResults((prev) => [cand, ...prev])
    setSelectedSwapId(cand.id)
    setShowAltScanner(false)
    setLiveStatus(
      `Evaluated second scanned alternative "${cand.name}" -> ${decision.canonicalStatus.replace(/_/g, ' ')}. Original product remains preserved.`
    )
  }

  // Apply user-confirmed inline price overrides immediately without resetting restrictions or budget
  const applyPriceOverride = (product: SwapProductInput): SwapProductInput => {
    const ov = priceOverrides[product.id]
    if (!ov) return product
    // FIX 2: Retain original foreign price observation for full traceability after local confirmation
    const priorForeign =
      product.priceEvidence?.originalCurrency && product.priceEvidence.originalCurrency !== ov.currency
        ? product.priceEvidence
        : null
    return {
      ...product,
      price: ov.amount,
      currency: ov.currency,
      priceProvenance: 'USER_CONFIRMED_PRICE',
      priceEvidence: {
        amount: ov.amount,
        currency: ov.currency,
        status: ov.currency === currency ? 'USER_CONFIRMED' : 'CURRENCY_MISMATCH',
        source: ov.source,
        observedAt: ov.observedAt,
        originalAmount: priorForeign?.originalAmount ?? product.priceEvidence?.originalAmount ?? ov.amount,
        originalCurrency: priorForeign?.originalCurrency ?? product.priceEvidence?.originalCurrency ?? ov.currency,
        store: priorForeign?.store ?? product.priceEvidence?.store ?? null,
        location: priorForeign?.location ?? product.priceEvidence?.location ?? null,
        notes: priorForeign
          ? `Local ${ov.currency} price confirmed by shopper (original foreign ref: ${priorForeign.originalCurrency} ${priorForeign.originalAmount}).`
          : 'Confirmed inline by shopper during Smart Swap session.',
      },
    }
  }

  const activeOriginalProduct: SwapProductInput | null =
    mode === 'LIVE_PRODUCT'
      ? (liveOriginal || scannedOriginalProduct ? applyPriceOverride(liveOriginal || scannedOriginalProduct!) : null)
      : applyPriceOverride(SYNTHETIC_SWAP_ORIGINAL_BISCUIT)

  const swapResult = (() => {
    if (!activeOriginalProduct) return null
    const rawPass1 = mode === 'LIVE_PRODUCT' ? liveResults : SYNTHETIC_SWAP_PASS1
    const rawPass2 = mode === 'LIVE_PRODUCT' ? [] : SYNTHETIC_SWAP_PASS2
    return runGuardianSmartSwap({
      runId:
        mode === 'LIVE_PRODUCT'
          ? `smart-swap-live-${activeOriginalProduct.id}-rev${sessionRevision}`
          : `smart-swap-${mode.toLowerCase()}-${APP_VERSION}-rev${sessionRevision}`,
      mode,
      originalProduct: activeOriginalProduct,
      pass1Candidates: rawPass1.map(applyPriceOverride),
      pass2Candidates: rawPass2.map(applyPriceOverride),
      externalReplanLog: mode === 'LIVE_PRODUCT' ? liveReplanLog : undefined,
      externalDuplicatesRemoved: mode === 'LIVE_PRODUCT' ? serverDuplicatesRemoved : 0,
      externalTotalRaw: mode === 'LIVE_PRODUCT' ? serverTotalRaw : undefined,
      allowAdjacentFormats,
      constraints,
      currency,
      maxBudget: maxBudget !== null ? maxBudget : undefined,
      budgetOperator: 'lte',
      targetCount: 5,
      enableReplanning: true,
    })
  })()

  const isReadyToPriceLead = (c: SmartSwapCandidate): boolean =>
    Boolean(
      c.evaluation.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' &&
        c.product.labelComplete &&
        (c.categoryRelevance?.tier === 'TIER_1_DIRECT' || c.categoryRelevance?.tier === 'TIER_2_RELATED')
    )
  const readyToPriceCount = swapResult ? swapResult.researchLeads.filter(isReadyToPriceLead).length : 0
  const displayedResearchLeads =
    swapResult && onlyReadyPriceLeads && readyToPriceCount > 0
      ? swapResult.researchLeads.filter(isReadyToPriceLead)
      : swapResult?.researchLeads || []

  const selectedSwap: SmartSwapCandidate | null = (() => {
    if (!swapResult) return null
    const all = [...swapResult.recommended, ...swapResult.additionalAlternatives]
    return all.find((x) => x.product.id === selectedSwapId) || swapResult.recommended[0] || null
  })()

  const currentSnapshot = {
    userId: mode === 'LIVE_PRODUCT' ? sessionId : 'demo-reviewer',
    runId: swapResult?.runId || 'no-active-run',
    goal: `Smart Swap ${mode} rev#${sessionRevision} ${maxBudget !== null ? `<= ${currency} ${maxBudget}` : '(no cap)'}`,
    productIds: [
      ...(activeOriginalProduct ? [activeOriginalProduct.id] : []),
      ...(selectedSwap ? [selectedSwap.product.id] : []),
    ],
    evidenceVersions: [
      `v${APP_VERSION}`,
      `rev:${sessionRevision}`,
      ...(selectedSwap
        ? [
            `${selectedSwap.product.id}:${selectedSwap.evaluation.price ?? 'null'}:${selectedSwap.evaluation.currency}:${selectedSwap.priceEvidenceStatus}:qty${swapQty}`,
          ]
        : []),
    ],
    constraints,
    budget: maxBudget,
    budgetOperator: 'lte' as const,
    budgetScope: 'total_basket' as const,
    currency,
    quantities: selectedSwap ? { [selectedSwap.product.id]: swapQty } : undefined,
    shortlist: selectedSwap ? [selectedSwap.product.id] : [],
    totalMinor:
      selectedSwap?.evaluation.price != null ? Math.round(selectedSwap.evaluation.price * 100) * swapQty : null,
  }

  const approvalActive = isApprovalValidForSnapshot(activeApproval, currentSnapshot)

  // Live pre-flight check through the EXACT same canonical approval gate (incl. category compatibility!)
  const gatePreview =
    !selectedSwap || !activeOriginalProduct
      ? null
      : validateFinalApprovalGate({
          opId: 'preview_only',
          processedOpIds: [],
          expectedSessionRevision: sessionRevision,
          currentSessionRevision: sessionRevision,
          originalProductId: activeOriginalProduct.id,
          originalProduct: activeOriginalProduct,
          allowAdjacentFormats,
          replacement: selectedSwap.product,
          replacementPrice: selectedSwap.evaluation.price,
          replacementCurrency: selectedSwap.product.currency ?? null,
          priceStatus: selectedSwap.priceEvidenceStatus,
          quantity: swapQty,
          activeConstraints: constraints,
          shoppingCurrency: currency,
          itemBudgetCap: controlledItemBudgetCap,
          basketBudget: maxBudget,
          existingBasketOtherMinor,
        })

  const saveInlinePrice = (productId: string) => {
    const num = Number(editingPriceVal.trim())
    if (!Number.isFinite(num) || num < 0 || editingPriceVal.trim() === '') return
    const cleanStore = editingPriceStore.trim().slice(0, 48)
    invalidate()
    setPriceOverrides((prev) => ({
      ...prev,
      [productId]: {
        amount: Number(num.toFixed(2)),
        currency: editingPriceCur,
        source: cleanStore
          ? `User-confirmed shelf price at ${cleanStore} (Smart Swap ${APP_VERSION})`
          : `User-confirmed shelf price (Smart Swap ${APP_VERSION})`,
        observedAt: new Date().toISOString(),
      },
    }))
    setEditingPriceId(null)
    setEditingPriceVal('')
    setEditingPriceStore('')
  }

  const renderPriceVerifyBox = (product: SwapProductInput, currentStatus: PriceEvidenceStatus) => {
    const disp = formatPriceEvidenceDisplay({
      amount: product.price ?? null,
      currency: product.currency ?? null,
      priceEvidence: product.priceEvidence ?? null,
      shoppingCurrency: currency,
    })

    if (editingPriceId === product.id) {
      return (
        <div className="mt-2 space-y-1.5 rounded-lg border border-emerald-500/40 bg-black p-2">
          {disp.isForeign && (
            <p className="text-[10px] text-amber-300 font-semibold">
              Foreign reference: {disp.primaryLabel}
              {disp.secondaryNote ? ` · ${disp.secondaryNote}` : ''} — enter local {currency} price separately.
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            {disp.primaryLabel !== 'PRICE_MISSING' && !disp.isForeign && (
              <span className="text-[10px] text-zinc-400 mr-1">Current: {disp.primaryLabel}</span>
            )}
            <input
              autoFocus
              type="number"
              min="0"
              step="0.01"
              value={editingPriceVal}
              onChange={(e) => setEditingPriceVal(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  saveInlinePrice(product.id)
                } else if (e.key === 'Escape') {
                  setEditingPriceId(null)
                }
              }}
              placeholder={`Local ${currency} price`}
              aria-label={`Confirmed local ${currency} shelf price`}
              className="w-28 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
            />
            <select
              value={editingPriceCur}
              onChange={(e) => setEditingPriceCur(e.target.value as Currency)}
              aria-label="Confirmed shelf currency"
              className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white"
            >
              <option value="AED">AED</option>
              <option value="USD">USD</option>
              <option value="GBP">GBP</option>
              <option value="INR">INR</option>
            </select>
            <input
              type="text"
              maxLength={48}
              value={editingPriceStore}
              onChange={(e) => setEditingPriceStore(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  saveInlinePrice(product.id)
                } else if (e.key === 'Escape') {
                  setEditingPriceId(null)
                  setEditingPriceStore('')
                }
              }}
              placeholder={arabic ? 'المتجر (اختياري)' : 'Store (e.g. Carrefour)'}
              aria-label="Store name for confirmed shelf price"
              className="w-36 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-[11px] text-white placeholder:text-zinc-500"
            />
            <button
              type="button"
              onClick={() => saveInlinePrice(product.id)}
              className="rounded bg-emerald-500 hover:bg-emerald-400 text-black px-2.5 py-1 text-[10px] font-black cursor-pointer"
            >
              {arabic ? 'حفظ وإعادة التقييم' : 'Confirm & Re-evaluate'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingPriceId(null)
                setEditingPriceStore('')
              }}
              className="rounded border border-zinc-700 text-zinc-400 px-2 py-1 text-[10px] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )
    }

    return (
      <button
        type="button"
        onClick={() => {
          setEditingPriceId(product.id)
          // FIX 2: NEVER prefill a foreign/unconfirmed amount (e.g. EUR 2.67) into a local AED confirmation field!
          const hasConfirmedLocal =
            product.priceEvidence &&
            (product.priceEvidence.status === 'USER_CONFIRMED' || product.priceEvidence.status === 'RETAILER_VERIFIED') &&
            product.priceEvidence.currency === currency &&
            typeof product.priceEvidence.amount === 'number'
          setEditingPriceVal(hasConfirmedLocal ? String(product.priceEvidence!.amount) : '')
          setEditingPriceCur(currency)
          setEditingPriceStore('')
        }}
        className="mt-1.5 inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 cursor-pointer"
      >
        <DollarSign className="w-2.5 h-2.5" />
        {currentStatus === 'PRICE_MISSING' || disp.isForeign
          ? arabic ? 'إضافة السعر المحلي' : `Add Local ${currency} Price`
          : arabic ? 'تحديث / تأكيد السعر' : 'Verify / Edit Price'}
      </button>
    )
  }

  return (
    <section className="space-y-5">
      {/* Header & Three Explicit Modes */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-950 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold flex items-center gap-2 text-white">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              {arabic
                ? `Guardian Smart Swap ${APP_VERSION} — البديل الذكي وإنقاذ Guardian`
                : `Guardian Smart Swap ${APP_VERSION} — Unified Session & Guardian Rescue`}
            </h2>
            <p className="text-xs text-zinc-400 max-w-2xl">
              {arabic
                ? 'يحافظ على نفس الميزانية والقيود عبر المسح والاستبدال والسلة، ويفعّل وضع إنقاذ Guardian عند نقص البدائل المؤهلة.'
                : 'Reads your exact session budget, currency, and restrictions without resetting them. Automatically triggers Guardian Rescue when eligible candidates fall short and validates every approval through the final safety gate.'}
            </p>
          </div>
          <div className="inline-flex flex-wrap rounded-xl border border-zinc-800 bg-black p-1 shrink-0 gap-0.5">
            {(
              [
                ['LIVE_PRODUCT', arabic ? 'الوضع المباشر' : 'LIVE MODE'],
                ['GUIDED_DEMO', arabic ? 'عرض إرشادي' : 'GUIDED DEMO'],
                ['OFFLINE_DEMO', arabic ? 'وضع عدم الاتصال' : 'OFFLINE DEMO'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => switchMode(k)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition ${
                  mode === k ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Mode Transparency Banner */}
        <div
          className={`rounded-xl border px-3.5 py-2 text-[11px] font-semibold ${
            mode === 'LIVE_PRODUCT'
              ? 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
              : 'border-amber-500/35 bg-amber-950/20 text-amber-200'
          }`}
        >
          {mode === 'LIVE_PRODUCT'
            ? arabic
              ? 'الوضع المباشر: لا تُستخدم أي بيانات اصطناعية أبدًا. جميع التقييمات تطبق قيود جلستك الدقيقة.'
              : 'LIVE MODE: Zero synthetic products used. Evaluates your actual scanned product against Open Food Facts + Open Prices using your EXACT session budget and restrictions.'
            : mode === 'GUIDED_DEMO'
            ? arabic
              ? 'وضع العرض الإرشادي: بيانات اصطناعية معلنة بوضوح (لا تتسرب أبدًا إلى الوضع المباشر).'
              : 'GUIDED DEMONSTRATION: Clearly labeled SYNTHETIC_DEMONSTRATION_PRODUCT fixtures — strictly isolated from Live Mode.'
            : arabic
            ? 'وضع عدم الاتصال: يعمل محليًا بدون إنترنت لإثبات التحقق الحتمي.'
            : 'OFFLINE DEMONSTRATION: Local deterministic backup — never misrepresented as live retailer or catalog data.'}
        </div>

        {/* Live Barcode Lookup & Alternative Search + Guardian Rescue */}
        {mode === 'LIVE_PRODUCT' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <input
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder={arabic ? 'باركود المنتج الأصلي (مثال: 3017620422003)' : 'Scan/enter barcode (e.g. 3017620422003)'}
                className="flex-1 rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={liveBusy}
                onClick={runLiveBarcodeLookup}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 text-emerald-300 px-3 py-2 text-xs font-bold cursor-pointer shrink-0"
              >
                <Barcode className="w-3.5 h-3.5" />
                {arabic ? 'جلب المنتج' : 'Lookup'}
              </button>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <input
                value={liveQuery}
                onChange={(e) => setLiveQuery(e.target.value)}
                placeholder={arabic ? 'ابحث عن بدائل حقيقية...' : 'Search real alternatives (e.g. chocolate biscuit)'}
                className="flex-1 min-w-[160px] rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={liveBusy}
                onClick={() => runLiveSearch(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black px-3 py-2 text-xs font-black cursor-pointer shrink-0"
              >
                {liveBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                {arabic ? 'بحث مباشر' : 'Search Live'}
              </button>
              <button
                type="button"
                disabled={liveBusy}
                onClick={() => runLiveSearch(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/50 bg-amber-950/30 hover:bg-amber-900/40 disabled:opacity-50 text-amber-200 px-3 py-2 text-xs font-bold cursor-pointer shrink-0"
                title="Force bounded multi-pass Guardian Rescue recovery"
              >
                <LifeBuoy className="w-3.5 h-3.5" />
                {arabic ? 'إنقاذ Guardian' : 'Guardian Rescue'}
              </button>
              <button
                type="button"
                data-testid="toggle-scan-alt-btn"
                onClick={() => setShowAltScanner((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 hover:border-emerald-500/50 bg-zinc-900 px-3 py-2 text-xs font-bold text-zinc-200 cursor-pointer shrink-0"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-400" />
                {arabic ? 'مسح منتج آخر كبديل' : 'Scan Another Alternative'}
              </button>
            </div>
          </div>
        )}

        {/* Unified Currency, Exact Budget Input & Active Restrictions */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={currency}
            onChange={(e) => setCurrencyValue(e.target.value as Currency)}
            aria-label="Session Currency"
            className="rounded-xl border border-zinc-800 bg-black px-2.5 py-1.5 text-xs font-bold text-white"
          >
            <option value="AED">AED</option>
            <option value="USD">USD</option>
            <option value="GBP">GBP</option>
            <option value="INR">INR</option>
          </select>
          <span className="text-zinc-400 font-semibold">{arabic ? 'ميزانية الجلسة:' : 'Budget:'}</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={maxBudget !== null ? String(maxBudget) : budgetDraft}
            onChange={(e) => {
              const raw = e.target.value
              setBudgetDraft(raw)
              if (raw.trim() === '') {
                setBudgetValue(null)
              } else {
                const n = Number(raw)
                if (Number.isFinite(n) && n >= 0) {
                  invalidate()
                  if (onBudgetChange) onBudgetChange(Number(n.toFixed(2)))
                  else setLocalMaxBudget(Number(n.toFixed(2)))
                }
              }
            }}
            placeholder={arabic ? 'غير محدد' : 'Unset'}
            aria-label="Session Budget"
            className="w-24 rounded-xl border border-zinc-700 bg-black px-2.5 py-1.5 text-xs font-bold text-white"
          />
          {(['egg', 'peanut', 'milk', 'gluten', 'soy', 'tree_nut', 'halal', 'swaminarayan', 'jain'] as Constraint[]).map((c) => {
            const on = constraints.includes(c)
            return (
              <button
                key={c}
                type="button"
                onClick={() => toggleRule(c)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold border capitalize cursor-pointer ${
                  on ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300' : 'border-zinc-800 text-zinc-400'
                }`}
              >
                {c === 'halal' ? 'Halal' : c === 'swaminarayan' ? 'Swaminarayan' : c === 'jain' ? 'Jain' : `Avoid ${c.replace('_', ' ')}`}
              </button>
            )
          })}
        </div>

        {mode === 'LIVE_PRODUCT' && (liveBusy || liveStatus) && (
          <div
            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
              executionStatus === 'PROVIDER_TIMEOUT' || executionStatus === 'PROVIDER_UNAVAILABLE'
                ? 'border-red-500/45 bg-red-950/20 text-red-100'
                : rescueActivated || executionStatus === 'PARTIAL_RESULTS'
                ? 'border-amber-500/40 bg-amber-950/20 text-amber-100'
                : 'border-zinc-800 bg-black text-zinc-200'
            }`}
          >
            {liveBusy && liveStage && (
              <p className="text-[11px] font-bold text-emerald-300 flex items-center gap-1.5">
                <RefreshCw className="w-3 h-3 animate-spin" />
                {liveStage}
              </p>
            )}
            {liveStatus && <p className="font-semibold">{liveStatus}</p>}
            {liveHonestSummary && <p className="text-[11px] text-zinc-300">{liveHonestSummary}</p>}
            {(completedSources.length > 0 || incompleteProviders.length > 0 || searchDurationMs !== null) && (
              <p className="text-[10px] text-zinc-400">
                {completedSources.length > 0 ? `Completed sources: ${completedSources.join(' · ')}` : `Sources: ${sourcesConsulted.join(' · ')}`}
                {incompleteProviders.length > 0 ? ` · Incomplete/timed out: ${incompleteProviders.join(', ')}` : ''}
                {rescuePasses.length > 0 ? ` · Passes: [${rescuePasses.join(', ')}]` : ''}
                {searchDurationMs !== null ? ` · ${searchDurationMs}ms` : ''}
              </p>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              {hasMoreResults && nextCursor !== null && !liveBusy && (
                <button
                  type="button"
                  onClick={() => runLiveSearch(true, nextCursor)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-[10px] font-extrabold text-emerald-200 cursor-pointer"
                >
                  <Search className="w-3 h-3" />
                  {arabic ? 'ابحث عن بدائل إضافية' : `Search more alternatives (Batch ${nextCursor + 1})`}
                </button>
              )}
              {!liveBusy && (
                <button
                  type="button"
                  onClick={() => setShowAltScanner((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 hover:border-emerald-500/50 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
                >
                  <Camera className="w-3 h-3 text-emerald-400" />
                  {arabic ? 'مسح منتج آخر كبديل' : 'Scan another product as an alternative'}
                </button>
              )}
              {!liveBusy && swapResult && swapResult.researchLeads.length > 0 && (
                <button
                  type="button"
                  data-testid="jump-verify-price-btn"
                  onClick={() => {
                    if (readyToPriceCount > 0) setOnlyReadyPriceLeads(true)
                    if (typeof document !== 'undefined') {
                      document.getElementById('needs-verification-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 px-2.5 py-1 text-[10px] font-extrabold text-emerald-200 cursor-pointer"
                >
                  <DollarSign className="w-3 h-3 text-emerald-400" />
                  {readyToPriceCount > 0
                    ? arabic
                      ? `تأكيد السعر (${readyToPriceCount} جاهز بدون حساسية)`
                      : `Verify & Add ${currency} Price (${readyToPriceCount} allergen-clear)`
                    : arabic
                    ? `عرض عناصر التحقق (${swapResult.researchLeads.length})`
                    : `Review & Add ${currency} Price (${swapResult.researchLeads.length})`}
                </button>
              )}
              {!liveBusy && activeOriginalProduct && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingPriceId(activeOriginalProduct.id)
                    setEditingPriceVal(activeOriginalProduct.price != null ? String(activeOriginalProduct.price) : '')
                    setEditingPriceCur(activeOriginalProduct.currency === 'INR' || activeOriginalProduct.currency === 'USD' || activeOriginalProduct.currency === 'GBP' || activeOriginalProduct.currency === 'AED' ? activeOriginalProduct.currency : currency)
                    if (typeof document !== 'undefined') {
                      document.getElementById('original-product-card')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 hover:border-emerald-500/50 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer"
                >
                  <DollarSign className="w-3 h-3 text-emerald-400" />
                  {activeOriginalProduct.price != null
                    ? arabic ? 'تعديل سعر المنتج الأصلي' : `Edit Original Price (${activeOriginalProduct.currency || currency} ${activeOriginalProduct.price.toFixed(2)})`
                    : arabic ? 'إضافة سعر المنتج الأصلي' : `Add Original ${currency} Price`}
                </button>
              )}
            </div>
          </div>
        )}

        {mode === 'LIVE_PRODUCT' && showAltScanner && (
          <div data-testid="alt-scanner-drawer" className="rounded-2xl border border-emerald-500/35 bg-black p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-extrabold text-emerald-300">
                {arabic ? 'فحص منتج حقيقي ثانٍ ومقارنته مع المنتج الأصلي' : 'Scan Another Product as an Alternative (Side-by-Side Real Comparison)'}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <label className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-950/30 px-2.5 py-1 text-[10px] font-bold text-emerald-200 cursor-pointer">
                  <Camera className="w-3 h-3" />
                  {altOcrBusy ? 'Reading OCR...' : 'Camera Capture'}
                  <input type="file" accept="image/*" capture="environment" onChange={handleAltPhotoUpload} className="hidden" />
                </label>
                <label className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[10px] font-bold text-zinc-200 cursor-pointer">
                  <Camera className="w-3 h-3 text-emerald-400" />
                  Upload Label Image
                  <input type="file" accept="image/*" onChange={handleAltPhotoUpload} className="hidden" />
                </label>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <input
                value={altName}
                onChange={(e) => setAltName(e.target.value)}
                placeholder="Alternative product name"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
              />
              <input
                value={altBrand}
                onChange={(e) => setAltBrand(e.target.value)}
                placeholder="Brand (optional)"
                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
              />
              <div className="flex gap-1">
                <input
                  value={altBarcode}
                  onChange={(e) => setAltBarcode(e.target.value)}
                  placeholder="Barcode (optional)"
                  className="flex-1 min-w-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
                />
                <button
                  type="button"
                  disabled={altLookupBusy}
                  onClick={runAltBarcodeLookup}
                  className="rounded-lg border border-emerald-500/40 bg-zinc-900 hover:bg-zinc-800 disabled:opacity-50 px-2 py-1 text-[10px] font-bold text-emerald-300 cursor-pointer shrink-0"
                >
                  {altLookupBusy ? '...' : 'Lookup'}
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={altPrice}
                  onChange={(e) => setAltPrice(e.target.value)}
                  placeholder={`Price (${altCurrency})`}
                  className="flex-1 min-w-0 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
                />
                <select
                  value={altCurrency}
                  onChange={(e) => setAltCurrency(e.target.value as Currency)}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-white"
                >
                  <option value="AED">AED</option>
                  <option value="USD">USD</option>
                  <option value="GBP">GBP</option>
                  <option value="INR">INR</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <textarea
                rows={2}
                value={altIngredients}
                onChange={(e) => setAltIngredients(e.target.value)}
                placeholder="Paste exact alternative ingredients list..."
                className="sm:col-span-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
              />
              <div className="space-y-1.5">
                <input
                  value={altQuantity}
                  onChange={(e) => setAltQuantity(e.target.value)}
                  placeholder="Net weight / size (e.g. 100g)"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
                />
                <input
                  value={altPrecautionaryStmt}
                  onChange={(e) => setAltPrecautionaryStmt(e.target.value)}
                  placeholder="Precautionary statement (optional)"
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input
                value={altAllergenStmt}
                onChange={(e) => setAltAllergenStmt(e.target.value)}
                placeholder="Allergen declaration (e.g. Contains: None declared / Contains: Soy)"
                className="flex-1 min-w-[200px] rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-white"
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={altLabelComplete}
                  onChange={(e) => setAltLabelComplete(e.target.checked)}
                  className="accent-emerald-500"
                />
                Confirm label complete &amp; readable
              </label>
              <button
                type="button"
                data-testid="submit-alt-scan-btn"
                onClick={submitScannedAlternative}
                className="rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-1.5 text-[11px] font-black cursor-pointer"
              >
                Evaluate Alternative
              </button>
            </div>
            {altError && <p className="text-red-300 font-semibold">{altError}</p>}
          </div>
        )}
      </div>

      {/* Prompt when LIVE MODE is hydrating or has no scanned/loaded original product yet */}
      {mode === 'LIVE_PRODUCT' && !activeOriginalProduct && isHydratingSession && (
        <div className="rounded-3xl border border-zinc-800 bg-zinc-950 p-6 flex items-center gap-3 text-xs text-zinc-300">
          <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />
          {arabic ? 'جارٍ استعادة جلسة التسوق المحفوظة...' : 'Restoring shopping session...'}
        </div>
      )}
      {mode === 'LIVE_PRODUCT' && !activeOriginalProduct && !isHydratingSession && (
        <div className="rounded-3xl border border-emerald-500/30 bg-zinc-950 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-400" />
              {arabic ? 'لا يوجد منتج أصلي محدد بعد' : 'No real original product loaded yet'}
            </h3>
            <p className="text-xs text-zinc-400 max-w-xl">
              {arabic
                ? 'في الوضع المباشر، لا نستخدم بسكويتًا تجريبيًا. أدخل رمز باركود أعلاه أو امسح منتجًا في السيناريو E.'
                : 'In LIVE MODE we never substitute a synthetic biscuit. Enter a real barcode above (e.g. 3017620422003), or scan/enter your product in Scenario E.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {onRequestScanOriginal && (
              <button
                type="button"
                onClick={onRequestScanOriginal}
                className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-3.5 py-2 text-xs font-black cursor-pointer"
              >
                {arabic ? 'مسح منتج في السيناريو E' : 'Scan Product (Scenario E)'}
              </button>
            )}
            <button
              type="button"
              onClick={() => switchMode('GUIDED_DEMO')}
              className="rounded-xl border border-zinc-700 hover:border-emerald-500/50 text-zinc-200 px-3.5 py-2 text-xs font-bold cursor-pointer"
            >
              {arabic ? 'تجربة العرض الإرشادي' : 'Try Guided Demo'}
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Comparison: Original vs Selected Replacement */}
      {swapResult && activeOriginalProduct && (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div id="original-product-card" className="rounded-2xl border border-red-500/35 bg-red-950/15 p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-red-300">
                  {mode === 'LIVE_PRODUCT'
                    ? arabic ? 'المنتج الأصلي الفعلي' : 'Actual Scanned / Original Product'
                    : arabic ? 'المنتج الأصلي (اصطناعي)' : 'Original Product (Synthetic Demo)'}
                </span>
                <span className="rounded-full bg-red-500/15 border border-red-500/40 px-2.5 py-0.5 text-[10px] font-black text-red-300 uppercase">
                  {swapResult.originalEvaluation.status.replace('_', ' ')}
                </span>
              </div>
              <div className="flex gap-3">
                {activeOriginalProduct.imageUrl && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={activeOriginalProduct.imageUrl}
                    alt={activeOriginalProduct.name}
                    className="w-16 h-16 rounded-xl object-cover border border-zinc-800 bg-black shrink-0"
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <h3 className="text-base font-extrabold text-white truncate">{activeOriginalProduct.name}</h3>
                  <p className="text-xs text-zinc-400">
                    {activeOriginalProduct.price != null
                      ? `${activeOriginalProduct.currency || activeOriginalProduct.priceEvidence?.originalCurrency || 'UNVERIFIED'} ${activeOriginalProduct.price.toFixed(2)}`
                      : 'PRICE_MISSING'}
                    {activeOriginalProduct.quantityText
                      ? ` · ${activeOriginalProduct.quantityText}`
                      : activeOriginalProduct.quantityGrams
                      ? ` · ${activeOriginalProduct.quantityGrams}g`
                      : ''}
                    {activeOriginalProduct.barcode ? ` · EAN ${activeOriginalProduct.barcode}` : ''}
                  </p>
                </div>
              </div>
              <p className="text-xs text-red-200 font-semibold">{swapResult.detectedConflictSummary}</p>
              <p className="text-[11px] text-zinc-400 line-clamp-3">
                {activeOriginalProduct.ingredients || 'Ingredient text missing — confirm physical package.'}
              </p>
              {renderPriceVerifyBox(
                activeOriginalProduct,
                activeOriginalProduct.price != null ? 'USER_CONFIRMED' : 'PRICE_MISSING'
              )}
            </div>

            <div className="rounded-2xl border border-emerald-500/40 bg-zinc-950 p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 inline-flex items-center gap-1">
                  <ArrowRight className="w-3 h-3" />
                  {arabic ? 'البديل الموصى به' : 'Selected Guardian Smart Swap'}
                </span>
                {selectedSwap && (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 uppercase">
                    {formatPriceStatusBadge(selectedSwap.priceEvidenceStatus)}
                  </span>
                )}
              </div>
              {selectedSwap ? (
                <>
                  <div className="flex gap-3">
                    {selectedSwap.product.imageUrl && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={selectedSwap.product.imageUrl}
                        alt={selectedSwap.product.name}
                        className="w-16 h-16 rounded-xl object-cover border border-zinc-800 bg-black shrink-0"
                      />
                    )}
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-base font-extrabold text-white">{selectedSwap.product.name}</h3>
                      <p className="text-xs text-zinc-300">
                        {selectedSwap.evaluation.price != null
                          ? `${selectedSwap.evaluation.currency} ${selectedSwap.evaluation.price.toFixed(2)}`
                          : 'PRICE_MISSING'}
                        {selectedSwap.product.quantityText
                          ? ` · ${selectedSwap.product.quantityText}`
                          : selectedSwap.product.quantityGrams
                          ? ` · ${selectedSwap.product.quantityGrams}g`
                          : ''}
                        {selectedSwap.savingsAmount != null && (
                          <span className="text-emerald-400 font-bold">
                            {' '}· Saves {selectedSwap.evaluation.currency} {selectedSwap.savingsAmount.toFixed(2)}
                          </span>
                        )}
                      </p>
                      {selectedSwap.unitPriceDisplay && (
                        <p className="text-[11px] text-emerald-300 font-semibold">
                          {selectedSwap.unitPriceDisplay}
                          {selectedSwap.unitPriceSavingsLabel ? ` · ${selectedSwap.unitPriceSavingsLabel}` : ''}
                        </p>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-emerald-200">{selectedSwap.reasonForRecommendation}</p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {selectedSwap.provenanceTags.map((tag) => (
                      <span key={tag} className="rounded border border-zinc-700 bg-black px-1.5 py-0.5 text-[9.5px] font-bold text-zinc-300">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800">
                    {selectedSwap.retailerSearchLinks.slice(0, 3).map((link) => (
                      <a
                        key={link.label}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-bold ${link.colorClass}`}
                        title="Retailer search link (not live stock)"
                      >
                        {link.label} <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ))}
                    {selectedSwap.product.sourceUrl && (
                      <a
                        href={selectedSwap.product.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-black px-2 py-0.5 text-[10px] font-bold text-zinc-300"
                      >
                        Source <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-zinc-400">
                  {mode === 'LIVE_PRODUCT'
                    ? 'No eligible replacement qualified under your exact session rules and budget. Click "Guardian Rescue" above or confirm shelf prices on leads under "Needs Verification".'
                    : 'No compliant alternative qualified under current restrictions and budget.'}
                </p>
              )}
            </div>
          </div>

          {/* Collapsible Live Evidence & Guardian Rescue Timeline */}
          <div className="rounded-2xl border border-zinc-800 bg-black p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                {arabic ? 'الجدول الزمني الفعلي للتنفيذ' : 'Live Execution Timeline'} · {swapResult.duplicatesRemoved} duplicate(s) removed
                {(swapResult.replanningTriggered || rescueActivated) ? ' · GUARDIAN RESCUE ACTIVE' : ''}
              </p>
              {liveEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowEvidenceDrawer((v) => !v)}
                  className="text-[10px] font-bold text-emerald-300 underline cursor-pointer"
                >
                  {showEvidenceDrawer ? 'Hide Structured Log' : `Judge Evidence Log (${liveEvents.length})`}
                </button>
              )}
            </div>
            {swapResult.timeline.map((ev) => (
              <p key={ev.step} className="text-zinc-300">
                <strong className="text-emerald-400">[{ev.step}]</strong> {ev.message}
              </p>
            ))}
            {showEvidenceDrawer && liveEvents.length > 0 && (
              <div className="pt-2 border-t border-zinc-800 space-y-1 text-[11px] font-mono text-zinc-400">
                {liveEvents.map((e) => (
                  <p key={e.eventId}>
                    P{e.passNumber ?? 0} · {e.tool} · {e.action} · {e.resultCount} hit(s) · {e.durationMs}ms · {e.outcome} ({e.recoveryStatus})
                  </p>
                ))}
              </div>
            )}
          </div>

          {/* Four-Bucket Results with Inline Price Verification */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-zinc-950 p-4 space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                {arabic
                  ? `البدائل المؤهلة المختارة (${swapResult.recommended.length})`
                  : `Eligible Comparison Candidates (${swapResult.recommended.length})`}
              </h3>
              {swapResult.recommended.length === 0 ? (
                <div className="space-y-2 text-xs text-zinc-400">
                  <p className="font-semibold text-zinc-200">
                    {arabic
                      ? 'لم يتم التحقق من بديل مطابق لمتطلباتك الحالية.'
                      : 'No replacement has been verified under your current requirements.'}
                  </p>
                  {liveHonestSummary && <p className="text-[11px] text-amber-200/90">{liveHonestSummary}</p>}
                  <p className="text-[11px] text-zinc-400">
                    {arabic
                      ? 'الخطوات التالية: أضف السعر المحلي للمنتجات تحت "بحاجة للتحقق"، أو امسح منتجًا بديلاً مباشرة، دون تخفيف أي قيود.'
                      : 'Next steps: 1) Confirm local shelf price on leads under "Needs Verification", 2) Click "Scan Another Alternative" above to test a real shelf product, or 3) Enable Tier 3 adjacent formats separately. Restrictions are never relaxed.'}
                  </p>
                  <label className="inline-flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={allowAdjacentFormats}
                      onChange={(e) => setAllowAdjacentFormats(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    {arabic ? 'السماح بعرض صيغ منتجات مجاورة منفصلة (Tier 3)' : 'Include other product formats separately (Tier 3)'}
                  </label>
                </div>
              ) : (
                swapResult.recommended.map((c) => (
                  <div
                    key={c.product.id}
                    className={`rounded-xl border p-3 transition ${
                      selectedSwap?.product.id === c.product.id
                        ? 'border-emerald-500 bg-emerald-950/20'
                        : 'border-zinc-800 bg-black hover:border-zinc-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        invalidate()
                        setSelectedSwapId(c.product.id)
                      }}
                      className="w-full text-start cursor-pointer"
                    >
                      <div className="flex justify-between gap-2 text-xs font-bold text-white">
                        <span>{c.product.name}</span>
                        <span className="text-emerald-400 shrink-0">
                          {formatPriceEvidenceDisplay({
                            amount: c.product.price ?? null,
                            currency: c.product.currency ?? null,
                            priceEvidence: c.product.priceEvidence ?? null,
                            shoppingCurrency: currency,
                          }).primaryLabel}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 mt-0.5">{c.reasonForRecommendation}</p>
                      <p className="text-[10px] text-zinc-500 mt-0.5">
                        {formatPriceStatusBadge(c.priceEvidenceStatus)}
                        {c.similarityScore > 0 ? ` · Similarity ${Math.round(c.similarityScore * 100)}%` : ''}
                      </p>
                    </button>
                    {renderPriceVerifyBox(c.product, c.priceEvidenceStatus)}
                  </div>
                ))
              )}
              {swapResult.additionalAlternatives.length > 0 && (
                <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                  <p className="text-[10px] font-bold uppercase text-emerald-300">
                    Additional Eligible Alternatives ({swapResult.additionalAlternatives.length})
                  </p>
                  {swapResult.additionalAlternatives.map((c) => (
                    <button
                      key={c.product.id}
                      type="button"
                      onClick={() => {
                        invalidate()
                        setSelectedSwapId(c.product.id)
                      }}
                      className="w-full text-start rounded-lg border border-zinc-800 bg-black px-3 py-2 flex justify-between text-xs text-zinc-200 cursor-pointer"
                    >
                      <span>{c.product.name}</span>
                      <span className="text-emerald-400 font-bold">
                        {formatPriceEvidenceDisplay({
                          amount: c.product.price ?? null,
                          currency: c.product.currency ?? null,
                          priceEvidence: c.product.priceEvidence ?? null,
                          shoppingCurrency: currency,
                        }).primaryLabel}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
              {swapResult.researchLeads.length > 0 && (
                <div id="needs-verification-panel" className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Needs Verification ({displayedResearchLeads.length}{onlyReadyPriceLeads && readyToPriceCount > 0 ? ` of ${swapResult.researchLeads.length}` : ''})
                    </h3>
                    {readyToPriceCount > 0 && (
                      <button
                        type="button"
                        data-testid="toggle-ready-price-leads-btn"
                        onClick={() => setOnlyReadyPriceLeads((v) => !v)}
                        className={`rounded-lg border px-2 py-0.5 text-[10px] font-extrabold cursor-pointer ${
                          onlyReadyPriceLeads
                            ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200'
                            : 'border-zinc-700 bg-black text-zinc-300 hover:border-emerald-500/45'
                        }`}
                      >
                        {onlyReadyPriceLeads
                          ? arabic ? `عرض الكل (${swapResult.researchLeads.length})` : `Show All (${swapResult.researchLeads.length})`
                          : arabic ? `جاهز لإضافة السعر فقط (${readyToPriceCount})` : `Ready to Add Price Only (${readyToPriceCount})`}
                      </button>
                    )}
                  </div>
                  {displayedResearchLeads.slice(0, 25).map((c) => {
                    const isAllergenClear = isReadyToPriceLead(c)
                    return (
                    <div key={c.product.id} className={`rounded-xl border p-2.5 text-xs space-y-1 ${isAllergenClear ? 'border-emerald-500/40 bg-emerald-950/15' : 'border-amber-500/30 bg-amber-950/15'}`}>
                      <div className="flex justify-between gap-2">
                        <p className="font-bold text-white">{c.product.name}</p>
                        <span className={`text-[10px] font-bold shrink-0 ${isAllergenClear ? 'text-emerald-300' : 'text-amber-300'}`}>
                          {isAllergenClear ? 'NO CONFLICT · CONFIRM PRICE' : formatPriceStatusBadge(c.priceEvidenceStatus)}
                        </span>
                      </div>
                      {c.categoryRelevance && (
                        <p className="text-[10px] text-zinc-400">
                          {c.categoryRelevance.tier.replace(/_/g, ' ')} · {c.categoryRelevance.explanation}
                        </p>
                      )}
                      <p className="text-[11px] text-amber-200/80">{c.evaluation.reasons[0]}</p>
                      {c.product.priceEvidence?.store && (
                        <p className="text-[10px] text-zinc-400">
                          Observed: {c.product.priceEvidence.originalCurrency} {c.product.priceEvidence.originalAmount} at {c.product.priceEvidence.store} ({c.product.priceEvidence.observedAt || 'undated'})
                        </p>
                      )}
                      {renderPriceVerifyBox(c.product, c.priceEvidenceStatus)}
                    </div>
                  )})}
                </div>
              )}
              {allowAdjacentFormats && swapResult.adjacentAlternatives.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-zinc-800">
                  <h3 className="text-xs font-black uppercase tracking-wider text-sky-300">
                    Other Product Formats ({swapResult.adjacentAlternatives.length}) — Tier 3 Adjacent
                  </h3>
                  {swapResult.adjacentAlternatives.slice(0, 10).map((c) => (
                    <div key={c.product.id} className="rounded-xl border border-zinc-700 bg-black p-2.5 text-xs space-y-1">
                      <p className="font-bold text-white">{c.product.name}</p>
                      <p className="text-[10px] text-zinc-400">{c.categoryRelevance?.explanation}</p>
                      {renderPriceVerifyBox(c.product, c.priceEvidenceStatus)}
                    </div>
                  ))}
                </div>
              )}
              {swapResult.excluded.length > 0 && (
                <div className="space-y-1.5">
                  <h3 className="text-xs font-black uppercase tracking-wider text-red-300 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5" />
                    Excluded ({swapResult.excluded.length})
                  </h3>
                  {swapResult.excluded.map((c) => {
                    const pDisp = formatPriceEvidenceDisplay({
                      amount: c.product.price ?? null,
                      currency: c.product.currency ?? null,
                      priceEvidence: c.product.priceEvidence ?? null,
                      shoppingCurrency: currency,
                    })
                    return (
                      <div key={c.product.id} className="rounded-xl border border-red-500/30 bg-red-950/15 p-2.5 text-xs space-y-1">
                        <div className="flex justify-between gap-2">
                          <p className="font-bold text-white">{c.product.name}</p>
                          <span className={`text-[10px] font-bold shrink-0 ${pDisp.isForeign ? 'text-amber-300' : 'text-red-300'}`}>
                            {pDisp.primaryLabel}
                          </span>
                        </div>
                        {pDisp.secondaryNote && (
                          <p className="text-[10px] text-zinc-400">{pDisp.secondaryNote}</p>
                        )}
                        <p className="text-[11px] text-red-200/80">{c.evaluation.reasons[0]}</p>
                        {renderPriceVerifyBox(c.product, c.priceEvidenceStatus)}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Snapshot-Bound Swap Approval + Final Safety Gate + Quantity */}
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="text-xs text-zinc-400 space-y-1">
              {gateRejectionMsgs.length > 0 ? (
                <div className="text-red-300 font-bold space-y-0.5">
                  {gateRejectionMsgs.map((m, i) => (
                    <p key={i}>• {m}</p>
                  ))}
                </div>
              ) : undoError ? (
                <span role="alert" className="text-amber-300 font-bold">{undoError}</span>
              ) : gatePreview && !gatePreview.ok ? (
                <div className="text-red-300 font-bold space-y-0.5">
                  {gatePreview.messages.map((m, i) => (
                    <p key={i}>• {m}</p>
                  ))}
                </div>
              ) : approvedToBasketNotice ? (
                <span className="text-emerald-400 font-bold inline-flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  {approvedToBasketNotice}
                </span>
              ) : approvalActive && activeApproval ? (
                <span className="text-emerald-400 font-bold inline-flex items-center gap-1.5">
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  Approved ({activeApproval.approvalId}) for {swapQty}× {selectedSwap?.product.name}.
                </span>
              ) : invalidatedId ? (
                <span className="text-amber-300 font-bold">
                  Previous approval ({invalidatedId}) invalidated after edit — fresh approval required.
                </span>
              ) : (
                <span>{swapResult.disclaimer}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {selectedSwap && (
                <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-800 bg-black px-2 py-1 text-xs">
                  <span className="text-zinc-400 text-[10px]">Qty</span>
                  <button
                    type="button"
                    onClick={() => {
                      invalidate()
                      setSwapQty((q) => Math.max(1, q - 1))
                    }}
                    className="px-1.5 font-bold text-white cursor-pointer"
                  >
                    −
                  </button>
                  <span className="w-4 text-center font-black text-white">{swapQty}</span>
                  <button
                    type="button"
                    onClick={() => {
                      invalidate()
                      setSwapQty((q) => Math.min(20, q + 1))
                    }}
                    className="px-1.5 font-bold text-white cursor-pointer"
                  >
                    +
                  </button>
                </div>
              )}
              {canUndo && onUndoLastReplacement && (
                <button
                  type="button"
                  data-testid="undo-swap-panel-btn"
                  disabled={undoDisabled}
                  aria-busy={undoDisabled}
                  onKeyDown={(e) => {
                    if (e.repeat && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      e.stopPropagation()
                    }
                  }}
                  onClick={onUndoLastReplacement}
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 hover:border-amber-500/50 text-zinc-200 px-3 py-2 text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  {arabic ? 'تراجع' : 'Undo Swap'}
                </button>
              )}
              {onOpenBasket && (
                <button
                  type="button"
                  onClick={onOpenBasket}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/10 px-3 py-2 text-xs font-bold cursor-pointer"
                >
                  <ShoppingBasket className="w-3.5 h-3.5" />
                  {arabic ? 'عرض السلة' : 'View Basket'}
                </button>
              )}
              <button
                type="button"
                disabled={!selectedSwap || Boolean(gatePreview && !gatePreview.ok)}
                onClick={() => {
                  if (!selectedSwap || !canApproveShortlist([selectedSwap.product.id]).ok) return
                  const rec = createApprovalRecord(currentSnapshot)
                  // Idempotent double-click guard: same snapshot hash never executes twice
                  if (lastApproveOpRef.current && lastApproveOpRef.current.snapshotHash === rec.snapshotHash) {
                    return
                  }
                  const opId = createOperationId('swap_approve')
                  lastApproveOpRef.current = { snapshotHash: rec.snapshotHash, opId }

                  if (onApproveSwapToBasket) {
                    const out = onApproveSwapToBasket({
                      opId,
                      approvalId: rec.approvalId,
                      expectedSessionRevision: sessionRevision,
                      approvalExpiresAt: rec.expiresAt,
                      original: activeOriginalProduct,
                      replacement: selectedSwap.product,
                      replacementPrice: selectedSwap.evaluation.price,
                      replacementCurrency: selectedSwap.product.currency ?? null,
                      priceStatus: selectedSwap.priceEvidenceStatus,
                      priceSource:
                        selectedSwap.product.priceEvidence?.source ||
                        (selectedSwap.priceEvidenceStatus === 'USER_CONFIRMED'
                          ? 'User-confirmed shelf price'
                          : selectedSwap.product.evidenceSource),
                      quantity: swapQty,
                    })
                    if (out && !out.ok) {
                      lastApproveOpRef.current = null
                      setGateRejectionMsgs(out.rejectionMessages || ['Approval rejected by safety gate.'])
                      return
                    }
                    setGateRejectionMsgs([])
                    setActiveApproval(rec)
                    setInvalidatedId(null)
                    setApprovedToBasketNotice(
                      `Approved (${rec.approvalId}) & updated basket with ${swapQty}× ${selectedSwap.product.name}.`
                    )
                    // Server-side final gate verification audit (never allows unsafe payload via server endpoint)
                    if (typeof window !== 'undefined') {
                      fetch('/api/guardian/approve', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          opId,
                          processedOpIds: [],
                          expectedSessionRevision: sessionRevision,
                          currentSessionRevision: sessionRevision,
                          originalProductId: activeOriginalProduct.id,
                          originalProduct: activeOriginalProduct,
                          allowAdjacentFormats,
                          replacement: selectedSwap.product,
                          replacementPrice: selectedSwap.evaluation.price,
                          replacementCurrency: selectedSwap.product.currency ?? null,
                          priceStatus: selectedSwap.priceEvidenceStatus,
                          quantity: swapQty,
                          activeConstraints: constraints,
                          shoppingCurrency: currency,
                          itemBudgetCap: controlledItemBudgetCap,
                          basketBudget: maxBudget,
                          existingBasketOtherMinor,
                          approvalExpiresAt: rec.expiresAt,
                        }),
                      })
                        .then(async (r) => {
                          if (r.status === 422) {
                            const j = await r.json().catch(() => ({}))
                            setGateRejectionMsgs(
                              Array.isArray(j.messages) && j.messages.length > 0
                                ? j.messages
                                : ['Server safety gate rejected approval.']
                            )
                            onUndoLastReplacement?.()
                          }
                        })
                        .catch(() => undefined)
                    }
                  } else {
                    setGateRejectionMsgs([])
                    setActiveApproval(rec)
                    setInvalidatedId(null)
                    setApprovedToBasketNotice(`Approved & locally staged (${rec.approvalId}) for ${swapQty}× ${selectedSwap.product.name}.`)
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-black px-4 py-2 text-xs font-black cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {onApproveSwapToBasket
                  ? arabic ? 'اعتماد وإضافة للسلة' : 'Approve & Update Basket'
                  : arabic ? 'اعتماد هذا البديل' : 'Approve Selected Swap'}
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
