import { NextResponse } from 'next/server'
import {
  searchInternalReviewedCatalog,
  searchPublicOpenFoodFacts,
} from '@/lib/guardian-agent/orchestrator/tools'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'

export const runtime = 'nodejs'
export const maxDuration = 20

/**
 * Public read-only Guardian catalog retrieval proxy.
 * Uses server-side User-Agent headers and multi-mirror Open Food Facts fallback
 * + non-PII reviewed catalog lookup cleanly so /app & mobile work reliably even before sign-in.
 */
export async function GET(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-public-search',
    maxRequests: 20,
  })
  if (rl) return rl

  const { searchParams } = new URL(request.url)
  const rawQuery = (searchParams.get('q') || '').trim().slice(0, 140)
  const currencyParam = (searchParams.get('currency') || 'INR').toUpperCase()
  const currency: 'INR' | 'AED' | 'USD' | 'GBP' =
    currencyParam === 'AED'
      ? 'AED'
      : currencyParam === 'USD'
      ? 'USD'
      : currencyParam === 'GBP'
      ? 'GBP'
      : 'INR'

  const query = rawQuery || 'snacks'

  try {
    const [offProducts, internalProducts] = await Promise.all([
      searchPublicOpenFoodFacts(query, currency, request.signal).catch(() => []),
      searchInternalReviewedCatalog(query, currency, request.signal).catch(() => []),
    ])

    const seenIds = new Set<string>()
    const combined = [...internalProducts, ...offProducts].filter((item) => {
      if (seenIds.has(item.id)) return false
      seenIds.add(item.id)
      return true
    })

    return NextResponse.json(
      { ok: true, query, products: combined.slice(0, 8) },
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
