/**
 * ScanSafe Guardian AI 2.2.1 — Canonical Shared Money, Currency & Budget Parser
 * Platform-independent (runs identically in Web, API, Android, and iOS).
 */

export type SupportedCurrency = 'AED' | 'USD' | 'GBP' | 'INR';

export const SUPPORTED_CURRENCIES: readonly SupportedCurrency[] = ['AED', 'USD', 'GBP', 'INR'] as const;

export const CURRENCY_SYMBOLS: Record<SupportedCurrency, string> = {
  AED: 'AED ',
  USD: '$',
  GBP: '£',
  INR: '₹',
};

export interface MoneyAmount {
  amount: number;
  minorUnits: number;
  currency: SupportedCurrency;
}

export interface ParsedBudgetConstraint {
  found: boolean;
  amount: number | null;
  minorUnits: number | null;
  currency: SupportedCurrency | null;
  ambiguousCurrency: boolean;
  operator: 'lt' | 'lte';
  scope: 'per_item' | 'total_basket';
  rawMatch: string | null;
}

const ARABIC_INDIC_MAP: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '٫': '.',
  '٬': ',',
};

export function normalizeDigits(input: string): string {
  return input.replace(/[٠-٩٫٬]/g, (ch) => ARABIC_INDIC_MAP[ch] ?? ch);
}

export function isSupportedCurrency(val: unknown): val is SupportedCurrency {
  return typeof val === 'string' && SUPPORTED_CURRENCIES.includes(val.toUpperCase() as SupportedCurrency);
}

export function toMinorUnits(amount: number): number {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new Error(`Invalid monetary amount: ${String(amount)}`);
  }
  return Math.round(amount * 100);
}

export function fromMinorUnits(minorUnits: number): number {
  return Number((minorUnits / 100).toFixed(2));
}

export function formatMoney(amount: number | null | undefined, currency: SupportedCurrency | string | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return 'Price unavailable';
  if (!currency || !isSupportedCurrency(currency)) return `${amount} (currency unverified)`;
  const cur = currency.toUpperCase() as SupportedCurrency;
  const formattedNum = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return `${CURRENCY_SYMBOLS[cur]}${formattedNum}`;
}

function detectCurrencyToken(text: string): SupportedCurrency | null {
  const s = text.toLowerCase();
  if (/\baed\b|\bdirhams?\b|د\.إ|درهم/i.test(s)) return 'AED';
  if (/\binr\b|\brs\.?\b|\brupees?\b|₹/i.test(s)) return 'INR';
  if (/\bgbp\b|\bpounds?\b|£/i.test(s)) return 'GBP';
  if (/\busd\b|\bdollars?\b|\$/i.test(s)) return 'USD';
  return null;
}

/**
 * Parses natural-language budget & currency expressions (English + Arabic-Indic digits).
 * Never silently assumes INR when currency is missing; sets ambiguousCurrency=true instead.
 */
