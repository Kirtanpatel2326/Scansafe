/**
 * ScanSafe Guardian AI 2.3.1 — Price Evidence & Compatible Unit-Price System
 *
 * Strictly distinguishes verified, user-confirmed, OCR-extracted, historical,
 * estimated-conversion, missing, expired, and currency-mismatched prices.
 * Never treats missing prices as zero. Never silently relabels currencies.
 */

import type { Currency } from './orchestrator/types';

export type PriceEvidenceStatus =
  | 'RETAILER_VERIFIED'
  | 'VERIFIED_LOCAL_RETAILER_PRICE'
  | 'OBSERVED_LOCAL_PRICE'
  | 'USER_CONFIRMED'
  | 'USER_CONFIRMED_PRICE'
  | 'DEMONSTRATION_PRICE'
  | 'OCR_EXTRACTED_UNCONFIRMED'
  | 'HISTORICAL_PRICE'
  | 'ESTIMATED_CONVERSION'
  | 'ESTIMATED_CONVERTED_PRICE'
  | 'PRICE_MISSING'
  | 'PRICE_EXPIRED'
  | 'FOREIGN_PRICE'
  | 'CURRENCY_MISMATCH'
  | 'CURRENCY_UNKNOWN';

export function isLocallyConfirmedPriceStatus(status?: PriceEvidenceStatus | null): boolean {
  return (
    status === 'RETAILER_VERIFIED' ||
    status === 'VERIFIED_LOCAL_RETAILER_PRICE' ||
    status === 'OBSERVED_LOCAL_PRICE' ||
    status === 'USER_CONFIRMED' ||
    status === 'USER_CONFIRMED_PRICE' ||
    status === 'DEMONSTRATION_PRICE'
  );
}

export interface PriceEvidence {
  amount: number | null;
  currency: Currency | null;
  status: PriceEvidenceStatus;
  source: string;
  observedAt: string | null;
  location?: string | null;
  store?: string | null;
  productBarcode?: string | null;
  isEstimatedConversion?: boolean;
  originalAmount?: number | null;
  originalCurrency?: string | null;
  exchangeRateSource?: string | null;
  exchangeRateTimestamp?: string | null;
  notes?: string | null;
}

export type UnitKind = 'mass_g' | 'volume_ml' | 'count_unit';

export interface ParsedQuantity {
  raw: string;
  kind: UnitKind;
  baseAmount: number; // grams for mass_g, ml for volume_ml, pieces for count_unit
}

export interface UnitPriceComparison {
  displayLabel: string; // e.g. "AED 7.00 / 100g"
  per100Base: number | null; // per 100g or per 100ml
  per1000Base: number | null; // per kg or per L
  perUnit: number | null; // per individual unit
  kind: UnitKind;
  currency: Currency;
}

const MAX_CURRENT_PRICE_AGE_DAYS = 14;
const MAX_HISTORICAL_PRICE_AGE_DAYS = 365;

export function parseQuantityToUnit(rawInput: string | null | undefined): ParsedQuantity | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  // Normalize Arabic-Indic digits first
  const normalized = rawInput
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/,/g, '')
    .trim();

  if (!normalized) return null;

  // Match optional multipack like "2 x 100g" or "3×250ml" (Unicode-safe trailing boundary for Arabic units)
  const multiMatch = normalized.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|كجم|كغ|g|gm|grams?|غ|جم|ml|مل|l|ltr|liter|litre|لتر|pcs?|pieces?|pack|units?|count|حبة)(?=$|[\s,.;)×/])/i);
  if (multiMatch) {
    const count = Number(multiMatch[1]);
    const qty = Number(multiMatch[2]);
    const unit = multiMatch[3].toLowerCase();
    if (Number.isFinite(count) && count > 0 && Number.isFinite(qty) && qty > 0) {
      return toParsedQuantity(rawInput, count * qty, unit);
    }
  }

  const singleMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(kg|كجم|كغ|g|gm|grams?|غ|جم|ml|مل|l|ltr|liter|litre|لتر|pcs?|pieces?|pack|units?|count|حبة)(?=$|[\s,.;)×/])/i);
  if (!singleMatch) return null;
  const val = Number(singleMatch[1]);
  const unit = singleMatch[2].toLowerCase();
  if (!Number.isFinite(val) || val <= 0) return null;
  return toParsedQuantity(rawInput, val, unit);
}

