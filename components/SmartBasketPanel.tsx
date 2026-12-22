'use client'

import React, { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  ExternalLink,
  Minus,
  Plus,
  ShieldAlert,
  Star,
  Users,
} from 'lucide-react'
import {
  optimizeSmartBasket,
  getLocalizedRetailerLinks,
  type BasketMemberProfile,
} from '@/lib/guardian-agent/basket-optimizer'
import {
  canApproveShortlist,
  createApprovalRecord,
  isApprovalValidForSnapshot,
  type ApprovalRecord,
  type PersistenceLifecycleState,
} from '@/lib/guardian-agent/approval'
import {
  SYNTHETIC_FAMILY_BASKET_FIXTURES,
  DEFAULT_SYNTHETIC_FAMILY,
} from '@/data/family-basket-fixtures'
import type { Constraint, Currency, ProductEvidence } from '@/lib/guardian-agent/orchestrator/types'

export interface SmartBasketPanelProps {
  arabic?: boolean
  currency?: Currency
  products?: ProductEvidence[]
  initialBudget?: number
  initialMembers?: BasketMemberProfile[]
  onResetSignal?: number
  compact?: boolean
}

const RULE_BADGE_AR: Record<string, string> = {
  halal: 'حلال (تحقق)',
  peanut: 'فول سوداني',
  milk: 'حليب',
  egg: 'بيض',
  gluten: 'جلوتين',
}

