import {
  Constraint,
  Currency,
  BudgetStatus,
  ProductEvidence,
  EvaluatedProduct,
  AllergenStatus,
  GoalRelevanceStatus,
} from './types'
import {
  COMPILED_ALLERGEN_MATCHERS,
  MULTILINGUAL_ALLERGEN_ALIASES,
  MULTILINGUAL_PRECAUTIONARY_REGEX,
  analyzeMultilingualProductEvidence,
  detectUnsupportedIngredientLanguage,
  foldDiacritics,
  getPrecompiledFreeFromRegex,
  isPlaceholderAllergenStatement,
  isPlaceholderIngredientsText,
  isTruncatedIngredientsText,
  isTruncatedStatementText,
  matchCompiledAllergenOnSurface,
  matchGermanCompoundOnSurface,
  prepareNormalizedSurface,
} from '../multilingual-allergens'

const SUPPORTED_CURRENCIES = new Set<string>(['INR', 'AED', 'USD', 'GBP'])

export function toMinorCurrencyUnits(amount: number): number {
  return Math.round(amount * 100)
}

export const AMBIGUOUS_DISCLOSURE_PATTERNS: Array<{
  pattern: RegExp
  label: string
  affects: Constraint[]
  reason: string
}> = [
  {
    pattern: /\bspices?\s*(?:and|&)\s*condiments?\b/i,
    label: 'Spices & Condiments',
    affects: ['swaminarayan', 'jain', 'mustard', 'celery'],
    reason: 'Undisclosed spice blends can contain onion, garlic, or hing powder without separate listing.',
  },
  {
    pattern: /\bnatural\s+flavou?r(?:s|ing)?\b|\bnature[- ]identical\s+flavou?r(?:s|ing)?\b/i,
    label: 'Natural / Nature-Identical Flavours',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Flavour carriers or extracts may contain ethanol, dairy, allium, or animal-derived notes.',
  },
  {
    pattern: /\b(?:ins|e)\s*-?\s*(?:631|627|635)\b|disodium\s+(?:inosinate|guanylate|5'-?ribonucleotides)/i,
    label: 'Flavour Enhancer (INS/E 631, 627, 635)',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Origin (plant, yeast/microbial, or fish/meat) is unspecified on the label.',
  },
  {
    pattern: /\b(?:ins|e)\s*-?\s*471\b|mono[- ]?and\s+diglycerides/i,
    label: 'Emulsifier INS/E 471',
    affects: ['swaminarayan', 'jain', 'halal'],
    reason: 'Mono- and diglycerides may be plant-based or animal-fat derived unless certified.',
  },
  {
    pattern: /(?<!\b(?:water|coconut|coconut\s+water|soy|soya|oat|almond|vegan|plant[- ]based|non[- ]?dairy)\s)\bkefir(?:\s+(?:grains?|cultures?|ferment|starter))?\b/i,
    label: 'Kefir (unspecified fermentation source)',
    affects: ['milk'],
    reason: 'Kefir is typically cultured from mammalian milk unless explicitly verified as water kefir or plant-based dairy-free.',
  },
  {
    pattern: /(?<!\b(?:soy|soya|soybean|sunflower|rapeseed|canola|egg|tournesol|soja)\s)\blecithin\b|\be\s*-?\s*322\b(?!\s*\(?\s*(?:sunflower|tournesol|sonnenblumen))/i,
    label: 'Unspecified Lecithin / E322',
    affects: ['soy'],
    reason: 'Source of lecithin/E322 is not declared (may be soy, sunflower, or rapeseed). Verify physical packaging.',
  },
]

export const COMPREHENSIVE_ALLERGEN_ALIASES: Record<Constraint, string[]> = MULTILINGUAL_ALLERGEN_ALIASES

const ALL_CONSTRAINT_KEYS = Object.keys(COMPILED_ALLERGEN_MATCHERS) as Constraint[]

function screenConstraintOnSurface(
  surface: ReturnType<typeof prepareNormalizedSurface>,
  constraint: Constraint,
  ignoreContextAndNegation: boolean = false
): string[] {
  const hits: string[] = []
  const matchers = COMPILED_ALLERGEN_MATCHERS[constraint] || []
  for (const matcher of matchers) {
    if (matchCompiledAllergenOnSurface(surface, matcher, constraint, ignoreContextAndNegation)) {
      hits.push(`${constraint}: ${matcher.alias}`)
    }
  }
  const compoundHit = matchGermanCompoundOnSurface(surface, constraint)
  if (compoundHit) {
    hits.push(`${constraint}: ${compoundHit}`)
  }
  return hits
}

export function evaluateDeterministicSafety(
  product: ProductEvidence,
  constraints: Constraint[],
  budget?: number,
  requestedCurrency?: Currency,
  budgetOperator: 'lt' | 'lte' = 'lte'
): EvaluatedProduct {
  const rawIngredients = product.ingredients || ''
  const rawAllergenStmt = product.allergenStatement || ''
  const rawTranslated = product.translatedIngredients || ''
  const rawPrecautionary = product.precautionaryStatement || ''
  const rawOcrText = product.ocrText || ''
  const rawMfgInfo = product.manufacturerAllergenInfo || ''
  const rawUserEvidence = product.userConfirmedEvidence || ''
  const rawExtraEvidence = product.additionalSafetyEvidence || ''

  // Single canonical separate-field multilingual analysis across ALL evidence fields
  const fieldAnalysis = analyzeMultilingualProductEvidence({
    ingredients: rawIngredients,
    translatedIngredients: rawTranslated,
    allergenStatement: rawAllergenStmt,
    precautionaryStatement: rawPrecautionary,
    ocrText: rawOcrText,
    manufacturerAllergenInfo: rawMfgInfo,
    userConfirmedEvidence: rawUserEvidence,
    additionalSafetyEvidence: rawExtraEvidence,
    evidenceSource: product.evidenceSource,
    constraints,
    labelComplete: product.labelComplete,
  })

  // Single-pass surface preparation per segment (eliminates repeated normalization & RegExp compilation)
  const precautionaryRegex = MULTILINGUAL_PRECAUTIONARY_REGEX
  const ingSegments = [rawIngredients, rawTranslated, rawOcrText, rawMfgInfo, rawUserEvidence, rawExtraEvidence]
    .filter(Boolean)
    .join('\n')
    .split(/[.;\n]/)
  const stmtSegments = [rawAllergenStmt, rawPrecautionary]
    .filter(Boolean)
    .join('\n')
    .split(/[.;\n]/)

  const directIngredientsSurface = prepareNormalizedSurface(
    ingSegments.filter((seg) => !precautionaryRegex.test(seg)).join('. ')
  )
  const directStmtSurface = prepareNormalizedSurface(
    rawAllergenStmt
      .split(/[.;\n]/)
      .filter((seg) => !precautionaryRegex.test(seg))
      .join('. ')
  )
  const fullIngredientsSurface = prepareNormalizedSurface(
    [rawIngredients, rawTranslated, rawOcrText, rawMfgInfo, rawUserEvidence, rawExtraEvidence].filter(Boolean).join(' ')
  )
  const combinedFolded = `${fullIngredientsSurface.folded} ${prepareNormalizedSurface([rawAllergenStmt, rawPrecautionary].filter(Boolean).join(' ')).folded}`

  const langCheck = detectUnsupportedIngredientLanguage(
    [rawIngredients, rawTranslated, rawAllergenStmt, rawPrecautionary, rawOcrText, rawMfgInfo, rawUserEvidence, rawExtraEvidence]
      .filter(Boolean)
      .join(' ')
  )
  const unsupportedFields = fieldAnalysis.fields.filter((f) => f.languageCoverage === 'PARTIAL_COVERAGE')
  const hasUnsupportedFieldNeedingReview = unsupportedFields.length > 0 || langCheck.unsupported

  const missingOrPlaceholderIngredients = isPlaceholderIngredientsText(rawIngredients)
  const truncatedIngredients =
    !missingOrPlaceholderIngredients &&
    (isTruncatedIngredientsText(rawIngredients) ||
      fullIngredientsSurface.truncatedByLengthLimit ||
      directIngredientsSurface.truncatedByLengthLimit)
  const truncatedAllergenStmt = Boolean(rawAllergenStmt.trim()) && isTruncatedStatementText(rawAllergenStmt)
  const truncatedPrecautionaryStmt = Boolean(rawPrecautionary.trim()) && isTruncatedStatementText(rawPrecautionary)
  const missingOrPlaceholderAllergenStmt = isPlaceholderAllergenStatement(rawAllergenStmt)

  // 1. Direct active allergen hits across ALL evidence fields (explicit allergen statement, ingredients, translations, OCR, extra info)
  const allergenHits: string[] = []
  for (const field of fieldAnalysis.fields) {
    if (field.fieldName === 'precautionaryStatement') continue
    field.matchedAllergens.forEach((c, idx) => {
      if (!constraints.includes(c)) return
      const phrase = field.matchedOriginalPhrases[idx] || c
      allergenHits.push(`${c}: ${phrase} (${field.fieldName})`)
    })
  }
  for (const constraint of constraints) {
    const ingHits = screenConstraintOnSurface(directIngredientsSurface, constraint, false)
    const stmtHits = screenConstraintOnSurface(directStmtSurface, constraint, false)
    for (const h of ingHits) allergenHits.push(h)
    for (const h of stmtHits) allergenHits.push(h)
  }

  // Unspecified lecithin / E322 conservatively requires review under soy restriction
  const hasExplicitSoyHit = allergenHits.some((h) => h.startsWith('soy:'))
  const hasUnspecifiedLecithin =
    constraints.includes('soy') &&
    !hasExplicitSoyHit &&
    /(?<!\b(?:soy|soya|soybean|sunflower|rapeseed|canola|egg|tournesol|soja|sonnenblumen)\s)\blecithin\b|\be\s*-?\s*322\b(?!\s*\(?\s*(?:sunflower|tournesol|sonnenblumen))/i.test(
      directIngredientsSurface.normalized
    ) &&
    !/sunflower\s+lecithin|rapeseed\s+lecithin|canola\s+lecithin|l[eé]cithine\s+de\s+tournesol|sonnenblumenlecithin/i.test(
      directIngredientsSurface.normalized
    )

  // 2. Precautionary cross-contact screening across ALL fields (English, German, French, Arabic, Russian, Chinese, Japanese, Korean, etc.)
  const precautionarySegments = [...ingSegments, ...stmtSegments].filter((segment) =>
    precautionaryRegex.test(segment)
  )
  let precautionaryNotice = false
  let precautionarySpecific = false
  if (fieldAnalysis.mayContainMatchedAllergens.some((c) => constraints.includes(c))) {
    precautionaryNotice = true
    precautionarySpecific = true
  }
  if (!precautionarySpecific) {
    for (const seg of precautionarySegments) {
      // Truncated bare precautionary fragments ("May contain...") with zero specific allergens
      // must fail closed as REQUIRES_LABEL_REVIEW rather than masquerading as MAY_CONTAIN.
      if (isTruncatedStatementText(seg)) {
        const segSurfaceCheck = prepareNormalizedSurface(seg)
        const anyDirect = ALL_CONSTRAINT_KEYS.some((c) => screenConstraintOnSurface(segSurfaceCheck, c, true).length > 0)
        if (!anyDirect) continue
      }
      const segSurface = prepareNormalizedSurface(seg)
      const mentionedTypes = ALL_CONSTRAINT_KEYS.filter(
        (c) => screenConstraintOnSurface(segSurface, c, true).length > 0
      )
      if (mentionedTypes.length === 0) {
        // Unspecified non-truncated cross-contact ("made in facility with allergens") -> conservative NEEDS_REVIEW
        precautionaryNotice = true
        continue
      }
      if (mentionedTypes.some((t) => constraints.includes(t))) {
        precautionaryNotice = true
        precautionarySpecific = true
        break
      }
    }
  }

  // 3. Contradictory vs unverified "free-from" claim analysis (precompiled claim regexes)
  let conflictingClaims = false
  const unverifiedClaims: string[] = []
  for (const constraint of constraints) {
    const claimRe = getPrecompiledFreeFromRegex(constraint)
    const hasFreeFromClaim = claimRe ? claimRe.test(combinedFolded) : false
    if (!hasFreeFromClaim) continue
    const hasDirectIngredient =
      screenConstraintOnSurface(fullIngredientsSurface, constraint, false).length > 0
    if (hasDirectIngredient) {
      conflictingClaims = true
    } else {
      conflictingClaims = true
      unverifiedClaims.push(`Unverified free-from claim for ${constraint}`)
    }
  }

  // 3b. Ambiguous FSSAI / GCC / fermentation ingredient disclosures (scan both normalized & collapsed OCR surface)
  const ambiguousDisclosures: string[] = []
  for (const amb of AMBIGUOUS_DISCLOSURE_PATTERNS) {
    if (
      (amb.pattern.test(directIngredientsSurface.normalized) ||
        amb.pattern.test(directIngredientsSurface.collapsedFolded)) &&
      amb.affects.some((a) => constraints.includes(a))
    ) {
      ambiguousDisclosures.push(`${amb.label}: ${amb.reason}`)
    }
  }

  // 4. Evidence Freshness & Provenance Audit
  const reasons: string[] = []
  let isStale = false
  if (product.retrievedAt) {
    const retrievedTime = new Date(product.retrievedAt).getTime()
    if (!isNaN(retrievedTime)) {
      const ageDays = (Date.now() - retrievedTime) / (1000 * 60 * 60 * 24)
      if (ageDays > 180) {
        isStale = true
        reasons.push(
          `Needs Review: Evidence record is ${Math.round(ageDays)} days old (> 180 days). Manufacturing lines and product formulations may have changed.`
        )
      }
    }
  }

  const limitations = [...(product.evidenceLimitations || [])]
  if (
    product.sourceType === 'OPEN_FOOD_FACTS_CROWDSOURCED' ||
    product.verificationStatus === 'CROWDSOURCED_COMMUNITY'
  ) {
    if (!limitations.some((l) => l.includes('Crowdsourced'))) {
      limitations.push(
        'Crowdsourced community data: Volunteer submitted; not verified by manufacturer or laboratory testing.'
      )
    }
  } else if (
    product.sourceType === 'INTERNAL_CACHE_OCR' ||
    product.verificationStatus === 'UNVERIFIED_COMMUNITY_OCR'
  ) {
    if (!limitations.some((l) => l.includes('OCR'))) {
      limitations.push(
        'Internal community OCR cache: Extracted from user packaging photos; unverified against manufacturer registry.'
      )
    }
  }

  // 4b. Canonical Budget & Currency Enforcement (integer minor units, zero silent relabeling)
  let budgetStatus: BudgetStatus = 'NOT_APPLICABLE'
  if (budget !== undefined) {
    if (typeof budget !== 'number' || !Number.isFinite(budget) || budget <= 0) {
      throw new Error('Invalid budget constraint: budget must be a positive finite number.')
    }
    if (product.price === undefined || product.price === null) {
      budgetStatus = 'PRICE_MISSING'
    } else if (typeof product.price !== 'number' || !Number.isFinite(product.price) || product.price < 0) {
      budgetStatus = 'PRICE_INVALID'
    } else if (!product.currency || !SUPPORTED_CURRENCIES.has(product.currency)) {
      budgetStatus = 'CURRENCY_UNVERIFIED'
    } else if (requestedCurrency && product.currency !== requestedCurrency) {
      budgetStatus = 'CURRENCY_MISMATCH'
    } else if (
      budgetOperator === 'lt'
        ? toMinorCurrencyUnits(product.price) >= toMinorCurrencyUnits(budget)
        : toMinorCurrencyUnits(product.price) > toMinorCurrencyUnits(budget)
    ) {
      budgetStatus = 'OVER_BUDGET'
    } else {
      budgetStatus = 'WITHIN_BUDGET'
    }
  }

  const labelInsufficient =
    !product.labelComplete ||
    missingOrPlaceholderIngredients ||
    truncatedIngredients ||
    truncatedAllergenStmt ||
    truncatedPrecautionaryStmt ||
    missingOrPlaceholderAllergenStmt

  const translationConflict = fieldAnalysis.translationMismatchReasons.length > 0

  // 5. Determine Allergen Classification Status (FAIL-CLOSED precedence: CONTAINS -> MAY_CONTAIN -> UNSUPPORTED_LANGUAGE -> CONFLICTING -> INCOMPLETE/AMBIGUOUS/UNKNOWN)
  let allergenStatus: AllergenStatus = 'NO_RESTRICTED_TOKENS_DETECTED'
  if (allergenHits.length > 0) {
    allergenStatus = 'CONTAINS'
  } else if (precautionaryNotice) {
    allergenStatus = 'MAY_CONTAIN'
  } else if (hasUnsupportedFieldNeedingReview) {
    allergenStatus = 'UNKNOWN'
  } else if (conflictingClaims || translationConflict) {
    allergenStatus = 'CONFLICTING'
  } else if (labelInsufficient || hasUnspecifiedLecithin || ambiguousDisclosures.length > 0) {
    allergenStatus = 'UNKNOWN'
  }

  const uniqueHits = [...new Set(allergenHits)]
  if (uniqueHits.length > 0) {
    reasons.push(`Excluded (CONTAINS): Detected explicit restricted allergens: ${uniqueHits.join(', ')}.`)
  }
  if (precautionaryNotice) {
    reasons.push('Excluded (MAY CONTAIN): Precautionary cross-contact warning detected for restricted dietary criteria.')
  }
  if (conflictingClaims || translationConflict) {
    const extraMismatch = fieldAnalysis.translationMismatchReasons
    if (extraMismatch.length > 0) {
      reasons.push(`Needs Review (CONFLICTING): ${extraMismatch.join('; ')}`)
    } else if (unverifiedClaims.length > 0 && uniqueHits.length === 0) {
      reasons.push(
        `Needs Review (UNVERIFIED FREE-FROM): ${unverifiedClaims.join('; ')}. Negative claims do not prove safety without verified evidence.`
      )
    } else {
      reasons.push(
        'Needs Review (CONFLICTING): Unverified or contradictory "free-from" marketing claim detected. Negative claims do not prove safety.'
      )
    }
  }
  for (const ambReason of ambiguousDisclosures) {
    reasons.push(`Needs Review (AMBIGUOUS INGREDIENT): ${ambReason}`)
  }
  const languageReviewReasons: string[] = []
  if (hasUnsupportedFieldNeedingReview && uniqueHits.length === 0 && !precautionarySpecific) {
    const fieldSummary =
      unsupportedFields.length > 0
        ? unsupportedFields.map((f) => `${f.fieldName} [${f.detectedScript}]`).join('; ')
        : `${langCheck.detectedScript || 'Partial-coverage script'}`
    const msg = `Needs Review (UNSUPPORTED_LANGUAGE): Detected ${fieldSummary} outside verified 17-language full coverage. Further label verification required.`
    reasons.push(msg)
    languageReviewReasons.push(msg)
  }
  if (truncatedIngredients || truncatedAllergenStmt || truncatedPrecautionaryStmt) {
    reasons.push(
      'Needs Review (INCOMPLETE_LABEL): No restricted ingredient detected in the available evidence, but ingredient or allergen text is truncated or exceeds safe length limits. Further label verification required.'
    )
  } else if (!product.labelComplete || missingOrPlaceholderIngredients || missingOrPlaceholderAllergenStmt) {
    reasons.push(
      'Needs Review (UNKNOWN): No restricted ingredient detected in the available evidence. Label or allergen declaration is incomplete, missing, or placeholder — further label verification required.'
    )
  }

  if (budgetStatus === 'PRICE_MISSING') {
    reasons.push('Needs Review (PRICE_MISSING): Product price is unavailable; budget constraint cannot be verified.')
  } else if (budgetStatus === 'PRICE_INVALID') {
    reasons.push('Excluded (PRICE_INVALID): Negative or non-finite price rejected.')
  } else if (budgetStatus === 'CURRENCY_UNVERIFIED') {
    reasons.push('Needs Review (CURRENCY_UNVERIFIED): Product currency is missing or unsupported; budget cannot be verified.')
  } else if (budgetStatus === 'CURRENCY_MISMATCH') {
    reasons.push(
      `Needs Review (CURRENCY_MISMATCH): Product is priced in ${product.currency}, not requested currency ${requestedCurrency}. ScanSafe never silently relabels currencies.`
    )
  } else if (budgetStatus === 'OVER_BUDGET') {
    reasons.push(
      `Excluded (OVER_BUDGET): Price (${product.price} ${product.currency}) exceeds user budget constraint (${budget} ${requestedCurrency || product.currency}).`
    )
  }

  // Compute canonical safety status & uncertainty score
  let status: 'candidate' | 'excluded' | 'needs_review'
  let uncertaintyScore = 0

  if (
    uniqueHits.length > 0 ||
    precautionarySpecific ||
    budgetStatus === 'OVER_BUDGET' ||
    budgetStatus === 'PRICE_INVALID'
  ) {
    status = 'excluded'
    uncertaintyScore = 0.05
  } else if (
    precautionaryNotice ||
    conflictingClaims ||
    translationConflict ||
    isStale ||
    ambiguousDisclosures.length > 0 ||
    labelInsufficient ||
    hasUnsupportedFieldNeedingReview ||
    allergenStatus === 'UNKNOWN' ||
    budgetStatus === 'PRICE_MISSING' ||
    budgetStatus === 'CURRENCY_MISMATCH' ||
    budgetStatus === 'CURRENCY_UNVERIFIED'
  ) {
    status = 'needs_review'
    uncertaintyScore = labelInsufficient
      ? 0.85
      : conflictingClaims
      ? 0.80
      : ambiguousDisclosures.length > 0
      ? 0.72
      : isStale
      ? 0.70
      : precautionaryNotice
      ? 0.65
      : 0.45
  } else {
    status = 'candidate'
    if (
      product.sourceType === 'OPEN_FOOD_FACTS_CROWDSOURCED' ||
      product.verificationStatus === 'CROWDSOURCED_COMMUNITY'
    ) {
      uncertaintyScore = 0.40
      reasons.push(
        'Crowdsourced Candidate: No restricted ingredient detected in available evidence. Further label verification recommended on physical package.'
      )
    } else if (
      product.sourceType === 'INTERNAL_CACHE_OCR' ||
      product.verificationStatus === 'UNVERIFIED_COMMUNITY_OCR'
    ) {
      uncertaintyScore = 0.35
      reasons.push(
        'Community OCR Candidate: No restricted ingredient detected in scanned packaging text. Inspect physical label before consuming.'
      )
    } else {
      uncertaintyScore = 0.15
      reasons.push(
        'Verified Evidence Candidate: No restricted ingredient detected in supplied complete label declaration. Does not constitute medical allergy certification.'
      )
    }
  }

  const safePrice =
    typeof product.price === 'number' && Number.isFinite(product.price) && product.price >= 0
      ? product.price
      : null

  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    price: safePrice,
    currency: (
      product.currency && SUPPORTED_CURRENCIES.has(product.currency) ? product.currency : requestedCurrency || 'INR'
    ) as Currency,
    evidenceSource: product.evidenceSource,
    sourceType: product.sourceType,
    verificationStatus: product.verificationStatus,
    allergenStatus,
    budgetStatus,
    status,
    reasons,
    allergenHits: uniqueHits,
    precautionaryNotice,
    conflictingClaims,
    unverifiedClaims: unverifiedClaims.length > 0 ? unverifiedClaims : undefined,
    ambiguousDisclosures: ambiguousDisclosures.length > 0 ? ambiguousDisclosures : undefined,
    uncertaintyScore,
    evidenceLimitations: limitations,
    sourceUrl: product.sourceUrl,
    gtin: product.gtin,
    retrievedAt: product.retrievedAt,
    ingredients: rawIngredients || undefined,
    allergenStatement: rawAllergenStmt || undefined,
    labelComplete: !labelInsufficient && Boolean(product.labelComplete),
    detectedScripts: fieldAnalysis.detectedScripts,
    languageReviewReasons: languageReviewReasons.length > 0 ? languageReviewReasons : undefined,
    translationMismatchReasons: fieldAnalysis.translationMismatchReasons.length > 0 ? fieldAnalysis.translationMismatchReasons : undefined,
  }
}

/**
 * Single Canonical Decision Merger used by orchestrator, browser fallback, API, and /championship.
 * Strictly forbids overwriting a deterministic verifier rejection or needs_review with 'candidate'.
 */
export function combineSafetyAndGoalStatus(
  safetyEval: EvaluatedProduct,
  goalStatus: GoalRelevanceStatus | undefined,
  hasSourceConflict: boolean,
  budget?: number
): 'candidate' | 'excluded' | 'needs_review' {
  if (hasSourceConflict || safetyEval.allergenStatus === 'CONFLICTING') {
    return 'needs_review'
  }
  if (
    safetyEval.allergenStatus === 'CONTAINS' ||
    safetyEval.budgetStatus === 'OVER_BUDGET' ||
    safetyEval.budgetStatus === 'PRICE_INVALID' ||
    safetyEval.status === 'excluded' ||
    goalStatus === 'EXCLUDED'
  ) {
    return 'excluded'
  }
  if (
    safetyEval.status === 'needs_review' ||
    goalStatus === 'NEEDS_REVIEW' ||
    (budget !== undefined && safetyEval.budgetStatus !== 'WITHIN_BUDGET')
  ) {
    return 'needs_review'
  }
  if (
    safetyEval.status === 'candidate' &&
    safetyEval.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' &&
    (budget === undefined || safetyEval.budgetStatus === 'WITHIN_BUDGET') &&
    (goalStatus === undefined || goalStatus === 'MATCH')
  ) {
    return 'candidate'
  }
  return 'needs_review'
}

/**
 * Detects conflicts between multiple evidence sources for identical or matching products.
 * E.g., if one source says contains milk and another says dairy free or omits milk.
 */
export function detectEvidenceConflicts(
  evidenceList: ProductEvidence[],
  constraints: Constraint[]
): Map<string, string> {
  const conflicts = new Map<string, string>()
  const byName = new Map<string, ProductEvidence[]>()

  for (const item of evidenceList) {
    const normKey = foldDiacritics(item.gtin || item.name).replace(/[^a-z0-9\u0600-\u06FF]/g, '')
    if (!byName.has(normKey)) byName.set(normKey, [])
    byName.get(normKey)!.push(item)
  }

  for (const [, items] of byName.entries()) {
    if (items.length > 1) {
      for (const constraint of constraints) {
        const presence = items.map((it) => {
          const surface = prepareNormalizedSurface(`${it.ingredients} ${it.allergenStatement}`)
          return screenConstraintOnSurface(surface, constraint, false).length > 0
        })
        const hasPresence = presence.some((p) => p === true)
        const hasAbsence = presence.some((p) => p === false)
        if (hasPresence && hasAbsence) {
          const conflictMsg = `Conflicting allergen declarations detected across multiple sources for ${constraint}.`
          for (const it of items) conflicts.set(it.id, conflictMsg)
        }
      }
    }
  }

  return conflicts
}
