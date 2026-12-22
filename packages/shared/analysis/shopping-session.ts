/**
 * ScanSafe Guardian AI 2.3.1 — Unified Connected Shopping Session & Basket State
 *
 * Connects Scenario E (Real Product Scan) -> Scenario F (Smart Swap) -> Scenario G (Basket)
 * with:
 * - Explicit mode separation: LIVE_MODE | GUIDED_DEMO | OFFLINE_DEMO
 * - Idempotent mutations (double-clicking Approve executes ONCE)
 * - Full add / remove / replace / quantity / undo / replacement history
 * - Immutable approval snapshot invalidation on any material change
 * - Safe JSON serialization/hydration for guest localStorage & authenticated API sync
 */

import type { Constraint, Currency } from '../../../lib/guardian-agent/orchestrator/types';
import type { SwapProductInput } from '../../../lib/guardian-agent/smart-swap-engine';
import type { PriceEvidenceStatus } from '../../../lib/guardian-agent/price-evidence';

export type ShoppingSessionMode = 'LIVE_MODE' | 'GUIDED_DEMO' | 'OFFLINE_DEMO';

export interface BasketEntry {
  id: string;
  productId: string;
  name: string;
  brand?: string;
  barcode?: string;
  imageUrl?: string;
  quantity: number;
  unitPrice: number | null;
  currency: Currency | null;
  priceStatus: PriceEvidenceStatus;
  priceSource: string;
  quantityGrams?: number;
  evidenceSource: string;
  mode: ShoppingSessionMode;
  approvalId?: string;
  replacedFromName?: string;
  replacedFromPrice?: number | null;
  addedAt: string;
}

export interface ReplacementRecord {
  opId: string;
  timestamp: string;
  originalProductId: string;
  originalName: string;
  originalPrice: number | null;
  replacementProductId: string;
  replacementName: string;
  replacementPrice: number | null;
  currency: Currency | null;
  savingsAmount: number | null;
  approvalId: string;
  previousEntrySnapshot: BasketEntry | null;
}

export interface UnifiedShoppingSession {
  version: '2.3.1';
  sessionId: string;
  mode: ShoppingSessionMode;
  revision: number;
  currency: Currency;
  maxBudget: number;
  constraints: Constraint[];
  activeScannedProduct: SwapProductInput | null;
  basket: BasketEntry[];
  replacementHistory: ReplacementRecord[];
  processedOpIds: string[];
  updatedAt: string;
}

export const SESSION_STORAGE_KEY = 'scansafe_shopping_session_v231';

