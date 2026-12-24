'use client'

import React from 'react'
import {
  computeBasketTotals,
  validateBasketQuantityMutation,
  type UnifiedShoppingSession,
} from '../packages/shared/analysis/shopping-session'

export interface ConnectedSessionBasketCardProps {
  session: UnifiedShoppingSession
  arabic?: boolean
  undoLocked?: boolean
  errorMessage?: string | null
  backToSwapLabel?: string
  emptyHint?: string
  onUndoLastReplacement: () => void
  onQtyDelta: (productId: string, delta: number) => void
  onRemoveItem: (productId: string) => void
  onClearBasket: () => void
  onBackToSwap?: () => void
}

/**
 * Shared connected shopping basket synchronized to UnifiedShoppingSession.
 * Used identically across /championship Scenario G and signed-in /guardian/agent Smart Basket tab.
 */
export function ConnectedSessionBasketCard({
  session,
  arabic = false,
  undoLocked = false,
  errorMessage = null,
  backToSwapLabel,
  emptyHint,
  onUndoLastReplacement,
  onQtyDelta,
  onRemoveItem,
  onClearBasket,
  onBackToSwap,
}: ConnectedSessionBasketCardProps) {
  const basketTotals = computeBasketTotals(session)
  const isDemoMode =
    session.mode !== 'LIVE_MODE' ||
    session.basket.some((b) => b.priceStatus === 'DEMONSTRATION_PRICE')

  const savingsHeading = isDemoMode
    ? arabic
      ? 'فرق سعر العرض التوضيحي'
      : 'Comparison Price Diff (Demo)'
    : arabic
      ? 'توفير السلة الحالي'
      : 'Current Verified Savings'

  return (
    <section
      data-testid="connected-session-basket"
      className="rounded-3xl border border-emerald-500/40 bg-zinc-950 p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span
            data-testid="basket-revision"
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-950/30 px-3 py-0.5 text-[10px] font-black uppercase text-emerald-300"
          >
            {session.mode} · Revision #{session.revision}
          </span>
          <h2 className="text-lg font-black text-white mt-1">
            {arabic
              ? 'سلة التسوق المتصلة (محفوظة تلقائيًا)'
              : 'Connected Shopping Basket (Persisted Across Refresh)'}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {session.replacementHistory.length > 0 && (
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
              onClick={onUndoLastReplacement}
              className="rounded-xl border border-zinc-700 hover:border-amber-500/50 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {arabic ? 'تراجع عن آخر استبدال' : 'Undo Last Swap'}
            </button>
          )}
          {onBackToSwap && (
            <button
              type="button"
              onClick={onBackToSwap}
              className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-3 py-1.5 font-black cursor-pointer"
            >
              {backToSwapLabel || (arabic ? 'العودة إلى البدائل الذكية' : 'Back to Smart Swap')}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
          <p className="text-[10px] uppercase text-zinc-400 font-bold">
            {arabic ? 'العناصر' : 'Items'}
          </p>
          <p data-testid="basket-item-count" className="text-xl font-black text-white mt-0.5">
            {basketTotals.totalItems}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
          <p className="text-[10px] uppercase text-zinc-400 font-bold">
            {arabic ? 'الإجمالي المؤكد' : 'Verified Total'}
          </p>
          <p data-testid="basket-verified-total" className="text-xl font-black text-emerald-400 mt-0.5">
            {session.currency} {basketTotals.verifiedTotal.toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-black p-3.5">
          <p className="text-[10px] uppercase text-zinc-400 font-bold">{savingsHeading}</p>
          <p data-testid="basket-verified-savings" className="text-xl font-black text-emerald-300 mt-0.5">
            {session.currency} {basketTotals.verifiedSavings.toFixed(2)}
          </p>
          {basketTotals.historicalSavingsTotal > 0 &&
            basketTotals.historicalSavingsTotal !== basketTotals.verifiedSavings && (
              <p className="text-[9.5px] text-zinc-500 mt-0.5">
                Audit history: {session.currency} {basketTotals.historicalSavingsTotal.toFixed(2)} (inactive)
              </p>
            )}
        </div>
        <div
          className={`rounded-2xl border p-3.5 ${
            basketTotals.overBudgetBy !== null
              ? 'border-red-500/50 bg-red-950/20'
              : 'border-zinc-800 bg-black'
          }`}
        >
          <p className="text-[10px] uppercase text-zinc-400 font-bold">
            {arabic ? 'المتبقي' : 'Remaining'}
          </p>
          <p
            data-testid="basket-remaining-budget"
            className={`text-xl font-black mt-0.5 ${
              basketTotals.overBudgetBy !== null ? 'text-red-300' : 'text-white'
            }`}
          >
            {basketTotals.remainingBudget !== null
              ? `${session.currency} ${basketTotals.remainingBudget.toFixed(2)}`
              : 'Unset'}
          </p>
        </div>
      </div>

      {basketTotals.overBudgetBy !== null && (
        <div className="rounded-xl border border-red-500/40 bg-red-950/25 px-3.5 py-2 text-xs font-bold text-red-200">
          Budget exceeded by {session.currency} {basketTotals.overBudgetBy.toFixed(2)} — remove an item,
          reduce quantity, or raise your budget. Existing items are never silently deleted.
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="basket-mutation-error"
          className="rounded-xl border border-amber-500/45 bg-amber-950/25 px-3.5 py-2 text-xs font-bold text-amber-200"
        >
          {errorMessage}
        </div>
      )}

      {session.basket.length === 0 ? (
        <p className="text-xs text-zinc-400">
          {emptyHint ||
            (arabic
              ? 'سلتك المتصلة فارغة الآن. اعتمد بديلاً متوافقًا من البدائل الذكية لتحديث هذه السلة فورًا.'
              : 'Your connected basket is empty. Approve a verified replacement in Smart Swap to populate & persist this basket automatically.')}
        </p>
      ) : (
        <div className="space-y-2">
          {session.basket.map((item) => {
            const incCheck = validateBasketQuantityMutation(session, item.productId, item.quantity + 1)
            return (
              <div
                key={item.productId}
                data-testid={`basket-item-${item.productId}`}
                className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                  item.flaggedForReviewReasons?.length
                    ? 'border-amber-500/50 bg-amber-950/20'
                    : 'border-emerald-500/30 bg-black'
                }`}
              >
                <div>
                  <p className="font-bold text-white">{item.name}</p>
                  <p className="text-[11px] text-zinc-400">
                    {item.unitPrice != null && item.currency
                      ? `${item.currency} ${item.unitPrice.toFixed(2)} each`
                      : 'PRICE_MISSING'}{' '}
                    · {item.priceStatus}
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
                    onClick={() => onQtyDelta(item.productId, -1)}
                    className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 cursor-pointer"
                  >
                    −
                  </button>
                  <span data-testid={`basket-qty-${item.productId}`} className="font-black text-white w-5 text-center">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label={`Increase quantity for ${item.name}`}
                    disabled={!incCheck.ok}
                    title={incCheck.ok ? 'Add 1 unit' : incCheck.message}
                    onClick={() => onQtyDelta(item.productId, 1)}
                    className="rounded border border-zinc-700 px-2 py-0.5 font-bold text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.productId)}
                    className="rounded border border-red-500/30 text-red-300 px-2 py-0.5 text-[10px] font-bold cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </div>
            )
          })}
          {session.basket.length > 0 && (
            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={onClearBasket}
                className="text-[11px] font-semibold text-zinc-400 hover:text-red-300 cursor-pointer underline"
              >
                Clear Basket
              </button>
            </div>
          )}
        </div>
      )}

      {session.replacementHistory.length > 0 && (
        <div className="pt-2 border-t border-zinc-800 space-y-1 text-[11px] text-zinc-400">
          <p data-testid="basket-history-count" className="text-[10px] font-bold uppercase text-emerald-400">
            Replacement History ({session.replacementHistory.length})
          </p>
          {session.replacementHistory.slice(0, 5).map((r) => (
            <p key={r.opId}>
              • Replaced <strong>{r.originalName}</strong> →{' '}
              <strong className="text-emerald-300">{r.replacementName}</strong>
              {r.savingsAmount !== null && r.currency
                ? ` (${isDemoMode ? 'demo diff' : 'saved'} ${r.currency} ${r.savingsAmount.toFixed(2)})`
                : ''}{' '}
              · {r.approvalId}
            </p>
          ))}
        </div>
      )}
    </section>
  )
}
