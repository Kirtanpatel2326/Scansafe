import { getRequestSupabaseClient, createAdminClient } from './supabase-server'
import type { User } from '@supabase/supabase-js'

export const ADMIN_EMAIL_ALLOWLIST = new Set([
  'kirtanpatel2326@gmail.com',
  'kirtanpatel2305@gmail.com',
])

export async function isAuthorizedAdminUser(user: User | null): Promise<boolean> {
  if (!user) return false
  const email = (user.email || '').trim().toLowerCase()
  if (email && ADMIN_EMAIL_ALLOWLIST.has(email)) {
    return true
  }

  try {
    const adminClient = createAdminClient()
    const { data: profile } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle()

    return profile?.role === 'admin'
  } catch {
    return false
  }
}

export async function requireAdminUser(request?: Request): Promise<{
  authorized: boolean
  status: 200 | 401 | 403
  user: User | null
  error?: string
}> {
  const { user, authError } = await getRequestSupabaseClient(request)
  if (authError || !user) {
    return {
      authorized: false,
      status: 401,
      user: null,
      error: 'Authentication required.',
    }
  }

  const isAdmin = await isAuthorizedAdminUser(user)
  if (!isAdmin) {
    return {
      authorized: false,
      status: 403,
      user,
      error: 'Administrator privileges required.',
    }
  }

  return {
    authorized: true,
    status: 200,
    user,
  }
}