function toParsedQuantity(raw: string, val: number, unit: string): ParsedQuantity | null {
  if (/^(kg|كجم|كغ)$/.test(unit)) return { raw, kind: 'mass_g', baseAmount: Number((val * 1000).toFixed(2)) };
  if (/^(g|gm|grams?|غ|جم)$/.test(unit)) return { raw, kind: 'mass_g', baseAmount: Number(val.toFixed(2)) };
  if (/^(l|ltr|liter|litre|لتر)$/.test(unit)) return { raw, kind: 'volume_ml', baseAmount: Number((val * 1000).toFixed(2)) };
  if (/^(ml|مل)$/.test(unit)) return { raw, kind: 'volume_ml', baseAmount: Number(val.toFixed(2)) };
  if (/^(pcs?|pieces?|pack|units?|count|حبة)$/.test(unit)) return { raw, kind: 'count_unit', baseAmount: Number(val.toFixed(2)) };
  return null;
}

export function computeCompatibleUnitPrice(
  price: number | null | undefined,
  currency: Currency | null | undefined,
  quantity: ParsedQuantity | null | undefined
): UnitPriceComparison | null {
  if (
    typeof price !== 'number' ||
    !Number.isFinite(price) ||
    price < 0 ||
    !currency ||
    !quantity ||
    !Number.isFinite(quantity.baseAmount) ||
    quantity.baseAmount <= 0
  ) {
    return null;
  }

  if (quantity.kind === 'mass_g') {
    const per100 = Number(((price / quantity.baseAmount) * 100).toFixed(2));
    const per1000 = Number(((price / quantity.baseAmount) * 1000).toFixed(2));
    return {
      displayLabel: `${currency} ${per100.toFixed(2)} / 100g (${currency} ${per1000.toFixed(2)} / kg)`,
      per100Base: per100,
      per1000Base: per1000,
      perUnit: null,
      kind: 'mass_g',
      currency,
    };
  }

  if (quantity.kind === 'volume_ml') {
    const per100 = Number(((price / quantity.baseAmount) * 100).toFixed(2));
    const per1000 = Number(((price / quantity.baseAmount) * 1000).toFixed(2));
    return {
      displayLabel: `${currency} ${per100.toFixed(2)} / 100ml (${currency} ${per1000.toFixed(2)} / L)`,
      per100Base: per100,
      per1000Base: per1000,
      perUnit: null,
      kind: 'volume_ml',
      currency,
    };
  }

  const perUnit = Number((price / quantity.baseAmount).toFixed(2));
  return {
    displayLabel: `${currency} ${perUnit.toFixed(2)} / unit`,
    per100Base: null,
    per1000Base: null,
    perUnit,
    kind: 'count_unit',
    currency,
  };
}

/**
 * Compares unit-price savings ONLY when both items share the EXACT same
 * currency AND compatible measurement unit (mass vs mass, volume vs volume, count vs count).
 */
export function computeUnitPriceSavings(
  original: UnitPriceComparison | null,
  candidate: UnitPriceComparison | null
): { per100OrUnitDelta: number; savingsLabel: string } | null {
  if (!original || !candidate) return null;
  if (original.currency !== candidate.currency) return null;
  if (original.kind !== candidate.kind) return null;

  if (original.kind === 'count_unit') {
    if (original.perUnit === null || candidate.perUnit === null) return null;
    const delta = Number((candidate.perUnit - original.perUnit).toFixed(2));
    return {
      per100OrUnitDelta: delta,
      savingsLabel:
        delta < 0
          ? `Saves ${original.currency} ${Math.abs(delta).toFixed(2)} / unit`
          : delta > 0
          ? `+${original.currency} ${delta.toFixed(2)} / unit`
          : 'Same unit price',
    };
  }

  if (original.per100Base === null || candidate.per100Base === null) return null;
  const delta = Number((candidate.per100Base - original.per100Base).toFixed(2));
  const unitTag = original.kind === 'mass_g' ? '100g' : '100ml';
  return {
    per100OrUnitDelta: delta,
    savingsLabel:
      delta < 0
        ? `Saves ${original.currency} ${Math.abs(delta).toFixed(2)} / ${unitTag}`
        : delta > 0
        ? `+${original.currency} ${delta.toFixed(2)} / ${unitTag}`
        : `Same price / ${unitTag}`,
  };
}

