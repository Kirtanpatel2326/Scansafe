import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'
import { z } from 'zod'

const ConversationSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(200),
  messages: z.array(
    z.object({
      id: z.string(),
      role: z.enum(['user', 'assistant']),
      text: z.string().max(4000),
      createdAt: z.string(),
    })
  ).max(100),
  shortlisted_ids: z.array(z.string()).optional().default([]),
  memory_approved: z.boolean().optional().default(false),
})

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })

    const rl = await checkGuardianRateLimitShared(request, user.id, {
      routeLabel: 'guardian-conversations',
      maxRequests: 30,
    })
    if (rl) return rl

    const { data, error } = await supabase
      .from('guardian_conversations')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(30)

    if (error) return NextResponse.json({ success: true, conversations: [], tableMissing: true })
    return NextResponse.json({ success: true, conversations: data || [] })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Failed to load conversations' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })

    const rl = await checkGuardianRateLimitShared(request, user.id, {
      routeLabel: 'guardian-conversations',
      maxRequests: 30,
    })
    if (rl) return rl

    const raw = await request.json().catch(() => null)
    const parsed = ConversationSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() }, { status: 400 })
    }

    const payload = {
      ...parsed.data,
      user_id: user.id,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = parsed.data.id
      ? await supabase.from('guardian_conversations').upsert(payload, { onConflict: 'id' }).select().single()
      : await supabase.from('guardian_conversations').insert(payload).select().single()

    if (error) {
      return NextResponse.json(
        { error: 'DATABASE_ERROR', message: error.message, migrationRequired: 'schema_v4_scansafe2.sql' },
        { status: 503 }
      )
    }

    return NextResponse.json({ success: true, conversation: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to save conversation' },
      { status: 500 }
    )
  }
}
