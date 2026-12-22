import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { cookies } from 'next/headers'

// Create a standard client that reads/writes cookies (for routes and Server Components)
export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: {
        maxAge: 31536000, // 1 year in seconds
        secure: true,
        sameSite: 'lax',
        path: '/'
      },
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, {
                ...options,
                maxAge: options?.maxAge === 0 ? 0 : 31536000,
                sameSite: 'lax',
                path: '/',
                secure: process.env.NODE_ENV === 'production'
              })
            )
          } catch {
            // Can be ignored if called from a Server Component
          }
        },
      },
    }
  )
}

/**
 * Shared Authentication Helper for both Web Browser Cookie sessions and
 * Native Mobile (Android / iOS) Authorization Bearer JWT requests.
 * Preserves row-level security (`auth.uid()`) without bypassing user isolation.
 */
export async function getRequestSupabaseClient(request?: Request): Promise<{
  supabase: SupabaseClient<any, 'public', any>
  user: User | null
  authError: string | null
  viaBearer: boolean
}> {
  const authHeader = request?.headers.get('authorization') || ''
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token) {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL!
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
      const bearerClient = createSupabaseClient(url, anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      })
      const { data, error } = await bearerClient.auth.getUser(token)
      if (!error && data?.user) {
        return { supabase: bearerClient, user: data.user, authError: null, viaBearer: true }
      }
      return {
        supabase: bearerClient,
        user: null,
        authError: error?.message || 'Invalid or expired mobile Bearer session',
        viaBearer: true,
      }
    }
  }

  try {
    const cookieClient = await createClient()
    const { data, error } = await cookieClient.auth.getUser()
    return {
      supabase: cookieClient,
      user: data?.user ?? null,
      authError: error?.message || null,
      viaBearer: false,
    }
  } catch {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'
    return {
      supabase: createSupabaseClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      }),
      user: null,
      authError: 'Authentication context unavailable',
      viaBearer: false,
    }
  }
}

// Create an admin client with service_role permissions (bypass RLS only for explicit system/billing logic)
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}