export function classifyPriceAgeStatus(
  observedAtIso: string | null | undefined,
  baseStatus: 'RETAILER_VERIFIED' | 'USER_CONFIRMED' | 'HISTORICAL_PRICE',
  nowMs: number = Date.now()
): PriceEvidenceStatus {
  if (!observedAtIso) return baseStatus;
  const ts = new Date(observedAtIso).getTime();
  if (Number.isNaN(ts)) return baseStatus;
  const ageDays = (nowMs - ts) / (1000 * 60 * 60 * 24);
  if (ageDays > MAX_HISTORICAL_PRICE_AGE_DAYS) return 'PRICE_EXPIRED';
  if (baseStatus === 'RETAILER_VERIFIED' && ageDays > MAX_CURRENT_PRICE_AGE_DAYS) {
    return 'HISTORICAL_PRICE';
  }
  return baseStatus;
}

export interface OpenPriceObservation {
  productCode: string;
  price: number;
  currency: string;
  date: string;
  store?: string;
  location?: string;
  sourceUrl: string;
}

/**
 * Fetches real barcode-linked community price observations from the documented
 * Open Prices public API (`https://prices.openfoodfacts.org/api/v1/prices`).
 * Returns observations honestly tagged as HISTORICAL_PRICE (or PRICE_EXPIRED if >365d).
 * Never fabricates or silently converts currencies.
 */
/**
 * Canonical price presentation utility (Fix 2 — Zero Foreign Currency Mislabeling).
 * Used across Product Cards, Excluded Candidates, Eligible Candidates, Needs Verification,
 * Smart Swap, Rescue, Basket, Savings, and Championship Demo.
 *
 * NEVER replaces an unknown or foreign source currency with the shopping currency.
 */
export interface FormattedPriceDisplay {
  primaryLabel: string; // e.g. "EUR 2.67", "AED 14.00", "Price unavailable"
  secondaryNote: string | null; // e.g. "Observed in France · Sherpa · Local AED price unverified"
  isForeign: boolean;
  isMissing: boolean;
  isUnknownCurrency: boolean;
  displayCurrency: string | null;
  displayAmount: number | null;
}

