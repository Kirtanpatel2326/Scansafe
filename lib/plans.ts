/**
 * ScanSafe Official Plans and Scan Packs Catalog
 * Server-owned, source of truth for pricing and credit allotments.
 */

export interface ScanPack {
  id: string
  name: string
  scans: number
  priceInr: number // in Rupees
  pricePaise: number // in Paise (for Razorpay)
  priceUsd?: number
  priceCents?: number
  currency?: 'INR' | 'USD'
  tier?: 'standard' | 'pro' | 'super'
  billingCycle?: 'monthly' | '6m' | 'yearly'
  guardianAgent?: boolean
  isUnlimited?: boolean
  tag?: string
  description: string
  isPopular?: boolean
  features: string[]
}

/**
 * Safe submission fallback:
 * Live payments remain unverified against a real disposable database in this environment.
 * Default is false (prototype demonstration mode) unless explicitly enabled via environment variable.
 */
export const LIVE_PAYMENTS_ENABLED = 
  process.env.ENABLE_LIVE_PAYMENTS === "true" || 
  process.env.NEXT_PUBLIC_ENABLE_LIVE_PAYMENTS === "true";

export const SCAN_PACKS: Record<string, ScanPack> = {
  pack_10: {
    id: "pack_10",
    name: "10 Scan Pack",
    scans: 10,
    priceInr: 10,
    pricePaise: 1000,
    priceUsd: 1,
    priceCents: 100,
    tag: "₹1.00/scan",
    description: "10 lifetime scans for quick label checks.",
    features: [
      "10 High-Precision Food Scans",
      "Instant OCR & Additive Analysis",
      "Personalized Allergen Checks",
      "Never Expires"
    ]
  },
  pack_100: {
    id: "pack_100",
    name: "100 Scan Pack",
    scans: 100,
    priceInr: 99,
    pricePaise: 9900,
    priceUsd: 9,
    priceCents: 900,
    tag: "₹0.99/scan",
    description: "100 lifetime scans for regular grocery shopping.",
    features: [
      "100 High-Precision Food Scans",
      "Side-by-Side Product Comparison (2 credits/test)",
      "Composite Meal Composer (1 credit/meal)",
      "Complete History Browser",
      "Never Expires"
    ]
  },
  pack_320: {
    id: "pack_320",
    name: "320 Scan Pack",
    scans: 320,
    priceInr: 299,
    pricePaise: 29900,
    priceUsd: 29,
    priceCents: 2900,
    tag: "Most Popular ⭐ (₹0.93/scan)",
    isPopular: true,
    description: "320 lifetime scans for health-conscious families.",
    features: [
      "320 High-Precision Food Scans",
      "Multi-Profile Family Dietary Modes",
      "Advanced Additive & Toxicology Deep Dives",
      "Smart Food Alternatives & Clean Swaps",
      "Priority OCR Processing",
      "Never Expires"
    ]
  },
  pack_1200: {
    id: "pack_1200",
    name: "1200 Scan Pack",
    scans: 1200,
    priceInr: 999,
    pricePaise: 99900,
    priceUsd: 99,
    priceCents: 9900,
    tag: "Best Value 👑 (₹0.83/scan)",
    description: "1,200 lifetime scans for fitness enthusiasts & bulk shoppers.",
    features: [
      "1,200 High-Precision Food Scans",
      "Unlimited Family Profiles",
      "Exportable Clean PDF Health Breakdowns",
      "Priority AI Engine Access",
      "Dedicated Support",
      "Never Expires"
    ]
  }
};

