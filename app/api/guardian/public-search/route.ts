import { NextResponse } from 'next/server'
import {
  lookupOpenFoodFactsByBarcode,
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { fetchOpenPricesForBarcodes, type PriceEvidence } from '@/lib/guardian-agent/price-evidence'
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

const ALLOWED_CONSTRAINTS = new Set<string>([
  'egg', 'milk', 'peanut', 'tree_nut', 'gluten', 'wheat', 'soy', 'sesame',
  'halal', 'jain', 'swaminarayan', 'crustacean', 'fish', 'mustard', 'celery',
  'lupin', 'mollusc', 'sulphite',
])

/**
 * Public read-only Guardian catalog retrieval, Open Prices enrichment &
 * FIX 4 — Budget-Aware GUARDIAN RESCUE MODE (v2.3.3).
 *
 * Key invariant: Enriches Pass 1 with Open Prices FIRST, runs FULL canonical
 * eligibility classification (allergens + label completeness + local price +
 * currency compatibility + budget), and triggers Rescue whenever
 * `fullyEligibleCount < targetCount` — even with 0 dietary restrictions!
 */
export async function GET(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-public-search',
    maxRequests: 30,
  })
  if (rl) return rl

  const { searchParams } = new URL(request.url)
  const sessionId = (searchParams.get('sessionId') || 'public_session').slice(0, 80)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 140)
  const rawBrand = (searchParams.get('brand') || '').trim().slice(0, 80)
  const rawBarcode = (searchParams.get('barcode') || '').replace(/\D/g, '').slice(0, 18)
  const enableReplan = searchParams.get('replan') !== '0'
  const forceRescue = searchParams.get('rescue') === '1'
  const targetCount = Math.max(1, Math.min(10, Number(searchParams.get('targetCount')) || 3))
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
  const retrievedAt = new Date().toISOString()
  const replanLog: string[] = []
  const events: GuardianEventRecord[] = []
  const sourcesConsulted: string[] = ['internal_reviewed_catalog', 'open_food_facts_public']
  const rescuePassesExecuted: number[] = [1]
  let rescueActivated = false
  let rescueReason: string | null = null

  const deduplicate = (items: Array<any>) => {
    const seenIds = new Set<string>()
    const seenBarcodes = new Set<string>()
    const seenNames = new Set<string>()
    let dupes = 0
    const unique = items.filter((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const nameKey = `${item.brand || ''} ${item.name || ''} ${item.quantityText || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      if (
        seenIds.has(item.id) ||
        (barcode.length >= 6 && seenBarcodes.has(barcode)) ||
        (nameKey.length >= 4 && seenNames.has(nameKey))
      ) {
        dupes++
        return false
      }
      seenIds.add(item.id)
      if (barcode.length >= 6) seenBarcodes.add(barcode)
      if (nameKey.length >= 4) seenNames.add(nameKey)
      return true
    })
    return { unique, dupes }
  }

  // Shared price-evidence cache across passes so no barcode is fetched twice!
  const priceCache = new Map<string, PriceEvidence>()
  let openPricesFetchedOnce = false
  const enrichWithOpenPrices = async (items: Array<any>) => {
    const missingCodes = items
      .map((it) => String(it.barcode || it.gtin || '').replace(/\D/g, ''))
      .filter((b) => b.length >= 8 && !priceCache.has(b))
    const uniqueMissing = [...new Set(missingCodes)]
    if (uniqueMissing.length > 0) {
      openPricesFetchedOnce = true
      const freshMap = await fetchOpenPricesForBarcodes(uniqueMissing, currency, request.signal)
      for (const [k, v] of freshMap.entries()) priceCache.set(k, v)
    }
    return items.map((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const openPrice = barcode ? priceCache.get(barcode) : undefined
      const hasInternalPrice = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0 && item.sourceType !== 'OPEN_FOOD_FACTS_CROWDSOURCED'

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
        // FIX 2: preserve original foreign currency & amount cleanly; NEVER relabel as shoppingCurrency!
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

      const enriched = {
        ...item,
        barcode: barcode || undefined,
        price: finalPrice,
        currency: finalCurrency,
        priceEvidence,
        retrievedAt,
        provenanceTags: tags,
      }
      return {
        ...enriched,
        eligibilityBucket: classifyCanonicalEligibility(enriched, constraintsParam, currency, maxBudget),
      }
    })
  }

  try {
    // Optional direct barcode lookup mode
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
          explanation: product ? `Retrieved "${product.name}" for barcode ${rawBarcode}.` : `Barcode ${rawBarcode} not found.`,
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
      const [enriched] = await enrichWithOpenPrices([product])
      sourcesConsulted.push('open_prices_public')
      const pe = enriched.priceEvidence
      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 5,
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
          rescuePassesExecuted: [1, 5],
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

    // PASS 1 — Exact category search
    const t1 = Date.now()
    const [offProducts, internalProducts] = await Promise.all([
      searchPublicOpenFoodFacts(query, currency, request.signal).catch(() => []),
      searchInternalReviewedCatalog(query, currency, request.signal).catch(() => []),
    ])
    const rawCombined: Array<any> = [...internalProducts, ...offProducts]
    replanLog.push(`Pass 1 (Exact Category) "${query}" -> ${internalProducts.length} internal, ${offProducts.length} Open Food Facts.`)
    events.push(
      createGuardianEvent({
        sessionId,
        passNumber: 1,
        tool: 'internal_catalog + open_food_facts',
        durationMs: Date.now() - t1,
        action: 'EXACT_CATEGORY_SEARCH',
        explanation: `Retrieved ${rawCombined.length} product(s) for "${query}".`,
        resultCount: rawCombined.length,
        evidenceSource: 'Internal Catalog + Open Food Facts',
        outcome: rawCombined.length > 0 ? 'ok' : 'empty',
        recoveryStatus: 'none',
      })
    )

    // FIX 4: Enrich Pass 1 with Open Prices FIRST so Rescue evaluates FULL purchasing eligibility!
    rescuePassesExecuted.push(5)
    const tp1 = Date.now()
    const pass1Dedup = deduplicate(rawCombined)
    const pass1Enriched = await enrichWithOpenPrices(pass1Dedup.unique)
    const pass1EligibleCount = pass1Enriched.filter((p) => p.eligibilityBucket === 'ELIGIBLE').length
    const pass1ForeignCount = pass1Enriched.filter((p) => p.eligibilityBucket === 'CURRENCY_MISMATCH').length
    const pass1MissingCount = pass1Enriched.filter((p) => p.eligibilityBucket === 'NEEDS_PRICE').length
    const pass1OverBudgetCount = pass1Enriched.filter((p) => p.eligibilityBucket === 'OVER_BUDGET').length
    const pass1AllergenCount = pass1Enriched.filter((p) => p.eligibilityBucket === 'ALLERGEN_CONFLICT').length

    if (openPricesFetchedOnce) sourcesConsulted.push('open_prices_public')
    events.push(
      createGuardianEvent({
        sessionId,
        passNumber: 5,
        tool: 'open_prices_public',
        durationMs: Date.now() - tp1,
        action: 'PASS1_PRICE_ENRICHMENT',
        explanation: `Evaluated Pass 1 after Open Prices: ${pass1EligibleCount} fully eligible · ${pass1ForeignCount} foreign currency · ${pass1MissingCount} missing local price · ${pass1OverBudgetCount} over budget · ${pass1AllergenCount} allergen conflict.`,
        resultCount: pass1EligibleCount,
        evidenceSource: 'Open Prices + Canonical Eligibility',
        outcome: pass1EligibleCount >= targetCount ? 'ok' : 'partial',
        recoveryStatus: pass1EligibleCount >= targetCount ? 'none' : 'replanning',
      })
    )

    // Trigger Guardian Rescue ONLY when fullyEligibleCount < targetCount (stops early when satisfied!)
    let replanTriggered = false
    const needsRescue = forceRescue || (enableReplan && pass1EligibleCount < targetCount)
    const rescueQueries = generateRescueQueries(query, rawBrand)

    if (needsRescue) {
      rescueActivated = true
      replanTriggered = true
      rescueReason = forceRescue
        ? 'Manual Guardian Rescue requested.'
        : `Only ${pass1EligibleCount}/${targetCount} fully eligible product(s) after Pass 1 (${pass1ForeignCount} foreign currency, ${pass1MissingCount} missing local price, ${pass1OverBudgetCount} over budget, ${pass1AllergenCount} allergen conflict).`

      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 2,
          tool: 'guardian_rescue_engine',
          durationMs: 0,
          action: 'RESCUE_ACTIVATED',
          explanation: `Guardian Rescue activated: ${rescueReason} Zero restrictions or budgets relaxed.`,
          resultCount: pass1EligibleCount,
          evidenceSource: 'Canonical Eligibility Engine',
          outcome: 'rescue_activated',
          recoveryStatus: 'replanning',
        })
      )

      // Pass 2: Semantic & synonym search
      if (rescueQueries.synonyms.length > 0) {
        rescuePassesExecuted.push(2)
        const t2 = Date.now()
        const extra2 = await Promise.all(
          rescueQueries.synonyms.map((sq) => searchPublicOpenFoodFacts(sq, currency, request.signal).catch(() => []))
        )
        const added2 = extra2.flat()
        rawCombined.push(...added2)
        replanLog.push(`Pass 2 (Rescue Synonyms) [${rescueQueries.synonyms.join(', ')}] -> ${added2.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 2,
            tool: 'open_food_facts_synonyms',
            durationMs: Date.now() - t2,
            action: 'SEMANTIC_SYNONYM_SEARCH',
            explanation: `Queried synonyms [${rescueQueries.synonyms.join(', ')}] -> ${added2.length} record(s).`,
            resultCount: added2.length,
            evidenceSource: 'Open Food Facts',
            outcome: added2.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }

      // Pass 3: Alternative brands (if still short of targetCount eligible!)
      const midDedup = deduplicate(rawCombined)
      const midEnriched = await enrichWithOpenPrices(midDedup.unique.slice(0, 15))
      const midEligible = midEnriched.filter((p) => p.eligibilityBucket === 'ELIGIBLE').length

      if ((forceRescue || midEligible < targetCount) && rescueQueries.brandAlternatives.length > 0) {
        rescuePassesExecuted.push(3)
        const t3 = Date.now()
        const extra3 = await Promise.all(
          rescueQueries.brandAlternatives.map((bq) => searchPublicOpenFoodFacts(bq, currency, request.signal).catch(() => []))
        )
        const added3 = extra3.flat()
        rawCombined.push(...added3)
        replanLog.push(`Pass 3 (Rescue Alternative Brands) [${rescueQueries.brandAlternatives.join(', ')}] -> ${added3.length} record(s).`)
        events.push(
          createGuardianEvent({
            sessionId,
            passNumber: 3,
            tool: 'open_food_facts_alt_brands',
            durationMs: Date.now() - t3,
            action: 'ALTERNATIVE_BRAND_SEARCH',
            explanation: `Queried alternative formulations [${rescueQueries.brandAlternatives.join(', ')}] -> ${added3.length} record(s).`,
            resultCount: added3.length,
            evidenceSource: 'Open Food Facts',
            outcome: added3.length > 0 ? 'ok' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }
    }

    const finalDedup = deduplicate(rawCombined)
    const topItems = finalDedup.unique.slice(0, 15)
    const annotated = await enrichWithOpenPrices(topItems)

    const eligibilityBreakdown = {
      eligible: annotated.filter((p) => p.eligibilityBucket === 'ELIGIBLE').length,
      needsPrice: annotated.filter((p) => p.eligibilityBucket === 'NEEDS_PRICE').length,
      needsLabelVerification: annotated.filter((p) => p.eligibilityBucket === 'NEEDS_LABEL_VERIFICATION').length,
      currencyMismatch: annotated.filter((p) => p.eligibilityBucket === 'CURRENCY_MISMATCH').length,
      overBudget: annotated.filter((p) => p.eligibilityBucket === 'OVER_BUDGET').length,
      allergenConflict: annotated.filter((p) => p.eligibilityBucket === 'ALLERGEN_CONFLICT').length,
    }
    const openPricesMatched = annotated.filter((p) => p.priceEvidence !== null).length

    const honestSummary =
      eligibilityBreakdown.eligible > 0
        ? `Found ${eligibilityBreakdown.eligible} fully eligible alternative(s) across ${annotated.length} unique product(s).`
        : `No replacement could be verified${maxBudget !== undefined ? ` within ${currency} ${maxBudget.toFixed(2)}` : ''}. ${annotated.length} product(s) were reviewed: ${eligibilityBreakdown.currencyMismatch} had foreign price records, ${eligibilityBreakdown.needsPrice} lacked a confirmed local price, ${eligibilityBreakdown.overBudget} exceeded budget, and ${eligibilityBreakdown.allergenConflict} conflicted with active restrictions. Add a shelf price or explicitly adjust your budget to continue.`

    replanLog.push(honestSummary)

    return NextResponse.json(
      {
        ok: true,
        query,
        currency,
        maxBudget: maxBudget ?? null,
        retrievedAt,
        totalRaw: rawCombined.length,
        duplicatesRemoved: finalDedup.dupes,
        openPricesMatched,
        replanTriggered,
        rescueActivated,
        rescueReason,
        rescuePassesExecuted: [...new Set(rescuePassesExecuted)].sort((a, b) => a - b),
        eligibilityBreakdown,
        honestSummary,
        replanLog,
        events,
        sourcesConsulted: [...new Set(sourcesConsulted)],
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
