import { createBrowserClient } from '@supabase/ssr'
import type { Session } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co'
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key'

const PERSIST_KEY = 'scansafe_persistent_session'
const ONE_YEAR_SECONDS = 31536000

export const supabase = createBrowserClient(url, key, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
  cookieOptions: {
    maxAge: ONE_YEAR_SECONDS,
    secure: typeof window !== 'undefined'
      ? window.location.protocol === 'https:'
      : process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/'
  }
})

function saveSessionBackup(session: Session | null) {
  if (typeof window === 'undefined') return
  try {
    if (session?.access_token && session?.refresh_token) {
      window.localStorage.setItem(
        PERSIST_KEY,
        JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          saved_at: Date.now()
        })
      )
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function clearSessionBackup() {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(PERSIST_KEY)
  } catch {
    // Ignore storage errors
  }
}

// Keep persistent backup synced across token refreshes & sign-ins
if (typeof window !== 'undefined') {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      clearSessionBackup()
    } else if (session) {
      saveSessionBackup(session)
    }
  })
}

let inFlightRestore: Promise<Session | null> | null = null

/**
 * Ensures the user stays signed in across tab closes, browser restarts, and Safari 7-day cookie caps.
 * Automatically restores and refreshes the Supabase session from persistent storage unless explicitly signed out.
 */
export async function ensurePersistentSession(): Promise<Session | null> {
  if (inFlightRestore) return inFlightRestore

  inFlightRestore = (async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (session?.user) {
        saveSessionBackup(session)
        return session
      }

      // Attempt cookie-based refresh first
      const { data: refreshed } = await supabase.auth.refreshSession().catch(() => ({ data: { session: null } }))
      if (refreshed?.session?.user) {
        saveSessionBackup(refreshed.session)
        return refreshed.session
      }

      // Restore from localStorage backup if browser expired short-lived cookies
      if (typeof window !== 'undefined') {
        const raw = window.localStorage.getItem(PERSIST_KEY)
        if (raw) {
          const parsed = JSON.parse(raw)
          if (parsed?.access_token && parsed?.refresh_token) {
            const { data: restored, error } = await supabase.auth.setSession({
              access_token: parsed.access_token,
              refresh_token: parsed.refresh_token
            })
            if (!error && restored?.session?.user) {
              saveSessionBackup(restored.session)
              return restored.session
            }
            // Clear backup only when the refresh token is definitively invalid/revoked (not on transient network errors)
            const errMsg = (error?.message || '').toLowerCase()
            if (errMsg.includes('invalid') || errMsg.includes('revoked') || errMsg.includes('not found') || errMsg.includes('expired')) {
              clearSessionBackup()
            }
          }
        }
      }

      return null
    } catch {
      return null
    } finally {
      inFlightRestore = null
    }
  })()

  return inFlightRestore
}

// Sign in directly with Google ID Token (shows scansafe.co.in directly on Google prompt — zero Supabase URL!)
export async function signInWithGoogleIdToken(idToken: string, nonce?: string) {
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    ...(nonce ? { nonce } : {})
  })
  if (error) {
    throw error
  }
  if (data?.session) {
    saveSessionBackup(data.session)
  }
  return data
}

// Fallback OAuth redirect via Supabase
export async function signInWithGoogle() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://scansafe.co.in'
  const redirectTo = `${origin}/auth/callback`

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        access_type: 'offline'
      }
    }
  })

  if (error) {
    console.error('Login error:', error)
  }
}

// Sign in with Apple
export async function signInWithApple() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://scansafe.co.in'
  const redirectTo = `${origin}/auth/callback`

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'apple',
    options: {
      redirectTo
    }
  })

  if (error) {
    console.error('Apple Login error:', error)
  }
}

// Sign out explicitly clears both cookie session and persistent localStorage backup
export async function signOut() {
  clearSessionBackup()
  await supabase.auth.signOut()
  if (typeof window !== 'undefined') {
    window.location.href = '/'
  }
}

// Get current user (restoring persistent session if available)
export async function getUser() {
  const session = await ensurePersistentSession()
  return session?.user ?? null
}
