'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Barcode,
  Bookmark,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Crown,
  ExternalLink,
  Home,
  Moon,
  RotateCcw,
  ScanLine,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import ScanSafeSplash from '@/components/ScanSafeSplash'
import { ScanSafeShieldMark } from '@/components/ScanSafeWordmark'
import {
  DEMO_PRODUCT_REGISTRY,
  formatNutrientMetric,
  mapApiAnalysisToAppProduct,
  type AppProductRecord,
} from '@/lib/app-preview-data'
import {
  INDIA_PLANS,
  INTERNATIONAL_PLANS,
  resolveCanonicalPackPrice,
  getCurrencyConfigByCode,
} from '@/lib/plans'

type TabKey = 'home' | 'guardian' | 'scan' | 'compare' | 'vault'
type CurrencyKey = 'INR' | 'USD' | 'AED' | 'GBP'

interface FamilyMember {
  id: string
  name: string
  rules: string[]
}

interface GuardianMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  products?: Array<{
    name: string
    status: 'safe' | 'blocked' | 'review'
    price: string
    reason: string
  }>
}

const DEMO_LIST: AppProductRecord[] = Object.values(DEMO_PRODUCT_REGISTRY)

const ALL_FAMILY_RULES = [
  'Peanut',
  'Tree Nut',
  'Milk',
  'Eggless',
  'Gluten',
  'Soy',
  'Jain',
  'Swaminarayan',
]

const QUICK_PROMPTS = [
  'Swaminarayan snacks under ₹200',
  'Compare Dairy Milk vs Amul 75%',
  'Low sugar chocolate swaps',
]

function PurityGauge({
  score,
  size = 112,
  stroke = 9,
  dark = true,
  label,
}: {
  score: number | null
  size?: number
  stroke?: number
  dark?: boolean
  label?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const safeVal = score === null ? 0 : Math.max(0, Math.min(100, score))
  const offset = c - (safeVal / 100) * c
  const accent =
    score === null ? '#71717A' : score >= 75 ? '#22C55E' : score >= 45 ? '#F59E0B' : '#EF4444'

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={dark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)'}
          strokeWidth={stroke}
          fill="none"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={accent}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: offset }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          fill="none"
          style={{ filter: score !== null && score >= 75 ? 'drop-shadow(0 0 8px rgba(34,197,94,0.45))' : undefined }}
        />
      </svg>
      <div className="absolute flex flex-col items-center leading-none">
        <span
          className={`font-black tracking-tight ${size >= 90 ? 'text-[30px]' : size >= 56 ? 'text-[16px]' : 'text-[13.5px]'}`}
          style={{ color: dark ? '#FFFFFF' : '#0A0A0A' }}
        >
          {score === null ? '—' : score}
        </span>
        {label && (
          <span className={`text-[9.5px] font-semibold uppercase tracking-[0.14em] mt-1 ${dark ? 'text-white/45' : 'text-black/45'}`}>
            {label}
          </span>
        )}
      </div>
    </div>
  )
}

