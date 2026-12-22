import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { sanitizeInternalRedirectPath } from '@/lib/network-security'

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const rawNext = requestUrl.searchParams.get('redirect') || requestUrl.searchParams.get('next')
  const safeRedirect = sanitizeInternalRedirectPath(rawNext, requestUrl.origin)

  const response = NextResponse.redirect(new URL(safeRedirect, requestUrl.origin))
  const isHttps = requestUrl.protocol === 'https:'

  if (code) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookieOptions: {
          maxAge: 31536000, // 1 year persistent session
          secure: isHttps,
          sameSite: 'lax',
          path: '/'
        },
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, {
                ...options,
                maxAge: options?.maxAge === 0 ? 0 : 31536000,
                sameSite: 'lax',
                path: '/',
                secure: isHttps
              })
            )
          }
        }
      }
    )

    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error && data?.user) {
      const user = data.user

      const { data: profile } = await supabase
        .from('profiles')
        .select('id')
        .eq('id', user.id)
        .maybeSingle()

      if (!profile) {
        const email = user.email || ''
        const fullName = user.user_metadata?.full_name || email.split('@')[0] || 'User'

        await supabase.from('profiles').insert({
          id: user.id,
          email: email,
          full_name: fullName,
          plan: 'free',
          scans_today: 0,
          scans_reset_at: new Date().toISOString().split('T')[0]
        })
      }
    }
  }

  return response
}