export function createOperationId(prefix: string = 'op'): string {
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function createInitialShoppingSession(
  mode: ShoppingSessionMode = 'LIVE_MODE',
  currency: Currency = 'AED',
  maxBudget: number = 100,
  constraints: Constraint[] = ['egg', 'peanut']
): UnifiedShoppingSession {
  return {
    version: '2.3.1',
    sessionId: createOperationId('sess'),
    mode,
    revision: 1,
    currency,
    maxBudget,
    constraints,
    activeScannedProduct: null,
    basket: [],
    replacementHistory: [],
    processedOpIds: [],
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Switching modes IMMEDIATELY clears incompatible scanned product, basket items
 * from other modes, and replacement history so synthetic items can NEVER leak into LIVE_MODE.
 */
export function switchSessionMode(
  session: UnifiedShoppingSession,
  nextMode: ShoppingSessionMode
): UnifiedShoppingSession {
  if (session.mode === nextMode) return session;
  return {
    ...session,
    mode: nextMode,
    revision: session.revision + 1,
    activeScannedProduct: null,
    basket: session.basket.filter((item) => item.mode === nextMode),
    replacementHistory: [],
    processedOpIds: [],
    updatedAt: new Date().toISOString(),
  };
}

export function addOrUpdateBasketItem(
  session: UnifiedShoppingSession,
  entry: Omit<BasketEntry, 'addedAt' | 'mode'>,
  opId: string
): { session: UnifiedShoppingSession; applied: boolean } {
  if (session.processedOpIds.includes(opId)) {
    return { session, applied: false };
  }
  const existingIdx = session.basket.findIndex((b) => b.productId === entry.productId);
  const fullEntry: BasketEntry = {
    ...entry,
    mode: session.mode,
    addedAt: new Date().toISOString(),
  };
  const nextBasket =
    existingIdx >= 0
      ? session.basket.map((b, i) =>
          i === existingIdx ? { ...fullEntry, quantity: Math.min(20, b.quantity + Math.max(1, entry.quantity)) } : b
        )
      : [...session.basket, { ...fullEntry, quantity: Math.max(1, Math.min(20, entry.quantity)) }];

  return {
    applied: true,
    session: {
      ...session,
      revision: session.revision + 1,
      basket: nextBasket,
      processedOpIds: [...session.processedOpIds.slice(-100), opId],
      updatedAt: new Date().toISOString(),
    },
  };
}

export function applyApprovedSwapToBasket(
  session: UnifiedShoppingSession,
  params: {
    opId: string;
    approvalId: string;
    original: SwapProductInput;
    replacement: SwapProductInput;
    replacementPrice: number | null;
    replacementCurrency: Currency | null;
    priceStatus: PriceEvidenceStatus;
    priceSource: string;
    quantity?: number;
  }
): { session: UnifiedShoppingSession; applied: boolean; reason?: string } {
  // Idempotency guard: double-clicking Approve mutates the basket strictly ONCE.
  if (session.processedOpIds.includes(params.opId)) {
    return { session, applied: false, reason: 'Duplicate operation ignored (idempotency guard).' };
  }

  const qty = Math.max(1, Math.min(20, params.quantity ?? 1));
  const origIdx = session.basket.findIndex((b) => b.productId === params.original.id);
  const prevSnapshot = origIdx >= 0 ? { ...session.basket[origIdx] } : null;

  const comparableSavings =
    typeof params.original.price === 'number' &&
    typeof params.replacementPrice === 'number' &&
    params.original.currency &&
    params.original.currency === params.replacementCurrency
      ? params.original.price > params.replacementPrice
        ? Number(((params.original.price - params.replacementPrice) * qty).toFixed(2))
        : 0
      : null;

  const newEntry: BasketEntry = {
    id: `bk_${params.replacement.id}`,
    productId: params.replacement.id,
    name: params.replacement.name,
    brand: params.replacement.brand,
    barcode: params.replacement.barcode,
    imageUrl: params.replacement.imageUrl,
    quantity: prevSnapshot ? prevSnapshot.quantity : qty,
    unitPrice: params.replacementPrice,
    currency: params.replacementCurrency,
    priceStatus: params.priceStatus,
    priceSource: params.priceSource,
    quantityGrams: params.replacement.quantityGrams,
    evidenceSource: params.replacement.evidenceSource,
    mode: session.mode,
    approvalId: params.approvalId,
    replacedFromName: params.original.name,
    replacedFromPrice: typeof params.original.price === 'number' ? params.original.price : null,
    addedAt: new Date().toISOString(),
  };

  let nextBasket: BasketEntry[];
  if (origIdx >= 0) {
    nextBasket = session.basket.map((b, i) => (i === origIdx ? newEntry : b));
  } else {
    const existingRepIdx = session.basket.findIndex((b) => b.productId === params.replacement.id);
    if (existingRepIdx >= 0) {
      nextBasket = session.basket.map((b, i) => (i === existingRepIdx ? { ...newEntry, quantity: b.quantity } : b));
    } else {
      nextBasket = [...session.basket, newEntry];
    }
  }

  const record: ReplacementRecord = {
    opId: params.opId,
    timestamp: new Date().toISOString(),
    originalProductId: params.original.id,
    originalName: params.original.name,
    originalPrice: typeof params.original.price === 'number' ? params.original.price : null,
    replacementProductId: params.replacement.id,
    replacementName: params.replacement.name,
    replacementPrice: params.replacementPrice,
    currency: params.replacementCurrency,
    savingsAmount: comparableSavings,
    approvalId: params.approvalId,
    previousEntrySnapshot: prevSnapshot,
  };

  return {
    applied: true,
    session: {
      ...session,
      revision: session.revision + 1,
      basket: nextBasket,
      replacementHistory: [record, ...session.replacementHistory].slice(0, 50),
      processedOpIds: [...session.processedOpIds.slice(-100), params.opId],
      updatedAt: new Date().toISOString(),
    },
  };
}

export function undoLastReplacement(session: UnifiedShoppingSession): UnifiedShoppingSession {
  if (session.replacementHistory.length === 0) return session;
  const [latest, ...rest] = session.replacementHistory;
  const filtered = session.basket.filter((b) => b.productId !== latest.replacementProductId);
  const nextBasket = latest.previousEntrySnapshot ? [latest.previousEntrySnapshot, ...filtered] : filtered;
  return {
    ...session,
    revision: session.revision + 1,
    basket: nextBasket,
    replacementHistory: rest,
    updatedAt: new Date().toISOString(),
  };
}

export function updateBasketQuantity(
  session: UnifiedShoppingSession,
  productId: string,
  delta: number
): UnifiedShoppingSession {
  const nextBasket = session.basket
    .map((b) => (b.productId === productId ? { ...b, quantity: b.quantity + delta } : b))
    .filter((b) => b.quantity > 0);
  return {
    ...session,
    revision: session.revision + 1,
    basket: nextBasket,
    updatedAt: new Date().toISOString(),
  };
}

export function removeBasketItem(session: UnifiedShoppingSession, productId: string): UnifiedShoppingSession {
  return {
    ...session,
    revision: session.revision + 1,
    basket: session.basket.filter((b) => b.productId !== productId),
    updatedAt: new Date().toISOString(),
  };
}

export interface BasketTotalsSummary {
  totalItems: number;
  verifiedTotal: number;
  verifiedSavings: number;
  remainingBudget: number;
  unpricedItemCount: number;
  mismatchedCurrencyCount: number;
  withinBudget: boolean;
}

export function computeBasketTotals(session: UnifiedShoppingSession): BasketTotalsSummary {
  let totalItems = 0;
  let verifiedTotalMinor = 0;
  let unpricedItemCount = 0;
  let mismatchedCurrencyCount = 0;

  for (const item of session.basket) {
    totalItems += item.quantity;
    if (item.unitPrice === null || !Number.isFinite(item.unitPrice)) {
      unpricedItemCount += 1;
    } else if (item.currency !== session.currency) {
      mismatchedCurrencyCount += 1;
    } else {
      verifiedTotalMinor += Math.round(item.unitPrice * 100) * item.quantity;
    }
  }

  const verifiedSavingsMinor = session.replacementHistory.reduce((acc, rec) => {
    if (rec.currency === session.currency && typeof rec.savingsAmount === 'number' && rec.savingsAmount > 0) {
      return acc + Math.round(rec.savingsAmount * 100);
    }
    return acc;
  }, 0);

  const verifiedTotal = verifiedTotalMinor / 100;
  const budgetMinor = Math.round(session.maxBudget * 100);
  const remainingBudget = (budgetMinor - verifiedTotalMinor) / 100;

  return {
    totalItems,
    verifiedTotal: Number(verifiedTotal.toFixed(2)),
    verifiedSavings: Number((verifiedSavingsMinor / 100).toFixed(2)),
    remainingBudget: Number(remainingBudget.toFixed(2)),
    unpricedItemCount,
    mismatchedCurrencyCount,
    withinBudget: verifiedTotalMinor <= budgetMinor && unpricedItemCount === 0 && mismatchedCurrencyCount === 0,
  };
}

export function loadStoredSession(): UnifiedShoppingSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UnifiedShoppingSession;
    if (!parsed || parsed.version !== '2.3.1' || !Array.isArray(parsed.basket)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: UnifiedShoppingSession): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}