export const INDIA_PLANS: Record<string, ScanPack> = {
  // === INDIA STANDARD (₹49/mo, ₹269/6mo, ₹499/yr) — 20 scans/mo, NO Guardian Agent ===
  in_standard_monthly: {
    id: "in_standard_monthly",
    name: "Standard",
    scans: 20,
    priceInr: 49,
    pricePaise: 4900,
    currency: "INR",
    tier: "standard",
    billingCycle: "monthly",
    guardianAgent: false,
    tag: "Student Friendly",
    description: "Essential clinical food label scanning at an ultra-affordable India price.",
    features: [
      "20 High-Precision Food Scans / month",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },
  in_standard_6m: {
    id: "in_standard_6m",
    name: "Standard",
    scans: 120,
    priceInr: 269,
    pricePaise: 26900,
    currency: "INR",
    tier: "standard",
    billingCycle: "6m",
    guardianAgent: false,
    tag: "Save ₹25",
    description: "6-month plan with 20 scans every month for smart grocery shopping.",
    features: [
      "20 High-Precision Food Scans / month (120 total)",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },
  in_standard_yearly: {
    id: "in_standard_yearly",
    name: "Standard",
    scans: 240,
    priceInr: 499,
    pricePaise: 49900,
    currency: "INR",
    tier: "standard",
    billingCycle: "yearly",
    guardianAgent: false,
    tag: "~2 Months Free",
    description: "Annual plan with 20 scans every month for consistent clean eating.",
    features: [
      "20 High-Precision Food Scans / month (240 total)",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },

  // === INDIA PRO (₹149/mo, ₹799/6mo, ₹1,299/yr) — 40 scans/mo, WITH Guardian Agent ===
  in_pro_monthly: {
    id: "in_pro_monthly",
    name: "Pro",
    scans: 40,
    priceInr: 149,
    pricePaise: 14900,
    currency: "INR",
    tier: "pro",
    billingCycle: "monthly",
    guardianAgent: true,
    isPopular: true,
    tag: "Most Popular ⭐",
    description: "Advanced clinical screening + autonomous Guardian Agent intelligence.",
    features: [
      "40 High-Precision Food Scans / month",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },
  in_pro_6m: {
    id: "in_pro_6m",
    name: "Pro",
    scans: 240,
    priceInr: 799,
    pricePaise: 79900,
    currency: "INR",
    tier: "pro",
    billingCycle: "6m",
    guardianAgent: true,
    isPopular: true,
    tag: "Save ₹95 ⭐",
    description: "6-month Pro access with 40 scans/month & Guardian Agent.",
    features: [
      "40 High-Precision Food Scans / month (240 total)",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },
  in_pro_yearly: {
    id: "in_pro_yearly",
    name: "Pro",
    scans: 480,
    priceInr: 1299,
    pricePaise: 129900,
    currency: "INR",
    tier: "pro",
    billingCycle: "yearly",
    guardianAgent: true,
    isPopular: true,
    tag: "3+ Months Free ⭐",
    description: "Annual Pro access with 40 scans/month & Guardian Agent.",
    features: [
      "40 High-Precision Food Scans / month (480 total)",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },

  // === INDIA SUPER (₹299/mo, ₹1,499/6mo, ₹2,499/yr) — EVERYTHING UNLIMITED ===
  in_super_monthly: {
    id: "in_super_monthly",
    name: "Super",
    scans: 999999,
    priceInr: 299,
    pricePaise: 29900,
    currency: "INR",
    tier: "super",
    billingCycle: "monthly",
    guardianAgent: true,
    isUnlimited: true,
    tag: "Everything Unlimited 👑",
    description: "Unrestricted scans, unlimited Guardian Agent & full family protection.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  },
  in_super_6m: {
    id: "in_super_6m",
    name: "Super",
    scans: 999999,
    priceInr: 1499,
    pricePaise: 149900,
    currency: "INR",
    tier: "super",
    billingCycle: "6m",
    guardianAgent: true,
    isUnlimited: true,
    tag: "Save ₹295 👑",
    description: "6 months of completely unlimited scans & Guardian Agent.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  },
  in_super_yearly: {
    id: "in_super_yearly",
    name: "Super",
    scans: 999999,
    priceInr: 2499,
    pricePaise: 249900,
    currency: "INR",
    tier: "super",
    billingCycle: "yearly",
    guardianAgent: true,
    isUnlimited: true,
    tag: "Save ₹1,089 👑",
    description: "Full year of completely unlimited scans & Guardian Agent.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  }
};

export const INTERNATIONAL_PLANS: Record<string, ScanPack> = {
  // === STANDARD ($10/mo, $55/6mo, $110/yr) — 20 scans/mo, NO Guardian Agent ===
  intl_standard_monthly: {
    id: "intl_standard_monthly",
    name: "Standard",
    scans: 20,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 10,
    priceCents: 1000,
    currency: "USD",
    tier: "standard",
    billingCycle: "monthly",
    guardianAgent: false,
    tag: "$10 / month",
    description: "Essential clinical food label scanning for everyday grocery shopping.",
    features: [
      "20 High-Precision Food Scans / month",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },
  intl_standard_6m: {
    id: "intl_standard_6m",
    name: "Standard",
    scans: 120,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 55,
    priceCents: 5500,
    currency: "USD",
    tier: "standard",
    billingCycle: "6m",
    guardianAgent: false,
    tag: "Save $5 ($9.17/mo)",
    description: "6-month plan with 20 scans every month for smart grocery shopping.",
    features: [
      "20 High-Precision Food Scans / month (120 total)",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },
  intl_standard_yearly: {
    id: "intl_standard_yearly",
    name: "Standard",
    scans: 240,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 110,
    priceCents: 11000,
    currency: "USD",
    tier: "standard",
    billingCycle: "yearly",
    guardianAgent: false,
    tag: "1 Month Free ($9.17/mo)",
    description: "Annual plan with 20 scans every month for consistent clean eating.",
    features: [
      "20 High-Precision Food Scans / month (240 total)",
      "Chemical Synergy & Greenwashing Detection",
      "Personalized Allergen & Dietary Alerts",
      "Full Scan History & Saved List"
    ]
  },

  // === PRO ($25/mo, $140/6mo, $275/yr) — 40 scans/mo, WITH Guardian Agent ===
  intl_pro_monthly: {
    id: "intl_pro_monthly",
    name: "Pro",
    scans: 40,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 25,
    priceCents: 2500,
    currency: "USD",
    tier: "pro",
    billingCycle: "monthly",
    guardianAgent: true,
    isPopular: true,
    tag: "Most Popular ⭐",
    description: "Advanced clinical screening + autonomous Guardian Agent intelligence.",
    features: [
      "40 High-Precision Food Scans / month",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },
  intl_pro_6m: {
    id: "intl_pro_6m",
    name: "Pro",
    scans: 240,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 140,
    priceCents: 14000,
    currency: "USD",
    tier: "pro",
    billingCycle: "6m",
    guardianAgent: true,
    isPopular: true,
    tag: "Save $10 ⭐",
    description: "6-month Pro access with 40 scans/month & Guardian Agent.",
    features: [
      "40 High-Precision Food Scans / month (240 total)",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },
  intl_pro_yearly: {
    id: "intl_pro_yearly",
    name: "Pro",
    scans: 480,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 275,
    priceCents: 27500,
    currency: "USD",
    tier: "pro",
    billingCycle: "yearly",
    guardianAgent: true,
    isPopular: true,
    tag: "1 Month Free ⭐",
    description: "Annual Pro access with 40 scans/month & Guardian Agent.",
    features: [
      "40 High-Precision Food Scans / month (480 total)",
      "Includes Guardian Agent AI Assistant",
      "PCOS, Renal & Pediatric Clinical Profiles",
      "Smart Swaps & Product Comparison",
      "Priority OCR & PDF Health Exports"
    ]
  },

  // === SUPER ($50/mo, $265/6mo, $500/yr) — EVERYTHING UNLIMITED ===
  intl_super_monthly: {
    id: "intl_super_monthly",
    name: "Super",
    scans: 999999,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 50,
    priceCents: 5000,
    currency: "USD",
    tier: "super",
    billingCycle: "monthly",
    guardianAgent: true,
    isUnlimited: true,
    tag: "Everything Unlimited 👑",
    description: "Unrestricted scans, unlimited Guardian Agent & full family protection.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  },
  intl_super_6m: {
    id: "intl_super_6m",
    name: "Super",
    scans: 999999,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 265,
    priceCents: 26500,
    currency: "USD",
    tier: "super",
    billingCycle: "6m",
    guardianAgent: true,
    isUnlimited: true,
    tag: "Save $35 👑",
    description: "6 months of completely unlimited scans & Guardian Agent.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  },
  intl_super_yearly: {
    id: "intl_super_yearly",
    name: "Super",
    scans: 999999,
    priceInr: 0,
    pricePaise: 0,
    priceUsd: 500,
    priceCents: 50000,
    currency: "USD",
    tier: "super",
    billingCycle: "yearly",
    guardianAgent: true,
    isUnlimited: true,
    tag: "2 Months Free ($41.67/mo) 👑",
    description: "Full year of completely unlimited scans & Guardian Agent.",
    features: [
      "Unlimited Food Label Scans",
      "Unlimited Guardian Agent Runs",
      "Unlimited Family Dietary Profiles",
      "Everything in Pro + Priority AI Engine",
      "Dedicated VIP Support"
    ]
  }
};

const LEGACY_PACK_ALIASES: Record<string, string> = {
  day: "pack_10",
  week: "pack_100",
  month: "pack_320",
  year: "pack_1200"
};

export const INITIAL_FREE_SCANS = 5;
export const FREE_TRIAL_DAYS = 7;

export function evaluateFreeTrial(
  plan?: string | null,
  userCreatedAt?: string | Date | null
): { isFreePlan: boolean; expired: boolean; expiresAt: string | null; daysRemaining: number } {
  const isFreePlan = !plan || plan === "free";
  if (!isFreePlan || !userCreatedAt) {
    return { isFreePlan, expired: false, expiresAt: null, daysRemaining: 0 };
  }

  const createdMs = new Date(userCreatedAt).getTime();
  if (!Number.isFinite(createdMs)) {
    return { isFreePlan: true, expired: false, expiresAt: null, daysRemaining: FREE_TRIAL_DAYS };
  }

  const expiresMs = createdMs + FREE_TRIAL_DAYS * 24 * 60 * 60 * 1000;
  const remainingMs = expiresMs - Date.now();
  const expired = remainingMs <= 0;
  const daysRemaining = expired ? 0 : Math.max(1, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));

  return {
    isFreePlan: true,
    expired,
    expiresAt: new Date(expiresMs).toISOString(),
    daysRemaining
  };
}
export const CREDIT_COSTS = {
  SCAN: 1,
  COMPARE: 2,
  MEAL_COMPOSER: 1
} as const;

/**
 * Validates and retrieves a scan pack or international plan. Strictly checks own properties
 * to prevent inherited prototype pollution or malformed strings.
 */
export function getScanPack(packId: unknown): ScanPack | null {
  if (typeof packId !== "string" || !packId || packId.length > 50) {
    return null;
  }

  const normalized = packId.trim();

  // Check official India legacy scan packs directly with hasOwnProperty
  if (Object.prototype.hasOwnProperty.call(SCAN_PACKS, normalized)) {
    return SCAN_PACKS[normalized];
  }

  // Check India 3-tier INR plans directly with hasOwnProperty
  if (Object.prototype.hasOwnProperty.call(INDIA_PLANS, normalized)) {
    return INDIA_PLANS[normalized];
  }

  // Check international USD catalog directly with hasOwnProperty
  if (Object.prototype.hasOwnProperty.call(INTERNATIONAL_PLANS, normalized)) {
    return INTERNATIONAL_PLANS[normalized];
  }

  // Check legacy aliases
  if (Object.prototype.hasOwnProperty.call(LEGACY_PACK_ALIASES, normalized)) {
    const aliasTarget = LEGACY_PACK_ALIASES[normalized];
    return SCAN_PACKS[aliasTarget] || null;
  }

  return null;
}

export function getAllPacks(): ScanPack[] {
  return [
    SCAN_PACKS.pack_10,
    SCAN_PACKS.pack_100,
    SCAN_PACKS.pack_320,
    SCAN_PACKS.pack_1200
  ];
}

export interface CurrencyConfig {
  code: string;
  symbol: string;
  rateFromUsd: number;
  zeroDecimal?: boolean;
  countryName?: string;
}

/**
 * Server-owned currency conversion table for all foreign countries outside India.
 * Converts canonical USD plan prices into the visitor's local currency.
 */
export const COUNTRY_CURRENCY_MAP: Record<string, CurrencyConfig> = {
  US: { code: "USD", symbol: "$", rateFromUsd: 1.0, countryName: "United States" },
  CA: { code: "CAD", symbol: "CA$", rateFromUsd: 1.40, countryName: "Canada" },
  GB: { code: "GBP", symbol: "£", rateFromUsd: 0.79, countryName: "United Kingdom" },
  AU: { code: "AUD", symbol: "A$", rateFromUsd: 1.54, countryName: "Australia" },
  NZ: { code: "NZD", symbol: "NZ$", rateFromUsd: 1.68, countryName: "New Zealand" },
  SG: { code: "SGD", symbol: "S$", rateFromUsd: 1.34, countryName: "Singapore" },
  AE: { code: "AED", symbol: "AED ", rateFromUsd: 3.67, countryName: "United Arab Emirates" },
  SA: { code: "SAR", symbol: "SAR ", rateFromUsd: 3.75, countryName: "Saudi Arabia" },
  CH: { code: "CHF", symbol: "CHF ", rateFromUsd: 0.88, countryName: "Switzerland" },
  JP: { code: "JPY", symbol: "¥", rateFromUsd: 152, zeroDecimal: true, countryName: "Japan" },
  MY: { code: "MYR", symbol: "RM ", rateFromUsd: 4.45, countryName: "Malaysia" },
  BR: { code: "BRL", symbol: "R$", rateFromUsd: 5.80, countryName: "Brazil" },
  MX: { code: "MXN", symbol: "MX$", rateFromUsd: 20.2, countryName: "Mexico" },
  ZA: { code: "ZAR", symbol: "R ", rateFromUsd: 18.1, countryName: "South Africa" },
  // Eurozone countries
  DE: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Germany" },
  FR: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "France" },
  IT: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Italy" },
  ES: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Spain" },
  NL: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Netherlands" },
  BE: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Belgium" },
  AT: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Austria" },
  IE: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Ireland" },
  PT: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Portugal" },
  FI: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Finland" },
  GR: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Greece" },
  LU: { code: "EUR", symbol: "€", rateFromUsd: 0.92, countryName: "Luxembourg" }
};

export function getCurrencyConfigForCountry(countryCode?: string | null): CurrencyConfig {
  const code = (countryCode || "US").toUpperCase().trim();
  if (Object.prototype.hasOwnProperty.call(COUNTRY_CURRENCY_MAP, code)) {
    return COUNTRY_CURRENCY_MAP[code];
  }
  return COUNTRY_CURRENCY_MAP.US;
}

export function getCurrencyConfigByCode(currencyCode: string): CurrencyConfig {
  const code = currencyCode.toUpperCase().trim();
  const match = Object.values(COUNTRY_CURRENCY_MAP).find((c) => c.code === code);
  return match || COUNTRY_CURRENCY_MAP.US;
}

/**
 * Converts a canonical USD price into cleanly rounded local currency & gateway minor units.
 */
export function convertUsdToLocalCurrency(
  priceUsd: number,
  currencyConfig: CurrencyConfig
): { displayAmount: number; minorUnits: number; formatted: string; currency: string; symbol: string } {
  const displayAmount = Math.round(priceUsd * currencyConfig.rateFromUsd);
  const minorUnits = currencyConfig.zeroDecimal ? displayAmount : displayAmount * 100;
  return {
    displayAmount,
    minorUnits,
    formatted: `${currencyConfig.symbol}${displayAmount}`,
    currency: currencyConfig.code,
    symbol: currencyConfig.symbol
  };
}

export function getIndiaPlansByCycle(cycle: 'monthly' | '6m' | 'yearly'): ScanPack[] {
  return [
    INDIA_PLANS[`in_standard_${cycle}`],
    INDIA_PLANS[`in_pro_${cycle}`],
    INDIA_PLANS[`in_super_${cycle}`]
  ];
}

export function getInternationalPlansByCycle(cycle: 'monthly' | '6m' | 'yearly'): ScanPack[] {
  return [
    INTERNATIONAL_PLANS[`intl_standard_${cycle}`],
    INTERNATIONAL_PLANS[`intl_pro_${cycle}`],
    INTERNATIONAL_PLANS[`intl_super_${cycle}`]
  ];
}