export function formatPriceEvidenceDisplay(params: {
  amount?: number | null;
  currency?: string | null;
  priceEvidence?: PriceEvidence | null;
  shoppingCurrency: Currency;
}): FormattedPriceDisplay {
  const pe = params.priceEvidence ?? null;
  const localConfirmed =
    pe &&
    isLocallyConfirmedPriceStatus(pe.status) &&
    typeof pe.amount === 'number' &&
    Number.isFinite(pe.amount) &&
    pe.currency === params.shoppingCurrency;

  if (localConfirmed) {
    const foreignRef =
      pe.originalCurrency && pe.originalCurrency !== params.shoppingCurrency && typeof pe.originalAmount === 'number'
        ? ` (foreign ref: ${pe.originalCurrency} ${pe.originalAmount.toFixed(2)})`
        : '';
    const statusLabel =
      pe.status === 'DEMONSTRATION_PRICE'
        ? 'DEMONSTRATION PRICE (not live retail)'
        : pe.status === 'RETAILER_VERIFIED' || pe.status === 'VERIFIED_LOCAL_RETAILER_PRICE'
        ? 'Retailer-verified local price'
        : pe.status === 'OBSERVED_LOCAL_PRICE'
        ? 'Observed local price'
        : 'User-confirmed local price';
    const provenanceMeta = [
      pe.store || pe.location ? `${[pe.store, pe.location].filter(Boolean).join(' · ')}` : null,
      pe.observedAt ? `Observed ${pe.observedAt.slice(0, 10)}` : null,
    ].filter(Boolean).join(' · ');
    return {
      primaryLabel: `${params.shoppingCurrency} ${pe.amount!.toFixed(2)}`,
      secondaryNote: `${statusLabel}${provenanceMeta ? ` · ${provenanceMeta}` : ''}${foreignRef}`,
      isForeign: false,
      isMissing: false,
      isUnknownCurrency: false,
      displayCurrency: params.shoppingCurrency,
      displayAmount: pe.amount!,
    };
  }

  // Prefer explicit original source amount & currency from PriceEvidence (NEVER coerce to shoppingCurrency!)
  const rawAmount =
    pe && typeof pe.originalAmount === 'number' && Number.isFinite(pe.originalAmount)
      ? pe.originalAmount
      : pe && typeof pe.amount === 'number' && Number.isFinite(pe.amount)
      ? pe.amount
      : typeof params.amount === 'number' && Number.isFinite(params.amount)
      ? params.amount
      : null;

  const rawCurrency =
    (pe?.originalCurrency && pe.originalCurrency.trim().toUpperCase()) ||
    (pe?.currency && pe.currency.trim().toUpperCase()) ||
    (params.currency && params.currency.trim().toUpperCase()) ||
    null;

  if (rawAmount === null) {
    return {
      primaryLabel: 'Price unavailable',
      secondaryNote: 'Price unavailable — add shelf price.',
      isForeign: false,
      isMissing: true,
      isUnknownCurrency: false,
      displayCurrency: null,
      displayAmount: null,
    };
  }

  if (!rawCurrency) {
    return {
      primaryLabel: `${rawAmount.toFixed(2)} (currency unknown)`,
      secondaryNote: 'Price currency unavailable — verification required.',
      isForeign: false,
      isMissing: false,
      isUnknownCurrency: true,
      displayCurrency: null,
      displayAmount: rawAmount,
    };
  }

  if (rawCurrency !== params.shoppingCurrency) {
    const place = [pe?.location, pe?.store].filter(Boolean).join(' · ');
    const when = pe?.observedAt ? ` (${pe.observedAt})` : '';
    return {
      primaryLabel: `${rawCurrency} ${rawAmount.toFixed(2)}`,
      secondaryNote: `${place ? `Observed in ${place}${when} · ` : ''}Local ${params.shoppingCurrency} price unverified`,
      isForeign: true,
      isMissing: false,
      isUnknownCurrency: false,
      displayCurrency: rawCurrency,
      displayAmount: rawAmount,
    };
  }

  // Matching shopping currency
  const place = [pe?.store, pe?.observedAt].filter(Boolean).join(' · ');
  return {
    primaryLabel: `${rawCurrency} ${rawAmount.toFixed(2)}`,
    secondaryNote:
      pe?.status === 'HISTORICAL_PRICE'
        ? `Historical observation${place ? ` (${place})` : ''} — confirm current shelf price`
        : pe?.status === 'PRICE_EXPIRED'
        ? `Expired price observation${place ? ` (${place})` : ''} — confirm current shelf price`
        : null,
    isForeign: false,
    isMissing: false,
    isUnknownCurrency: false,
    displayCurrency: rawCurrency,
    displayAmount: rawAmount,
  };
}

const openPricesCache = new Map<string, { expiresAt: number; value: PriceEvidence | null }>();
const OPEN_PRICES_CACHE_TTL_MS = 300_000;
let openPricesCircuitOpenUntil = 0;
let openPricesConsecutiveFailures = 0;

