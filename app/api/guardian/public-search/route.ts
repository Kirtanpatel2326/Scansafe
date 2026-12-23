import { NextResponse } from 'next/server'
import {
  lookupOpenFoodFactsByBarcode,
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { fetchOpenPricesForBarcodes } from '@/lib/guardian-agent/price-evidence'
import {
  createGuardianEvent,
  generateRescueQueries,
  type GuardianEventRecord,
} from '@/lib/guardian-agent/rescue-engine'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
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
 * GUARDIAN RESCUE MODE multi-pass endpoint (v2.3.2).
 *
 * - Pass 1: Exact category search (internal reviewed catalog + Open Food Facts)
 * - Pass 2–4 (Guardian Rescue Mode): Activated when POST-VERIFICATION eligible
 *   count (against caller constraints!) is below targetCount, or `?rescue=1`.
 *   Runs bounded semantic/synonym, alternative brand, and package-size searches.
 * - Pass 5: Open Prices barcode-linked public price ledger enrichment.
 * - NEVER weakens restrictions or injects synthetic demonstration data.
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
          explanation: product
            ? `Retrieved "${product.name}" for barcode ${rawBarcode}.`
            : `Barcode ${rawBarcode} not found in Open Food Facts public registry.`,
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
      const priceMap = await fetchOpenPricesForBarcodes([rawBarcode], currency, request.signal)
      sourcesConsulted.push('open_prices_public')
      const pe = priceMap.get(rawBarcode)
      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 5,
          tool: 'open_prices_public',
          durationMs: Date.now() - tp0,
          action: 'PRICE_LEDGER_LOOKUP',
          explanation: pe
            ? `Matched ${pe.currency || pe.originalCurrency} ${pe.amount} (${pe.status}${pe.store ? ` at ${pe.store}` : ''}, ${pe.observedAt || 'undated'}).`
            : `No Open Prices observation found for barcode ${rawBarcode}.`,
          resultCount: pe ? 1 : 0,
          evidenceSource: 'Open Prices Public Ledger',
          outcome: pe ? 'ok' : 'empty',
          recoveryStatus: pe ? 'none' : 'evidence_requested',
        })
      )

      const tags: string[] = ['AVAILABILITY_UNKNOWN']
      if (!pe || pe.amount === null) tags.push('PRICE_MISSING')
      else if (pe.status === 'CURRENCY_MISMATCH') tags.push('CURRENCY_MISMATCH')
      else tags.push(pe.status)
      if (!product.labelComplete) tags.push('REQUIRES_LABEL_VERIFICATION')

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
              ? `Open Prices matched ${pe.currency || pe.originalCurrency} ${pe.amount} (${pe.status}, ${pe.observedAt || 'undated'}).`
              : `No price observation found on Open Prices for barcode ${rawBarcode}.`,
          ],
          events,
          sourcesConsulted,
          products: [
            {
              ...product,
              price: pe ? pe.amount : undefined,
              currency: pe && pe.currency ? pe.currency : undefined,
              priceEvidence: pe || null,
              retrievedAt,
              provenanceTags: tags,
            },
          ],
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

    // Evaluate Pass 1 strictly against caller's active restrictions (NEVER raw count!)
    const pass1AllergenEligible = rawCombined.filter((item) => {
      const ev = evaluateDeterministicSafety(
        {
          ...item,
          price: undefined, // price enriched in Pass 5
        },
        constraintsParam,
        undefined,
        currency,
        'lte'
      )
      return ev.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' && item.labelComplete
    }).length

    // GUARDIAN RESCUE MODE (Passes 2–4): trigger based on POST-VERIFICATION eligible count!
    let replanTriggered = false
    const needsRescue = forceRescue || (enableReplan && pass1AllergenEligible < 3)
    const rescueQueries = generateRescueQueries(query, rawBrand)

    if (needsRescue) {
      rescueActivated = true
      replanTriggered = true
      events.push(
        createGuardianEvent({
          sessionId,
          passNumber: 2,
          tool: 'guardian_rescue_engine',
          durationMs: 0,
          action: 'RESCUE_ACTIVATED',
          explanation: `Guardian Rescue activated (${pass1AllergenEligible} allergen-clear complete item(s) after Pass 1; target 3). Zero restrictions relaxed.`,
          resultCount: pass1AllergenEligible,
          evidenceSource: 'Deterministic Verifier',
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

      // Pass 3: Alternative brands (if still short or forced Rescue)
      const currentClear = rawCombined.filter((item) => {
        const ev = evaluateDeterministicSafety({ ...item, price: undefined }, constraintsParam, undefined, currency, 'lte')
        return ev.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' && item.labelComplete
      }).length
      if ((forceRescue || currentClear < 3) && rescueQueries.brandAlternatives.length > 0) {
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

    // Deduplicate by ID, barcode, and normalized brand+name+quantity
    const seenIds = new Set<string>()
    const seenBarcodes = new Set<string>()
    const seenNames = new Set<string>()
    let duplicatesRemoved = 0

    const combined = rawCombined.filter((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const nameKey = `${item.brand || ''} ${item.name || ''} ${item.quantityText || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
      if (
        seenIds.has(item.id) ||
        (barcode.length >= 6 && seenBarcodes.has(barcode)) ||
        (nameKey.length >= 4 && seenNames.has(nameKey))
      ) {
        duplicatesRemoved++
        return false
      }
      seenIds.add(item.id)
      if (barcode.length >= 6) seenBarcodes.add(barcode)
      if (nameKey.length >= 4) seenNames.add(nameKey)
      return true
    })

    const topItems = combined.slice(0, 15)

    // PASS 5 — Additional authorized provider: Open Prices public ledger
    rescuePassesExecuted.push(5)
    const tp = Date.now()
    const barcodes = topItems
      .map((it) => String(it.barcode || it.gtin || '').replace(/\D/g, ''))
      .filter((b) => b.length >= 8)

    const priceMap = await fetchOpenPricesForBarcodes(barcodes, currency, request.signal)
    sourcesConsulted.push('open_prices_public')
    let openPricesMatched = 0

    const annotated = topItems.map((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const openPrice = barcode ? priceMap.get(barcode) : undefined
      const hasInternalPrice = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0

      let finalPrice: number | undefined = hasInternalPrice ? item.price : undefined
      let finalCurrency: string | undefined = hasInternalPrice ? item.currency : undefined
      let priceEvidence: any = null

      if (hasInternalPrice) {
        priceEvidence = {
          amount: item.price,
          currency: item.currency || null,
          status: item.currency === currency ? 'CATALOGUE_PRICE' : 'CURRENCY_MISMATCH',
          source: item.evidenceSource || 'ScanSafe Internal Catalog',
          observedAt: item.retrievedAt || retrievedAt,
        }
      } else if (openPrice && openPrice.amount !== null) {
        openPricesMatched++
        finalPrice = openPrice.amount
        finalCurrency = openPrice.currency || undefined
        priceEvidence = openPrice
      }

      const tags: string[] = []
      if (finalPrice === undefined || finalPrice === null) {
        tags.push('PRICE_UNKNOWN')
      } else if (priceEvidence?.status === 'CURRENCY_MISMATCH') {
        tags.push('CURRENCY_MISMATCH')
      } else if (priceEvidence?.status === 'HISTORICAL_PRICE' || priceEvidence?.status === 'PRICE_EXPIRED') {
        tags.push(priceEvidence.status)
      } else {
        tags.push('CATALOGUE_PRICE')
      }
      tags.push('AVAILABILITY_UNKNOWN')
      if (!item.labelComplete) tags.push('REQUIRES_LABEL_VERIFICATION')

      return {
        ...item,
        barcode: barcode || undefined,
        price: finalPrice,
        currency: finalCurrency,
        priceEvidence,
        retrievedAt,
        provenanceTags: tags,
      }
    })

    events.push(
      createGuardianEvent({
        sessionId,
        passNumber: 5,
        tool: 'open_prices_public',
        durationMs: Date.now() - tp,
        action: 'PRICE_LEDGER_ENRICHMENT',
        explanation: `Open Prices matched ${openPricesMatched}/${topItems.length} barcode(s) (never silently relabeling currencies).`,
        resultCount: openPricesMatched,
        evidenceSource: 'Open Prices Public Ledger',
        outcome: openPricesMatched > 0 ? 'ok' : 'empty',
        recoveryStatus: openPricesMatched < topItems.length ? 'evidence_requested' : 'none',
      })
    )

    replanLog.push(
      `Deduplicated ${rawCombined.length} -> ${combined.length} unique (${duplicatesRemoved} removed). Open Prices matched ${openPricesMatched}/${topItems.length} barcode(s).${maxBudget !== undefined ? ` Budget cap: ${currency} ${maxBudget}.` : ''}`
    )

    return NextResponse.json(
      {
        ok: true,
        query,
        currency,
        retrievedAt,
        totalRaw: rawCombined.length,
        duplicatesRemoved,
        openPricesMatched,
        replanTriggered,
        rescueActivated,
        rescuePassesExecuted: [...new Set(rescuePassesExecuted)].sort((a, b) => a - b),
        replanLog,
        events,
        sourcesConsulted,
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
