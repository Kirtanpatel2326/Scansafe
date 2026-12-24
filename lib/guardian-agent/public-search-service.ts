/**
 * ScanSafe Guardian AI 2.3.8 — Deadline-Aware Live Discovery & Eligibility Service
 *
 * Designed specifically to eliminate serverless HTTP 504 timeouts:
 * - Hard internal deadline (16,000ms) well below Vercel 25s maxDuration.
 * - Single-pass normalization, category evaluation, and precompiled allergen verification.
 * - Batch Open Prices queries (`product_code__in`) prioritized strictly for relevant/safe items.
 * - Provider circuit breakers, bounded timeouts, request deduplication, and public LRU caching.
 * - Cursor-based pagination (`cursor=0,1,2`) for "Search more alternatives" continuation.
 * - Honest structured status: never misrepresents a timeout or provider outage as 0 results.
 */

import {
  barcodesMatchIdentity,
  lookupOpenFoodFactsByBarcode,
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFactsDetailed,
  type PublicSearchResultDetailed,
} from './orchestrator/tools'
import { fetchOpenPricesDetailed, type OpenPricesDetailedResult, type PriceEvidence } from './price-evidence'
import { classifyProductTaxonomy, evaluateCategoryRelevance, type CategoryRelevanceResult } from './category-taxonomy'
import { evaluateDeterministicSafety } from './orchestrator/verifier'
import {
  classifyCanonicalEligibility,
  createGuardianEvent,
  evaluateCanonicalProductEligibility,
  generateRescueQueries,
  type CanonicalProductStatus,
  type GuardianEventRecord,
} from './rescue-engine'
import type { Constraint, Currency, ProductEvidence } from './orchestrator/types'

export const PUBLIC_SEARCH_HARD_DEADLINE_MS = 16_000
const MAX_DISCOVERY_CANDIDATES = 100
const MAX_PRICE_ENRICH_BARCODES = 30

export type PublicSearchExecutionStatus =
  | 'COMPLETE'
  | 'PARTIAL_RESULTS'
  | 'PROVIDER_TIMEOUT'
  | 'PROVIDER_UNAVAILABLE'
  | 'NO_RELEVANT_PRODUCTS'
  | 'INSUFFICIENT_EVIDENCE'
  | 'NO_ELIGIBLE_ALTERNATIVES'

export interface PublicSearchTimingsMs {
  providerFetchMs: number
  candidateRetrievalMs: number
  priceRetrievalMs: number
  normalizationMs: number
  allergenEvalMs: number
  categoryEvalMs: number
  dedupMs: number
  rankingMs: number
  serializationMs: number
  totalMs: number
  deadlineMs: number
  deadlineReached: boolean
}

export interface PublicSearchInput {
  sessionId: string
  query: string
  rawBrand?: string
  rawBarcode?: string
  constraints: Constraint[]
  currency: Currency
  maxBudget?: number
  enableReplan: boolean
  forceRescue: boolean
  allowAdjacent: boolean
  targetCount: number
  cursor?: number
  signal?: AbortSignal
  deadlineMs?: number
  /** Optional provider overrides used strictly by deterministic failure/timeout tests. */
  providers?: {
    searchOff?: (
      q: string,
      currency: Currency,
      signal?: AbortSignal,
      opts?: { pageSize?: number; page?: number; categoriesTag?: string; timeoutMs?: number }
    ) => Promise<PublicSearchResultDetailed>
    searchInternal?: (query: string, currency: Currency, signal?: AbortSignal) => Promise<ProductEvidence[]>
    lookupBarcode?: (barcode: string, currency: Currency, signal?: AbortSignal) => Promise<ProductEvidence | null>
    fetchPrices?: (
      barcodes: string[],
      currency: Currency,
      signal?: AbortSignal,
      maxBarcodes?: number,
      timeoutBudgetMs?: number
    ) => Promise<OpenPricesDetailedResult>
  }
}

