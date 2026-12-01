import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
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

// Create an admin client with service_role permissions (bypass RLS for server-side logic like webhooks)
export function createAdminClient() {
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}
