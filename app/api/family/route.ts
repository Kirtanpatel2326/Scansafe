import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { z } from 'zod'

const FamilyMemberSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  relationship: z.string().trim().max(80).optional(),
  allergies: z.array(z.string().trim().max(80)).default([]),
  dietary_preferences: z.array(z.string().trim().max(80)).default([]),
  custom_avoid: z.array(z.string().trim().max(80)).default([]),
  strict_rules: z.record(z.string(), z.any()).optional().default({}),
})

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('family_members')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })

    if (error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, members: data || [] })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to load family profiles' },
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
    const parsed = FamilyMemberSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() }, { status: 400 })
    }

    const baseRow: Record<string, unknown> = {
      user_id: user.id,
      name: parsed.data.name,
      relationship: parsed.data.relationship || null,
      allergies: parsed.data.allergies,
      dietary_preferences: parsed.data.dietary_preferences,
      custom_avoid: parsed.data.custom_avoid,
      strict_rules: parsed.data.strict_rules,
      updated_at: new Date().toISOString(),
    }

    let queryRes =
      parsed.data.id && !parsed.data.id.startsWith('fam_')
        ? await supabase
            .from('family_members')
            .upsert({ id: parsed.data.id, ...baseRow }, { onConflict: 'id' })
            .select()
            .single()
        : await supabase.from('family_members').insert(baseRow).select().single()

    if (queryRes.error && /column/i.test(queryRes.error.message || '')) {
      // Fallback if schema_v4_scansafe2.sql extended columns haven't been run yet
      const compatRow = {
        user_id: user.id,
        name: parsed.data.name,
        allergies: parsed.data.allergies,
      }
      queryRes = await supabase.from('family_members').insert(compatRow).select().single()
    }

    if (queryRes.error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: queryRes.error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, member: queryRes.data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to save family profile' },
      { status: 500 }
    )
  }
}

export async function DELETE(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')?.trim()
    if (!id) {
      return NextResponse.json({ error: 'MISSING_ID' }, { status: 400 })
    }

    const { error, count } = await supabase
      .from('family_members')
      .delete({ count: 'exact' })
      .eq('user_id', user.id)
      .eq('id', id)

    if (error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, removedCount: count ?? 0 })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to delete family profile' },
      { status: 500 }
    )
  }
}