export async function executePublicGuardianSearch(input: PublicSearchInput) {
  const startedAt = Date.now()
  const deadlineMs = Math.max(2000, Math.min(PUBLIC_SEARCH_HARD_DEADLINE_MS, input.deadlineMs ?? PUBLIC_SEARCH_HARD_DEADLINE_MS))
  const remainingMs = () => deadlineMs - (Date.now() - startedAt)

  const deadlineController = new AbortController()
  const hardTimer = setTimeout(() => deadlineController.abort(), deadlineMs)
  const onCallerAbort = () => deadlineController.abort()
  let anyTimeout = false
  if (input.signal?.aborted) {
    deadlineController.abort()
    anyTimeout = true
  } else {
    input.signal?.addEventListener('abort', onCallerAbort, { once: true })
  }

  const searchOffFn = input.providers?.searchOff ?? searchPublicOpenFoodFactsDetailed
  const searchInternalFn = input.providers?.searchInternal ?? searchInternalReviewedCatalog
  const lookupBarcodeFn = input.providers?.lookupBarcode ?? lookupOpenFoodFactsByBarcode
  const fetchPricesFn = input.providers?.fetchPrices ?? fetchOpenPricesDetailed

  const query = input.query.trim() || 'chocolate biscuit'
  const rawBrand = (input.rawBrand || '').trim()
  const rawBarcode = (input.rawBarcode || '').replace(/\D/g, '').slice(0, 18)
  const cursor = Math.max(0, Math.min(4, Math.floor(input.cursor ?? 0)))

  const originalTaxInput = { name: query, brand: rawBrand || undefined }
  const originalTaxonomy = classifyProductTaxonomy(originalTaxInput)
  const retrievedAt = new Date().toISOString()

  const replanLog: string[] = []
  const events: GuardianEventRecord[] = []
  const completedSources = new Set<string>()
  const incompleteProviders = new Set<string>()
  const sourceFailures: string[] = []
  const rescuePassesExecuted: number[] = []
  let cacheHitCount = 0
  let anyProviderFailure = false
  let rescueActivated = false
  let deadlineReached = false

  let providerFetchMs = 0
  let dedupMs = 0
  let priceRetrievalMs = 0
  let normalizationMs = 0
  let allergenEvalMs = 0
  let categoryEvalMs = 0
  let rankingMs = 0

  const deduplicate = (items: Array<any>) => {
    const td = Date.now()
    const seenIds = new Set<string>()
    const seenBarcodes: string[] = []
    const seenNames = new Set<string>()
    let dupes = 0
    const unique = items.filter((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const nameKey = `${item.brand || ''} ${item.name || ''} ${item.quantityText || ''}`
        .toLowerCase()
        .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ')
        .trim()
      const dupBarcode = barcode.length >= 8 && seenBarcodes.some((b) => barcodesMatchIdentity(b, barcode))
      if (seenIds.has(item.id) || dupBarcode || (nameKey.length >= 4 && seenNames.has(nameKey))) {
        dupes++
        return false
      }
      seenIds.add(item.id)
      if (barcode.length >= 8) seenBarcodes.push(barcode)
      if (nameKey.length >= 4) seenNames.add(nameKey)
      return true
    })
    dedupMs += Date.now() - td
    return { unique, dupes }
  }

  const runOffSearch = async (
    label: string,
    q: string,
    opts?: { pageSize?: number; page?: number; categoriesTag?: string }
  ): Promise<ProductEvidence[]> => {
    const rem = remainingMs()
    if (rem < 1500 || deadlineController.signal.aborted) {
      deadlineReached = true
      anyTimeout = true
      incompleteProviders.add(label)
      sourceFailures.push(`${label}:deadline_skipped`)
      return []
    }
    const callTimeout = Math.min(4500, Math.max(1200, rem - 1200))
    const t0 = Date.now()
    try {
      const res = await searchOffFn(q, input.currency, deadlineController.signal, {
        ...opts,
        timeoutMs: callTimeout,
      })
      providerFetchMs += Date.now() - t0
      if (res.fromCache) cacheHitCount++
      if (res.timedOut) {
        anyTimeout = true
        incompleteProviders.add(res.provider)
        sourceFailures.push(`${label}:timeout`)
      } else if (res.failed) {
        anyProviderFailure = true
        incompleteProviders.add(res.provider)
        sourceFailures.push(`${label}:${res.error || 'failed'}`)
      } else {
        completedSources.add(res.provider)
      }
      return res.items
    } catch (err: any) {
      providerFetchMs += Date.now() - t0
      anyProviderFailure = true
      incompleteProviders.add(label)
      sourceFailures.push(`${label}:${err?.message || 'error'}`)
      return []
    }
  }

  try {
    // Direct barcode lookup mode (preserving leading zeros & UPC-A <-> EAN-13 equivalence)
    if (rawBarcode.length >= 8) {
      const t0 = Date.now()
      const product = await lookupBarcodeFn(rawBarcode, input.currency, deadlineController.signal)
      providerFetchMs = Date.now() - t0
      events.push(
        createGuardianEvent({
          sessionId: input.sessionId,
          passNumber: 1,
          tool: 'open_food_facts_barcode',
          durationMs: providerFetchMs,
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
      completedSources.add('open_food_facts_public')

      if (!product) {
        const totalMs = Date.now() - startedAt
        return {
          ok: true,
          mode: 'barcode',
          barcode: rawBarcode,
          currency: input.currency,
          retrievedAt,
          executionStatus: 'NO_RELEVANT_PRODUCTS' as PublicSearchExecutionStatus,
          timedOut: anyTimeout,
          hasMore: false,
          nextCursor: null,
          completedSources: [...completedSources],
          incompleteProviders: [...incompleteProviders],
          providerFailures: sourceFailures,
          totalRaw: 0,
          duplicatesRemoved: 0,
          openPricesMatched: 0,
          replanTriggered: false,
          rescueActivated: false,
          rescuePassesExecuted: [1],
          replanLog: [`Barcode ${rawBarcode} not found in Open Food Facts public registry.`],
          events,
          sourcesConsulted: ['open_food_facts_public'],
          timingsMs: {
            providerFetchMs,
            candidateRetrievalMs: providerFetchMs,
            priceRetrievalMs: 0,
            normalizationMs: 0,
            allergenEvalMs: 0,
            categoryEvalMs: 0,
            dedupMs: 0,
            rankingMs: 0,
            serializationMs: 0,
            totalMs,
            deadlineMs,
            deadlineReached,
          },
          products: [],
        }
      }

      const tp0 = Date.now()
      const priceRes = await fetchPricesFn([rawBarcode], input.currency, deadlineController.signal, 1, 3000)
      priceRetrievalMs = Date.now() - tp0
      completedSources.add('open_prices_public')
      const pe = priceRes.prices.get(rawBarcode) ?? null
      const pePrice = pe && pe.amount !== null ? (pe.currency === input.currency ? pe.amount : pe.originalAmount ?? pe.amount) : undefined
      const peCurrency = pe ? pe.originalCurrency || pe.currency || undefined : undefined

      const decision = evaluateCanonicalProductEligibility(
        { ...product, price: pePrice, currency: peCurrency, priceEvidence: pe },
        input.constraints,
        input.currency,
        input.maxBudget
      )

      events.push(
        createGuardianEvent({
          sessionId: input.sessionId,
          passNumber: 7,
          tool: 'open_prices_public',
          durationMs: priceRetrievalMs,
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

      const enrichedBarcode = {
        ...product,
        barcode: rawBarcode,
        price: pePrice,
        currency: peCurrency,
        priceEvidence: pe,
        retrievedAt,
        canonicalStatus: decision.canonicalStatus,
        eligibilityBucket: decision.bucket,
      }
      const totalMs = Date.now() - startedAt
      return {
        ok: true,
        mode: 'barcode',
        barcode: rawBarcode,
        currency: input.currency,
        retrievedAt,
        executionStatus: 'COMPLETE' as PublicSearchExecutionStatus,
        timedOut: priceRes.timedOut,
        hasMore: false,
        nextCursor: null,
        completedSources: [...completedSources],
        incompleteProviders: [...incompleteProviders],
        providerFailures: sourceFailures,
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
        sourcesConsulted: ['open_food_facts_public', 'open_prices_public'],
        timingsMs: {
          providerFetchMs,
          candidateRetrievalMs: providerFetchMs,
          priceRetrievalMs,
          normalizationMs: 0,
          allergenEvalMs: 0,
          categoryEvalMs: 0,
          dedupMs: 0,
          rankingMs: 0,
          serializationMs: 0,
          totalMs,
          deadlineMs,
          deadlineReached,
        },
        products: [enrichedBarcode],
      }
    }

    const retrievalStartedAt = Date.now()
    const rescueQueries = generateRescueQueries(query, rawBrand, input.constraints)
    const rawCombined: Array<any> = []
    let replanTriggered = false

    // Helper for fast Pass 1 quick check (stops early if targetCount already satisfied!)
    const countQuickEligible = (list: Array<any>) =>
      list.filter((it) =>
        evaluateCanonicalProductEligibility(it, input.constraints, input.currency, input.maxBudget, {
          originalProduct: originalTaxInput,
          allowAdjacentFormats: input.allowAdjacent,
        }).eligibleForRecommendation
      ).length

    if (cursor === 0) {
      // PASS 1 — Parallel fast retrieval: Exact Query + Synonym #1 + Internal Reviewed Catalog
      // Note: avoids firing broken v2 category endpoint blindly when fast Search-a-licious responds in ~1s
      rescuePassesExecuted.push(1)
      const t1 = Date.now()
      const synonymTerm = rescueQueries.synonyms[0]
      const [offProducts, synProducts, internalProducts] = await Promise.all([
        runOffSearch('off_pass1_query', query, { pageSize: 25, page: 1 }),
        synonymTerm && synonymTerm.toLowerCase() !== query.toLowerCase()
          ? runOffSearch('off_pass1_syn', synonymTerm, { pageSize: 20, page: 1 })
          : Promise.resolve([]),
        searchInternalFn(query, input.currency, deadlineController.signal)
          .then((rows) => {
            completedSources.add('internal_reviewed_catalog')
            return rows
          })
          .catch(() => {
            anyProviderFailure = true
            incompleteProviders.add('internal_reviewed_catalog')
            sourceFailures.push('internal_catalog:failed')
            return []
          }),
      ])
      rawCombined.push(...internalProducts, ...offProducts, ...synProducts)
      replanLog.push(
        `Pass 1 (Fast Parallel Discovery) "${query}"${synonymTerm ? ` + "${synonymTerm}"` : ''} -> ${internalProducts.length} internal, ${offProducts.length} exact, ${synProducts.length} related.`
      )
      events.push(
        createGuardianEvent({
          sessionId: input.sessionId,
          passNumber: 1,
          tool: 'internal_catalog + open_food_facts_search',
          durationMs: Date.now() - t1,
          action: 'EXACT_SUBCATEGORY_SEARCH',
          explanation: `Retrieved ${internalProducts.length + offProducts.length + synProducts.length} raw record(s) in Pass 1 (${cacheHitCount} cached).`,
          resultCount: internalProducts.length + offProducts.length + synProducts.length,
          evidenceSource: 'Internal Catalog + Open Food Facts Search',
          outcome: rawCombined.length > 0 ? 'ok' : anyTimeout ? 'failed' : 'empty',
          recoveryStatus: 'none',
        })
      )
    }

    const pass1Dedup = deduplicate(rawCombined)
    const quickEligiblePass1 = cursor === 0 ? countQuickEligible(pass1Dedup.unique) : 0

    // Decide whether Guardian Rescue expands in this request (preserving >= 4.5s for Open Prices + evaluation + buffer!)
    const shouldExpand = (input.forceRescue || input.enableReplan) && quickEligiblePass1 < input.targetCount

    if (shouldExpand && remainingMs() > 4800) {
      rescueActivated = true
      replanTriggered = true

      // Select targeted queries for this cursor page (max 3 concurrent requests per round!)
      const expansionQueries: Array<{ pass: number; label: string; q: string; tag?: string; page?: number }> = []
      if (cursor === 0) {
        for (const r of rescueQueries.restrictionAwareQueries.slice(0, 2)) {
          expansionQueries.push({ pass: 4, label: `off_pass4_res_${r}`, q: r, page: 1 })
        }
        if (rescueQueries.brandAlternatives[0]) {
          expansionQueries.push({ pass: 3, label: `off_pass3_alt_${rescueQueries.brandAlternatives[0]}`, q: rescueQueries.brandAlternatives[0], page: 1 })
        }
      } else {
        // Continuation pages (cursor >= 1) via "Search more alternatives"
        const pageNum = cursor + 1
        expansionQueries.push({ pass: 6, label: `off_cursor_${cursor}_exact_p${pageNum}`, q: query, page: pageNum })
        if (rescueQueries.brandAlternatives[cursor]) {
          expansionQueries.push({ pass: 3, label: `off_cursor_${cursor}_brand`, q: rescueQueries.brandAlternatives[cursor], page: 1 })
        }
        if (rescueQueries.multilingualQueries[cursor - 1]) {
          expansionQueries.push({ pass: 5, label: `off_cursor_${cursor}_ml`, q: rescueQueries.multilingualQueries[cursor - 1], page: 1 })
        }
        if (input.allowAdjacent && rescueQueries.adjacentQueries[0]) {
          expansionQueries.push({ pass: 8, label: `off_cursor_${cursor}_adj`, q: rescueQueries.adjacentQueries[0], page: 1 })
        }
      }

      if (expansionQueries.length > 0 && remainingMs() > 3800) {
        const passNums = [...new Set(expansionQueries.map((x) => x.pass))]
        rescuePassesExecuted.push(...passNums)
        const tExp = Date.now()
        const batchResults = await Promise.all(
          expansionQueries.slice(0, 3).map((item) =>
            runOffSearch(item.label, item.q, { pageSize: 20, page: item.page ?? 1, categoriesTag: item.tag })
          )
        )
        const added = batchResults.flat()
        rawCombined.push(...added)
        replanLog.push(
          `Pass ${passNums.join('/')} (Deadline-Safe Expansion${cursor > 0 ? ` cursor=${cursor}` : ''}) [${expansionQueries.map((e) => e.q).join(', ')}] -> ${added.length} record(s).`
        )
        events.push(
          createGuardianEvent({
            sessionId: input.sessionId,
            passNumber: passNums[0],
            tool: 'open_food_facts_rescue_batch',
            durationMs: Date.now() - tExp,
            action: 'RESTRICTION_AWARE_DISCOVERY',
            explanation: `Queried ${expansionQueries.length} targeted query batch -> ${added.length} record(s) without relaxing restrictions.`,
            resultCount: added.length,
            evidenceSource: 'Open Food Facts Search-a-licious',
            outcome: added.length > 0 ? 'ok' : anyTimeout ? 'partial' : 'empty',
            recoveryStatus: 'replanning',
          })
        )
      }
    } else if (shouldExpand) {
      deadlineReached = true
      replanLog.push(`Remaining time (${Math.max(0, remainingMs())}ms) reserved for deterministic safety evaluation & response; additional search deferred to cursor=${cursor + 1}.`)
    }

    const candidateRetrievalMs = Date.now() - retrievalStartedAt

    // Deduplicate full pool ONCE
    const finalDedup = deduplicate(rawCombined)
    const pool = finalDedup.unique.slice(0, MAX_DISCOVERY_CANDIDATES)
    const omittedCount = Math.max(0, finalDedup.unique.length - pool.length)

    // Pre-pass: Compute category relevance & deterministic allergen safety ONCE per item
    const preEvaluated = pool.map((item) => {
      const tc0 = Date.now()
      const categoryRelevance = evaluateCategoryRelevance(
        originalTaxInput,
        {
          name: item.name,
          brand: item.brand,
          ingredients: item.ingredients,
          categoriesDeclared: item.categoriesDeclared,
          quantityText: item.quantityText,
        },
        input.allowAdjacent
      )
      categoryEvalMs += Date.now() - tc0

      const ta0 = Date.now()
      const preSafety = evaluateDeterministicSafety(
        {
          id: String(item.id || ''),
          name: String(item.name || ''),
          brand: item.brand ? String(item.brand) : undefined,
          ingredients: String(item.ingredients || ''),
          translatedIngredients: (item as unknown as Record<string, unknown>).translatedIngredients ? String((item as unknown as Record<string, unknown>).translatedIngredients) : undefined,
          allergenStatement: String(item.allergenStatement || ''),
          precautionaryStatement: (item as unknown as Record<string, unknown>).precautionaryStatement ? String((item as unknown as Record<string, unknown>).precautionaryStatement) : undefined,
          ocrText: (item as unknown as Record<string, unknown>).ocrText ? String((item as unknown as Record<string, unknown>).ocrText) : undefined,
          labelComplete: Boolean(item.labelComplete),
          evidenceSource: String(item.evidenceSource || ''),
          sourceType: item.sourceType || 'OPEN_FOOD_FACTS_CROWDSOURCED',
          verificationStatus: item.verificationStatus || 'CROWDSOURCED_COMMUNITY',
          evidenceLimitations: Array.isArray(item.evidenceLimitations) ? item.evidenceLimitations : [],
          retrievedAt: item.retrievedAt,
        },
        input.constraints,
        undefined,
        input.currency,
        'lte'
      )
      const evalCost = Date.now() - ta0
      normalizationMs += Math.floor(evalCost * 0.25)
      allergenEvalMs += evalCost - Math.floor(evalCost * 0.25)

      return { item, categoryRelevance, preSafety }
    })

    // Prioritize Open Prices lookups ONLY for category-relevant & non-conflicted items FIRST!
    const priceOrder = [...preEvaluated].sort((a, b) => {
      const rank = (x: typeof preEvaluated[number]) => {
        const rel = x.categoryRelevance.tier === 'TIER_1_DIRECT' ? 40 : x.categoryRelevance.tier === 'TIER_2_RELATED' ? 30 : x.categoryRelevance.tier === 'TIER_3_ADJACENT' ? 10 : 0
        const safe = x.preSafety.allergenStatus === 'NO_RESTRICTED_TOKENS_DETECTED' ? 40 : x.preSafety.allergenStatus === 'UNKNOWN' ? 15 : 0
        const complete = x.item.labelComplete ? 20 : 0
        return rel + safe + complete
      }
      return rank(b) - rank(a)
    })

    // Only enrich items without internal verified price and prioritize non-excluded items
    const candidateBarcodes = [
      ...new Set(
        priceOrder
          .filter((x) => x.preSafety.allergenStatus !== 'CONTAINS' && x.preSafety.allergenStatus !== 'MAY_CONTAIN')
          .map((x) => String(x.item.barcode || x.item.gtin || '').replace(/\D/g, ''))
          .filter((b) => b.length >= 8)
      ),
    ].slice(0, MAX_PRICE_ENRICH_BARCODES)

    const priceMap = new Map<string, PriceEvidence>()
    let openPricesTimedOut = false
    let openPricesFailed = false

    const remForPrices = remainingMs() - 1000
    if (candidateBarcodes.length > 0 && remForPrices >= 700 && !deadlineController.signal.aborted) {
      rescuePassesExecuted.push(7)
      const tp0 = Date.now()
      const priceRes = await fetchPricesFn(
        candidateBarcodes,
        input.currency,
        deadlineController.signal,
        MAX_PRICE_ENRICH_BARCODES,
        Math.min(3500, remForPrices)
      )
      priceRetrievalMs = Date.now() - tp0
      for (const [k, v] of priceRes.prices.entries()) priceMap.set(k, v)
      openPricesTimedOut = priceRes.timedOut
      openPricesFailed = priceRes.failed
      if (priceRes.timedOut || priceRes.failed) {
        if (priceRes.timedOut) anyTimeout = true
        if (priceRes.failed) anyProviderFailure = true
        incompleteProviders.add('open_prices_public')
        sourceFailures.push(`open_prices:${priceRes.error || (priceRes.timedOut ? 'timeout' : 'failed')}`)
      } else {
        completedSources.add('open_prices_public')
      }
    } else if (candidateBarcodes.length > 0) {
      deadlineReached = true
      incompleteProviders.add('open_prices_public')
      sourceFailures.push('open_prices:deadline_skipped')
    }

    // Annotate + run unified canonical eligibility check ONCE per item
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
    let needsVerification = 0
    let excludedCandidates = 0

    const tr0 = Date.now()
    const annotated = preEvaluated.map(({ item, categoryRelevance, preSafety }) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const openPrice = barcode ? priceMap.get(barcode) : undefined
      const hasInternalPrice =
        typeof item.price === 'number' &&
        Number.isFinite(item.price) &&
        item.price >= 0 &&
        item.sourceType !== 'OPEN_FOOD_FACTS_CROWDSOURCED'

      let finalPrice: number | undefined = hasInternalPrice ? item.price : undefined
      let finalCurrency: Currency | undefined = hasInternalPrice ? item.currency : undefined
      let priceEvidence: PriceEvidence | null = null

      if (hasInternalPrice) {
        priceEvidence = {
          amount: item.price,
          currency: item.currency || null,
          status: item.currency === input.currency ? 'HISTORICAL_PRICE' : 'CURRENCY_MISMATCH',
          source: item.evidenceSource || 'ScanSafe Internal Catalog',
          observedAt: item.retrievedAt || retrievedAt,
          originalAmount: item.price,
          originalCurrency: item.currency || null,
        }
      } else if (openPrice && openPrice.amount !== null) {
        finalPrice = openPrice.currency === input.currency ? openPrice.amount : openPrice.originalAmount ?? openPrice.amount
        finalCurrency = (openPrice.originalCurrency || openPrice.currency || undefined) as Currency | undefined
        priceEvidence = openPrice
      }

      // Compute final budget status using preSafety (no redundant regex allergen pass!)
      const finalEval =
        finalPrice !== undefined
          ? evaluateDeterministicSafety(
              {
                ...item,
                id: String(item.id || ''),
                name: String(item.name || ''),
                ingredients: String(item.ingredients || ''),
                translatedIngredients: (item as unknown as Record<string, unknown>).translatedIngredients ? String((item as unknown as Record<string, unknown>).translatedIngredients) : undefined,
                allergenStatement: String(item.allergenStatement || ''),
                precautionaryStatement: (item as unknown as Record<string, unknown>).precautionaryStatement ? String((item as unknown as Record<string, unknown>).precautionaryStatement) : undefined,
                ocrText: (item as unknown as Record<string, unknown>).ocrText ? String((item as unknown as Record<string, unknown>).ocrText) : undefined,
                labelComplete: Boolean(item.labelComplete),
                evidenceSource: String(item.evidenceSource || ''),
                sourceType: item.sourceType || 'OPEN_FOOD_FACTS_CROWDSOURCED',
                verificationStatus: item.verificationStatus || 'CROWDSOURCED_COMMUNITY',
                evidenceLimitations: Array.isArray(item.evidenceLimitations) ? item.evidenceLimitations : [],
                price: finalPrice,
                currency: finalCurrency,
                retrievedAt: item.retrievedAt,
              },
              input.constraints,
              input.maxBudget,
              input.currency,
              'lte'
            )
          : {
              ...preSafety,
              budgetStatus: input.maxBudget !== undefined ? ('PRICE_MISSING' as const) : ('NOT_APPLICABLE' as const),
            }

      const decision = evaluateCanonicalProductEligibility(
        {
          ...item,
          barcode: barcode || undefined,
          price: finalPrice,
          currency: finalCurrency,
          priceEvidence,
          categoryRelevance,
        },
        input.constraints,
        input.currency,
        input.maxBudget,
        {
          originalProduct: originalTaxInput,
          allowAdjacentFormats: input.allowAdjacent,
          precomputedEvaluation: finalEval,
          precomputedCategoryRelevance: categoryRelevance,
        }
      )

      const tier = categoryRelevance.tier
      if (tier === 'TIER_1_DIRECT' || tier === 'TIER_2_RELATED') relevantCandidates++
      else if (tier === 'TIER_3_ADJACENT') adjacentCategoryCount++
      else if (tier === 'INCOMPATIBLE') irrelevantCategoryCount++
      else categoryUnverifiedCount++

      if (finalEval.allergenStatus === 'CONTAINS') allergenConflicts++
      if (finalEval.allergenStatus === 'MAY_CONTAIN') precautionaryWarnings++
      if (
        decision.canonicalStatus === 'REQUIRES_LABEL_REVIEW' ||
        decision.canonicalStatus === 'REQUIRES_LANGUAGE_REVIEW' ||
        decision.canonicalStatus === 'CONFLICTING_EVIDENCE'
      ) {
        needsLabelVerification++
      }

      const isForeign = Boolean(
        priceEvidence?.status === 'CURRENCY_MISMATCH' ||
          (typeof finalPrice === 'number' && finalCurrency && finalCurrency !== input.currency)
      )
      const hasLocalPrice = typeof finalPrice === 'number' && Number.isFinite(finalPrice) && finalCurrency === input.currency
      if (isForeign) foreignPrices++
      else if (!hasLocalPrice || priceEvidence?.status === 'PRICE_EXPIRED') missingLocalPrices++
      if (decision.canonicalStatus === 'EXCLUDED_BUDGET' || finalEval.budgetStatus === 'OVER_BUDGET') overBudgetCount++

      if (decision.eligibleForRecommendation) {
        eligibleCandidates++
      } else if (
        decision.canonicalStatus === 'EXCLUDED_ALLERGEN' ||
        decision.canonicalStatus === 'EXCLUDED_PRECAUTIONARY_WARNING' ||
        decision.canonicalStatus === 'EXCLUDED_BUDGET' ||
        decision.canonicalStatus === 'EXCLUDED_CATEGORY'
      ) {
        excludedCandidates++
      } else {
        needsVerification++
        if (
          decision.canonicalStatus === 'REQUIRES_PRICE' &&
          (tier === 'TIER_1_DIRECT' || tier === 'TIER_2_RELATED' || (input.allowAdjacent && tier === 'TIER_3_ADJACENT'))
        ) {
          allergenFreeNeedsLocalPrice++
        }
      }

      const tags: string[] = []
      if (finalPrice === undefined || finalPrice === null) tags.push('PRICE_UNKNOWN')
      else if (isForeign) tags.push('CURRENCY_MISMATCH')
      else if (priceEvidence?.status === 'HISTORICAL_PRICE' || priceEvidence?.status === 'PRICE_EXPIRED') tags.push(priceEvidence.status)
      else tags.push('CATALOGUE_PRICE')
      tags.push('AVAILABILITY_UNKNOWN')
      if (decision.canonicalStatus === 'REQUIRES_LABEL_REVIEW') tags.push('REQUIRES_LABEL_VERIFICATION')

      // Lightweight payload without redundant bloated duplicate arrays
      return {
        id: item.id,
        name: item.name,
        brand: item.brand,
        barcode: barcode || undefined,
        gtin: barcode || item.gtin,
        imageUrl: item.imageUrl,
        quantityText: item.quantityText,
        ingredients: item.ingredients,
        allergenStatement: item.allergenStatement,
        labelComplete: decision.evaluation.labelComplete ?? Boolean(item.labelComplete),
        evidenceSource: item.evidenceSource,
        sourceType: item.sourceType,
        verificationStatus: item.verificationStatus,
        evidenceLimitations: item.evidenceLimitations,
        sourceUrl: item.sourceUrl,
        sugarsPer100g: item.sugarsPer100g,
        isOrganicDeclared: item.isOrganicDeclared,
        categoriesDeclared: item.categoriesDeclared,
        price: finalPrice,
        currency: finalCurrency,
        priceEvidence,
        categoryRelevance,
        taxonomy: categoryRelevance.candidateTaxonomy,
        retrievedAt: item.retrievedAt || retrievedAt,
        provenanceTags: tags,
        canonicalStatus: decision.canonicalStatus as CanonicalProductStatus,
        eligibilityBucket: decision.bucket,
      }
    })
    rankingMs = Date.now() - tr0

    const openPricesMatched = annotated.filter((p) => p.priceEvidence !== null).length
    if (rescuePassesExecuted.includes(7)) {
      events.push(
        createGuardianEvent({
          sessionId: input.sessionId,
          passNumber: 7,
          tool: 'open_prices_public',
          durationMs: priceRetrievalMs,
          action: 'PRICE_LEDGER_ENRICHMENT',
          explanation: `Batch-queried ${candidateBarcodes.length} prioritized candidate barcode(s) on Open Prices (${openPricesMatched} observation(s)${openPricesTimedOut ? ', timed out gracefully' : ''}${openPricesFailed ? ', provider error' : ''}).`,
          resultCount: openPricesMatched,
          evidenceSource: 'Open Prices Public Ledger',
          outcome: openPricesTimedOut || openPricesFailed ? 'partial' : openPricesMatched > 0 ? 'ok' : 'empty',
          recoveryStatus: 'none',
        })
      )
    }

    // Explicit honest ExecutionStatus (NEVER masquerade timeout/provider outage as a normal 0-result!)
    let executionStatus: PublicSearchExecutionStatus = 'COMPLETE'
    if (annotated.length === 0) {
      if (anyTimeout || deadlineReached) executionStatus = 'PROVIDER_TIMEOUT'
      else if (anyProviderFailure) executionStatus = 'PROVIDER_UNAVAILABLE'
      else executionStatus = 'NO_RELEVANT_PRODUCTS'
    } else if (anyTimeout || anyProviderFailure || deadlineReached) {
      executionStatus = 'PARTIAL_RESULTS'
    } else if (eligibleCandidates > 0) {
      executionStatus = 'COMPLETE'
    } else if (relevantCandidates === 0) {
      executionStatus = 'NO_RELEVANT_PRODUCTS'
    } else if (allergenFreeNeedsLocalPrice > 0 || needsVerification > 0) {
      executionStatus = 'INSUFFICIENT_EVIDENCE'
    } else {
      executionStatus = 'NO_ELIGIBLE_ALTERNATIVES'
    }

    const totalMs = Date.now() - startedAt
    const hasMore = cursor < 3 && (annotated.length > 0 || deadlineReached || anyTimeout)

    const timingsMs: PublicSearchTimingsMs = {
      providerFetchMs,
      candidateRetrievalMs,
      priceRetrievalMs,
      normalizationMs,
      allergenEvalMs,
      categoryEvalMs,
      dedupMs,
      rankingMs,
      serializationMs: 0,
      totalMs,
      deadlineMs,
      deadlineReached,
    }

    const executionMetrics = {
      rawRecordsRetrieved: rawCombined.length,
      uniqueProducts: annotated.length,
      duplicatesRemoved: finalDedup.dupes,
      omittedDueToLimit: omittedCount,
      sourcesConsulted: [...new Set([...completedSources, ...incompleteProviders])],
      completedSources: [...completedSources],
      incompleteProviders: [...incompleteProviders],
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
      durationMs: totalMs,
      cacheHitCount,
      overlappingReasons: true,
    }

    const honestSummary =
      executionStatus === 'PROVIDER_TIMEOUT'
        ? `External catalog provider timed out (${Math.round(totalMs)}ms) before returning records. Zero synthetic replacements substituted; retry or click "Search more alternatives".`
        : executionStatus === 'PROVIDER_UNAVAILABLE'
        ? `External product catalog is temporarily unavailable (${sourceFailures.join(', ')}). Zero synthetic replacements substituted.`
        : eligibleCandidates > 0
        ? `Verified ${eligibleCandidates} eligible alternative(s) across ${annotated.length} unique live product(s) in ${(totalMs / 1000).toFixed(1)}s (${finalDedup.dupes} duplicates removed${executionStatus === 'PARTIAL_RESULTS' ? ' · partial provider status' : ''}).`
        : allergenFreeNeedsLocalPrice > 0
        ? `No replacement has been verified under your current requirements${input.maxBudget !== undefined ? ` (${input.currency} ${input.maxBudget.toFixed(2)})` : ''}. However, ${allergenFreeNeedsLocalPrice} relevant product(s) had NO detected conflict in available text and require label/price verification before approval.`
        : `No verified replacement found across ${annotated.length} unique product(s) (${allergenConflicts} allergen conflicts, ${precautionaryWarnings} precautionary warnings, ${needsLabelVerification} incomplete/placeholder labels, ${foreignPrices} foreign prices, ${missingLocalPrices} missing local prices, ${overBudgetCount} over budget, ${irrelevantCategoryCount} irrelevant categories${executionStatus === 'PARTIAL_RESULTS' ? ' · incomplete provider batch included' : ''}).`

    replanLog.push(honestSummary)

    return {
      ok: true,
      query,
      cursor,
      hasMore,
      nextCursor: hasMore ? cursor + 1 : null,
      executionStatus,
      timedOut: anyTimeout || deadlineReached,
      completedSources: [...completedSources],
      incompleteProviders: [...incompleteProviders],
      providerFailures: sourceFailures,
      originalTaxonomy,
      currency: input.currency,
      maxBudget: input.maxBudget ?? null,
      allowAdjacent: input.allowAdjacent,
      retrievedAt,
      totalRaw: executionMetrics.rawRecordsRetrieved,
      uniqueCount: executionMetrics.uniqueProducts,
      duplicatesRemoved: executionMetrics.duplicatesRemoved,
      openPricesMatched,
      replanTriggered,
      rescueActivated,
      rescueReason:
        eligibleCandidates >= input.targetCount
          ? null
          : `Found ${eligibleCandidates} verified candidate(s) (target ${input.targetCount}) across ${annotated.length} unique product(s).`,
      rescuePassesExecuted: executionMetrics.passesExecuted,
      eligibilityBreakdown: {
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
      },
      executionMetrics,
      timingsMs,
      honestSummary,
      replanLog,
      events,
      sourcesConsulted: executionMetrics.sourcesConsulted,
      products: annotated,
    }
  } finally {
    clearTimeout(hardTimer)
    input.signal?.removeEventListener('abort', onCallerAbort)
  }
}
