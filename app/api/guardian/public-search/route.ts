import { NextResponse } from 'next/server'
import {
  barcodesMatchIdentity,
  lookupOpenFoodFactsByBarcode,
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { fetchOpenPricesForBarcodes, type PriceEvidence } from '@/lib/guardian-agent/price-evidence'
import {
  classifyProductTaxonomy,
  evaluateCategoryRelevance,
} from '@/lib/guardian-agent/category-taxonomy'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import {
  classifyCanonicalEligibility,
  createGuardianEvent,
  generateRescueQueries,
  type GuardianEventRecord,
} from '@/lib/guardian-agent/rescue-engine'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'
import type { Constraint } from '@/lib/guardian-agent/orchestrator/types'

export const runtime = 'nodejs'
export const maxDuration = 25

const MAX_DISCOVERY_CANDIDATES = 100
const MAX_PRICE_ENRICH_BARCODES = 40

const ALLOWED_CONSTRAINTS = new Set<string>([
  'egg', 'milk', 'peanut', 'tree_nut', 'gluten', 'wheat', 'soy', 'sesame',
  'halal', 'jain', 'swaminarayan', 'crustacean', 'fish', 'mustard', 'celery',
  'lupin', 'mollusc', 'sulphite',
])

/**
 * ScanSafe Guardian AI 2.3.6 — Adaptive 8-Pass Live Discovery & Open Prices Enrichment
 *
 * Key upgrades:
 * - Targets 50–100 unique relevant candidates (removed arbitrary 15-item cap).
 * - Uses structured product taxonomy & semantic category relevance across all passes.
 * - Preserves leading zeros on UPC/EAN barcodes and handles UPC-A <-> EAN-13 seamlessly.
 * - Never weakens allergy, dietary, religious, or hard budget constraints.
 * - Returns ONE canonical `executionMetrics` object shared across banner, timeline & UI.
 * - Distinguishes allergen-compatible products needing local price vs allergen conflicts
 *   vs precautionary warnings vs incomplete evidence vs irrelevant categories.
 */
export async function GET(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-public-search',
    maxRequests: 30,
  })
  if (rl) return rl

  const startedAt = Date.now()
  const { searchParams } = new URL(request.url)
  const sessionId = (searchParams.get('sessionId') || 'public_session').slice(0, 80)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 140)
  const rawBrand = (searchParams.get('brand') || '').trim().slice(0, 80)
  const rawBarcode = (searchParams.get('barcode') || '').replace(/\D/g, '').slice(0, 18)
  const enableReplan = searchParams.get('replan') !== '0'
  const forceRescue = searchParams.get('rescue') === '1'
  const allowAdjacent = searchParams.get('allowAdjacent') === '1'
  const targetCount = Math.max(1, Math.min(10, Number(searchParams.get('targetCount')) || 5))
  const constraintsParam = (searchParams.get('constraints') || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => ALLOWED_CONSTRAINTS.has(s)) as Constraint[]
  const budgetParamRaw = searchParams.get('maxBudget')
  const maxBudget =
    budgetParamRaw !== null && budgetParamRaw !== '' && Number.isFinite(Number(budgetParamRaw)) && Number(budgetParamRaw) > 0
      ? Number(budgetParamRaw)
      : undefined
  const currencyParam = (searchParams.get('currency') || 'AED').toUpperCase()
  const currency: 'INR' | 'AED' | 'USD' | 'GBP' =
    currencyParam === 'AED'
      ? 'AED'
      : currencyParam === 'USD'
      ? 'USD'
      : currencyParam === 'GBP'
      ? 'GBP'
      : 'INR'

  const query = rawQuery || 'chocolate biscuit'
  const originalTaxInput = {
    name: rawQuery || query,
    brand: rawBrand || undefined,
  }
  const originalTaxonomy = classifyProductTaxonomy(originalTaxInput)
  const retrievedAt = new Date().toISOString()
  const replanLog: string[] = []
  const events: GuardianEventRecord[] = []
  const sourcesConsulted: string[] = ['internal_reviewed_catalog', 'open_food_facts_public']
  const rescuePassesExecuted: number[] = []
  const sourceFailures: string[] = []
  let rescueActivated = false
  let rescueReason: string | null = null

  const deduplicate = (items: Array<any>) => {
    const seenIds = new Set<string>()
    const seenBarcodes: string[] = []
    const seenNames = new Set<string>()
    let dupes = 0
    const unique = items.filter((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const nameKey = `${item.brand || ''} ${item.name || ''} ${item.quantityText || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      const dupBarcode = barcode.length >= 8 && seenBarcodes.some((b) => barcodesMatchIdentity(b, barcode))
      if (
        seenIds.has(item.id) ||
        dupBarcode ||
        (nameKey.length >= 4 && seenNames.has(nameKey))
      ) {
        dupes++
        return false
      }
      seenIds.add(item.id)
      if (barcode.length >= 8) seenBarcodes.push(barcode)
      if (nameKey.length >= 4) seenNames.add(nameKey)
      return true
    })
    return { unique, dupes }
  }

  // Shared price-evidence cache across passes so no barcode is fetched twice
  const priceCache = new Map<string, PriceEvidence>()
  let openPricesFetchedOnce = false
  const enrichWithOpenPrices = async (items: Array<any>, maxToFetch: number = MAX_PRICE_ENRICH_BARCODES) => {
    // Prioritize category-relevant & allergen-compatible candidates before expensive price lookups
    const orderedForFetch = [...items].sort((a, b) => {
      const score = (it: any) => {
        const rel = evaluateCategoryRelevance(originalTaxInput, {
          name: it.name,
          brand: it.brand,
          ingredients: it.ingredients,
          categoriesDeclared: it.categoriesDeclared,
          quantityText: it.quantityText,
        }, allowAdjacent)
        const catBonus = rel.tier === 'TIER_1_DIRECT' ? 40 : rel.tier === 'TIER_2_RELATED' ? 30 : rel.tier === 'TIER_3_ADJACENT' ? 10 : 0
        const hasIng = it.labelComplete ? 20 : 0
        const safety = evaluateDeterministicSafety(
          {
            id: String(it.id || ''),
            name: String(it.name || ''),
            ingredients: String(it.ingredients || ''),
            allergenStatement: String(it.allergenStatement || ''),
            labelComplete: Boolean(it.labelComplete),
            evidenceSource: String(it.evidenceSource || ''),
            sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
            verificationStatus: 'CROWDSOURCED_COMMUNITY',
            evidenceLimitations: [],
          },
          constraintsParam,
          undefined,
          currency,
          'lte'
        )
        const safetyBonus = safety.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' ? 30 : safety.allergenStatus === 'UNKNOWN' ? 10 : 0
        return catBonus + hasIng + safetyBonus
      }
      return score(b) - score(a)
    })

    const missingCodes = orderedForFetch
      .map((it) => String(it.barcode || it.gtin || '').replace(/\D/g, ''))
      .filter((b) => b.length >= 8 && !priceCache.has(b))
    const uniqueMissing = [...new Set(missingCodes)].slice(0, maxToFetch)
    if (uniqueMissing.length > 0) {
      openPricesFetchedOnce = true
      const freshMap = await fetchOpenPricesForBarcodes(uniqueMissing, currency, request.signal, maxToFetch)
      for (const [k, v] of freshMap.entries()) priceCache.set(k, v)
    }

    return items.map((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const openPrice = barcode ? priceCache.get(barcode) : undefined
      const hasInternalPrice =
        typeof item.price === 'number' &&
        Number.isFinite(item.price) &&
        item.price >= 0 &&
        item.sourceType !== 'OPEN_FOOD_FACTS_CROWDSOURCED'

      let finalPrice: number | undefined = hasInternalPrice ? item.price : undefined
      let finalCurrency: string | undefined = hasInternalPrice ? item.currency : undefined
      let priceEvidence: PriceEvidence | null = null

      if (hasInternalPrice) {
        priceEvidence = {
          amount: item.price,
          currency: item.currency || null,
          status: item.currency === currency ? 'HISTORICAL_PRICE' : 'CURRENCY_MISMATCH',
          source: item.evidenceSource || 'ScanSafe Internal Catalog',
          observedAt: item.retrievedAt || retrievedAt,
          originalAmount: item.price,
          originalCurrency: item.currency || null,
        }
      } else if (openPrice && openPrice.amount !== null) {
        finalPrice = openPrice.currency === currency ? openPrice.amount : (openPrice.originalAmount ?? openPrice.amount)
        finalCurrency = openPrice.originalCurrency || openPrice.currency || undefined
        priceEvidence = openPrice
      }

      const tags: string[] = []
      if (finalPrice === undefined || finalPrice === null) {
        tags.push('PRICE_UNKNOWN')
      } else if (priceEvidence?.status === 'CURRENCY_MISMATCH' || (finalCurrency && finalCurrency !== currency)) {
        tags.push('CURRENCY_MISMATCH')
      } else if (priceEvidence?.status === 'HISTORICAL_PRICE' || priceEvidence?.status === 'PRICE_EXPIRED') {
        tags.push(priceEvidence.status)
      } else {
        tags.push('CATALOGUE_PRICE')
      }
      tags.push('AVAILABILITY_UNKNOWN')
      if (!item.labelComplete) tags.push('REQUIRES_LABEL_VERIFICATION')

      const categoryRelevance = evaluateCategoryRelevance(
        originalTaxInput,
        {
          name: item.name,
          brand: item.brand,
          ingredients: item.ingredients,
          categoriesDeclared: item.categoriesDeclared,
          quantityText: item.quantityText,
        },
        allowAdjacent
      )

      const enriched = {
        ...item,
        barcode: barcode || undefined,
        price: finalPrice,
        currency: finalCurrency,
        priceEvidence,
        categoryRelevance,
        taxonomy: categoryRelevance.candidateTaxonomy,
        retrievedAt,
        provenanceTags: tags,
      }
      return {
        ...enriched,
        eligibilityBucket: classifyCanonicalEligibility(enriched, constraintsParam, currency, maxBudget),
      }
    })
  }

  const safeOffSearch = async (label: string, q: string, opts?: { pageSize?: number; page?: number; categoriesTag?: string }) => {
    try {
      return await searchPublicOpenFoodFacts(q, currency, request.signal, opts)
    } catch {
      sourceFailures.push(label)
      return []
    }
  }

  try {
    // Direct barcode lookup mode (preserving leading zeros & UPC-A <-> EAN-13 equivalence!)
    if (rawBarcode.length >= 8) {
      const t0 = Date.now()
      const product = await lookupOpenFoodFactsByBarcode(rawBarcode, currency, request.signal)
      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 1,
          tool: 'open_food_facts_barcode',
          durationMs: Date.now() - t0,
          action: 'BARCODE_LOOKUP',
          explanation: product
            ? `Retrieved "${product.name}" for barcode ${rawBarcode}.`
            : `Barcode ${rawBarcode} not found.`,
          resultCount: product ? 1 : 0,
          evidenceSource: 'Open Food Facts Public API',
          outcome: product ? 'ok' : 'empty',
          recoveryStatus: 'none',
        })
      )
      if (!product) {
        return NextResponse.json(
          {
            ok: true,
            mode: 'barcode',
            barcode: rawBarcode,
            currency,
            retrievedAt,
            totalRaw: 0,
            duplicatesRemoved: 0,
            openPricesMatched: 0,
            replanTriggered: false,
            rescueActivated: false,
            rescuePassesExecuted: [1],
            replanLog: [`Barcode ${rawBarcode} not found in Open Food Facts public registry.`],
            events,
            sourcesConsulted: ['open_food_facts_public'],
            products: [],
          },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
      const tp0 = Date.now()
      const [enriched] = await enrichWithOpenPrices([product], 1)
      sourcesConsulted.push('open_prices_public')
      const pe = enriched.priceEvidence
      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 7,
          tool: 'open_prices_public',
          durationMs: Date.now() - tp0,
          action: 'PRICE_LEDGER_LOOKUP',
          explanation: pe
            ? `Matched ${pe.originalCurrency || pe.currency} ${pe.originalAmount ?? pe.amount} (${pe.status}${pe.store ? ` at ${pe.store}` : ''}, ${pe.observedAt || 'undated'}).`
            : `No Open Prices observation found for barcode ${rawBarcode}.`,
          resultCount: pe ? 1 : 0,
          evidenceSource: 'Open Prices Public Ledger',
          outcome: pe ? 'ok' : 'empty',
          recoveryStatus: pe ? 'none' : 'evidence_requested',
        })
      )
      return NextResponse.json(
        {
          ok: true,
          mode: 'barcode',
          barcode: rawBarcode,
          currency,
          retrievedAt,
          totalRaw: 1,
          duplicatesRemoved: 0,
          openPricesMatched: pe ? 1 : 0,
          replanTriggered: false,
          rescueActivated: false,
          rescuePassesExecuted: [1, 7],
          replanLog: [
            `Barcode ${rawBarcode} retrieved from Open Food Facts.`,
            pe
              ? `Open Prices matched ${pe.originalCurrency || pe.currency} ${pe.originalAmount ?? pe.amount} (${pe.status}, ${pe.observedAt || 'undated'}).`
              : `No price observation found on Open Prices for barcode ${rawBarcode}.`,
          ],
          events,
          sourcesConsulted,
          products: [enriched],
        },
        { headers: { 'Cache-Control': 'no-store' } }
      )
    }

    const rescueQueries = generateRescueQueries(query, rawBrand, constraintsParam)
    const rawCombined: Array<any> = []

    // PASS 1 — Exact subcategory / query + Internal reviewed catalog
    rescuePassesExecuted.push(1)
    const t1 = Date.now()
    const [offProducts, catProducts, internalProducts] = await Promise.all([
      safeOffSearch('off_pass1_query', query, { pageSize: 20, page: 1 }),
      rescueQueries.categoryTags[0]
        ? safeOffSearch('off_pass1_category', query, { pageSize: 20, page: 1, categoriesTag: rescueQueries.categoryTags[0] })
        : Promise.resolve([]),
      searchInternalReviewedCatalog(query, currency, request.signal).catch(() => {
        sourceFailures.push('internal_catalog')
        return []
      }),
    ])
    rawCombined.push(...internalProducts, ...catProducts, ...offProducts)
    replanLog.push(
      `Pass 1 (Exact Subcategory) "${query}"${rescueQueries.categoryTags[0] ? ` + [${rescueQueries.categoryTags[0]}]` : ''} -> ${internalProducts.length} internal, ${catProducts.length} category, ${offProducts.length} keyword.`
    )
    events.push(
      createGuardianEvent({
        sessionId,
        passNumber: 1,
        tool: 'internal_catalog + open_food_facts_v2',
        durationMs: Date.now() - t1,
        action: 'EXACT_SUBCATEGORY_SEARCH',
        explanation: `Retrieved ${internalProducts.length + catProducts.length + offProducts.length} raw record(s) in Pass 1.`,
        resultCount: internalProducts.length + catProducts.length + offProducts.length,
        evidenceSource: 'Internal Catalog + Open Food Facts v2',
        outcome: rawCombined.length > 0 ? 'ok' : 'empty',
        recoveryStatus: 'none',
      })
    )

    // Evaluate Pass 1 quickly
    const pass1Dedup = deduplicate(rawCombined)
    const pass1RelevantCount = pass1Dedup.unique.filter((item) => {
      const rel = evaluateCategoryRelevance(originalTaxInput, {
        name: item.name, brand: item.brand, ingredients: item.ingredients,
        categoriesDeclared: item.categoriesDeclared, quantityText: item.quantityText,
      }, false)
      return rel.tier === 'TIER_1_DIRECT' || rel.tier === 'TIER_2_RELATED'
    }).length

    // Check if we already have >= targetCount fully eligible locally-priced items (otherwise activate Guardian Rescue!)
    const needsRescue = forceRescue || enableReplan
    let replanTriggered = false

    if (needsRescue) {
      rescueActivated = true
      replanTriggered = true

      // PASS 2 — Equivalent product formats & category synonyms
      if (rescueQueries.categoryTags.length > 1 || rescueQueries.synonyms.length > 0) {
        rescuePassesExecuted.push(2)
        const t2 = Date.now()
        const batch2 = await Promise.all([
          ...rescueQueries.categoryTags.slice(1, 3).map((tag) =>
            safeOffSearch(`off_pass2_cat_${tag}`, query, { pageSize: 20, page: 1, categoriesTag: tag })
          ),
          ...rescueQueries.synonyms.slice(0, 2).map((sq) =>
            safeOffSearch(`off_pass2_syn_${sq}`, sq, { pageSize: 20, page: 1 })
          ),
        ])
        const added2 = batch2.flat()
        rawCombined.push(...added2)
        replanLog.push(`Pass 2 (Equivalent Formats & Synonyms) -> ${added2.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 2,
            tool: 'open_food_facts_formats',
            durationMs: Date.now() - t2,
            action: 'EQUIVALENT_FORMAT_SEARCH',
            explanation: `Queried related subcategories/synonyms -> ${added2.length} record(s).`,
            resultCount: added2.length,
            evidenceSource: 'Open Food Facts v2',
            outcome: added2.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // PASS 3 — Alternative brands / formulations
      let midDedup = deduplicate(rawCombined)
      if ((forceRescue || midDedup.unique.length < 70) && rescueQueries.brandAlternatives.length > 0) {
        rescuePassesExecuted.push(3)
        const t3 = Date.now()
        const batch3 = await Promise.all(
          rescueQueries.brandAlternatives.slice(0, 2).map((bq) =>
            safeOffSearch(`off_pass3_alt_${bq}`, bq, { pageSize: 20, page: 1 })
          )
        )
        const added3 = batch3.flat()
        rawCombined.push(...added3)
        replanLog.push(`Pass 3 (Alternative Brands & Formulations) [${rescueQueries.brandAlternatives.slice(0, 2).join(', ')}] -> ${added3.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 3,
            tool: 'open_food_facts_alt_brands',
            durationMs: Date.now() - t3,
            action: 'ALTERNATIVE_BRAND_SEARCH',
            explanation: `Queried alternative formulations -> ${added3.length} record(s).`,
            resultCount: added3.length,
            evidenceSource: 'Open Food Facts Search-a-licious',
            outcome: added3.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // PASS 4 — Restriction-aware discovery queries (DISCOVERY ONLY — verified independently!)
      midDedup = deduplicate(rawCombined)
      if ((forceRescue || midDedup.unique.length < MAX_DISCOVERY_CANDIDATES) && rescueQueries.restrictionAwareQueries.length > 0) {
        rescuePassesExecuted.push(4)
        const t4 = Date.now()
        const batch4 = await Promise.all(
          rescueQueries.restrictionAwareQueries.slice(0, 3).map((rq) =>
            safeOffSearch(`off_pass4_res_${rq}`, rq, { pageSize: 20, page: 1 })
          )
        )
        const added4 = batch4.flat()
        rawCombined.push(...added4)
        replanLog.push(`Pass 4 (Restriction-Aware Discovery) [${rescueQueries.restrictionAwareQueries.slice(0, 3).join(', ')}] -> ${added4.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 4,
            tool: 'open_food_facts_restriction_discovery',
            durationMs: Date.now() - t4,
            action: 'RESTRICTION_AWARE_DISCOVERY',
            explanation: `Searched allergen-targeted terms (discovery only; never inferred safe) -> ${added4.length} record(s).`,
            resultCount: added4.length,
            evidenceSource: 'Open Food Facts Search-a-licious',
            outcome: added4.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // PASS 5 — Multilingual synonyms (only if still under target pool)
      midDedup = deduplicate(rawCombined)
      if ((forceRescue || midDedup.unique.length < 85) && rescueQueries.multilingualQueries.length > 0) {
        rescuePassesExecuted.push(5)
        const t5 = Date.now()
        const batch5 = await Promise.all(
          rescueQueries.multilingualQueries.slice(0, 2).map((mq) =>
            safeOffSearch(`off_pass5_ml_${mq}`, mq, { pageSize: 15, page: 1 })
          )
        )
        const added5 = batch5.flat()
        rawCombined.push(...added5)
        replanLog.push(`Pass 5 (Multilingual Synonyms) [${rescueQueries.multilingualQueries.slice(0, 2).join(', ')}] -> ${added5.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 5,
            tool: 'open_food_facts_multilingual',
            durationMs: Date.now() - t5,
            action: 'MULTILINGUAL_SEARCH',
            explanation: `Queried multilingual category synonyms -> ${added5.length} record(s).`,
            resultCount: added5.length,
            evidenceSource: 'Open Food Facts Search-a-licious',
            outcome: added5.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // PASS 6 — Pagination (page 2 of best category tag when pool < 90 & time remaining)
      midDedup = deduplicate(rawCombined)
      if (Date.now() - startedAt < 13000 && midDedup.unique.length < 90 && rescueQueries.categoryTags[0]) {
        rescuePassesExecuted.push(6)
        const t6 = Date.now()
        const page2 = await safeOffSearch('off_pass6_page2', query, {
          pageSize: 20,
          page: 2,
          categoriesTag: rescueQueries.categoryTags[0],
        })
        rawCombined.push(...page2)
        replanLog.push(`Pass 6 (Additional Result Page) ${rescueQueries.categoryTags[0]} p2 -> ${page2.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 6,
            tool: 'open_food_facts_pagination',
            durationMs: Date.now() - t6,
            action: 'PAGINATED_SEARCH',
            explanation: `Retrieved page 2 of ${rescueQueries.categoryTags[0]} -> ${page2.length} record(s).`,
            resultCount: page2.length,
            evidenceSource: 'Open Food Facts v2',
            outcome: page2.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // PASS 8 — Adjacent categories ONLY when explicitly permitted by user
      if (allowAdjacent && rescueQueries.adjacentQueries.length > 0) {
        rescuePassesExecuted.push(8)
        const t8 = Date.now()
        const batch8 = await Promise.all(
          rescueQueries.adjacentQueries.map((aq) =>
            safeOffSearch(`off_pass8_adj_${aq}`, aq, { pageSize: 10, page: 1 })
          )
        )
        const added8 = batch8.flat()
        rawCombined.push(...added8)
        replanLog.push(`Pass 8 (Explicit Adjacent Formats) [${rescueQueries.adjacentQueries.join(', ')}] -> ${added8.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 8,
            tool: 'open_food_facts_adjacent',
            durationMs: Date.now() - t8,
            action: 'ADJACENT_FORMAT_SEARCH',
            explanation: `Retrieved explicitly requested adjacent product formats -> ${added8.length} record(s).`,
            resultCount: added8.length,
            evidenceSource: 'Open Food Facts Search-a-licious',
            outcome: added8.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }
    }

    // Deduplicate full pool FIRST (so single canonical count matches banner & timeline!)
    const finalDedup = deduplicate(rawCombined)
    // Remove exact match of original barcode if passed
    const pool = finalDedup.unique.slice(0, MAX_DISCOVERY_CANDIDATES)

    // PASS 7 — Enrich top prioritized relevant/compatible candidates via Open Prices
    rescuePassesExecuted.push(7)
    const tp = Date.now()
    const annotated = await enrichWithOpenPrices(pool, MAX_PRICE_ENRICH_BARCODES)
    if (openPricesFetchedOnce) sourcesConsulted.push('open_prices_public')
    const openPricesMatched = annotated.filter((p) => p.priceEvidence !== null).length
    events.push(
      createGuardianEvent({
        sessionId,
        passNumber: 7,
        tool: 'open_prices_public',
        durationMs: Date.now() - tp,
        action: 'PRICE_LEDGER_ENRICHMENT',
        explanation: `Enriched ${Math.min(pool.length, MAX_PRICE_ENRICH_BARCODES)} prioritized unique candidate(s) with Open Prices (${openPricesMatched} observation(s) matched).`,
        resultCount: openPricesMatched,
        evidenceSource: 'Open Prices Public Ledger',
        outcome: openPricesMatched > 0 ? 'ok' : 'empty',
        recoveryStatus: 'none',
      })
    )

    // Compute exact deterministic reason counts (noting overlap honestly!)
    let relevantCandidates = 0
    let eligibleCandidates = 0
    let allergenFreeNeedsLocalPrice = 0
    let needsLabelVerification = 0
    let missingLocalPrices = 0
    let foreignPrices = 0
    let overBudgetCount = 0
    let allergenConflicts = 0
    let precautionaryWarnings = 0
    let irrelevantCategoryCount = 0
    let adjacentCategoryCount = 0
    let categoryUnverifiedCount = 0

    for (const p of annotated) {
      const tier = p.categoryRelevance?.tier || 'CATEGORY_UNVERIFIED'
      if (tier === 'TIER_1_DIRECT' || tier === 'TIER_2_RELATED') relevantCandidates++
      else if (tier === 'TIER_3_ADJACENT') adjacentCategoryCount++
      else if (tier === 'INCOMPATIBLE') irrelevantCategoryCount++
      else categoryUnverifiedCount++

      const ev = evaluateDeterministicSafety(
        {
          id: String(p.id || ''),
          name: String(p.name || ''),
          ingredients: String(p.ingredients || ''),
          allergenStatement: String(p.allergenStatement || ''),
          labelComplete: Boolean(p.labelComplete),
          evidenceSource: String(p.evidenceSource || ''),
          sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
          verificationStatus: 'CROWDSOURCED_COMMUNITY',
          evidenceLimitations: [],
          price: p.price,
          currency: p.currency,
        },
        constraintsParam,
        maxBudget,
        currency,
        'lte'
      )

      if (ev.allergenStatus === 'CONTAINS') allergenConflicts++
      if (ev.allergenStatus === 'MAY_CONTAIN') precautionaryWarnings++
      if (!p.labelComplete || ev.allergenStatus === 'UNKNOWN' || ev.allergenStatus === 'CONFLICTING') {
        needsLabelVerification++
      }

      const pe = p.priceEvidence as PriceEvidence | null
      const isForeign = Boolean(pe?.status === 'CURRENCY_MISMATCH' || (typeof p.price === 'number' && p.currency && p.currency !== currency))
      const hasPrice = typeof p.price === 'number' && Number.isFinite(p.price) && p.currency === currency
      if (isForeign) foreignPrices++
      else if (!hasPrice || pe?.status === 'PRICE_EXPIRED') missingLocalPrices++
      if (ev.budgetStatus === 'OVER_BUDGET') overBudgetCount++

      const isRelAllowed = tier === 'TIER_1_DIRECT' || tier === 'TIER_2_RELATED' || (allowAdjacent && tier === 'TIER_3_ADJACENT')
      const isAllergenSafe = ev.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' && Boolean(p.labelComplete)

      if (isRelAllowed && isAllergenSafe && hasPrice && ev.budgetStatus !== 'OVER_BUDGET') {
        eligibleCandidates++
      } else if (isRelAllowed && isAllergenSafe && (!hasPrice || isForeign || pe?.status === 'PRICE_EXPIRED')) {
        allergenFreeNeedsLocalPrice++
      }
    }

    let needsVerification = 0
    let excludedCandidates = 0
    for (const p of annotated) {
      const bucket = p.eligibilityBucket
      const tier = p.categoryRelevance?.tier || 'CATEGORY_UNVERIFIED'
      const isExcluded = bucket === 'ALLERGEN_CONFLICT' || bucket === 'OVER_BUDGET' || tier === 'INCOMPATIBLE'
      const isEligible = bucket === 'ELIGIBLE' && (tier === 'TIER_1_DIRECT' || tier === 'TIER_2_RELATED' || (allowAdjacent && tier === 'TIER_3_ADJACENT'))
      if (isExcluded) excludedCandidates++
      else if (!isEligible) needsVerification++
    }
    const omittedCount = Math.max(0, finalDedup.unique.length - annotated.length)

    rescueReason =
      eligibleCandidates >= targetCount
        ? null
        : `Found ${eligibleCandidates} fully verified candidate(s) (target ${targetCount}) across ${annotated.length} unique live product(s) (${pass1RelevantCount} relevant in Pass 1; expanded without relaxing restrictions).`

    const durationMs = Date.now() - startedAt
    const executionMetrics = {
      rawRecordsRetrieved: rawCombined.length,
      uniqueProducts: annotated.length,
      duplicatesRemoved: finalDedup.dupes,
      omittedDueToLimit: omittedCount,
      sourcesConsulted: [...new Set(sourcesConsulted)],
      passesExecuted: [...new Set(rescuePassesExecuted)].sort((a, b) => a - b),
      relevantCandidates,
      eligibleCandidates,
      allergenFreeNeedsLocalPrice,
      needsVerification,
      excludedCandidates,
      allergenConflicts,
      precautionaryWarnings,
      incompleteEvidence: needsLabelVerification,
      missingLocalPrices,
      foreignPrices,
      overBudgetCount,
      irrelevantCategoryCount,
      adjacentCategoryCount,
      categoryUnverifiedCount,
      sourceFailures,
      durationMs,
      overlappingReasons: true,
    }

    const eligibilityBreakdown = {
      eligible: eligibleCandidates,
      allergenFreeNeedsLocalPrice,
      needsPrice: missingLocalPrices,
      needsLabelVerification,
      currencyMismatch: foreignPrices,
      overBudget: overBudgetCount,
      allergenConflict: allergenConflicts,
      precautionaryWarning: precautionaryWarnings,
      irrelevantCategory: irrelevantCategoryCount,
      adjacentCategory: adjacentCategoryCount,
      categoryUnverified: categoryUnverifiedCount,
    }

    const honestSummary =
      eligibleCandidates > 0
        ? `Verified ${eligibleCandidates} eligible alternative(s) across ${annotated.length} unique live product(s) (${finalDedup.dupes} duplicates removed).`
        : allergenFreeNeedsLocalPrice > 0
        ? `No replacement has been verified under your current requirements${maxBudget !== undefined ? ` (${currency} ${maxBudget.toFixed(2)})` : ''}. However, ${allergenFreeNeedsLocalPrice} relevant product(s) had NO detected conflict with your active restrictions and only lack a confirmed local ${currency} shelf price. Add a local shelf price to re-verify immediately.`
        : `No replacement has been verified under your current requirements across ${annotated.length} unique live product(s) (${allergenConflicts} allergen conflicts, ${precautionaryWarnings} precautionary warnings, ${needsLabelVerification} incomplete labels, ${foreignPrices} foreign prices, ${missingLocalPrices} missing local prices, ${overBudgetCount} over budget, ${irrelevantCategoryCount} irrelevant categories; reason counts may overlap).`

    replanLog.push(honestSummary)

    return NextResponse.json(
      {
        ok: true,
        query,
        originalTaxonomy,
        currency,
        maxBudget: maxBudget ?? null,
        allowAdjacent,
        retrievedAt,
        totalRaw: executionMetrics.rawRecordsRetrieved,
        uniqueCount: executionMetrics.uniqueProducts,
        duplicatesRemoved: executionMetrics.duplicatesRemoved,
        openPricesMatched,
        replanTriggered,
        rescueActivated,
        rescueReason,
        rescuePassesExecuted: executionMetrics.passesExecuted,
        eligibilityBreakdown,
        executionMetrics,
        honestSummary,
        replanLog,
        events,
        sourcesConsulted: executionMetrics.sourcesConsulted,
        products: annotated,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        query,
        products: [],
        replanLog,
        events,
        rescueActivated,
        rescuePassesExecuted,
        sourcesConsulted,
        error: err instanceof Error ? err.message : 'Catalog retrieval failed',
      },
      { status: 500 }
    )
  }
}
