import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { z } from 'zod'

const NutritionLogSchema = z.object({
  scan_id: z.string().uuid().nullable().optional(),
  product_name: z.string().trim().min(1).max(255),
  brand: z.string().trim().max(255).nullable().optional(),
  servings: z.number().positive().max(20).optional().default(1),
  calories: z.number().nonnegative().nullable().optional(),
  sugar_g: z.number().nonnegative().nullable().optional(),
  protein_g: z.number().nonnegative().nullable().optional(),
  sodium_mg: z.number().nonnegative().nullable().optional(),
  fiber_g: z.number().nonnegative().nullable().optional(),
  saturated_fat_g: z.number().nonnegative().nullable().optional(),
})

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)

    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('nutrition_logs')
      .select('*')
      .eq('user_id', user.id)
      .order('logged_at', { ascending: false })
      .limit(120)

    if (error) {
      return NextResponse.json({ success: true, logs: [], tableMissing: true })
    }

    return NextResponse.json({ success: true, logs: data || [] })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Failed to load nutrition logs' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)

    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const raw = await request.json().catch(() => null)
    const parsed = NutritionLogSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() }, { status: 400 })
    }

    const payload = {
      user_id: user.id,
      ...parsed.data,
    }

    const { data, error } = await supabase.from('nutrition_logs').insert(payload).select().single()
    if (error) {
      return NextResponse.json(
        { error: 'DATABASE_ERROR', message: error.message, migrationRequired: 'schema_v4_scansafe2.sql' },
        { status: 503 }
      )
    }

    return NextResponse.json({ success: true, log: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to save log' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })

    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    if (!id) return NextResponse.json({ error: 'MISSING_ID' }, { status: 400 })

    const { error } = await supabase.from('nutrition_logs').delete().eq('id', id).eq('user_id', user.id)
    if (error) return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })

    return NextResponse.json({ success: true })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to delete log' },
      { status: 500 }
    )
  }
}
