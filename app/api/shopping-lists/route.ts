import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import type { Constraint } from '@/lib/guardian-agent/orchestrator/types'
import { z } from 'zod'

const ShoppingItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(200),
  brand: z.string().max(120).optional(),
  ingredients: z.string().max(10000).optional(),
  allergenStatement: z.string().max(3000).optional(),
  labelComplete: z.boolean().optional(),
  estimatedPrice: z.number().nonnegative().nullable().optional(),
  purchased: z.boolean().default(false),
  familySafe: z.boolean().optional(),
  note: z.string().max(300).optional(),
})

const ShoppingListPayloadSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1).max(120).default('Household Grocery List'),
  budget: z.number().nonnegative().nullable().optional(),
  currency: z.enum(['INR', 'AED', 'USD', 'GBP']).default('INR'),
  constraints: z.array(z.string()).max(20).optional(),
  items: z.array(ShoppingItemSchema).max(200),
})

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })

    const { data, error } = await supabase
      .from('shopping_lists')
      .select('*')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })

    if (error) return NextResponse.json({ success: true, lists: [], tableMissing: true })
    return NextResponse.json({ success: true, lists: data || [] })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Failed to load shopping lists' },
      { status: 500 }
    )
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })

    const raw = await request.json().catch(() => null)
    const parsed = ShoppingListPayloadSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: 'INVALID_PAYLOAD', details: parsed.error.flatten() }, { status: 400 })
    }

    // Server-side fail-closed safety gate when item label evidence & active constraints are provided
    const activeConstraints = (parsed.data.constraints || []) as Constraint[]
    for (const item of parsed.data.items) {
      if (typeof item.ingredients === 'string' || typeof item.allergenStatement === 'string') {
        const ev = evaluateDeterministicSafety(
          {
            id: item.id,
            name: item.name,
            brand: item.brand,
            ingredients: item.ingredients || '',
            allergenStatement: item.allergenStatement || '',
            labelComplete: Boolean(item.labelComplete),
            evidenceSource: 'Authenticated Shopping List Save',
            sourceType: 'USER_UPLOADED_LABEL',
            verificationStatus: 'MANUALLY_PROVIDED',
            evidenceLimitations: [],
            price: typeof item.estimatedPrice === 'number' ? item.estimatedPrice : undefined,
            currency: parsed.data.currency,
          },
          activeConstraints,
          parsed.data.budget ?? undefined,
          parsed.data.currency,
          'lte'
        )
        if (ev.status !== 'candidate') {
          return NextResponse.json(
            { error: 'SAFETY_GATE_BLOCKED', itemId: item.id, reasons: ev.reasons },
            { status: 422 }
          )
        }
      }
    }

    const { constraints: _omitConstraints, ...listCore } = parsed.data
    void _omitConstraints
    const payload = {
      ...listCore,
      user_id: user.id,
      updated_at: new Date().toISOString(),
    }

    const { data, error } = parsed.data.id
      ? await supabase.from('shopping_lists').upsert(payload, { onConflict: 'id' }).select().single()
      : await supabase.from('shopping_lists').insert(payload).select().single()

    if (error) {
      return NextResponse.json(
        { error: 'DATABASE_ERROR', message: error.message, migrationRequired: 'schema_v4_scansafe2.sql' },
        { status: 503 }
      )
    }

    return NextResponse.json({ success: true, list: data })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to save shopping list' },
      { status: 500 }
    )
  }
}
