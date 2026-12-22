'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { supabase, ensurePersistentSession, signInWithGoogle, signInWithGoogleIdToken } from '@/lib/supabase'
import {
  Mail,
  Lock,
  User,
  ArrowRight,
  RefreshCw,
  AlertCircle,
  CheckCircle,
  ShieldCheck,
  Sparkles,
  ScanLine,
  FlaskConical,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowLeft
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'

const LIVE_SYNERGY_FEED = [
  { label: 'E211 + Ascorbic Acid', risk: 'Benzene Precursor Caught', color: 'text-rose-400', bg: 'bg-rose-500/10 border-rose-500/30', score: 18 },
  { label: 'Zero Sugar + Maltodextrin', risk: 'Greenwashing Flagged (GI 110+)', color: 'text-amber-400', bg: 'bg-amber-500/10 border-amber-500/30', score: 34 },
  { label: 'Rolled Oats · Whole Grain', risk: 'Verified Clean Label', color: 'text-emerald-400', bg: 'bg-emerald-500/10 border-emerald-500/30', score: 94 },
]

const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ||
  '486724454423-099edh0v194dei297m7gq75klam03iqm.apps.googleusercontent.com'

export default function AuthPage() {
  const router = useRouter()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)
  const [activeFeedIdx, setActiveFeedIdx] = useState(0)
  const [gisReady, setGisReady] = useState(false)
  const googleBtnRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const interval = setInterval(() => {
      setActiveFeedIdx((prev) => (prev + 1) % LIVE_SYNERGY_FEED.length)
    }, 3200)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const searchParams = new URLSearchParams(window.location.search)
      let error = searchParams.get('error_description') || searchParams.get('error')

      if (!error && window.location.hash) {
        const hashParams = new URLSearchParams(window.location.hash.substring(1))
        error = hashParams.get('error_description') || hashParams.get('error')
      }

      if (error) {
        setErrorMsg(decodeURIComponent(error.replace(/\+/g, ' ')))
      }
    }

    ensurePersistentSession().then((session) => {
      if (session?.user) {
        router.replace('/')
      }
    })
  }, [router])

  // Load Google Identity Services directly on scansafe.co.in (shows ScanSafe instead of *.supabase.co)
  useEffect(() => {
    if (typeof window === 'undefined') return

    const initGis = () => {
      const g = (window as any).google
      if (!g?.accounts?.id) return

      g.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        ux_mode: 'popup',
        auto_select: false,
        callback: async (response: { credential?: string }) => {
          if (!response?.credential) return
          setLoading(true)
          setErrorMsg(null)
          try {
            await signInWithGoogleIdToken(response.credential)
            await fetch('/api/profile/ensure', { method: 'POST' }).catch(() => {})
            setSuccessMsg('Signed in with Google! Redirecting...')
            router.replace('/')
          } catch (err: any) {
            console.error('Google authentication error:', err?.message || 'Sign-in failed')
            setErrorMsg(err?.message || 'Google Sign-In failed. Please try again.')
          } finally {
            setLoading(false)
          }
        },
      })
      setGisReady(true)
    }

    if ((window as any).google?.accounts?.id) {
      initGis()
      return
    }

    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.defer = true
    script.onload = initGis
    document.body.appendChild(script)

    return () => {
      script.onload = null
    }
  }, [router])

  useEffect(() => {
    if (!gisReady || !googleBtnRef.current) return
    const g = (window as any).google
    if (!g?.accounts?.id) return
    googleBtnRef.current.innerHTML = ''
    const width = Math.min(Math.max(googleBtnRef.current.clientWidth || 360, 260), 400)
    g.accounts.id.renderButton(googleBtnRef.current, {
      type: 'standard',
      theme: 'filled_black',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      width,
    })
  }, [gisReady])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)
    setSuccessMsg(null)

    if (!email || !password) {
      setErrorMsg('Please fill in all required fields.')
      setLoading(false)
      return
    }

    try {
      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: fullName || email.split('@')[0],
            },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        })

        if (error) throw error

        if (data.user) {
          if (!data.session) {
            setSuccessMsg('Account created successfully! Please check your email to verify your account.')
            return
          }

          await fetch('/api/profile/ensure', { method: 'POST' })
          setSuccessMsg('Account created! Signing you in...')
          setTimeout(() => {
            router.push('/')
          }, 1200)
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })

        if (error) throw error

        if (data.user) {
          await fetch('/api/profile/ensure', { method: 'POST' })
          router.push('/')
        }
      }
    } catch (err: any) {
      console.error('Authentication error:', err)
      setErrorMsg(err.message || 'Authentication failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  const currentFeed = LIVE_SYNERGY_FEED[activeFeedIdx]

  return (
    <div className="relative min-h-screen bg-[#050608] text-white flex items-center justify-center p-4 sm:p-8 selection:bg-emerald-500 selection:text-black overflow-hidden">
      {/* Tech Grid Backdrop */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(16,185,129,0.35) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Animated Ambient Gradient Orbs */}
      <motion.div
        animate={{
          x: [0, 40, -20, 0],
          y: [0, -30, 25, 0],
          scale: [1, 1.18, 0.95, 1],
          opacity: [0.22, 0.38, 0.2, 0.22],
        }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-24 -left-24 h-[420px] w-[420px] rounded-full bg-emerald-500/25 blur-[130px]"
      />
      <motion.div
        animate={{
          x: [0, -45, 25, 0],
          y: [0, 35, -20, 0],
          scale: [1, 1.25, 0.92, 1],
          opacity: [0.18, 0.3, 0.16, 0.18],
        }}
        transition={{ duration: 15, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
        className="pointer-events-none fixed -bottom-24 -right-24 h-[440px] w-[440px] rounded-full bg-cyan-500/20 blur-[140px]"
      />

      {/* Back to Home Floating Link */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="fixed top-5 left-5 sm:top-7 sm:left-8 z-30"
      >
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full border border-zinc-800/90 bg-zinc-900/70 backdrop-blur-md px-4 py-2 text-xs font-bold text-zinc-300 hover:text-white hover:border-emerald-500/50 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-emerald-400" />
          Back to ScanSafe
        </Link>
      </motion.div>

      {/* Main Split Container */}
      <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* ================= LEFT: LIVE MOTION GRAPHICS SHOWCASE ================= */}
        <motion.div
          initial={{ opacity: 0, x: -30 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
          className="hidden lg:flex lg:col-span-6 flex-col justify-center pr-4"
        >
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-[11px] font-bold tracking-wide text-emerald-300 mb-6">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
            </span>
            CLINICAL EVIDENCE ENGINE &bull; LIVE
          </div>

          <h2 className="text-4xl xl:text-5xl font-black tracking-tight leading-[1.08] text-white">
            Decode Every Label in{' '}
            <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-400 bg-clip-text text-transparent">
              Seconds.
            </span>
          </h2>
          <p className="mt-4 text-sm text-zinc-400 leading-relaxed max-w-md">
            Detect hidden chemical synergies, front-of-pack greenwashing, and clinical allergen triggers directly from any packaged food photo.
          </p>

          {/* Animated AR Scanner Telemetry Card */}
          <div className="mt-8 relative rounded-2xl border border-zinc-800/90 bg-zinc-950/80 backdrop-blur-xl p-5 overflow-hidden shadow-2xl shadow-emerald-500/5">
            {/* Animated Vertical Laser Scan Beam */}
            <motion.div
              animate={{ top: ['0%', '96%', '0%'] }}
              transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
              className="pointer-events-none absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_14px_rgba(52,211,153,0.9)] z-20"
            />

            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-xs font-bold text-zinc-300 uppercase tracking-wider">
                <ScanLine className="w-4 h-4 text-emerald-400" />
                Live Chemical Synergy Graph
              </div>
              <span className="text-[10px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded">
                0% FALSE POSITIVES
              </span>
            </div>

            {/* Rotating Live Detection Card */}
            <div className="min-h-[92px] flex items-center">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeFeedIdx}
                  initial={{ opacity: 0, y: 12, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.98 }}
                  transition={{ duration: 0.35 }}
                  className={`w-full rounded-xl border p-4 flex items-center justify-between gap-4 ${currentFeed.bg}`}
                >
                  <div>
                    <div className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                      Detected Formulation
                    </div>
                    <div className="text-sm font-black text-white mt-0.5">{currentFeed.label}</div>
                    <div className={`text-xs font-bold mt-1 flex items-center gap-1.5 ${currentFeed.color}`}>
                      <FlaskConical className="w-3.5 h-3.5" />
                      {currentFeed.risk}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-bold uppercase text-zinc-500">Safety Index</div>
                    <div className={`text-2xl font-black font-mono ${currentFeed.color}`}>
                      {currentFeed.score}
                      <span className="text-xs text-zinc-500">/100</span>
                    </div>
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Animated Signal Bars */}
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {[
                { title: 'Benzene Synthesis', val: '88%' },
                { title: 'Greenwashing Audit', val: '96%' },
                { title: 'Clinical Profiles', val: '100%' },
              ].map((stat, idx) => (
                <div key={stat.title} className="rounded-lg bg-zinc-900/70 border border-zinc-800/80 p-2.5">
                  <div className="text-[10px] text-zinc-400 font-semibold truncate">{stat.title}</div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
                    <motion.div
                      initial={{ width: '10%' }}
                      animate={{ width: stat.val }}
                      transition={{ duration: 1.2, delay: 0.2 * idx, ease: 'easeOut' }}
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-cyan-400"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bottom Highlights */}
          <div className="mt-6 flex items-center gap-5 text-xs font-semibold text-zinc-400">
            <span className="flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Published on Zenodo
            </span>
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400" /> 1-Time Auto Login
            </span>
          </div>
        </motion.div>

        {/* ================= RIGHT: INTERACTIVE GLASS AUTH CARD ================= */}
        <motion.div
          initial={{ opacity: 0, y: 26, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="lg:col-span-6 w-full max-w-md mx-auto"
        >
          <div className="relative rounded-3xl p-[1px] bg-gradient-to-b from-emerald-500/40 via-zinc-800/60 to-zinc-900/80 shadow-[0_20px_70px_-15px_rgba(16,185,129,0.2)]">
            <div className="rounded-[23px] bg-[#0B0D10]/95 backdrop-blur-2xl p-7 sm:p-8">
              {/* Brand Header */}
              <div className="text-center mb-6">
                <motion.div
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.15 }}
                  className="inline-flex items-center justify-center gap-2 mb-2"
                >
                  <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shadow-inner shadow-emerald-500/20">
                    <Sparkles className="w-4.5 h-4.5 text-emerald-400" />
                  </div>
                  <h1 className="text-3xl font-black tracking-tight text-white">
                    SCAN<span className="bg-gradient-to-r from-emerald-400 to-teal-300 bg-clip-text text-transparent">SAFE</span>
                  </h1>
                </motion.div>
                <p className="text-zinc-400 text-xs font-medium">
                  Your AI Food Toxicology &amp; Clean Swap Guardian
                </p>
              </div>

              {/* Animated Mode Toggle Pill */}
              <div className="relative grid grid-cols-2 rounded-xl bg-zinc-900/90 border border-zinc-800/80 p-1 mb-6">
                {(['signin', 'signup'] as const).map((tab) => {
                  const isActive = mode === tab
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        setMode(tab)
                        setErrorMsg(null)
                        setSuccessMsg(null)
                      }}
                      className={`relative z-10 py-2 text-xs font-bold transition-colors cursor-pointer rounded-lg ${
                        isActive ? 'text-black' : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {isActive && (
                        <motion.div
                          layoutId="authModePill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-emerald-400 to-emerald-500 shadow-md -z-10"
                        />
                      )}
                      {tab === 'signin' ? 'Sign In' : 'Create Account'}
                    </button>
                  )
                })}
              </div>

              {/* Notifications */}
              <AnimatePresence>
                {errorMsg && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -6, height: 0 }}
                    className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 flex gap-2.5 items-start overflow-hidden"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span className="text-rose-300 text-xs font-semibold leading-relaxed">{errorMsg}</span>
                  </motion.div>
                )}

                {successMsg && (
                  <motion.div
                    initial={{ opacity: 0, y: -6, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -6, height: 0 }}
                    className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 flex gap-2.5 items-start overflow-hidden"
                  >
                    <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span className="text-emerald-300 text-xs font-semibold leading-relaxed">{successMsg}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Credentials Form */}
              <form onSubmit={handleSubmit} className="space-y-4">
                <AnimatePresence initial={false}>
                  {mode === 'signup' && (
                    <motion.div
                      key="fullname-field"
                      initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                      animate={{ opacity: 1, height: 'auto', marginBottom: 16 }}
                      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                      transition={{ duration: 0.22 }}
                      className="flex flex-col gap-1.5 overflow-hidden"
                    >
                      <label className="text-[10px] uppercase font-bold tracking-widest text-zinc-400 pl-1">
                        Full Name
                      </label>
                      <div className="relative group">
                        <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-zinc-500 group-focus-within:text-emerald-400 transition-colors">
                          <User className="w-4 h-4" />
                        </span>
                        <input
                          type="text"
                          placeholder="Kirtan Patel"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full bg-zinc-950/80 border border-zinc-800 hover:border-zinc-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-xl py-3 pl-11 pr-4 text-sm font-medium text-white placeholder:text-zinc-600 outline-none transition"
                        />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase font-bold tracking-widest text-zinc-400 pl-1">
                    Email Address
                  </label>
                  <div className="relative group">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-zinc-500 group-focus-within:text-emerald-400 transition-colors">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-zinc-950/80 border border-zinc-800 hover:border-zinc-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-xl py-3 pl-11 pr-4 text-sm font-medium text-white placeholder:text-zinc-600 outline-none transition"
                      required
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] uppercase font-bold tracking-widest text-zinc-400 pl-1">
                    Password
                  </label>
                  <div className="relative group">
                    <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center text-zinc-500 group-focus-within:text-emerald-400 transition-colors">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      placeholder="••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-zinc-950/80 border border-zinc-800 hover:border-zinc-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 rounded-xl py-3 pl-11 pr-11 text-sm font-medium text-white placeholder:text-zinc-600 outline-none transition"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-zinc-500 hover:text-zinc-300 cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <motion.button
                  whileHover={{ scale: 1.015 }}
                  whileTap={{ scale: 0.985 }}
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 text-black py-3.5 font-extrabold text-sm transition shadow-lg shadow-emerald-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed mt-2"
                >
                  {loading ? (
                    <RefreshCw className="w-4 h-4 animate-spin" />
                  ) : (
                    <>
                      {mode === 'signup' ? 'Create Free Account' : 'Sign In Instantly'}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </motion.button>
              </form>

              {/* Divider */}
              <div className="relative my-6 text-center">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-zinc-800/90" />
                </div>
                <span className="relative bg-[#0B0D10] px-3 py-1 text-[10px] font-bold text-zinc-500 uppercase tracking-widest">
                  Or Continue With
                </span>
              </div>

              {/* Direct Google Sign-In on scansafe.co.in (no *.supabase.co screen) */}
              <div className="space-y-2.5">
                {gisReady ? (
                  <div
                    ref={googleBtnRef}
                    className="w-full flex justify-center min-h-[44px] rounded-xl overflow-hidden"
                  />
                ) : (
                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={signInWithGoogle}
                    className="w-full border border-zinc-700/80 bg-zinc-900/70 hover:bg-zinc-800/90 hover:border-emerald-500/50 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-3 transition-all cursor-pointer shadow-sm hover:shadow-[0_0_24px_rgba(16,185,129,0.16)]"
                  >
                    <div className="bg-white p-1 rounded-full flex items-center justify-center">
                      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4">
                        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
                        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
                        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
                        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
                        <path fill="none" d="M0 0h48v48H0z"/>
                      </svg>
                    </div>
                    Continue with Google
                  </motion.button>
                )}
              </div>

              {/* Persistent Auto-Login Assurance Footer */}
              <div className="mt-6 pt-4 border-t border-zinc-800/70 flex items-center justify-center gap-2 text-[11px] font-semibold text-zinc-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Sign in once — stays logged in automatically</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
