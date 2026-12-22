'use client'

import React, { useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react'
import {
  runGuardianSmartSwap,
  type SmartSwapCandidate,
  type SwapProductInput,
} from '@/lib/guardian-agent/smart-swap-engine'
import {
  canApproveShortlist,
  createApprovalRecord,
  isApprovalValidForSnapshot,
  type ApprovalRecord,
} from '@/lib/guardian-agent/approval'
import {
  SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
  SYNTHETIC_SWAP_PASS1,
  SYNTHETIC_SWAP_PASS2,
} from '@/data/dubai-smart-swap-fixtures'
import type { Constraint, Currency } from '@/lib/guardian-agent/orchestrator/types'

export interface SmartSwapPanelProps {
  arabic?: boolean
  currency?: Currency
  defaultMode?: 'GUIDED_DEMO' | 'LIVE_PRODUCT'
}

export function SmartSwapPanel({
  arabic = false,
  currency: initialCurrency = 'AED',
  defaultMode = 'GUIDED_DEMO',
}: SmartSwapPanelProps) {
  const [mode, setMode] = useState<'GUIDED_DEMO' | 'LIVE_PRODUCT'>(defaultMode)
  const [maxBudget, setMaxBudget] = useState<number>(25)
  const [constraints, setConstraints] = useState<Constraint[]>(['egg', 'peanut'])
  const [liveQuery, setLiveQuery] = useState('chocolate biscuit')
  const [liveResults, setLiveResults] = useState<SwapProductInput[]>([])
  const [liveStatus, setLiveStatus] = useState<string>('')
  const [liveBusy, setLiveBusy] = useState(false)
  const [selectedSwapId, setSelectedSwapId] = useState<string | null>(null)
  const [activeApproval, setActiveApproval] = useState<ApprovalRecord | null>(null)
  const [invalidatedId, setInvalidatedId] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)

  const invalidate = () => {
    setActiveApproval((prev) => {
      if (prev) setInvalidatedId(prev.approvalId)
      return null
    })
  }

  const runLiveSearch = async () => {
    const q = liveQuery.trim()
    if (!q) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setLiveBusy(true)
    setLiveStatus(arabic ? 'جاري البحث في المصادر العامة المعتمدة...' : 'Querying Open Food Facts & internal reviewed catalog...')
    setLiveResults([])
    setSelectedSwapId(null)
    invalidate()

    try {
      const res = await fetch(
        `/api/guardian/public-search?q=${encodeURIComponent(q)}&currency=${encodeURIComponent(initialCurrency)}`,
        { signal: controller.signal }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !Array.isArray(json?.products)) {
        setLiveStatus(
          arabic
            ? 'تعذر الاتصال بخدمة البحث المباشر. لن يتم استبدالها ببيانات تجريبية صامتة.'
            : 'Live catalog search unavailable. Zero synthetic products substituted — retry or switch explicitly to Guided Demo.'
        )
        return
      }
      if (json.products.length === 0) {
        setLiveStatus(
          arabic
            ? `لم تُعثر على منتجات مطابقة للاستعلام "${q}".`
            : `0 live records returned for "${q}". Zero synthetic products substituted.`
        )
        return
      }
      const mapped: SwapProductInput[] = json.products.map((p: Record<string, unknown>) => ({
        id: String(p.id || ''),
        barcode: p.barcode ? String(p.barcode) : undefined,
        name: String(p.name || 'Unnamed Product'),
        brand: p.brand ? String(p.brand) : undefined,
        ingredients: String(p.ingredients || ''),
        allergenStatement: String(p.allergenStatement || ''),
        labelComplete: Boolean(p.labelComplete),
        evidenceSource: String(p.evidenceSource || 'Open Food Facts (Crowdsourced Public Database)'),
        sourceType: (p.sourceType as SwapProductInput['sourceType']) || 'OPEN_FOOD_FACTS_PUBLIC',
        verificationStatus: (p.verificationStatus as SwapProductInput['verificationStatus']) || 'UNVERIFIED_CROWDSOURCED',
        evidenceLimitations: Array.isArray(p.evidenceLimitations)
          ? p.evidenceLimitations.map(String)
          : ['Crowdsourced public record — always verify the physical label.'],
        price: typeof p.price === 'number' && Number.isFinite(p.price) ? p.price : undefined,
        currency: typeof p.currency === 'string' && p.currency ? (p.currency as Currency) : undefined,
        priceProvenance:
          typeof p.price === 'number' && Number.isFinite(p.price) ? 'CATALOGUE_PRICE' : 'PRICE_UNKNOWN',
        availabilityStatus: 'AVAILABILITY_UNKNOWN',
        retrievedAt: p.retrievedAt ? String(p.retrievedAt) : undefined,
      }))
      setLiveResults(mapped)
      setLiveStatus(
        arabic
          ? `تم جلب ${mapped.length} منتج(ات) مباشرة (أُزيل ${json.duplicatesRemoved || 0} مكرر). تحقق من السعر والملصق الفعلي.`
          : `Retrieved ${mapped.length} live unique record(s) from public catalogs (${json.duplicatesRemoved || 0} duplicate(s) removed). Verify shelf price & physical label.`
      )
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') return
      setLiveStatus(
        arabic
          ? 'فشل الاتصال بالشبكة أثناء البحث المباشر.'
          : 'Network error during live catalog lookup. Zero synthetic products substituted.'
      )
    } finally {
      setLiveBusy(false)
    }
  }

  const swapResult = useMemo(() => {
    const pass1 = mode === 'GUIDED_DEMO' ? SYNTHETIC_SWAP_PASS1 : liveResults
    const pass2 = mode === 'GUIDED_DEMO' ? SYNTHETIC_SWAP_PASS2 : []
    return runGuardianSmartSwap({
      runId: mode === 'GUIDED_DEMO' ? 'smart-swap-demo-230' : 'smart-swap-live-230',
      mode,
      originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
      pass1Candidates: pass1,
      pass2Candidates: pass2,
      constraints,
      currency: initialCurrency,
      maxBudget,
      budgetOperator: 'lte',
      targetCount: 3,
      enableReplanning: mode === 'GUIDED_DEMO',
    })
  }, [mode, liveResults, constraints, initialCurrency, maxBudget])

  const selectedSwap: SmartSwapCandidate | null = useMemo(() => {
    const all = [...swapResult.recommended, ...swapResult.additionalAlternatives]
    return all.find((x) => x.product.id === selectedSwapId) || swapResult.recommended[0] || null
  }, [swapResult, selectedSwapId])

  const currentSnapshot = useMemo(
    () => ({
      userId: 'demo-reviewer',
      runId: swapResult.runId,
      goal: `Smart Swap ${mode} up to ${initialCurrency} ${maxBudget}`,
      productIds: [swapResult.originalEvaluation.id, ...(selectedSwap ? [selectedSwap.product.id] : [])],
      evidenceVersions: ['v2.3.0'],
      constraints,
      budget: maxBudget,
      budgetOperator: 'lte' as const,
      budgetScope: 'per_item' as const,
      currency: initialCurrency,
      shortlist: selectedSwap ? [selectedSwap.product.id] : [],
      totalMinor: selectedSwap?.evaluation.price != null ? Math.round(selectedSwap.evaluation.price * 100) : null,
    }),
    [swapResult.runId, swapResult.originalEvaluation.id, mode, initialCurrency, maxBudget, selectedSwap, constraints]
  )

  const approvalActive = useMemo(
    () => isApprovalValidForSnapshot(activeApproval, currentSnapshot),
    [activeApproval, currentSnapshot]
  )

  const toggleRule = (c: Constraint) => {
    invalidate()
    setConstraints((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
  }

  return (
    <section className="space-y-5">
      {/* Header & Mode Separation */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-950 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold flex items-center gap-2 text-white">
              <Sparkles className="w-5 h-5 text-emerald-400" />
              {arabic
                ? 'Guardian Smart Swap 2.3.0 — البديل الذكي المعتمد بالأدلة'
                : 'Guardian Smart Swap 2.3.0 — Scan to Verified Alternative'}
            </h2>
            <p className="text-xs text-zinc-400 max-w-2xl">
              {arabic
                ? 'يكتشف التعارض في المنتج الأصلي، يبحث في البدائل، يزيل التكرار، يتحقق حتميًا، يعيد التخطيط عند النقص، ويطلب موافقتك قبل الحفظ.'
                : 'Detects ingredient conflicts, deduplicates alternatives, runs deterministic safety & budget verification, replans on shortfall, and requires explicit approval.'}
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-zinc-800 bg-black p-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                invalidate()
                setMode('GUIDED_DEMO')
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                mode === 'GUIDED_DEMO' ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {arabic ? 'عرض إرشادي (اصطناعي)' : 'Guided Demo (Synthetic)'}
            </button>
            <button
              type="button"
              onClick={() => {
                invalidate()
                setMode('LIVE_PRODUCT')
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                mode === 'LIVE_PRODUCT' ? 'bg-emerald-500 text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {arabic ? 'بحث مباشر (Open Food Facts)' : 'Live Catalog Search'}
            </button>
          </div>
        </div>

        {/* Mode Notice */}
        <div
          className={`rounded-xl border px-3.5 py-2 text-[11px] font-semibold ${
            mode === 'GUIDED_DEMO'
              ? 'border-amber-500/35 bg-amber-950/20 text-amber-200'
              : 'border-emerald-500/35 bg-emerald-950/20 text-emerald-200'
          }`}
        >
          {mode === 'GUIDED_DEMO'
            ? arabic
              ? 'بيانات العرض الإرشادي: SYNTHETIC_DEMONSTRATION_PRODUCT معلنة بوضوح (لا تُستخدم أبدًا كبديل صامت للبحث المباشر).'
              : 'GUIDED DEMO: Uses clearly labeled SYNTHETIC_DEMONSTRATION_PRODUCT records with Pass 1 → Pass 2 replanning and intentional duplicate barcode removal.'
            : arabic
            ? 'الوضع المباشر: يجلب بيانات Open Food Facts العامة الحقيقية. الأسعار والتوافر غير المؤكدة تظهر بوضوح كـ PRICE_UNKNOWN و AVAILABILITY_UNKNOWN.'
            : 'LIVE PRODUCT MODE: Queries real Open Food Facts public records. Never injects synthetic fallbacks when live calls return empty or lack prices.'}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {mode === 'LIVE_PRODUCT' && (
            <div className="flex items-center gap-2 flex-1 min-w-[260px]">
              <input
                value={liveQuery}
                onChange={(e) => setLiveQuery(e.target.value)}
                placeholder={arabic ? 'ابحث عن بديل (مثال: chocolate biscuit)' : 'Search live alternatives (e.g. chocolate biscuit)'}
                className="flex-1 rounded-xl border border-zinc-800 bg-black px-3 py-2 text-xs text-white"
              />
              <button
                type="button"
                disabled={liveBusy}
                onClick={runLiveSearch}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black px-3.5 py-2 text-xs font-black cursor-pointer shrink-0"
              >
                {liveBusy ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                {arabic ? 'بحث مباشر' : 'Search Live'}
              </button>
            </div>
          )}
          <span className="text-zinc-400 font-semibold">{arabic ? 'الحد الأقصى:' : 'Max:'}</span>
          {[15, 20, 25, 40].map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => {
                invalidate()
                setMaxBudget(b)
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-black border cursor-pointer ${
                maxBudget === b
                  ? 'bg-emerald-500 text-black border-emerald-500'
                  : 'border-zinc-800 text-zinc-200 hover:border-emerald-500/50'
              }`}
            >
              {arabic ? `حتى ${initialCurrency} ${b}` : `Up to ${initialCurrency} ${b}`}
            </button>
          ))}
          {(['egg', 'peanut', 'milk', 'gluten'] as Constraint[]).map((c) => {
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
                Avoid {c}
              </button>
            )
          })}
        </div>

        {mode === 'LIVE_PRODUCT' && liveStatus && (
          <div className="rounded-xl border border-zinc-800 bg-black p-3 text-xs text-zinc-200">{liveStatus}</div>
        )}
      </div>

      {/* Original vs Selected Swap Side-by-Side Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-red-500/35 bg-red-950/15 p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-red-300">
              {arabic ? 'المنتج الأصلي (تعارض مكتشف)' : 'Original Scanned Product'}
            </span>
            <span className="rounded-full bg-red-500/15 border border-red-500/40 px-2.5 py-0.5 text-[10px] font-black text-red-300 uppercase">
              {swapResult.originalEvaluation.status.replace('_', ' ')}
            </span>
          </div>
          <h3 className="text-base font-extrabold text-white">{SYNTHETIC_SWAP_ORIGINAL_BISCUIT.name}</h3>
          <p className="text-xs text-zinc-400">
            {SYNTHETIC_SWAP_ORIGINAL_BISCUIT.currency} {SYNTHETIC_SWAP_ORIGINAL_BISCUIT.price} · {SYNTHETIC_SWAP_ORIGINAL_BISCUIT.quantityGrams}g
            {selectedSwap?.originalUnitPricePer100g != null ? ` (${SYNTHETIC_SWAP_ORIGINAL_BISCUIT.currency} ${selectedSwap.originalUnitPricePer100g}/100g)` : ''}
          </p>
          <p className="text-xs text-red-200 font-semibold">{swapResult.detectedConflictSummary}</p>
          <p className="text-[11px] text-zinc-400">{SYNTHETIC_SWAP_ORIGINAL_BISCUIT.ingredients}</p>
        </div>

        <div className="rounded-2xl border border-emerald-500/40 bg-zinc-950 p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400 inline-flex items-center gap-1">
              <ArrowRight className="w-3 h-3" />
              {arabic ? 'البديل الموصى به' : 'Selected Guardian Smart Swap'}
            </span>
            {selectedSwap && (
              <span className="rounded-full bg-emerald-500/15 border border-emerald-500/40 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 uppercase">
                CANDIDATE
              </span>
            )}
          </div>
          {selectedSwap ? (
            <>
              <h3 className="text-base font-extrabold text-white">{selectedSwap.product.name}</h3>
              <p className="text-xs text-zinc-300">
                {selectedSwap.evaluation.price != null
                  ? `${selectedSwap.evaluation.currency} ${selectedSwap.evaluation.price.toFixed(2)}`
                  : 'PRICE_UNKNOWN'}
                {selectedSwap.product.quantityGrams ? ` · ${selectedSwap.product.quantityGrams}g` : ''}
                {selectedSwap.unitPricePer100g != null ? ` (${selectedSwap.evaluation.currency} ${selectedSwap.unitPricePer100g}/100g)` : ''}
                {selectedSwap.savingsAmount != null && (
                  <span className="text-emerald-400 font-bold">
                    {' '}· Saves {selectedSwap.evaluation.currency} {selectedSwap.savingsAmount.toFixed(2)}
                  </span>
                )}
              </p>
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
              </div>
            </>
          ) : (
            <p className="text-xs text-zinc-400">
              {mode === 'LIVE_PRODUCT'
                ? 'Run a live catalog search above or scan a physical alternative label. Zero synthetic fallbacks are injected in Live mode.'
                : 'No compliant alternative qualified under current restrictions and budget.'}
            </p>
          )}
        </div>
      </div>

      {/* Real Execution Timeline */}
      <div className="rounded-2xl border border-zinc-800 bg-black p-4 space-y-1.5 text-xs">
        <p className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
          {arabic ? 'الجدول الزمني الفعلي للتنفيذ' : 'Actual Execution Timeline'} · {swapResult.duplicatesRemoved} duplicate(s) removed
        </p>
        {swapResult.timeline.map((ev) => (
          <p key={ev.step} className="text-zinc-300">
            <strong className="text-emerald-400">[{ev.step}]</strong> {ev.message}
          </p>
        ))}
      </div>

      {/* Recommended (Top 3) + Additional Alternatives + Research Leads + Excluded */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-zinc-950 p-4 space-y-2.5">
          <h3 className="text-xs font-black uppercase tracking-wider text-emerald-400">
            {arabic
              ? `التوصيات المختارة (${swapResult.recommended.length})`
              : `Recommended Swaps (${swapResult.recommended.length})`}
          </h3>
          {swapResult.recommended.length === 0 ? (
            <p className="text-xs text-zinc-500">None qualified as verified candidates within current rules and budget.</p>
          ) : (
            swapResult.recommended.map((c) => (
              <button
                key={c.product.id}
                type="button"
                onClick={() => {
                  invalidate()
                  setSelectedSwapId(c.product.id)
                }}
                className={`w-full text-start rounded-xl border p-3 transition cursor-pointer ${
                  selectedSwap?.product.id === c.product.id
                    ? 'border-emerald-500 bg-emerald-950/20'
                    : 'border-zinc-800 bg-black hover:border-zinc-600'
                }`}
              >
                <div className="flex justify-between gap-2 text-xs font-bold text-white">
                  <span>{c.product.name}</span>
                  <span className="text-emerald-400 shrink-0">
                    {c.evaluation.price != null ? `${c.evaluation.currency} ${c.evaluation.price}` : 'PRICE_UNKNOWN'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">{c.reasonForRecommendation}</p>
              </button>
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
                    {c.evaluation.currency} {c.evaluation.price}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 space-y-3">
          {swapResult.researchLeads.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Research Leads — Needs Verification ({swapResult.researchLeads.length})
              </h3>
              {swapResult.researchLeads.slice(0, 4).map((c) => (
                <div key={c.product.id} className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-2.5 text-xs">
                  <p className="font-bold text-white">{c.product.name}</p>
                  <p className="text-[11px] text-amber-200/80">{c.evaluation.reasons[0]}</p>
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
              {swapResult.excluded.map((c) => (
                <div key={c.product.id} className="rounded-xl border border-red-500/30 bg-red-950/15 p-2.5 text-xs">
                  <p className="font-bold text-white">{c.product.name}</p>
                  <p className="text-[11px] text-red-200/80">{c.evaluation.reasons[0]}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Snapshot-Bound Swap Approval */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-zinc-400">
          {approvalActive && activeApproval ? (
            <span className="text-emerald-400 font-bold inline-flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              Swap approved · Locally staged ({activeApproval.approvalId}) for {selectedSwap?.product.name}.
            </span>
          ) : invalidatedId ? (
            <span className="text-amber-300 font-bold">
              Previous swap approval ({invalidatedId}) invalidated after selection/budget change.
            </span>
          ) : (
            <span>{swapResult.disclaimer}</span>
          )}
        </div>
        <button
          type="button"
          disabled={!selectedSwap}
          onClick={() => {
            if (!selectedSwap || !canApproveShortlist([selectedSwap.product.id]).ok) return
            const rec = createApprovalRecord(currentSnapshot)
            setActiveApproval(rec)
            setInvalidatedId(null)
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black px-4 py-2 text-xs font-black cursor-pointer shrink-0"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          {arabic ? 'اعتماد هذا البديل' : 'Approve Selected Swap'}
        </button>
      </div>
    </section>
  )
}
