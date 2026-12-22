import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'AUTH_REQUIRED' }, { status: 401 })
    }

    const { data, error } = await supabase
      .from('scans')
      .select('id, barcode, product_name, health_score, safety_level, result_json, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      return NextResponse.json({ error: 'DATABASE_ERROR', message: error.message }, { status: 500 })
    }

    return NextResponse.json({ success: true, scans: data || [] })
  } catch (err: unknown) {
    return NextResponse.json(
      { error: 'SERVER_ERROR', message: err instanceof Error ? err.message : 'Unable to load scan history' },
      { status: 500 }
    )
  }
}
