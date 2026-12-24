import { NextResponse } from 'next/server'
import { executePublicGuardianSearch } from '@/lib/guardian-agent/public-search-service'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'
import type { Constraint, Currency } from '@/lib/guardian-agent/orchestrator/types'

export const runtime = 'nodejs'
export const maxDuration = 25

const ALLOWED_CONSTRAINTS = new Set<string>([
  'egg', 'milk', 'peanut', 'tree_nut', 'gluten', 'wheat', 'soy', 'sesame',
  'halal', 'jain', 'swaminarayan', 'crustacean', 'fish', 'mustard', 'celery',
  'lupin', 'mollusc', 'sulphite',
])

/**
 * ScanSafe Guardian AI 2.3.8 — Deadline-Safe Public Discovery Route
 *
 * Enforces an internal 16,000ms deadline below Vercel's 25s maxDuration,
 * structured provider/partial/timeout status reporting, batch Open Prices,
 * precompiled multilingual screening, and cursor-based pagination.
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
  const allowAdjacent = searchParams.get('allowAdjacent') === '1'
  const targetCount = Math.max(1, Math.min(10, Number(searchParams.get('targetCount')) || 5))
  const cursorRaw = Number(searchParams.get('cursor') || 0)
  const cursor = Number.isFinite(cursorRaw) && cursorRaw >= 0 ? Math.min(4, Math.floor(cursorRaw)) : 0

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
  const currency: Currency =
    currencyParam === 'AED'
      ? 'AED'
      : currencyParam === 'USD'
      ? 'USD'
      : currencyParam === 'GBP'
      ? 'GBP'
      : 'INR'

  try {
    const payload = await executePublicGuardianSearch({
      sessionId,
      query: rawQuery || 'chocolate biscuit',
      rawBrand,
      rawBarcode,
      constraints: constraintsParam,
      currency,
      maxBudget,
      enableReplan,
      forceRescue,
      allowAdjacent,
      targetCount,
      cursor,
      signal: request.signal,
    })

    const ts0 = Date.now()
    const bodyStr = JSON.stringify(payload)
    payload.timingsMs.serializationMs = Date.now() - ts0
    payload.timingsMs.totalMs = payload.timingsMs.totalMs + payload.timingsMs.serializationMs

    return new NextResponse(bodyStr, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        executionStatus: 'PROVIDER_UNAVAILABLE',
        query: rawQuery || 'chocolate biscuit',
        products: [],
        replanLog: [],
        events: [],
        rescueActivated: false,
        rescuePassesExecuted: [],
        sourcesConsulted: [],
        error: err instanceof Error ? err.message : 'Catalog retrieval failed',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    )
  }
}