export default function ScanSafeMvpPage() {
  const [showSplash, setShowSplash] = useState(true)
  const [splashKey, setSplashKey] = useState(0)
  const [dark, setDark] = useState(true)
  const [tab, setTab] = useState<TabKey>('home')
  const [scanMode, setScanMode] = useState<'label' | 'barcode'>('label')
  const [currency, setCurrency] = useState<CurrencyKey>('INR')
  const [activeProduct, setActiveProduct] = useState<AppProductRecord | null>(null)
  const [sheetTab, setSheetTab] = useState<'ingredients' | 'nutrition' | 'additives' | 'swaps'>('ingredients')
  const [nutriBasis, setNutriBasis] = useState<'serving' | '100g'>('serving')
  const [savedIds, setSavedIds] = useState<string[]>(['amul-dark-chocolate', 'olive-makhana'])
  const [recentScans, setRecentScans] = useState<AppProductRecord[]>(DEMO_LIST)
  const [speaking, setSpeaking] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [barcodeInput, setBarcodeInput] = useState('')
  const [isScanning, setIsScanning] = useState(false)

  const [compareA, setCompareA] = useState<string>(DEMO_LIST[0]?.id || 'dairy-milk-winter')
  const [compareB, setCompareB] = useState<string>(DEMO_LIST[1]?.id || 'amul-dark-chocolate')

  const [family, setFamily] = useState<FamilyMember[]>([
    { id: 'fam-1', name: 'Mom', rules: ['Swaminarayan', 'Milk'] },
  ])
  const [newFamName, setNewFamName] = useState('')
  const [newFamRules, setNewFamRules] = useState<string[]>([])

  const [guardianInput, setGuardianInput] = useState('')
  const [guardianRules, setGuardianRules] = useState<string[]>(['Swaminarayan'])
  const [messages, setMessages] = useState<GuardianMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask me to audit ingredients, compare packaged snacks, or find clean alternatives under your budget.',
    },
  ])
  const chatEndRef = useRef<HTMLDivElement | null>(null)
  const mainRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'auto' })
  }, [tab])

  const notify = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 2400)
  }

  const replaySplash = () => {
    setSplashKey((k) => k + 1)
    setShowSplash(true)
  }

  const toggleSave = (id: string) => {
    setSavedIds((prev) => {
      const exists = prev.includes(id)
      notify(exists ? 'Removed from Vault' : 'Saved to Vault')
      return exists ? prev.filter((x) => x !== id) : [id, ...prev]
    })
  }

  const openProduct = (prod: AppProductRecord) => {
    setSheetTab('ingredients')
    setActiveProduct(prod)
  }

  const stopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }

  const speakBrief = (prod: AppProductRecord) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      notify('Speech unavailable in this browser')
      return
    }
    if (speaking) {
      stopSpeech()
      return
    }
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(
      `${prod.name}. Health score ${prod.score ?? 'unavailable'} out of 100. ${prod.summaryReason}`
    )
    u.onend = () => setSpeaking(false)
    u.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(u)
  }

  const handleBarcodeLookup = async () => {
    const clean = barcodeInput.trim()
    if (!clean) {
      notify('Enter an EAN/UPC barcode first')
      return
    }
    setIsScanning(true)
    try {
      const res = await fetch(`/api/products/lookup?barcode=${encodeURIComponent(clean)}`)
      const json = await res.json().catch(() => ({}))
      if (res.ok && json.found && json.product) {
        const mapped = mapApiAnalysisToAppProduct(json.product, { barcode: clean })
        setRecentScans((prev) => [mapped, ...prev.filter((p) => p.id !== mapped.id)])
        openProduct(mapped)
        notify(`Loaded ${mapped.name}`)
      } else {
        notify('Not found in catalog — try an instant demo scan')
      }
    } catch {
      notify('Lookup failed — try an instant demo scan')
    } finally {
      setIsScanning(false)
    }
  }

  const triggerSimulatedScan = (prod: AppProductRecord) => {
    setIsScanning(true)
    setTimeout(() => {
      setIsScanning(false)
      setRecentScans((prev) => [prod, ...prev.filter((p) => p.id !== prod.id)])
      openProduct(prod)
    }, 750)
  }

  const sendGuardianPrompt = (override?: string) => {
    const q = (override ?? guardianInput).trim()
    if (!q) return
    setGuardianInput('')
    const userMsg: GuardianMessage = { id: `u-${Date.now()}`, role: 'user', text: q }

    const lower = q.toLowerCase()
    let reply: GuardianMessage
    if (lower.includes('compare')) {
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: 'Per 100g comparison: Amul 75% Dark Chocolate has 59% less sugar (22g vs 54g), higher protein (9.2g vs 7.5g), and 4× more fiber (9.5g vs 2.3g) than Dairy Milk Winter Wonderland.',
        products: [
          { name: 'Amul 75% Dark Chocolate', status: 'safe', price: '₹125', reason: 'Zero palm oil fillers · Score 86' },
          { name: 'Dairy Milk Winter Wonderland', status: 'blocked', price: '₹180', reason: 'NOVA 4 · 54g sugar / 100g' },
        ],
      }
    } else if (lower.includes('swaminarayan') || lower.includes('jain')) {
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Screened 3 items against [${guardianRules.join(', ') || 'Swaminarayan'}] under ₹200: 2 cleared, 1 blocked.`,
        products: [
          { name: 'Olive Roasted Fox Nuts', status: 'safe', price: '₹120', reason: 'No onion, garlic, or egg · Score 91' },
          { name: 'Classic Salted Wafers', status: 'safe', price: '₹35', reason: 'Clean list — verify physical pack' },
          { name: 'Masala Cream & Onion Chips', status: 'blocked', price: '₹40', reason: 'Contains onion & garlic powder' },
        ],
      }
    } else {
      reply = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: `Reviewed with [${guardianRules.join(', ') || 'Standard'}] filters. Confirm the physical label before consuming.`,
        products: [
          { name: 'Olive Roasted Fox Nuts', status: 'safe', price: '₹120', reason: 'Score 91/100 · Minimal processing' },
          { name: 'Amul 75% Dark Chocolate', status: 'review', price: '₹125', reason: 'Facility handles milk & nuts' },
        ],
      }
    }
    setMessages((prev) => [...prev, userMsg, reply])
    setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80)
  }

  const productA = useMemo(
    () => recentScans.find((p) => p.id === compareA) || DEMO_LIST[0],
    [compareA, recentScans]
  )
  const productB = useMemo(
    () => recentScans.find((p) => p.id === compareB) || DEMO_LIST[1],
    [compareB, recentScans]
  )

  const avgScore = useMemo(() => {
    const valid = recentScans.filter((p) => p.score !== null)
    if (valid.length === 0) return null
    return Math.round(valid.reduce((acc, p) => acc + (p.score || 0), 0) / valid.length)
  }, [recentScans])

  const flaggedCount = useMemo(
    () => recentScans.filter((p) => p.status === 'danger' || p.status === 'caution').length,
    [recentScans]
  )

  const planRows = useMemo(() => {
    if (currency === 'INR') {
      return [
        { name: 'Standard', price: `₹${INDIA_PLANS.in_standard_monthly.priceInr}`, note: '20 scans/mo · Essential alerts', highlight: false },
        { name: 'Pro', price: `₹${INDIA_PLANS.in_pro_monthly.priceInr}`, note: '40 scans/mo · Guardian AI', highlight: true },
        { name: 'Super', price: `₹${INDIA_PLANS.in_super_monthly.priceInr}`, note: '300 scans/30d · Priority AI', highlight: false },
      ]
    }
    const cfg = getCurrencyConfigByCode(currency)
    return [
      {
        name: 'Standard',
        price: resolveCanonicalPackPrice(INTERNATIONAL_PLANS.intl_standard_monthly, cfg.code, cfg).formatted,
        note: '20 scans/mo · Essential alerts',
        highlight: false,
      },
      {
        name: 'Pro',
        price: resolveCanonicalPackPrice(INTERNATIONAL_PLANS.intl_pro_monthly, cfg.code, cfg).formatted,
        note: '40 scans/mo · Guardian AI',
        highlight: true,
      },
      {
        name: 'Super',
        price: resolveCanonicalPackPrice(INTERNATIONAL_PLANS.intl_super_monthly, cfg.code, cfg).formatted,
        note: '300 scans/30d · Priority AI',
        highlight: false,
      },
    ]
  }, [currency])

  // Pure Obsidian Black + Signal Green / Gallery White Light Mode
  const appBg = dark ? 'bg-black text-white' : 'bg-[#F5F5F7] text-[#0A0A0A]'
  const card = dark
    ? 'bg-[#0C0C0E] border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
    : 'bg-white border-black/[0.06] shadow-[0_2px_10px_rgba(0,0,0,0.03)]'
  const muted = dark ? 'text-white/55' : 'text-black/55'
  const softFill = dark ? 'bg-white/[0.05]' : 'bg-black/[0.04]'

  return (
    <div className="min-h-screen sm:h-[100dvh] w-full flex flex-col items-center justify-center bg-[#000000] sm:py-3 sm:px-4 sm:overflow-hidden">
      {/* Crisp Desktop Presenter Bar */}
      <div className="hidden sm:flex w-full max-w-[420px] items-center justify-between gap-4 mb-2.5 px-1 text-[11.5px] text-white/60">
        <div className="flex items-center gap-2 whitespace-nowrap min-w-0">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E]" />
          <span className="font-semibold tracking-tight text-white/80">ScanSafe MVP</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={replaySplash}
            className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#0E0E10] px-3 py-1 font-semibold text-white/90 hover:border-[#22C55E]/50 hover:text-[#4ADE80] transition cursor-pointer"
          >
            <RotateCcw className="w-3 h-3 shrink-0" /> Replay Intro
          </button>
          <Link
            href="/"
            className="whitespace-nowrap inline-flex items-center gap-1 rounded-full border border-white/12 px-3 py-1 text-white/65 hover:text-white transition"
          >
            Site <ExternalLink className="w-3 h-3 shrink-0" />
          </Link>
        </div>
      </div>

      {/* Flagship Device Frame */}
      <div
        className={`relative w-full sm:max-w-[420px] h-[100dvh] sm:h-[min(780px,calc(100dvh-64px))] sm:rounded-[44px] overflow-hidden sm:border sm:border-white/[0.12] sm:shadow-[0_32px_90px_rgba(0,0,0,0.9),0_0_60px_rgba(34,197,94,0.12)] flex flex-col ${appBg}`}
      >
        {/* Animated Logo Splash */}
        <AnimatePresence>
          {showSplash && (
            <ScanSafeSplash key={splashKey} onFinish={() => setShowSplash(false)} durationMs={2600} />
          )}
        </AnimatePresence>

        {/* Minimalist Top Bar */}
        <header
          className={`shrink-0 flex items-center justify-between px-5 pt-4 pb-3 z-20 backdrop-blur-2xl ${
            dark ? 'bg-black/85' : 'bg-[#F5F5F7]/85'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <ScanSafeShieldMark className="w-8 h-8 rounded-[10px] border-[#22C55E]/40" />
            <div className="flex flex-col leading-none">
              <span className="inline-flex items-baseline font-black tracking-[0.04em] text-[16px]">
                <span className={dark ? 'text-white' : 'text-black'}>SCAN</span>
                <span className="text-[#22C55E]">SAFE</span>
              </span>
              <span className={`text-[9.5px] font-semibold tracking-[0.18em] uppercase mt-0.5 ${muted}`}>
                Guardian
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={replaySplash}
              aria-label="Replay intro animation"
              className={`sm:hidden w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${card}`}
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#22C55E]" />
            </button>
            <button
              onClick={() => setDark((d) => !d)}
              aria-label="Toggle dark and light theme"
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition cursor-pointer ${card}`}
            >
              {dark ? <Sun className="w-3.5 h-3.5 text-white/80" /> : <Moon className="w-3.5 h-3.5 text-black/75" />}
            </button>
            <button
              onClick={() => setTab('vault')}
              className={`rounded-full px-3 py-1.5 text-[11px] font-bold tracking-tight transition cursor-pointer border ${
                dark
                  ? 'bg-[#22C55E]/12 border-[#22C55E]/35 text-[#4ADE80] hover:bg-[#22C55E]/20'
                  : 'bg-[#16A34A]/10 border-[#16A34A]/30 text-[#15803D]'
              }`}
            >
              40 Scans
            </button>
          </div>
        </header>

        {/* Scrollable Content Stage */}
        <main
          ref={mainRef}
          className={`flex-1 overflow-y-auto px-5 pt-2 ${
            tab === 'guardian' ? 'pb-44 flex flex-col' : 'pb-28'
          }`}
        >
          <AnimatePresence mode="wait">
            {/* ==================== 1. HOME ==================== */}
            {tab === 'home' && (
              <motion.div
                key="home"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                {/* Expressive Greeting */}
                <div className="pt-1">
                  <p className={`text-[12px] font-medium ${muted}`}>Good morning · Demo Workspace</p>
                  <h1 className="text-[26px] font-black tracking-[-0.03em] leading-[1.12] mt-0.5">
                    Know what you eat.
                  </h1>
                </div>

                {/* Oura / Apple-Health Hero Purity Ring Card */}
                <div
                  className={`relative rounded-[28px] border p-5 overflow-hidden ${
                    dark
                      ? 'bg-gradient-to-b from-[#111713] to-[#09090B] border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'bg-white border-black/[0.06] shadow-[0_12px_32px_rgba(0,0,0,0.06)]'
                  }`}
                >
                  {dark && (
                    <div className="pointer-events-none absolute -top-12 -right-12 w-44 h-44 rounded-full bg-[radial-gradient(circle,rgba(34,197,94,0.22)_0%,rgba(0,0,0,0)_70%)]" />
                  )}
                  <div className="relative flex items-center justify-between gap-4">
                    <div className="space-y-3 flex-1 min-w-0">
                      <div>
                        <p className="text-[10.5px] font-bold uppercase tracking-[0.18em] text-[#22C55E]">
                          Pantry Purity Index
                        </p>
                        <p className={`text-[12.5px] leading-snug mt-1 ${muted}`}>
                          Based on {recentScans.length} scanned labels in your workspace.
                        </p>
                      </div>

                      <div className="flex items-center gap-4 pt-0.5">
                        <div>
                          <p className="text-[16px] font-black leading-none">{flaggedCount}</p>
                          <p className={`text-[10px] font-semibold mt-1 ${muted}`}>Flagged</p>
                        </div>
                        <div className={`w-px h-6 ${dark ? 'bg-white/10' : 'bg-black/10'}`} />
                        <div>
                          <p className="text-[16px] font-black leading-none">{family.length}</p>
                          <p className={`text-[10px] font-semibold mt-1 ${muted}`}>Profiles</p>
                        </div>
                        <div className={`w-px h-6 ${dark ? 'bg-white/10' : 'bg-black/10'}`} />
                        <div>
                          <p className="text-[16px] font-black leading-none">{savedIds.length}</p>
                          <p className={`text-[10px] font-semibold mt-1 ${muted}`}>Saved</p>
                        </div>
                      </div>
                    </div>

                    <PurityGauge score={avgScore} size={102} stroke={8.5} dark={dark} label="AVG" />
                  </div>

                  <div className="relative grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-white/[0.07]">
                    <button
                      onClick={() => setTab('scan')}
                      className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-black font-extrabold text-[13px] py-2.5 active:scale-[0.98] transition cursor-pointer"
                    >
                      <ScanLine className="w-4 h-4" /> Scan Label
                    </button>
                    <button
                      onClick={() => setTab('guardian')}
                      className={`flex items-center justify-center gap-1.5 rounded-2xl border font-bold text-[13px] py-2.5 active:scale-[0.98] transition cursor-pointer ${
                        dark
                          ? 'bg-white/[0.04] border-white/[0.1] text-white hover:bg-white/[0.08]'
                          : 'bg-black/[0.03] border-black/[0.08] text-black hover:bg-black/[0.06]'
                      }`}
                    >
                      <Sparkles className="w-4 h-4 text-[#22C55E]" /> Ask AI
                    </button>
                  </div>
                </div>

                {/* Sleek Guardian Quick Prompt Pill */}
                <button
                  onClick={() => {
                    setTab('guardian')
                    sendGuardianPrompt('Swaminarayan snacks under ₹200')
                  }}
                  className={`w-full rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-left group active:scale-[0.99] transition cursor-pointer ${card}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-[#22C55E]/15 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-[#22C55E]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-bold truncate">
                        Find Swaminarayan snacks under ₹200
                      </p>
                      <p className={`text-[10.5px] ${muted}`}>Tap to run Guardian AI check</p>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-[#22C55E] shrink-0 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition" />
                </button>

                {/* Clean Recent Activity List (Zero awkward truncation) */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h2 className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#22C55E]">
                      Recent Scans
                    </h2>
                    <span className={`text-[11px] font-medium ${muted}`}>Demo · 0 Credits</span>
                  </div>

                  <div className={`rounded-[24px] border overflow-hidden divide-y ${card} ${dark ? 'divide-white/[0.06]' : 'divide-black/[0.06]'}`}>
                    {recentScans.map((item) => {
                      const tone =
                        item.score === null
                          ? 'bg-zinc-500'
                          : item.score >= 75
                          ? 'bg-[#22C55E]'
                          : item.score >= 45
                          ? 'bg-amber-400'
                          : 'bg-red-500'
                      return (
                        <button
                          key={item.id}
                          onClick={() => openProduct(item)}
                          className={`w-full flex items-center gap-3.5 px-4 py-3.5 text-left transition cursor-pointer ${
                            dark ? 'hover:bg-white/[0.03]' : 'hover:bg-black/[0.02]'
                          }`}
                        >
                          <PurityGauge score={item.score} size={46} stroke={4.5} dark={dark} />
                          <div className="flex-1 min-w-0">
                            <p className="text-[13.5px] font-bold leading-tight">
                              {item.name}
                            </p>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className={`w-1.5 h-1.5 rounded-full ${tone}`} />
                              <span className={`text-[11.5px] ${muted}`}>
                                {item.status === 'danger'
                                  ? 'High concern'
                                  : item.status === 'caution'
                                  ? 'Review warnings'
                                  : 'Clean profile'}
                              </span>
                            </div>
                          </div>
                          <ChevronRight className={`w-4 h-4 shrink-0 ${muted}`} />
                        </button>
                      )
                    })}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ==================== 2. SCAN ==================== */}
            {tab === 'scan' && (
              <motion.div
                key="scan"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h1 className="text-[24px] font-black tracking-tight">Vision Scanner</h1>
                    <p className={`text-[12px] ${muted}`}>Zero-guesswork label extraction</p>
                  </div>
                </div>

                {/* Mode Pill */}
                <div className={`grid grid-cols-2 p-1 rounded-2xl ${softFill}`}>
                  {(['label', 'barcode'] as const).map((m) => (
                    <button
                      key={m}
                      onClick={() => setScanMode(m)}
                      className={`py-2 rounded-xl text-[12px] font-bold transition cursor-pointer ${
                        scanMode === m ? 'bg-[#22C55E] text-black shadow' : muted
                      }`}
                    >
                      {m === 'label' ? 'Ingredient Label' : 'Barcode Lookup'}
                    </button>
                  ))}
                </div>

                {/* Leica-grade Minimal Viewfinder Stage */}
                <div className="relative rounded-[30px] overflow-hidden border border-white/[0.1] bg-[#050506] h-[250px] flex flex-col items-center justify-center p-6 text-center shadow-inner">
                  {/* Fine Grid Background */}
                  <div
                    className="pointer-events-none absolute inset-0 opacity-[0.07]"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, #22C55E 1px, transparent 1px), linear-gradient(to bottom, #22C55E 1px, transparent 1px)',
                      backgroundSize: '28px 28px',
                    }}
                  />
                  {/* Corner Brackets */}
                  <div className="absolute top-5 left-5 w-7 h-7 border-t-[2.5px] border-l-[2.5px] border-[#22C55E] rounded-tl-lg" />
                  <div className="absolute top-5 right-5 w-7 h-7 border-t-[2.5px] border-r-[2.5px] border-[#22C55E] rounded-tr-lg" />
                  <div className="absolute bottom-5 left-5 w-7 h-7 border-b-[2.5px] border-l-[2.5px] border-[#22C55E] rounded-bl-lg" />
                  <div className="absolute bottom-5 right-5 w-7 h-7 border-b-[2.5px] border-r-[2.5px] border-[#22C55E] rounded-br-lg" />

                  <motion.div
                    animate={{ y: [-72, 72, -72] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute left-8 right-8 h-[2px] bg-gradient-to-r from-transparent via-[#22C55E] to-transparent shadow-[0_0_14px_#22C55E]"
                  />

                  <div className="relative z-10 w-14 h-14 rounded-2xl bg-[#22C55E]/12 border border-[#22C55E]/30 flex items-center justify-center mb-3">
                    {scanMode === 'label' ? (
                      <Camera className="w-7 h-7 text-[#22C55E]" />
                    ) : (
                      <Barcode className="w-7 h-7 text-[#22C55E]" />
                    )}
                  </div>
                  <p className="relative z-10 text-[14px] font-extrabold text-white">
                    {isScanning ? 'Reading label evidence...' : scanMode === 'label' ? 'Frame Ingredients Panel' : 'Align Retail Barcode'}
                  </p>
                  <p className="relative z-10 text-[11.5px] text-white/50 mt-1 max-w-[230px]">
                    English, Hindi & Gujarati labels with glare and blur checking
                  </p>
                </div>

                {/* Barcode Input */}
                <div className={`rounded-[22px] border p-3.5 space-y-2 ${card}`}>
                  <div className="flex gap-2">
                    <input
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleBarcodeLookup()}
                      placeholder="Enter EAN-13 / UPC barcode..."
                      className={`flex-1 rounded-xl px-3 py-2.5 text-[13px] outline-none border ${
                        dark
                          ? 'bg-black border-white/[0.1] text-white placeholder:text-white/35 focus:border-[#22C55E]'
                          : 'bg-[#F5F5F7] border-black/[0.08] text-black focus:border-[#16A34A]'
                      }`}
                    />
                    <button
                      onClick={handleBarcodeLookup}
                      disabled={isScanning}
                      className="rounded-xl bg-[#22C55E] hover:bg-[#16A34A] disabled:opacity-50 text-black font-extrabold px-4 text-[12.5px] transition cursor-pointer"
                    >
                      {isScanning ? '...' : 'Go'}
                    </button>
                  </div>
                </div>

                {/* One-Tap Demo Scans */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#22C55E] px-0.5">
                    Try Instant Scan
                  </p>
                  <div className={`rounded-[22px] border overflow-hidden divide-y ${card} ${dark ? 'divide-white/[0.06]' : 'divide-black/[0.06]'}`}>
                    {DEMO_LIST.map((prod) => (
                      <button
                        key={prod.id}
                        onClick={() => triggerSimulatedScan(prod)}
                        className={`w-full flex items-center justify-between gap-3 px-4 py-3 text-left transition cursor-pointer ${
                          dark ? 'hover:bg-white/[0.03]' : 'hover:bg-black/[0.02]'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-bold leading-tight">{prod.name}</p>
                          <p className={`text-[11px] mt-0.5 ${muted}`}>{prod.barcode}</p>
                        </div>
                        <span className="shrink-0 rounded-full bg-[#22C55E]/15 text-[#22C55E] text-[11px] font-bold px-3 py-1">
                          Scan
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}

            {/* ==================== 3. GUARDIAN AI ==================== */}
            {tab === 'guardian' && (
              <motion.div
                key="guardian"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-4 flex-1"
              >
                <div className="pt-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#22C55E]/12 border border-[#22C55E]/25 px-2.5 py-0.5 text-[10.5px] font-bold text-[#22C55E]">
                    <Sparkles className="w-3 h-3" /> Guardian AI
                  </div>
                  <h1 className="text-[24px] font-black tracking-tight mt-1">Ask Anything</h1>
                </div>

                {/* Rule Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {ALL_FAMILY_RULES.slice(0, 6).map((rule) => {
                    const active = guardianRules.includes(rule)
                    return (
                      <button
                        key={rule}
                        onClick={() =>
                          setGuardianRules((prev) =>
                            prev.includes(rule) ? prev.filter((x) => x !== rule) : [...prev, rule]
                          )
                        }
                        className={`rounded-full px-3 py-1 text-[11px] font-bold border transition cursor-pointer ${
                          active
                            ? 'bg-[#22C55E] border-[#22C55E] text-black'
                            : `${card} ${muted}`
                        }`}
                      >
                        {rule}
                      </button>
                    )
                  })}
                </div>

                {/* Quick Chips */}
                <div className="space-y-1.5">
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      onClick={() => sendGuardianPrompt(q)}
                      className={`w-full text-left rounded-2xl border px-3.5 py-2.5 text-[12.5px] font-semibold flex items-center justify-between transition cursor-pointer ${card} ${
                        dark ? 'hover:border-[#22C55E]/40' : 'hover:border-[#16A34A]/40'
                      }`}
                    >
                      <span>{q}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                    </button>
                  ))}
                </div>

                {/* Messages */}
                <div className="space-y-3 pt-1">
                  {messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-[20px] p-3.5 border text-[13px] leading-relaxed ${
                        m.role === 'user'
                          ? 'ml-10 bg-[#22C55E] border-[#22C55E] text-black font-semibold'
                          : `mr-2 ${card}`
                      }`}
                    >
                      <p>{m.text}</p>
                      {m.products && (
                        <div className="mt-3 space-y-2">
                          {m.products.map((p) => (
                            <div
                              key={p.name}
                              className={`rounded-xl p-2.5 border ${softFill} ${
                                p.status === 'blocked'
                                  ? 'border-red-500/35'
                                  : p.status === 'review'
                                  ? 'border-amber-500/35'
                                  : 'border-[#22C55E]/30'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[12px]">{p.name}</span>
                                <span
                                  className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                    p.status === 'blocked'
                                      ? 'bg-red-500/15 text-red-400'
                                      : p.status === 'review'
                                      ? 'bg-amber-500/15 text-amber-400'
                                      : 'bg-[#22C55E]/15 text-[#22C55E]'
                                  }`}
                                >
                                  {p.status} · {p.price}
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 ${muted}`}>{p.reason}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
              </motion.div>
            )}

            {/* ==================== 4. COMPARE ==================== */}
            {tab === 'compare' && (
              <motion.div
                key="compare"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-5"
              >
                <div className="pt-1">
                  <h1 className="text-[24px] font-black tracking-tight">Compare</h1>
                  <p className={`text-[12px] ${muted}`}>Strict same-basis per 100g breakdown</p>
                </div>

                {/* Versus Stage */}
                <div className="grid grid-cols-2 gap-3 relative">
                  {[
                    { label: 'Item A', val: compareA, set: setCompareA, prod: productA },
                    { label: 'Item B', val: compareB, set: setCompareB, prod: productB },
                  ].map((slot) => (
                    <div key={slot.label} className={`rounded-[24px] border p-3.5 space-y-2.5 text-center ${card}`}>
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#22C55E]">
                        {slot.label}
                      </p>
                      <div className="flex justify-center">
                        <PurityGauge score={slot.prod.score} size={68} stroke={6} dark={dark} />
                      </div>
                      <select
                        value={slot.val}
                        onChange={(e) => slot.set(e.target.value)}
                        className={`w-full rounded-xl border px-2 py-1.5 text-[11px] font-bold outline-none ${
                          dark ? 'bg-black border-white/10 text-white' : 'bg-[#F5F5F7] border-black/10 text-black'
                        }`}
                      >
                        {recentScans.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {/* Animated Metric Bars */}
                <div className={`rounded-[24px] border p-4 space-y-4 ${card}`}>
                  {[
                    { label: 'Sugar', a: productA.nutrition.sugarPer100g, b: productB.nutrition.sugarPer100g, unit: 'g', lowerBetter: true },
                    { label: 'Protein', a: productA.nutrition.proteinPer100g, b: productB.nutrition.proteinPer100g, unit: 'g', lowerBetter: false },
                    { label: 'Fiber', a: productA.nutrition.fiberPer100g, b: productB.nutrition.fiberPer100g, unit: 'g', lowerBetter: false },
                    { label: 'Sodium', a: productA.nutrition.sodiumPer100g, b: productB.nutrition.sodiumPer100g, unit: 'mg', lowerBetter: true },
                  ].map((m) => {
                    const max = Math.max(m.a ?? 0, m.b ?? 0, 1)
                    const aWins = m.a !== null && m.b !== null && (m.lowerBetter ? m.a < m.b : m.a > m.b)
                    const bWins = m.a !== null && m.b !== null && (m.lowerBetter ? m.b < m.a : m.b > m.a)
                    return (
                      <div key={m.label} className="space-y-1.5">
                        <div className="flex justify-between text-[12px]">
                          <span className="font-bold">{m.label}</span>
                          <div className="flex gap-3 font-extrabold tabular-nums">
                            <span className={aWins ? 'text-[#22C55E]' : muted}>
                              {formatNutrientMetric(m.a, m.unit)}
                            </span>
                            <span className={bWins ? 'text-[#22C55E]' : muted}>
                              {formatNutrientMetric(m.b, m.unit)}
                            </span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className={`h-2 rounded-full overflow-hidden ${softFill}`}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${m.a !== null ? (m.a / max) * 100 : 0}%` }}
                              transition={{ duration: 0.6 }}
                              className={`h-full rounded-full ${aWins ? 'bg-[#22C55E]' : dark ? 'bg-white/20' : 'bg-black/20'}`}
                            />
                          </div>
                          <div className={`h-2 rounded-full overflow-hidden ${softFill}`}>
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${m.b !== null ? (m.b / max) * 100 : 0}%` }}
                              transition={{ duration: 0.6 }}
                              className={`h-full rounded-full ${bWins ? 'bg-[#22C55E]' : dark ? 'bg-white/20' : 'bg-black/20'}`}
                            />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Winner Strip */}
                <div className="rounded-[24px] border border-[#22C55E]/35 bg-[#22C55E]/10 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#22C55E]">
                      Higher Purity Choice
                    </p>
                    <p className="text-[14px] font-extrabold mt-0.5 leading-snug">
                      {(productA.score ?? -1) >= (productB.score ?? -1) ? productA.name : productB.name}
                    </p>
                  </div>
                  <button
                    onClick={() => openProduct((productA.score ?? -1) >= (productB.score ?? -1) ? productA : productB)}
                    className="shrink-0 rounded-full bg-[#22C55E] text-black text-[12px] font-extrabold px-4 py-2 cursor-pointer"
                  >
                    View
                  </button>
                </div>
              </motion.div>
            )}

            {/* ==================== 5. VAULT ==================== */}
            {tab === 'vault' && (
              <motion.div
                key="vault"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="space-y-5"
              >
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <h1 className="text-[24px] font-black tracking-tight">Vault</h1>
                    <p className={`text-[12px] ${muted}`}>Saved items, Family Shield & plans</p>
                  </div>
                  <button
                    onClick={replaySplash}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E] text-[11px] font-bold px-3 py-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Intro
                  </button>
                </div>

                {/* Saved List */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#22C55E] px-0.5">
                    Saved ({savedIds.length})
                  </p>
                  <div className={`rounded-[22px] border overflow-hidden divide-y ${card} ${dark ? 'divide-white/[0.06]' : 'divide-black/[0.06]'}`}>
                    {savedIds.length === 0 ? (
                      <p className={`text-[12.5px] p-4 ${muted}`}>No saved items yet.</p>
                    ) : (
                      savedIds.map((id) => {
                        const prod = recentScans.find((p) => p.id === id)
                        if (!prod) return null
                        return (
                          <div key={id} className="flex items-center justify-between gap-2 px-4 py-3">
                            <button onClick={() => openProduct(prod)} className="text-left min-w-0 flex-1 cursor-pointer">
                              <p className="text-[13px] font-bold leading-tight">{prod.name}</p>
                              <p className={`text-[11px] mt-0.5 ${muted}`}>Score {prod.score ?? 'N/A'}/100</p>
                            </button>
                            <button
                              onClick={() => toggleSave(id)}
                              aria-label={`Remove ${prod.name} from Vault`}
                              className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-full transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>

                {/* Family Shield */}
                <div className={`rounded-[22px] border p-4 space-y-3 ${card}`}>
                  <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#22C55E]">
                    Family Shield ({family.length})
                  </p>
                  {family.map((f) => (
                    <div key={f.id} className={`flex items-center justify-between rounded-xl px-3 py-2.5 ${softFill}`}>
                      <div>
                        <p className="text-[13px] font-bold">{f.name}</p>
                        <p className={`text-[11px] ${muted}`}>{f.rules.join(', ') || 'General'}</p>
                      </div>
                      <button
                        onClick={() => setFamily((prev) => prev.filter((x) => x.id !== f.id))}
                        aria-label={`Remove ${f.name}`}
                        className="p-1.5 text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                  <div className="space-y-2 pt-1">
                    <input
                      value={newFamName}
                      onChange={(e) => setNewFamName(e.target.value)}
                      placeholder="Member name (e.g. Dadaji)"
                      className={`w-full rounded-xl border px-3 py-2 text-[12.5px] outline-none ${
                        dark ? 'bg-black border-white/[0.1] text-white' : 'bg-[#F5F5F7] border-black/[0.08] text-black'
                      }`}
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {ALL_FAMILY_RULES.map((r) => {
                        const on = newFamRules.includes(r)
                        return (
                          <button
                            key={r}
                            onClick={() =>
                              setNewFamRules((prev) =>
                                prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]
                              )
                            }
                            className={`rounded-full px-2.5 py-1 text-[10.5px] font-bold border cursor-pointer ${
                              on ? 'bg-[#22C55E] border-[#22C55E] text-black' : `${card} ${muted}`
                            }`}
                          >
                            {r}
                          </button>
                        )
                      })}
                    </div>
                    <button
                      onClick={() => {
                        if (!newFamName.trim()) return
                        setFamily((prev) => [
                          ...prev,
                          { id: `fam-${Date.now()}`, name: newFamName.trim(), rules: newFamRules },
                        ])
                        setNewFamName('')
                        setNewFamRules([])
                        notify('Family profile added')
                      }}
                      className="w-full rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-black py-2.5 text-[12.5px] font-extrabold cursor-pointer"
                    >
                      + Add Member
                    </button>
                  </div>
                </div>

                {/* Multi-Currency Plans */}
                <div className={`rounded-[22px] border p-4 space-y-3 ${card}`}>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-bold uppercase tracking-[0.14em] text-[#22C55E]">Plans</p>
                    <div className={`flex rounded-full p-0.5 ${softFill}`}>
                      {(['INR', 'USD', 'AED', 'GBP'] as CurrencyKey[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => setCurrency(c)}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold transition cursor-pointer ${
                            currency === c ? 'bg-[#22C55E] text-black' : muted
                          }`}
                        >
                          {c}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    {planRows.map((p) => (
                      <div
                        key={p.name}
                        className={`flex items-center justify-between rounded-xl border p-3 ${
                          p.highlight
                            ? 'border-[#22C55E]/60 bg-[#22C55E]/10'
                            : `${softFill} border-transparent`
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          {p.name === 'Super' ? (
                            <Crown className="w-4 h-4 text-amber-400" />
                          ) : p.highlight ? (
                            <Zap className="w-4 h-4 text-[#22C55E]" />
                          ) : (
                            <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
                          )}
                          <div>
                            <p className="text-[13px] font-extrabold">{p.name}</p>
                            <p className={`text-[11px] ${muted}`}>{p.note}</p>
                          </div>
                        </div>
                        <span className="text-[14px] font-black text-[#22C55E] tabular-nums">
                          {p.price}/mo
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        {/* Sticky Guardian Input Bar (Pinned cleanly above elevated Scan shutter) */}
        {tab === 'guardian' && (
          <div className="absolute bottom-[98px] left-4 right-4 z-20">
            <div
              className={`flex items-center gap-2 rounded-full border pl-4 pr-1.5 py-1.5 backdrop-blur-2xl shadow-xl ${
                dark ? 'bg-[#101012]/95 border-white/[0.12]' : 'bg-white/95 border-black/[0.1]'
              }`}
            >
              <input
                value={guardianInput}
                onChange={(e) => setGuardianInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendGuardianPrompt()}
                placeholder="Ask Guardian AI..."
                className={`flex-1 bg-transparent text-[13px] outline-none ${
                  dark ? 'text-white placeholder:text-white/40' : 'text-black placeholder:text-black/40'
                }`}
              />
              <button
                onClick={() => sendGuardianPrompt()}
                aria-label="Send Guardian message"
                className="w-9 h-9 rounded-full bg-[#22C55E] hover:bg-[#16A34A] text-black flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Iconic Elevated-Center Floating Pill Dock */}
        <nav
          className={`absolute bottom-3.5 left-4 right-4 z-30 flex items-center justify-around rounded-full border px-2 h-[60px] backdrop-blur-2xl shadow-[0_14px_40px_rgba(0,0,0,0.55)] ${
            dark
              ? 'bg-[#0E0E10]/92 border-white/[0.12]'
              : 'bg-white/92 border-black/[0.08]'
          }`}
        >
          {[
            { key: 'home' as TabKey, label: 'Home', Icon: Home },
            { key: 'guardian' as TabKey, label: 'AI', Icon: Sparkles },
          ].map(({ key, label, Icon }) => {
            const active = tab === key
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center w-14 gap-0.5 transition cursor-pointer ${
                  active ? 'text-[#22C55E]' : muted
                }`}
              >
                <Icon className="w-[19px] h-[19px]" />
                <span className="text-[9.5px] font-bold">{label}</span>
              </button>
            )
          })}

          {/* Elevated Center Scan Shutter */}
          <button
            onClick={() => setTab('scan')}
            aria-label="Open Scanner"
            className={`relative -mt-6 w-[56px] h-[56px] rounded-full flex items-center justify-center bg-[#22C55E] text-black border-4 shadow-[0_10px_28px_rgba(34,197,94,0.45)] active:scale-95 transition cursor-pointer ${
              dark ? 'border-black' : 'border-[#F5F5F7]'
            }`}
          >
            <ScanLine className="w-6 h-6 stroke-[2.5]" />
          </button>

          {[
            { key: 'compare' as TabKey, label: 'Compare', Icon: ArrowLeftRight },
            { key: 'vault' as TabKey, label: 'Vault', Icon: ShieldCheck },
          ].map(({ key, label, Icon }) => {
            const active = tab === key
            return (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex flex-col items-center justify-center w-14 gap-0.5 transition cursor-pointer ${
                  active ? 'text-[#22C55E]' : muted
                }`}
              >
                <Icon className="w-[19px] h-[19px]" />
                <span className="text-[9.5px] font-bold">{label}</span>
              </button>
            )
          })}
        </nav>

        {/* Product Detail Sheet */}
        <AnimatePresence>
          {activeProduct && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end"
              onClick={() => {
                stopSpeech()
                setActiveProduct(null)
              }}
            >
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-h-[88%] rounded-t-[32px] border-t overflow-y-auto p-5 space-y-4 ${
                  dark ? 'bg-[#09090B] border-white/[0.12] text-white' : 'bg-white border-black/[0.08] text-black'
                }`}
              >
                <div className="mx-auto w-10 h-1 rounded-full bg-white/20 mb-1" />

                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <PurityGauge score={activeProduct.score} size={62} stroke={6} dark={dark} />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#22C55E] truncate">
                        {activeProduct.brand}
                      </p>
                      <h2 className="text-[17px] font-black leading-snug">{activeProduct.name}</h2>
                      <p className={`text-[11px] ${muted}`}>{activeProduct.novaLabel}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      stopSpeech()
                      setActiveProduct(null)
                    }}
                    aria-label="Close product details"
                    className={`w-8 h-8 rounded-full border flex items-center justify-center shrink-0 cursor-pointer ${card}`}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Uncollapsed Safety Banner */}
                <div
                  className={`rounded-2xl border p-3.5 flex items-start gap-2.5 text-[12px] ${
                    activeProduct.status === 'danger'
                      ? 'bg-red-500/10 border-red-500/30 text-red-400'
                      : activeProduct.status === 'caution'
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                      : 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#4ADE80]'
                  }`}
                >
                  {activeProduct.status === 'danger' ? (
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : activeProduct.status === 'caution' ? (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className={!dark ? 'text-black' : ''}>
                    <p className="font-extrabold">{activeProduct.statusTitle}</p>
                    <p className="text-[11.5px] opacity-85 mt-0.5">{activeProduct.summaryReason}</p>
                  </div>
                </div>

                {/* Quick Action Pair */}
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => speakBrief(activeProduct)}
                    className="flex items-center justify-center gap-1.5 rounded-2xl bg-[#22C55E] hover:bg-[#16A34A] text-black py-2.5 text-[12.5px] font-extrabold cursor-pointer"
                  >
                    {speaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    {speaking ? 'Stop Audio' : 'Listen'}
                  </button>
                  <button
                    onClick={() => toggleSave(activeProduct.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-2xl border py-2.5 text-[12.5px] font-bold cursor-pointer ${card}`}
                  >
                    {savedIds.includes(activeProduct.id) ? (
                      <>
                        <Check className="w-4 h-4 text-[#22C55E]" /> Saved
                      </>
                    ) : (
                      <>
                        <Bookmark className="w-4 h-4 text-[#22C55E]" /> Save
                      </>
                    )}
                  </button>
                </div>

                {/* Segmented Tabs */}
                <div className={`grid grid-cols-4 gap-1 rounded-xl p-1 ${softFill}`}>
                  {(['ingredients', 'nutrition', 'additives', 'swaps'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setSheetTab(t)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold capitalize transition cursor-pointer ${
                        sheetTab === t ? 'bg-[#22C55E] text-black' : muted
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>

                {sheetTab === 'ingredients' && (
                  <div className="space-y-2">
                    {activeProduct.ingredients.map((ing) => (
                      <div key={ing.name} className={`rounded-2xl border p-3 ${card}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold">{ing.name}</span>
                          <span
                            className={`text-[9.5px] font-black px-2 py-0.5 rounded-full ${
                              ing.status === 'AVOID'
                                ? 'bg-red-500/15 text-red-400'
                                : ing.status === 'CAUTION'
                                ? 'bg-amber-500/15 text-amber-400'
                                : 'bg-[#22C55E]/15 text-[#22C55E]'
                            }`}
                          >
                            {ing.status}
                          </span>
                        </div>
                        <p className={`text-[11.5px] mt-1 ${muted}`}>{ing.note}</p>
                      </div>
                    ))}
                  </div>
                )}

                {sheetTab === 'nutrition' && (
                  <div className={`rounded-2xl border p-4 space-y-3 ${card}`}>
                    <div className="flex items-center justify-between">
                      <span className={`text-[11px] font-semibold ${muted}`}>
                        Serving: {activeProduct.nutrition.servingLabel}
                      </span>
                      <div className={`flex rounded-full p-0.5 ${softFill}`}>
                        {(['serving', '100g'] as const).map((b) => (
                          <button
                            key={b}
                            onClick={() => setNutriBasis(b)}
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                              nutriBasis === b ? 'bg-[#22C55E] text-black' : muted
                            }`}
                          >
                            {b === 'serving' ? 'Serving' : activeProduct.nutrition.per100Unit}
                          </button>
                        ))}
                      </div>
                    </div>
                    {[
                      ['Calories', nutriBasis === 'serving' ? activeProduct.nutrition.calories : activeProduct.nutrition.caloriesPer100g, ' kcal'],
                      ['Sugar', nutriBasis === 'serving' ? activeProduct.nutrition.sugar : activeProduct.nutrition.sugarPer100g, 'g'],
                      ['Protein', nutriBasis === 'serving' ? activeProduct.nutrition.protein : activeProduct.nutrition.proteinPer100g, 'g'],
                      ['Fiber', nutriBasis === 'serving' ? activeProduct.nutrition.fiber : activeProduct.nutrition.fiberPer100g, 'g'],
                      ['Sodium', nutriBasis === 'serving' ? activeProduct.nutrition.sodium : activeProduct.nutrition.sodiumPer100g, 'mg'],
                    ].map(([label, val, unit]) => (
                      <div
                        key={String(label)}
                        className={`flex justify-between text-[13px] border-b pb-1.5 last:border-0 last:pb-0 ${
                          dark ? 'border-white/[0.06]' : 'border-black/[0.06]'
                        }`}
                      >
                        <span className={muted}>{label}</span>
                        <span className="font-extrabold tabular-nums">
                          {formatNutrientMetric(val as number | null, String(unit))}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {sheetTab === 'additives' && (
                  <div className="space-y-2">
                    {activeProduct.additives.length === 0 ? (
                      <p className={`text-[12.5px] ${muted}`}>No flagged additives listed.</p>
                    ) : (
                      activeProduct.additives.map((a) => (
                        <div key={a.code} className={`rounded-2xl border p-3 ${card}`}>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[13px]">{a.code} · {a.name}</span>
                            <span className="text-[10px] font-black text-amber-400">{a.risk}</span>
                          </div>
                          <p className={`text-[11.5px] mt-1 ${muted}`}>{a.note}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}

                {sheetTab === 'swaps' && (
                  <div className="space-y-2">
                    {activeProduct.cleanSwaps.length === 0 ? (
                      <p className={`text-[12.5px] ${muted}`}>No cleaner swap needed for this item.</p>
                    ) : (
                      activeProduct.cleanSwaps.map((s) => (
                        <div key={s.id} className={`rounded-2xl border p-3 ${card}`}>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[13px]">{s.name}</span>
                            <span className="text-[12px] font-black text-[#22C55E]">
                              {s.score !== null ? `${s.score}/100` : 'N/A'}
                            </span>
                          </div>
                          <p className={`text-[11.5px] mt-1 ${muted}`}>{s.whyBetter}</p>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Subtle Toast */}
        <AnimatePresence>
          {toast && (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 12 }}
              className="absolute bottom-[90px] left-1/2 -translate-x-1/2 z-50 rounded-full bg-[#22C55E] text-black text-[12px] font-extrabold px-4 py-1.5 shadow-lg whitespace-nowrap"
            >
              {toast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