function parseOpenPriceItem(it: Record<string, unknown>) {
  const p = typeof it.price === 'number' && Number.isFinite(it.price) && it.price > 0 ? it.price : null;
  const c = typeof it.currency === 'string' ? it.currency.trim().toUpperCase() : null;
  const d = typeof it.date === 'string' ? it.date : (typeof it.created === 'string' ? it.created : null);
  const code = typeof it.product_code === 'string' ? it.product_code.replace(/\D/g, '') : '';
  const loc = (it.location && typeof it.location === 'object' ? it.location : {}) as Record<string, unknown>;
  if (p === null || !c || !code) return null;
  return {
    code,
    price: p,
    currency: c,
    date: d,
    store: typeof loc.osm_name === 'string' ? loc.osm_name : (typeof loc.osm_brand === 'string' ? loc.osm_brand : null),
    location: [loc.osm_address_city, loc.osm_address_country].filter((x) => typeof x === 'string' && x).join(', ') || null,
  };
}

function buildOpenPriceEvidence(
  code: string,
  best: NonNullable<ReturnType<typeof parseOpenPriceItem>>,
  preferredCurrency: Currency
): PriceEvidence {
  const ageStatus = classifyPriceAgeStatus(best.date, 'HISTORICAL_PRICE');
  const supported = best.currency === 'AED' || best.currency === 'USD' || best.currency === 'INR' || best.currency === 'GBP';
  const status: PriceEvidenceStatus =
    !supported || best.currency !== preferredCurrency ? 'CURRENCY_MISMATCH' : ageStatus;

  return {
    amount: best.price,
    currency: supported ? (best.currency as Currency) : null,
    status,
    source: `Open Prices Public Ledger (barcode ${code})`,
    observedAt: best.date,
    store: best.store,
    location: best.location,
    productBarcode: code,
    originalAmount: best.price,
    originalCurrency: best.currency,
    notes:
      status === 'CURRENCY_MISMATCH'
        ? `Observed in ${best.currency}${best.store ? ` at ${best.store}` : ''} (${best.date || 'undated'}). No silent conversion to ${preferredCurrency}.`
        : `Community-reported price observation${best.store ? ` at ${best.store}` : ''}${best.date ? ` on ${best.date}` : ''}. Confirm current shelf price in store.`,
  };
}

export interface OpenPricesDetailedResult {
  prices: Map<string, PriceEvidence>;
  timedOut: boolean;
  failed: boolean;
  circuitOpen: boolean;
  fromCacheCount: number;
  batchCount: number;
  durationMs: number;
  error?: string;
}

