import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  })

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  const isHttps = request.nextUrl.protocol === 'https:'

  if (supabaseUrl && supabaseKey) {
    const supabase = createServerClient(
      supabaseUrl,
      supabaseKey,
      {
        cookieOptions: {
          maxAge: 31536000, // 1 year in seconds
          secure: isHttps,
          sameSite: 'lax',
          path: '/'
        },
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, {
                ...options,
                maxAge: options?.maxAge === 0 ? 0 : 31536000,
                sameSite: 'lax',
                path: '/',
                secure: isHttps
              })
            )
          },
        },
      }
    )

    // IMPORTANT: Avoid writing any logic between createServerClient and
    // supabase.auth.getUser(). A simple mistake could make it very hard to debug
    // issues with cross-browser cookies.
    await supabase.auth.getUser().catch(() => {})
  }

  // Auto-detect browser language if not set
  const existingCookie = request.cookies.get('preferred_lang')?.value
  if (!existingCookie) {
    const acceptLanguage = request.headers.get('accept-language') || ''
    const browserLang = acceptLanguage.split(',')[0].split('-')[0].toLowerCase()
    const supportedLangs = ['en', 'hi', 'gu', 'te', 'ta', 'kn', 'mr', 'bn']
    const lang = supportedLangs.includes(browserLang) ? browserLang : 'en'
    
    supabaseResponse.cookies.set('preferred_lang', lang, {
      maxAge: 31536000,
      path: '/'
    })
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
