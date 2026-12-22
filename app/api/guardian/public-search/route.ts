import { NextResponse } from 'next/server'
import {
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'

export const runtime = 'nodejs'
export const maxDuration = 20

/**
 * Public read-only Guardian catalog retrieval proxy (v2.3.0).
 * Deduplicates by barcode and normalized name+brand, attaches honest provenance tags
 * (PRICE_UNKNOWN, AVAILABILITY_UNKNOWN, REQUIRES_LABEL_VERIFICATION), and NEVER
 * injects synthetic demonstration data when live retrieval fails or returns empty.
 */
export async function GET(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-public-search',
    maxRequests: 20,
  })
  if (rl) return rl

  const { searchParams } = new URL(request.url)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 140)
  const currencyParam = (searchParams.get('currency') || 'AED').toUpperCase()
  const currency: 'INR' | 'AED' | 'USD' | 'GBP' =
    currencyParam === 'AED'
      ? 'AED'
      : currencyParam === 'USD'
      ? 'USD'
      : currencyParam === 'GBP'
      ? 'GBP'
      : 'INR'

  const query = rawQuery || 'snacks'
  const retrievedAt = new Date().toISOString()

  try {
    const [offProducts, internalProducts] = await Promise.all([
      searchPublicOpenFoodFacts(query, currency, request.signal).catch(() => []),
      searchInternalReviewedCatalog(query, currency, request.signal).catch(() => []),
    ])

    const seenIds = new Set<string>()
    const seenBarcodes = new Set<string>()
    const seenNames = new Set<string>()
    let duplicatesRemoved = 0

    const rawCombined = [...internalProducts, ...offProducts]
    const combined = rawCombined.filter((item) => {
      const barcode = String((item as { barcode?: string }).barcode || '').replace(/\D/g, '')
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

    const annotated = combined.slice(0, 10).map((item) => {
      const hasPrice = typeof item.price === 'number' && Number.isFinite(item.price) && item.price >= 0
      const tags: string[] = []
      if (!hasPrice) tags.push('PRICE_UNKNOWN')
      else tags.push('CATALOGUE_PRICE')
      tags.push('AVAILABILITY_UNKNOWN')
      if (!item.labelComplete) tags.push('REQUIRES_LABEL_VERIFICATION')
      return {
        ...item,
        retrievedAt,
        provenanceTags: tags,
      }
    })

    return NextResponse.json(
      {
        ok: true,
        query,
        currency,
        retrievedAt,
        totalRaw: rawCombined.length,
        duplicatesRemoved,
        sourcesConsulted: ['internal_reviewed_catalog', 'open_food_facts_public'],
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
        error: err instanceof Error ? err.message : 'Catalog retrieval failed',
      },
      { status: 500 }
    )
  }
}
