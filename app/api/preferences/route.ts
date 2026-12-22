import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { z } from 'zod'

const PreferencesUpdateSchema = z.object({
  full_name: z.string().trim().max(120).optional(),
  allergies: z.array(z.string().trim().max(80)).optional(),
  conditions: z.array(z.string().trim().max(80)).optional(),
  preferred_language: z.enum(['en', 'hi', 'gu']).optional(),
  monitoring_enabled: z.boolean().optional(),
})

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('profiles')
      .select('id, email, full_name, plan, plan_type, scan_credits, dietary_profile')
      .eq('id', user.id)
      .maybeSingle()

    if (error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, profile: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to load preferences' },
      { status: 500 }
    )
  }
}

export async function PUT(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const raw = await request.json().catch(() => null)
    const parsed = PreferencesUpdateSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() }, { status: 400 })
    }

    const { data: current } = await supabase
      .from('profiles')
      .select('dietary_profile, full_name')
      .eq('id', user.id)
      .maybeSingle()

    const prevDietary =
      current?.dietary_profile && typeof current.dietary_profile === 'object'
        ? (current.dietary_profile as Record<string, unknown>)
        : {}

    const nextDietary = {
      ...prevDietary,
      ...(parsed.data.allergies !== undefined ? { allergies: parsed.data.allergies } : {}),
      ...(parsed.data.conditions !== undefined ? { conditions: parsed.data.conditions } : {}),
      ...(parsed.data.preferred_language !== undefined ? { preferred_language: parsed.data.preferred_language } : {}),
      ...(parsed.data.monitoring_enabled !== undefined ? { monitoring_enabled: parsed.data.monitoring_enabled } : {}),
    }

    const updatePayload: Record<string, unknown> = {
      dietary_profile: nextDietary,
    }
    if (parsed.data.full_name !== undefined) {
      updatePayload.full_name = parsed.data.full_name
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', user.id)
      .select('id, email, full_name, plan, plan_type, scan_credits, dietary_profile')
      .single()

    if (error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, profile: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to save preferences' },
      { status: 500 }
    )
  }
}
