import { NextResponse } from 'next/server'
import { getRequestSupabaseClient, createAdminClient } from '@/lib/supabase-server'

export async function DELETE(request: Request) {
  try {
    const { user, authError } = await getRequestSupabaseClient(request)

    if (authError || !user) {
      return NextResponse.json(
        { error: 'AUTH_REQUIRED', message: 'Please sign in before deleting your account.' },
        { status: 401 }
      )
    }

    const body = await request.json().catch(() => ({}))
    if (body?.confirm !== 'DELETE_MY_ACCOUNT') {
      return NextResponse.json(
        {
          error: 'CONFIRMATION_REQUIRED',
          message: 'Explicit confirmation phrase "DELETE_MY_ACCOUNT" is required.',
        },
        { status: 400 }
      )
    }

    const admin = createAdminClient()

    // Clean dependent user-scoped rows safely before auth deletion
    const userTables = [
      'nutrition_logs',
      'shopping_lists',
      'guardian_conversations',
      'family_members',
      'saved_products',
      'favorites',
      'meal_compositions',
      'blacklist',
      'scans',
      'profiles',
    ]

    for (const table of userTables) {
      try {
        await admin.from(table).delete().eq('user_id', user.id)
      } catch {}
    }

    try {
      await admin.from('profiles').delete().eq('id', user.id)
    } catch {}

    const { error: deleteErr } = await admin.auth.admin.deleteUser(user.id)
    if (deleteErr) {
      return NextResponse.json(
        { error: 'DELETE_FAILED', message: deleteErr.message },
        { status: 500 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Account and associated user records have been permanently deleted.',
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to delete account'
    return NextResponse.json({ error: 'SERVER_ERROR', message }, { status: 500 })
  }
}
