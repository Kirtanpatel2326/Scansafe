import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { checkGuardianRateLimitShared, extractClientIdentifier } from '@/lib/guardian-security'
import { z } from 'zod'
import crypto from 'crypto'

const ALLOWED_JOURNEY_EVENTS = [
  'demo_opened',
  'scan_started',
  'scan_completed',
  'scan_failed',
  'result_reviewed',
  'correction_submitted',
  'comparison_completed',
  'product_saved'
] as const

const TrackPayloadSchema = z.object({
  path: z.string().trim().min(1).max(160).regex(/^\/(?!\/|\\)/, 'Path must be relative').optional(),
  event_name: z.enum(ALLOWED_JOURNEY_EVENTS).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export async function POST(request: NextRequest) {
  try {
    // Reject unauthenticated anonymous callers to prevent persistent analytics poisoning
    const { user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json(
        { success: false, error: 'AUTH_REQUIRED', message: 'Authentication required for telemetry ingestion.' },
        { status: 401 }
      )
    }

    const rateLimitRes = await checkGuardianRateLimitShared(request, user.id, {
      routeLabel: 'telemetry-ingest',
      maxRequests: 30,
      windowMs: 60_000,
    })
    if (rateLimitRes) return rateLimitRes

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 })
    }

    const parsed = TrackPayloadSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: 'Invalid telemetry payload' }, { status: 400 })
    }

    const { path, event_name, metadata } = parsed.data

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    // If Supabase credentials are missing or in simulated test, return ok
    if (!supabaseUrl || !supabaseKey) {
      return NextResponse.json({ success: true, simulated: true })
    }

    const supabase = createClient(supabaseUrl, supabaseKey)

    const ip = extractClientIdentifier(request)
    const userAgent = (request.headers.get('user-agent') || 'unknown').slice(0, 256)

    // Hash user ID & IP for privacy compliance (no raw PII stored)
    const userHash = crypto.createHash('sha256').update(`${user.id}:${ip}:${supabaseKey}`).digest('hex')

    // 1. Page view tracking
    if (path && !event_name) {
      await supabase.from('page_views').insert({
        path,
        ip_hash: userHash,
        user_agent: userAgent
      })
      return NextResponse.json({ success: true, type: 'page_view' })
    }

    // 2. Journey milestone event tracking
    if (event_name) {
      const sanitizedMeta: Record<string, any> = {}
      if (metadata && typeof metadata === 'object') {
        const allowedKeys = ['status', 'duration_ms', 'basis', 'source', 'is_sample', 'barcode_format', 'item_count', 'variant']
        for (const [key, val] of Object.entries(metadata)) {
          if (allowedKeys.includes(key) && typeof val !== 'object') {
            sanitizedMeta[key] = typeof val === 'string' ? val.slice(0, 80) : val
          }
        }
      }

      await supabase.from('analytics_events').insert({
        event_name,
        user_hash: userHash,
        metadata: sanitizedMeta
      })

      return NextResponse.json({ success: true, type: 'journey_event', event: event_name })
    }

    return NextResponse.json({ success: true })
  } catch (err) {
    console.error('Error tracking analytics event:', err)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