export function SmartBasketPanel({
  arabic = false,
  currency: initialCurrency = 'AED',
  products = SYNTHETIC_FAMILY_BASKET_FIXTURES,
  initialBudget = 150,
  initialMembers = DEFAULT_SYNTHETIC_FAMILY,
  compact = false,
}: SmartBasketPanelProps) {
  const [basketMode, setBasketMode] = useState<'family' | 'individual'>('family')
  const [basketBudget, setBasketBudgetRaw] = useState(initialBudget)
  const [perItemCap, setPerItemCapRaw] = useState<string>('')
  const [budgetOperator, setBudgetOperatorRaw] = useState<'lte' | 'lt'>('lte')
  const [basketLowSugar, setBasketLowSugarRaw] = useState(true)
  const [basketAvoidPalm, setBasketAvoidPalmRaw] = useState(false)
  const [customAvoid, setCustomAvoidRaw] = useState('')
  const [basketMembers, setBasketMembersRaw] = useState<BasketMemberProfile[]>(initialMembers)
  const [itemQuantities, setItemQuantitiesRaw] = useState<Record<string, number>>({})
  const [requiredIds, setRequiredIdsRaw] = useState<string[]>([])
  const [activeApproval, setActiveApproval] = useState<ApprovalRecord | null>(null)
  const [lastInvalidatedId, setLastInvalidatedId] = useState<string | null>(null)
  const [lifecycleState, setLifecycleState] = useState<PersistenceLifecycleState>('unapproved')
  const [approvalHistory, setApprovalHistory] = useState<ApprovalRecord[]>([])

  const invalidateApproval = () => {
    setActiveApproval((prev) => {
      if (prev) setLastInvalidatedId(prev.approvalId)
      return null
    })
    setLifecycleState('unapproved')
  }

  const setBasketBudget = (b: number) => {
    if (b !== basketBudget) invalidateApproval()
    setBasketBudgetRaw(b)
  }
  const setPerItemCap = (v: string) => {
    invalidateApproval()
    setPerItemCapRaw(v)
  }
  const setBudgetOperator = (op: 'lte' | 'lt') => {
    if (op !== budgetOperator) invalidateApproval()
    setBudgetOperatorRaw(op)
  }
  const setBasketLowSugar = (fn: (v: boolean) => boolean) => {
    invalidateApproval()
    setBasketLowSugarRaw(fn)
  }
  const setBasketAvoidPalm = (fn: (v: boolean) => boolean) => {
    invalidateApproval()
    setBasketAvoidPalmRaw(fn)
  }
  const setCustomAvoid = (v: string) => {
    invalidateApproval()
    setCustomAvoidRaw(v)
  }

  const toggleMemberConstraint = (memberId: string, c: Constraint) => {
    invalidateApproval()
    setBasketMembersRaw((prev) =>
      prev.map((m) =>
        m.id !== memberId
          ? m
          : {
              ...m,
              constraints: m.constraints.includes(c)
                ? m.constraints.filter((x) => x !== c)
                : [...m.constraints, c],
            }
      )
    )
  }

  const changeQty = (id: string, delta: number) => {
    invalidateApproval()
    setItemQuantitiesRaw((prev) => {
      const next = Math.max(1, Math.min(10, (prev[id] ?? 1) + delta))
      return { ...prev, [id]: next }
    })
  }

  const toggleRequired = (id: string) => {
    invalidateApproval()
    setRequiredIdsRaw((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const activeMembers = useMemo(
    () => (basketMode === 'individual' ? basketMembers.slice(0, 1) : basketMembers),
    [basketMode, basketMembers]
  )

  const customAvoidTokens = useMemo(() => {
    const tokens = customAvoid
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (basketAvoidPalm) tokens.push('palm oil', 'palmolein')
    return tokens
  }, [basketAvoidPalm, customAvoid])

  const parsedPerItem = useMemo(() => {
    const n = Number(perItemCap)
    return perItemCap.trim() && Number.isFinite(n) && n > 0 ? n : undefined
  }, [perItemCap])

  const basketResult = useMemo(
    () =>
      optimizeSmartBasket({
        products,
        members: activeMembers,
        totalBudget: basketBudget,
        perItemBudget: parsedPerItem,
        budgetOperator,
        currency: initialCurrency,
        targetItemCount: 5,
        preferLowSugar: basketLowSugar,
        excludedIngredients: customAvoidTokens,
        requiredProductIds: requiredIds,
        itemQuantities,
      }),
    [
      products,
      activeMembers,
      basketBudget,
      parsedPerItem,
      budgetOperator,
      initialCurrency,
      basketLowSugar,
      customAvoidTokens,
      requiredIds,
      itemQuantities,
    ]
  )

  const currentSnapshot = useMemo(
    () => ({
      userId: 'guest-basket',
      runId: 'smart-basket-222',
      goal: `Smart Basket ${budgetOperator === 'lt' ? 'under' : 'up to'} ${basketBudget} ${initialCurrency}`,
      productIds: products.map((p) => p.id),
      evidenceVersions: ['v2.2.2'],
      constraints: basketResult.householdConstraints,
      familyProfileVersion: `${basketMode}-${activeMembers.map((m) => `${m.id}:${m.constraints.join(',')}`).join('|')}`,
      budget: basketBudget,
      budgetOperator,
      budgetScope: 'total_basket' as const,
      currency: initialCurrency,
      quantities: itemQuantities,
      shortlist: basketResult.selected.map((s) => s.productId),
      basketItemIds: basketResult.selected.map((s) => s.productId),
      totalMinor: Math.round(basketResult.totalSpent * 100),
    }),
    [
      budgetOperator,
      basketBudget,
      initialCurrency,
      products,
      basketResult,
      basketMode,
      activeMembers,
      itemQuantities,
    ]
  )

  const approvalIsActive = useMemo(
    () => isApprovalValidForSnapshot(activeApproval, currentSnapshot),
    [activeApproval, currentSnapshot]
  )

  return (
    <section className={compact ? 'space-y-4' : 'space-y-6'}>
      <div className="rounded-3xl border border-emerald-900/50 bg-[#071710] p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold flex items-center gap-2 text-white">
              <Users className="w-5 h-5 text-[#10B981]" />
              {arabic
                ? 'محسّن السلة الذكية 2.2.2 — العائلة / الفرد'
                : 'Smart Basket 2.2.2 — Household Optimizer'}
            </h2>
            <p className="text-xs text-[#9BB8AA] max-w-2xl">
              {arabic
                ? basketResult.feasible
                  ? `تم اختيار ${basketResult.selected.length} منتج(ات) متوافقة بإجمالي ${initialCurrency} ${basketResult.totalSpent.toFixed(2)} (المتبقي ${initialCurrency} ${basketResult.remainingBudget.toFixed(2)}). تم استبعاد ${basketResult.excluded.length}؛ وتعليق ${basketResult.needsReview.length} للمراجعة.`
                  : `لا يمكن تكوين سلة متوافقة ضمن ${initialCurrency} ${basketBudget} دون مخالفة القيود الإلزامية. تم استبعاد ${basketResult.excluded.length}؛ وتعليق ${basketResult.needsReview.length} للمراجعة.`
                : basketResult.explanation}
            </p>
            {initialCurrency !== 'AED' && products === SYNTHETIC_FAMILY_BASKET_FIXTURES && (
              <p className="text-[11px] font-semibold text-amber-300">
                {arabic
                  ? `تنبيه: بيانات السلة التجريبية مسعّرة بالدرهم الإماراتي (AED) ولن يتم تحويلها تلقائيًا إلى ${initialCurrency}.`
                  : `Note: Built-in synthetic pantry fixtures are priced in AED and are never silently relabeled as ${initialCurrency}. Supply ${initialCurrency}-priced product evidence for live matching.`}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-[#34D399]">
                {basketResult.optimizationMethod === 'EXACT_BOUNDED_SEARCH'
                  ? arabic
                    ? 'بحث محدود دقيق (أمثل للقيود)'
                    : 'Exact Bounded Search (Optimal)'
                  : arabic
                  ? 'خوارزمية جشعة احتياطية'
                  : 'Greedy Fallback'}
              </span>
              <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                {arabic ? 'بيانات تجريبية اصطناعية معلنة بوضوح' : 'Labeled Synthetic Pantry Fixtures'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-emerald-800/60 bg-[#040B08] p-0.5">
              {(['family', 'individual'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    invalidateApproval()
                    setBasketMode(mode)
                  }}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition ${
                    basketMode === mode
                      ? 'bg-[#059669] text-white'
                      : 'text-[#9BB8AA] hover:text-white'
                  }`}
                >
                  {mode === 'family'
                    ? arabic
                      ? 'عائلة (4)'
                      : 'Family (4)'
                    : arabic
                    ? 'فرد (1)'
                    : 'Individual (1)'}
                </button>
              ))}
            </div>
            {[60, 100, 110, 150].map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBasketBudget(b)}
                className={`rounded-xl px-3 py-1.5 text-xs font-black border cursor-pointer transition ${
                  basketBudget === b
                    ? 'bg-[#10B981] text-[#040B08] border-[#10B981]'
                    : 'border-emerald-800/60 text-emerald-100 hover:border-emerald-500/50'
                }`}
              >
                {arabic ? `${budgetOperator === 'lt' ? 'أقل من' : 'حتى'} ${initialCurrency} ${b}` : `${budgetOperator === 'lt' ? 'Under' : 'Up to'} ${initialCurrency} ${b}`}
              </button>
            ))}
          </div>
        </div>

        {/* Fine controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-emerald-800/60 bg-[#040B08] p-0.5">
            {(['lte', 'lt'] as const).map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => setBudgetOperator(op)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  budgetOperator === op ? 'bg-[#10B981] text-[#040B08]' : 'text-[#9BB8AA]'
                }`}
              >
                {op === 'lte'
                  ? arabic
                    ? 'شامل (≤)'
                    : 'Up to (≤)'
                  : arabic
                  ? 'صارم (<)'
                  : 'Under (<)'}
              </button>
            ))}
          </div>
          <input
            type="number"
            min={1}
            max={2000}
            value={basketBudget}
            onChange={(e) => setBasketBudget(Math.max(1, Number(e.target.value) || 1))}
            aria-label={arabic ? 'إجمالي الميزانية' : 'Total basket budget'}
            className="w-24 rounded-xl border border-emerald-800/60 bg-[#040B08] px-3 py-1.5 text-xs font-bold text-white"
          />
          <input
            type="number"
            min={1}
            max={500}
            value={perItemCap}
            onChange={(e) => setPerItemCap(e.target.value)}
            placeholder={arabic ? 'حد لكل منتج' : 'Per-item cap'}
            aria-label={arabic ? 'حد الميزانية لكل منتج' : 'Per-item budget cap'}
            className="w-28 rounded-xl border border-emerald-800/60 bg-[#040B08] px-3 py-1.5 text-xs text-white placeholder:text-[#9BB8AA]/60"
          />
          <input
            type="text"
            value={customAvoid}
            onChange={(e) => setCustomAvoid(e.target.value)}
            placeholder={arabic ? 'مكونات ممنوعة (مفصولة بفاصلة)' : 'Custom avoid (e.g. cumin, oats)'}
            className="flex-1 min-w-[170px] rounded-xl border border-emerald-800/60 bg-[#040B08] px-3 py-1.5 text-xs text-white placeholder:text-[#9BB8AA]/60"
          />
          <button
            type="button"
            onClick={() => setBasketLowSugar((v) => !v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer ${
              basketLowSugar ? 'bg-[#059669] border-[#10B981] text-white' : 'border-emerald-900 text-[#9BB8AA]'
            }`}
          >
            {arabic ? 'سكر منخفض' : 'Low Sugar'}
          </button>
          <button
            type="button"
            onClick={() => setBasketAvoidPalm((v) => !v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold border cursor-pointer ${
              basketAvoidPalm ? 'bg-[#059669] border-[#10B981] text-white' : 'border-emerald-900 text-[#9BB8AA]'
            }`}
          >
            {arabic ? 'بدون زيت النخيل' : 'No Palm Oil'}
          </button>
        </div>

        {/* Family / Member Profiles */}
        <div className={`grid grid-cols-1 ${basketMode === 'family' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'max-w-sm'} gap-3`}>
          {activeMembers.map((m) => (
            <div key={m.id} className="rounded-2xl border border-emerald-900/50 bg-[#0A2016] p-3 space-y-2">
              <p className="font-bold text-sm text-white">{m.name}</p>
              <div className="flex flex-wrap gap-1">
                {(['halal', 'peanut', 'milk', 'egg', 'gluten'] as Constraint[]).map((c) => {
                  const on = m.constraints.includes(c)
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => toggleMemberConstraint(m.id, c)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold border capitalize cursor-pointer ${
                        on
                          ? 'bg-emerald-500/20 border-[#10B981] text-[#34D399]'
                          : 'border-emerald-950 text-[#9BB8AA]'
                      }`}
                    >
                      {arabic ? RULE_BADGE_AR[c] || c : c === 'halal' ? 'Halal req.' : c}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Budget KPI Strip */}
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-emerald-900/50 bg-[#040B08] p-4">
            <p className="text-[10px] uppercase tracking-wider text-[#9BB8AA]">
              {arabic ? 'إجمالي الإنفاق' : 'Total Spent'}
            </p>
            <p className="text-xl font-black text-[#10B981] mt-1">
              {initialCurrency} {basketResult.totalSpent.toFixed(2)}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-900/50 bg-[#040B08] p-4">
            <p className="text-[10px] uppercase tracking-wider text-[#9BB8AA]">
              {arabic ? 'المتبقي' : 'Remaining'}
            </p>
            <p className="text-xl font-black text-white mt-1">
              {initialCurrency} {basketResult.remainingBudget.toFixed(2)}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-900/50 bg-[#040B08] p-4">
            <p className="text-[10px] uppercase tracking-wider text-[#9BB8AA]">
              {arabic ? 'المختار / المستبعد' : 'Selected / Excluded'}
            </p>
            <p className="text-xl font-black text-white mt-1">
              {basketResult.selected.length} / {basketResult.excluded.length}
            </p>
          </div>
        </div>

        {basketResult.suggestedChanges.length > 0 && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 p-3 text-xs text-amber-200 space-y-1">
            {basketResult.suggestedChanges.map((s, i) => (
              <p key={i}>• {s}</p>
            ))}
          </div>
        )}
      </div>

      {/* Selected vs Excluded */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-emerald-500/30 bg-[#071710] p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-[#34D399]">
            {arabic
              ? `السلة المحسّنة (${basketResult.selected.length})`
              : `Optimized Basket (${basketResult.selected.length})`}
          </h3>
          {basketResult.selected.length === 0 ? (
            <p className="text-xs text-[#9BB8AA]">
              {arabic
                ? 'لا توجد سلة مناسبة ضمن القيود والميزانية الحالية.'
                : 'No feasible basket under current restrictions and budget.'}
            </p>
          ) : (
            basketResult.selected.map((s) => (
              <div
                key={s.productId}
                className="rounded-xl border border-emerald-900/60 bg-[#0A2016] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white flex items-center gap-1.5">
                      {s.name}
                      {s.isRequired && <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />}
                    </p>
                    <p className="text-[11px] text-[#9BB8AA]">
                      {arabic ? 'السكر:' : 'Sugar:'}{' '}
                      {s.sugarsPer100g !== undefined ? `${s.sugarsPer100g}g/100g` : arabic ? 'غير متاح' : 'Unavailable'} ·{' '}
                      {s.category}
                    </p>
                  </div>
                  <span className="font-black text-sm text-[#10B981] shrink-0">
                    {initialCurrency} {s.lineTotal.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => changeQty(s.productId, -1)}
                      aria-label={`Decrease quantity for ${s.name}`}
                      className="rounded-lg border border-emerald-800/60 bg-[#040B08] p-1 text-emerald-200 hover:border-emerald-500 cursor-pointer"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="text-xs font-bold text-white px-1">
                      {arabic ? `الكمية: ${s.quantity}` : `Qty ${s.quantity}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => changeQty(s.productId, 1)}
                      aria-label={`Increase quantity for ${s.name}`}
                      className="rounded-lg border border-emerald-800/60 bg-[#040B08] p-1 text-emerald-200 hover:border-emerald-500 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleRequired(s.productId)}
                      className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                        requiredIds.includes(s.productId)
                          ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                          : 'border-emerald-900 text-[#9BB8AA]'
                      }`}
                    >
                      {arabic ? 'مطلوب' : 'Required'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {getLocalizedRetailerLinks(s.name, initialCurrency)
                      .slice(0, 2)
                      .map((st) => (
                        <a
                          key={st.label}
                          href={st.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${st.colorClass}`}
                          title="Retailer Search Link (live stock/price not fetched)"
                        >
                          {st.label} <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      ))}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="rounded-2xl border border-red-500/30 bg-[#071710] p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-red-300">
            {arabic
              ? `المستبعد / المرفوض (${basketResult.excluded.length})`
              : `Excluded / Rejected (${basketResult.excluded.length})`}
          </h3>
          {basketResult.excluded.map((e) => {
            const conflictingMembers = e.memberVerdicts.filter((v) => v.status === 'excluded')
            return (
              <div key={e.product.id} className="rounded-xl border border-red-900/50 bg-red-950/20 p-3 space-y-1">
                <div className="flex justify-between gap-2">
                  <p className="text-sm font-bold text-white">{e.product.name}</p>
                  <span className="text-xs font-bold text-red-300">
                    {e.product.price !== undefined ? `${e.product.currency} ${e.product.price}` : arabic ? 'السعر مفقود' : 'No price'}
                  </span>
                </div>
                {conflictingMembers.length > 0 && (
                  <p className="text-[11px] font-bold text-amber-300">
                    {arabic ? 'يتعارض مع:' : 'Conflicts with:'}{' '}
                    {conflictingMembers.map((m) => m.memberName).join(', ')}
                  </p>
                )}
                <p className="text-[11px] text-red-200/80">{e.evaluation.reasons[0]}</p>
              </div>
            )
          })}
          {basketResult.unselectedCandidates.length > 0 && (
            <div className="pt-2 border-t border-white/10 space-y-1.5">
              <p className="text-[11px] font-bold text-[#9BB8AA]">
                {arabic
                  ? `بدائل مؤهلة إضافية (${basketResult.unselectedCandidates.length})`
                  : `Additional Eligible Alternatives (${basketResult.unselectedCandidates.length})`}
              </p>
              {basketResult.unselectedCandidates.map((alt) => (
                <div key={alt.product.id} className="flex items-center justify-between text-xs text-emerald-100/85 bg-[#0A2016] rounded-lg px-2.5 py-1.5">
                  <span>{alt.product.name}</span>
                  <span className="font-bold text-[#34D399]">
                    {alt.product.currency} {alt.product.price}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Snapshot-Bound Approval Bar */}
      <div className="rounded-2xl border border-emerald-800/60 bg-[#071710] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-[#9BB8AA] space-y-1">
          {approvalIsActive && activeApproval ? (
            <span className="text-[#34D399] font-bold inline-flex items-center gap-1.5">
              <ClipboardCheck className="w-4 h-4 shrink-0" />
              {arabic
                ? `الحالة: معتمد ومخزّن محليًا (${activeApproval.approvalId}) لـ ${activeApproval.snapshot.shortlist.length} منتجات بإجمالي ${initialCurrency} ${basketResult.totalSpent.toFixed(2)}.`
                : `Status: Approved · Locally staged (${activeApproval.approvalId}) for ${activeApproval.snapshot.shortlist.length} item(s), total ${initialCurrency} ${basketResult.totalSpent.toFixed(2)}.`}
            </span>
          ) : lastInvalidatedId ? (
            <span className="text-amber-300 font-bold inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {arabic
                ? `تم إلغاء الموافقة السابقة (${lastInvalidatedId}) بسبب تغيير السلة. يلزم اعتماد جديد.`
                : `Previous approval (${lastInvalidatedId}) invalidated when basket inputs changed. Fresh approval required.`}
            </span>
          ) : (
            <span>
              {arabic
                ? `الحالة: ${lifecycleState === 'unapproved' ? 'غير معتمد' : lifecycleState}. ترتبط الموافقة باللقطة الدقيقة للسلة والكميات والميزانية.`
                : `Status: ${lifecycleState.replace(/_/g, ' ')}. Approval binds to the exact basket snapshot, quantities, constraints, and total.`}
            </span>
          )}
          {approvalHistory.length > 0 && (
            <p className="text-[11px] text-[#9BB8AA]/75">
              {arabic
                ? `سجل الموافقات: ${approvalHistory.length} لقطة (الأحدث: ${approvalHistory[0].approvalId}).`
                : `Approval history: ${approvalHistory.length} immutable record(s) (latest: ${approvalHistory[0].approvalId}).`}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={!basketResult.feasible || basketResult.selected.length === 0}
          onClick={() => {
            const check = canApproveShortlist(currentSnapshot.shortlist)
            if (!check.ok) return
            const rec = createApprovalRecord(currentSnapshot)
            setActiveApproval(rec)
            setLastInvalidatedId(null)
            setLifecycleState('locally_staged')
            setApprovalHistory((prev) => [rec, ...prev])
          }}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] disabled:opacity-40 disabled:cursor-not-allowed text-[#040B08] px-4 py-2 text-xs font-black transition cursor-pointer shrink-0"
        >
          {basketResult.feasible ? <CheckCircle2 className="w-3.5 h-3.5" /> : <ShieldAlert className="w-3.5 h-3.5" />}
          {arabic
            ? basketResult.feasible
              ? 'اعتماد وحفظ محليًا'
              : 'السلة غير ممكنة'
            : basketResult.feasible
            ? 'Approve & Stage Basket'
            : 'Basket Not Feasible'}
        </button>
      </div>
    </section>
  )
}