export async function fetchOpenPricesDetailed(
  barcodes: string[],
  preferredCurrency: Currency,
  signal?: AbortSignal,
  maxBarcodes: number = 30,
  timeoutBudgetMs: number = 3500
): Promise<OpenPricesDetailedResult> {
  const startedAt = Date.now();
  const result = new Map<string, PriceEvidence>();
  const limit = Math.max(1, Math.min(45, maxBarcodes));
  const cleanCodes = [...new Set(barcodes.map((b) => b.replace(/\D/g, '')).filter((b) => b.length >= 8))].slice(0, limit);
  if (cleanCodes.length === 0 || signal?.aborted) {
    return {
      prices: result,
      timedOut: Boolean(signal?.aborted),
      failed: false,
      circuitOpen: false,
      fromCacheCount: 0,
      batchCount: 0,
      durationMs: 0,
    };
  }

  let fromCacheCount = 0;
  const uncached: string[] = [];
  const now = Date.now();
  for (const code of cleanCodes) {
    const cached = openPricesCache.get(`${code}::${preferredCurrency}`);
    if (cached && now < cached.expiresAt) {
      fromCacheCount++;
      if (cached.value) result.set(code, cached.value);
    } else {
      uncached.push(code);
    }
  }

  if (uncached.length === 0) {
    return {
      prices: result,
      timedOut: false,
      failed: false,
      circuitOpen: false,
      fromCacheCount,
      batchCount: 0,
      durationMs: Date.now() - startedAt,
    };
  }

  if (Date.now() < openPricesCircuitOpenUntil) {
    return {
      prices: result,
      timedOut: false,
      failed: true,
      circuitOpen: true,
      fromCacheCount,
      batchCount: 0,
      durationMs: Date.now() - startedAt,
      error: 'Open Prices circuit breaker open after repeated timeouts/failures.',
    };
  }

  // Batch up to 15 barcodes per request using native `product_code__in` (takes ~180ms vs 15+s!)
  const BATCH_SIZE = 15;
  const chunks: string[][] = [];
  for (let i = 0; i < uncached.length; i += BATCH_SIZE) {
    chunks.push(uncached.slice(i, i + BATCH_SIZE));
  }

  let timedOut = false;
  let failed = false;
  let lastError: string | undefined;

  await Promise.all(
    chunks.map(async (chunk) => {
      const elapsed = Date.now() - startedAt;
      const remaining = timeoutBudgetMs - elapsed;
      if (signal?.aborted || remaining < 600) {
        timedOut = true;
        return;
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(3000, remaining));
      const onParentAbort = () => ctrl.abort();
      signal?.addEventListener('abort', onParentAbort, { once: true });

      try {
        const url = `https://prices.openfoodfacts.org/api/v1/prices?product_code__in=${encodeURIComponent(chunk.join(','))}&page_size=50`;
        const res = await fetch(url, {
          signal: ctrl.signal,
          headers: {
            'User-Agent': 'ScanSafe-Guardian/2.3.8 (audit@scansafe.co.in)',
            Accept: 'application/json',
          },
        });
        if (!res.ok) {
          failed = true;
          lastError = `Open Prices HTTP ${res.status}`;
          openPricesConsecutiveFailures++;
          if (openPricesConsecutiveFailures >= 3) {
            openPricesCircuitOpenUntil = Date.now() + 45_000;
          }
          return;
        }
        const json = await res.json();
        openPricesConsecutiveFailures = 0;
        openPricesCircuitOpenUntil = 0;

        const items: Array<Record<string, unknown>> = Array.isArray(json?.items) ? json.items : [];
        const byCode = new Map<string, Array<NonNullable<ReturnType<typeof parseOpenPriceItem>>>>();
        for (const it of items) {
          const parsed = parseOpenPriceItem(it);
          if (!parsed) continue;
          if (!byCode.has(parsed.code)) byCode.set(parsed.code, []);
          byCode.get(parsed.code)!.push(parsed);
        }

        const exp = Date.now() + OPEN_PRICES_CACHE_TTL_MS;
        for (const code of chunk) {
          const candidates = (byCode.get(code) || []).sort((a, b) => {
            const aMatch = a.currency === preferredCurrency ? 1 : 0;
            const bMatch = b.currency === preferredCurrency ? 1 : 0;
            if (aMatch !== bMatch) return bMatch - aMatch;
            return (b.date || '').localeCompare(a.date || '');
          });
          if (candidates.length > 0) {
            const ev = buildOpenPriceEvidence(code, candidates[0], preferredCurrency);
            result.set(code, ev);
            openPricesCache.set(`${code}::${preferredCurrency}`, { expiresAt: exp, value: ev });
          } else {
            openPricesCache.set(`${code}::${preferredCurrency}`, { expiresAt: exp, value: null });
          }
        }
      } catch (err: any) {
        const isAbort = err?.name === 'AbortError' || ctrl.signal.aborted;
        if (isAbort) timedOut = true;
        else failed = true;
        lastError = isAbort ? 'Open Prices timeout' : err?.message || 'Open Prices error';
        openPricesConsecutiveFailures++;
        if (openPricesConsecutiveFailures >= 3) {
          openPricesCircuitOpenUntil = Date.now() + 45_000;
        }
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', onParentAbort);
      }
    })
  );

  return {
    prices: result,
    timedOut,
    failed,
    circuitOpen: false,
    fromCacheCount,
    batchCount: chunks.length,
    durationMs: Date.now() - startedAt,
    error: lastError,
  };
}

export async function fetchOpenPricesForBarcodes(
  barcodes: string[],
  preferredCurrency: Currency,
  signal?: AbortSignal,
  maxBarcodes: number = 30
): Promise<Map<string, PriceEvidence>> {
  const res = await fetchOpenPricesDetailed(barcodes, preferredCurrency, signal, maxBarcodes, 3500);
  return res.prices;
}