export function parseMoneyBudgetQuery(
  rawQuery: string,
  fallbackCurrency?: SupportedCurrency
): ParsedBudgetConstraint {
  const q = normalizeDigits(rawQuery || '').trim();
  if (!q) {
    return { found: false, amount: null, minorUnits: null, currency: null, ambiguousCurrency: false, operator: 'lte', scope: 'per_item', rawMatch: null };
  }

  const scope: 'per_item' | 'total_basket' =
    /\b(?:entire\s+basket|total\s+basket|whole\s+basket|basket\s+budget|total\s+budget|for\s+the\s+(?:entire|whole)\s+basket|all\s+together|in\s+total)\b/i.test(q)
      ? 'total_basket'
      : 'per_item';

  const operator: 'lt' | 'lte' =
    /\b(?:strictly\s+less\s+than|less\s+than|below|under)\b/i.test(q) &&
    !/\b(?:or\s+less|at\s+most|max|maximum|within|budget\s+of|up\s+to|<=)\b/i.test(q)
      ? 'lt'
      : 'lte';

  // Pattern A: comparator + optional currency + number + optional currency
  const curPat = '(?:AED|USD|GBP|INR|Rs\\.?|dirhams?|rupees?|dollars?|pounds?|د\\.إ|درهم|₹|\\$|£)';
  const numPat = '(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?|\\d+(?:\\.\\d{1,2})?)';
  const re = new RegExp(
    `(?:under|below|less\\s+than|within|max(?:imum)?|at\\s+most|up\\s+to|budget\\s+(?:of|is)|<=?)\\s*(${curPat})?\\s*${numPat}\\s*(${curPat})?`,
    'i'
  );
  const m = q.match(re);

  if (m) {
    const rawNum = m[2].replace(/,/g, '');
    const amount = Number(rawNum);
    if (!Number.isFinite(amount) || amount <= 0) {
      return { found: false, amount: null, minorUnits: null, currency: null, ambiguousCurrency: false, operator, scope, rawMatch: m[0] };
    }
    const localCur = detectCurrencyToken(m[1] || '') || detectCurrencyToken(m[3] || '');
    const globalCur = localCur || detectCurrencyToken(q);
    if (!globalCur && !fallbackCurrency) {
      return { found: true, amount, minorUnits: toMinorUnits(amount), currency: null, ambiguousCurrency: true, operator, scope, rawMatch: m[0] };
    }
    return {
      found: true,
      amount,
      minorUnits: toMinorUnits(amount),
      currency: globalCur || fallbackCurrency || null,
      ambiguousCurrency: !globalCur,
      operator,
      scope,
      rawMatch: m[0],
    };
  }

  // Pattern B: currency + number without comparator (e.g. "AED 50 budget" or "50 AED total")
  const reB = new RegExp(`(${curPat})\\s*${numPat}|${numPat}\\s*(${curPat})`, 'i');
  const mb = q.match(reB);
  if (mb && /\b(?:budget|limit|cap|spend|basket)\b/i.test(q)) {
    const numStr = (mb[2] || mb[3] || '').replace(/,/g, '');
    const curStr = mb[1] || mb[4] || '';
    const amount = Number(numStr);
    const cur = detectCurrencyToken(curStr);
    if (Number.isFinite(amount) && amount > 0) {
      return {
        found: true,
        amount,
        minorUnits: toMinorUnits(amount),
        currency: cur || fallbackCurrency || null,
        ambiguousCurrency: !cur,
        operator,
        scope,
        rawMatch: mb[0],
      };
    }
  }

  return { found: false, amount: null, minorUnits: null, currency: null, ambiguousCurrency: false, operator, scope, rawMatch: null };
}

/**
 * Evaluates a single product price against a budget constraint in integer minor units.
 */
export function evaluatePriceAgainstBudget(
  price: unknown,
  productCurrency: unknown,
  budget: number | undefined,
  requestedCurrency: SupportedCurrency | undefined,
  operator: 'lt' | 'lte' = 'lte'
):
  | 'NOT_APPLICABLE'
  | 'WITHIN_BUDGET'
  | 'OVER_BUDGET'
  | 'PRICE_MISSING'
  | 'PRICE_INVALID'
  | 'CURRENCY_MISMATCH'
  | 'CURRENCY_UNVERIFIED' {
  if (budget === undefined) return 'NOT_APPLICABLE';
  if (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0) {
    throw new Error('Budget must be a positive finite number.');
  }
  if (price === undefined || price === null) return 'PRICE_MISSING';
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) return 'PRICE_INVALID';
  if (!isSupportedCurrency(productCurrency)) return 'CURRENCY_UNVERIFIED';
  const prodCur = productCurrency.toUpperCase() as SupportedCurrency;
  if (requestedCurrency && prodCur !== requestedCurrency) return 'CURRENCY_MISMATCH';
  const priceMinor = toMinorUnits(price);
  const budgetMinor = toMinorUnits(budget);
  const passes = operator === 'lt' ? priceMinor < budgetMinor : priceMinor <= budgetMinor;
  return passes ? 'WITHIN_BUDGET' : 'OVER_BUDGET';
}
