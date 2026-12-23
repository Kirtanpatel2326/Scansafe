/**
 * ScanSafe Guardian AI 2.3.2 — Guardian Rescue Mode (Bounded 8-Pass Recovery Engine)
 *
 * Activates automatically whenever POST-VERIFICATION eligible candidate count
 * is below targetCount (NOT merely based on raw search count).
 *
 * Never weakens allergy, religious, dietary, or hard budget constraints.
 * Never fabricates alternatives when no verified match exists.
 */

export interface GuardianEventRecord {
  eventId: string
  sessionId: string
  passNumber?: number
  tool: string
  timestamp: string
  durationMs: number
  action: string
  explanation: string
  resultCount: number
  evidenceSource: string
  outcome: 'ok' | 'partial' | 'empty' | 'blocked' | 'failed' | 'rescue_activated'
  recoveryStatus: 'none' | 'replanning' | 'recovered' | 'evidence_requested' | 'exhausted'
}

export interface RescuePassDefinition {
  passNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
  name: string
  strategy:
    | 'EXACT_CATEGORY'
    | 'SEMANTIC_SYNONYM'
    | 'ALTERNATIVE_BRANDS'
    | 'ALTERNATIVE_PACKAGE_SIZES'
    | 'ADDITIONAL_PROVIDERS'
    | 'EVIDENCE_RECOVERY'
    | 'BASKET_OPTIMIZATION'
    | 'FINAL_DECISION'
  description: string
}

export const RESCUE_PASS_DEFINITIONS: RescuePassDefinition[] = [
  { passNumber: 1, name: 'Exact Category Search', strategy: 'EXACT_CATEGORY', description: 'Search comparable products in the exact same category.' },
  { passNumber: 2, name: 'Semantic & Synonym Search', strategy: 'SEMANTIC_SYNONYM', description: 'Expand with category synonyms without relaxing restrictions.' },
  { passNumber: 3, name: 'Alternative Brands', strategy: 'ALTERNATIVE_BRANDS', description: 'Check alternative brands with comparable formulations.' },
  { passNumber: 4, name: 'Alternative Package Sizes', strategy: 'ALTERNATIVE_PACKAGE_SIZES', description: 'Evaluate smaller/larger packs comparing total and normalized unit price.' },
  { passNumber: 5, name: 'Additional Authorized Providers', strategy: 'ADDITIONAL_PROVIDERS', description: 'Consult Open Prices, internal reviewed catalog, and regional sources.' },
  { passNumber: 6, name: 'Evidence Recovery Request', strategy: 'EVIDENCE_RECOVERY', description: 'Request missing shelf-price photos, barcodes, or back-panel labels.' },
  { passNumber: 7, name: 'Basket Optimization', strategy: 'BASKET_OPTIMIZATION', description: 'Check compatible basket substitutions within remaining budget.' },
  { passNumber: 8, name: 'Final Decision', strategy: 'FINAL_DECISION', description: 'Return strongest eligible matches or explain exact blocking constraint.' },
]

export function generateRescueQueries(originalQuery: string, originalBrand?: string): {
  exact: string
  synonyms: string[]
  brandAlternatives: string[]
  packageVariants: string[]
} {
  const q = (originalQuery || '').toLowerCase().trim()
  const synonyms: string[] = []
  const brandAlternatives: string[] = []
  const packageVariants: string[] = []

  if (/biscuit|cookie|wafer|cracker/.test(q)) {
    synonyms.push('oat biscuit', 'digestive biscuit')
    brandAlternatives.push('plain cocoa cookie', 'wholegrain biscuit')
    packageVariants.push('mini biscuit pack')
  } else if (/chocolate|choco|cocoa|nutella|spread/.test(q)) {
    synonyms.push('dark chocolate', 'cocoa bar')
    brandAlternatives.push('vegan chocolate', 'oat milk chocolate')
    packageVariants.push('small chocolate bar')
  } else if (/cereal|oat|granola|muesli/.test(q)) {
    synonyms.push('rolled oats', 'breakfast cereal')
    brandAlternatives.push('plain oat flakes')
    packageVariants.push('oats 500g')
  } else if (/milk|drink|beverage|juice/.test(q)) {
    synonyms.push('oat milk', 'plant drink')
    brandAlternatives.push('rice drink', 'almond milk')
    packageVariants.push('mini drink pack')
  } else if (/chip|crisp|snack|popcorn/.test(q)) {
    synonyms.push('baked crisps', 'roasted snacks')
    brandAlternatives.push('rice cakes', 'plain popcorn')
    packageVariants.push('single serve snack')
  } else {
    const words = q.split(/\s+/).filter((w) => w.length >= 3)
    if (words.length > 1) synonyms.push(words.slice(-2).join(' '))
    if (words.length > 0) brandAlternatives.push(`plain ${words[words.length - 1]}`)
  }

  const brandClean = (originalBrand || '').toLowerCase().trim()
  const filterDup = (list: string[]) =>
    [...new Set(list)]
      .filter((x) => x && x !== q && (!brandClean || !x.includes(brandClean)))
      .slice(0, 2)

  return {
    exact: q || 'chocolate biscuit',
    synonyms: filterDup(synonyms),
    brandAlternatives: filterDup(brandAlternatives),
    packageVariants: filterDup(packageVariants),
  }
}

let eventCounter = 0
export function createGuardianEvent(
  params: Omit<GuardianEventRecord, 'eventId' | 'timestamp'>
): GuardianEventRecord {
  eventCounter += 1
  return {
    ...params,
    eventId: `evt_${Date.now()}_${eventCounter}`,
    timestamp: new Date().toISOString(),
  }
}
