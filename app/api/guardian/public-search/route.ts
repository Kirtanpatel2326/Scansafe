import { NextResponse } from 'next/server'
import {
  lookupOpenFoodFactsByBarcode,
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { fetchOpenPricesForBarcodes } from '@/lib/guardian-agent/price-evidence'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'

export const runtime = 'nodejs'
export const maxDuration = 25

function buildSynonymReplanQueries(query: string): string[] {
  const q = query.toLowerCase()
  const out: string[] = []
  if (/biscuit|cookie/.test(q)) out.push('oat biscuit', 'digestive biscuit')
  else if (/chocolate/.test(q)) out.push('dark chocolate', 'vegan chocolate')
  else if (/cereal|oat/.test(q)) out.push('rolled oats', 'breakfast cereal')
  else if (/milk|drink/.test(q)) out.push('oat milk', 'plant milk')
  else if (/chip|crisp|snack/.test(q)) out.push('baked crisps', 'roasted snacks')
  else {
    const words = q.split(/\s+/).filter((w) => w.length >= 3)
    if (words.length > 1) out.push(words[words.length - 1])
  }
  return out.filter((s) => s.toLowerCase() !== q).slice(0, 2)
}

/**
 * Public read-only Guardian catalog retrieval & live price enrichment proxy (v2.3.1).
 * Consults:
 *   1. Internal reviewed ScanSafe catalog
 *   2. Open Food Facts public knowledgebase
 *   3. Open Prices public ledger (`prices.openfoodfacts.org`) for barcode-linked prices
 * Supports live multi-query replanning (`replan=1`) and direct barcode lookup (`barcode=...`).
 * NEVER injects synthetic demonstration data when live retrieval fails or returns empty.
 */
export async function GET(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-public-search',
    maxRequests: 25,
  })
  if (rl) return rl

  const { searchParams } = new URL(request.url)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 140)
  const rawBarcode = (searchParams.get('barcode') || '').replace(/\D/g, '').slice(0, 18)
  const enableReplan = searchParams.get('replan') !== '0'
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
  const sourcesConsulted: string[] = ['internal_reviewed_catalog', 'open_food_facts_public']

  try {
    // Optional direct barcode lookup mode
    if (rawBarcode.length >= 8) {
      const product = await lookupOpenFoodFactsByBarcode(rawBarcode, currency, request.signal)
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
            replanLog: [`Barcode ${rawBarcode} not found in Open Food Facts public registry.`],
            sourcesConsulted: ['open_food_facts_public'],
            products: [],
          },
          { headers: { 'Cache-Control': 'no-store' } }
        )
      }
      const priceMap = await fetchOpenPricesForBarcodes([rawBarcode], currency, request.signal)
      sourcesConsulted.push('open_prices_public')
      const pe = priceMap.get(rawBarcode)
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
          replanLog: [
            `Barcode ${rawBarcode} retrieved from Open Food Facts.`,
            pe
              ? `Open Prices matched ${pe.currency || pe.originalCurrency} ${pe.amount} (${pe.status}, ${pe.observedAt || 'undated'}).`
              : `No price observation found on Open Prices for barcode ${rawBarcode}.`,
          ],
          sourcesConsulted,
          products: [
            {
              ...product,
              price: pe && pe.currency === currency ? pe.amount : (pe ? pe.amount : undefined),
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

    // Pass 1: Parallel search internal reviewed catalog + Open Food Facts
    const [offProducts, internalProducts] = await Promise.all([
      searchPublicOpenFoodFacts(query, currency, request.signal).catch(() => []),
      searchInternalReviewedCatalog(query, currency, request.signal).catch(() => []),
    ])
    const rawCombined: Array<any> = [...internalProducts, ...offProducts]
    replanLog.push(`Pass 1 queried "${query}" -> ${internalProducts.length} internal, ${offProducts.length} Open Food Facts.`)

    // Pass 2: Genuine live autonomous replanning if Pass 1 yielded few complete-label candidates
    let replanTriggered = false
    const completeCountPass1 = rawCombined.filter((item) => item.labelComplete).length
    if (enableReplan && completeCountPass1 < 4) {
      const backupQueries = buildSynonymReplanQueries(query)
      if (backupQueries.length > 0) {
        replanTriggered = true
        replanLog.push(
          `Pass 1 returned ${completeCountPass1} complete-label record(s); initiating live synonym replan: [${backupQueries.join(', ')}].`
        )
        const extraResults = await Promise.all(
          backupQueries.map((bq) => searchPublicOpenFoodFacts(bq, currency, request.signal).catch(() => []))
        )
        extraResults.forEach((arr, idx) => {
          replanLog.push(`Replan query "${backupQueries[idx]}" returned ${arr.length} record(s).`)
          rawCombined.push(...arr)
        })
      }
    }

    // Deduplicate by ID, barcode, and normalized brand+name
    const seenIds = new Set<string>()
    const seenBarcodes = new Set<string>()
    const seenNames = new Set<string>()
    let duplicatesRemoved = 0

    const combined = rawCombined.filter((item) => {
      const barcode = String(item.barcode || item.gtin || '').replace(/\D/g, '')
      const nameKey = `${item.brand || ''} ${item.name || ''}`.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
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

    const topItems = combined.slice(0, 12)

    // Enrich barcodes with real Open Prices observations (never silent currency conversion!)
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

    replanLog.push(
      `Deduplicated ${rawCombined.length} -> ${combined.length} unique (${duplicatesRemoved} removed). Open Prices matched ${openPricesMatched}/${topItems.length} barcode(s).`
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
        replanLog,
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
        sourcesConsulted,
        error: err instanceof Error ? err.message : 'Catalog retrieval failed',
      },
      { status: 500 }
    )
  }
}
