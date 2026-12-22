import { NextResponse } from 'next/server'
import { getRequestSupabaseClient } from '@/lib/supabase-server'

export async function GET(request: Request) {
  try {
    const { supabase, user, authError } = await getRequestSupabaseClient(request)

    if (authError || !user) {
      return NextResponse.json(
        { error: 'AUTH_REQUIRED', message: 'Please sign in to export your data.' },
        { status: 401 }
      )
    }

    const safeQuery = async (table: string) => {
      try {
        const { data, error } = await supabase.from(table).select('*').eq('user_id', user.id)
        return error ? [] : data || []
      } catch {
        return []
      }
    }

    const [profileRes, scans, savedProducts, familyMembers, conversations, nutritionLogs, shoppingLists] =
      await Promise.all([
        supabase.from('profiles').select('id, plan, plan_type, scan_credits, dietary_profile, created_at').eq('id', user.id).maybeSingle(),
        safeQuery('scans'),
        safeQuery('saved_products'),
        safeQuery('family_members'),
        safeQuery('guardian_conversations'),
        safeQuery('nutrition_logs'),
        safeQuery('shopping_lists'),
      ])

    const exportBundle = {
      exportedAt: new Date().toISOString(),
      service: 'ScanSafe 2.1 — Guardian Intelligence',
      account: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at,
        profile: profileRes.data || null,
      },
      familyMembers,
      savedProducts,
      scans,
      guardianConversations: conversations,
      nutritionLogs,
      shoppingLists,
    }

    return new NextResponse(JSON.stringify(exportBundle, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="scansafe-data-export-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store',
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Export failed'
    return NextResponse.json({ error: 'EXPORT_FAILED', message }, { status: 500 })
  }
}
