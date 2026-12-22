'use client'

import React, { useState, useRef } from 'react'
import Link from 'next/link'
import {
  motion,
  AnimatePresence,
  useMotionValue,
  useSpring,
  useMotionTemplate,
} from 'framer-motion'
import {
  Sparkles,
  ScanLine,
  ShieldCheck,
  ShieldAlert,
  Ban,
  Check,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Microscope,
  Flame,
  Eye,
  GitCompare,
  Camera,
  ShoppingBag,
  Sparkle,
  Zap,
  Crown,
  Layers,
  Activity,
  Lock,
  Sliders,
  AlertTriangle,
  ExternalLink,
  RefreshCw,
} from 'lucide-react'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import type { Constraint, ProductEvidence, EvaluatedProduct } from '@/lib/guardian-agent/orchestrator/types'

const GUARDIAN_CONSTRAINT_CHOICES: Array<{ id: Constraint; label: string }> = [
  { id: 'jain', label: 'Jain Diet' },
  { id: 'swaminarayan', label: 'Swaminarayan' },
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree Nuts' },
  { id: 'milk', label: 'Milk / Dairy' },
  { id: 'gluten', label: 'Gluten / Wheat' },
  { id: 'egg', label: 'Eggs' },
  { id: 'soy', label: 'Soy' },
]

const GUARDIAN_SANDBOX_CATALOG: ProductEvidence[] = [
  {
    id: 'cat_makhana',
    name: 'Olive Roasted Makhana (Fox Nuts)',
    brand: 'Sattva Harvest',
    ingredients: 'Popped Lotus Seeds (Makhana), Extra Virgin Olive Oil, Rock Salt, Black Pepper',
    allergenStatement: 'Free from major allergens.',
    labelComplete: true,
    evidenceSource: 'ScanSafe Reviewed Pantry Catalog',
    sourceType: 'INTERNAL_VERIFIED_CATALOG',
    verificationStatus: 'MANUFACTURER_AUTHORIZED',
    evidenceLimitations: [],
    price: 120,
    currency: 'INR',
  },
  {
    id: 'cat_salted_wafers',
    name: 'Classic Sea-Salted Potato Wafers',
    brand: 'Heritage Crunch',
    ingredients: 'Potato, High-Oleic Sunflower Oil, Rock Salt',
    allergenStatement: 'No declared allergens.',
    labelComplete: true,
    evidenceSource: 'ScanSafe Reviewed Pantry Catalog',
    sourceType: 'INTERNAL_VERIFIED_CATALOG',
    verificationStatus: 'MANUFACTURER_AUTHORIZED',
    evidenceLimitations: [],
    price: 35,
    currency: 'INR',
  },
  {
    id: 'cat_masala_chips',
    name: 'Masala Cream & Onion Chips',
    brand: 'CrunchCo',
    ingredients: 'Potato Solids, Palmolein Oil, Salt, Onion Powder, Garlic Powder, Milk Solids',
    allergenStatement: 'Contains: Milk. Made in facility handling peanuts.',
    labelComplete: true,
    evidenceSource: 'Open Food Facts Community Label',
    sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
    verificationStatus: 'CROWDSOURCED_COMMUNITY',
    evidenceLimitations: ['Community-uploaded label record; inspect physical packet.'],
    price: 40,
    currency: 'INR',
  },
  {
    id: 'cat_hing_khakhra',
    name: 'Roasted Whole Wheat Jeera Hing Khakhra',
    brand: 'Gujarat Kitchen',
    ingredients: 'Whole Wheat Flour, Edible Oil, Cumin (Jeera), Hing (Asafoetida), Iodised Salt',
    allergenStatement: 'Contains: Wheat (Gluten).',
    labelComplete: true,
    evidenceSource: 'ScanSafe Reviewed Pantry Catalog',
    sourceType: 'INTERNAL_VERIFIED_CATALOG',
    verificationStatus: 'MANUFACTURER_AUTHORIZED',
    evidenceLimitations: [],
    price: 75,
    currency: 'INR',
  },
  {
    id: 'cat_peanut_bar',
    name: 'Roasted Peanut & Honey Protein Bar',
    brand: 'FitBite',
    ingredients: 'Roasted Peanuts, Honey, Whey Protein Concentrate, Soy Lecithin',
    allergenStatement: 'Contains: Peanuts, Milk, Soy.',
    labelComplete: true,
    evidenceSource: 'ScanSafe Reviewed Pantry Catalog',
    sourceType: 'INTERNAL_VERIFIED_CATALOG',
    verificationStatus: 'MANUFACTURER_AUTHORIZED',
    evidenceLimitations: [],
    price: 90,
    currency: 'INR',
  },
  {
    id: 'cat_chana_zor',
    name: 'Plain Lime Chana Jor Garam',
    brand: 'Desi Roastery',
    ingredients: 'Flattened Chickpeas (Chana), Cold-Pressed Groundnut Oil, Black Salt, Lime Juice Powder',
    allergenStatement: 'Contains: Groundnut (Peanut). May contain sesame.',
    labelComplete: true,
    evidenceSource: 'Community OCR Label Scan',
    sourceType: 'INTERNAL_CACHE_OCR',
    verificationStatus: 'UNVERIFIED_COMMUNITY_OCR',
    evidenceLimitations: ['OCR community scan; inspect physical label.'],
    price: 60,
    currency: 'INR',
  },
]

type DietMode = 'standard' | 'jain' | 'swaminarayan' | 'pcos_nut'

interface PreviewProduct {
  id: string
  name: string
  brand: string
  category: string
  priceInr: number
  score: number
  nova: number
  glycemic: 'Low' | 'Medium' | 'High'
  ingredients: string[]
  synergies: string[]
  greenwashing: string | null
  swaps: Array<{ name: string; store: string; priceInr: number; score: number }>
  verdicts: Record<
    DietMode,
    {
      allowed: boolean
      headline: string
      reason: string
      flagged: string[]
    }
  >
}

const PREVIEW_PRODUCTS: PreviewProduct[] = [
  {
    id: 'masala_chips',
    name: 'Masala Cream & Onion Crisps',
    brand: 'CrunchCo India',
    category: 'Ultra-Processed Savoury Snack',
    priceInr: 40,
    score: 26,
    nova: 4,
    glycemic: 'High',
    ingredients: [
      'Potato Solids (58%)',
      'Refined Palmolein Oil',
      'Onion Powder',
      'Garlic Powder',
      'Maltodextrin',
      'Milk Solids',
      'INS 631 (Disodium Inosinate)',
    ],
    synergies: [
      'Flavour Enhancer Stack: INS 631 + Hydrolysed Protein triggers hyper-palatability & high sodium density.',
      'Glycemic Spike Matrix: Potato Solids + Maltodextrin raises post-meal glucose sharply.',
    ],
    greenwashing: 'Pack claims "Farm-Fresh Spices" while 34% of seasoning mass is refined maltodextrin & flavour enhancers.',
    swaps: [
      { name: 'Roasted Makhana — Rock Salt & Pepper', store: 'Blinkit', priceInr: 110, score: 86 },
      { name: 'Slow-Baked Ragi Crisps (No Onion/Garlic)', store: 'BigBasket', priceInr: 95, score: 81 },
    ],
    verdicts: {
      standard: {
        allowed: false,
        headline: 'Caution — Ultra-Processed NOVA-4',
        reason: 'High palmolein oil load, added maltodextrin, and synthetic taste enhancers.',
        flagged: ['Refined Palmolein Oil', 'Maltodextrin', 'INS 631'],
      },
      jain: {
        allowed: false,
        headline: 'Cannot Eat — Violates Jain Diet',
        reason: 'Contains underground roots (Potato) plus Allium family (Onion Powder, Garlic Powder) and INS 631.',
        flagged: ['Potato Solids', 'Onion Powder', 'Garlic Powder', 'INS 631'],
      },
      swaminarayan: {
        allowed: false,
        headline: 'Cannot Eat — Violates Swaminarayan Diet',
        reason: 'Contains Onion Powder & Garlic Powder plus INS 631 taste enhancer.',
        flagged: ['Onion Powder', 'Garlic Powder', 'INS 631'],
      },
      pcos_nut: {
        allowed: false,
        headline: 'Avoid — High Insulin Spike + Dairy',
        reason: 'Refined palmolein, maltodextrin, and milk solids conflict with PCOD/PCOS hormonal care.',
        flagged: ['Refined Palmolein Oil', 'Maltodextrin', 'Milk Solids'],
      },
    },
  },
  {
    id: 'salted_wafers',
    name: 'Classic Sea-Salted Potato Wafers',
    brand: 'Heritage Crunch',
    category: 'Root-Based Salted Chips',
    priceInr: 35,
    score: 54,
    nova: 3,
    glycemic: 'Medium',
    ingredients: ['Potato (82%)', 'High-Oleic Sunflower Oil', 'Rock Salt (Sendha Namak)'],
    synergies: [],
    greenwashing: null,
    swaps: [
      { name: 'Vacuum-Crisped Banana Chips (Coconut Oil)', store: 'Zepto', priceInr: 85, score: 78 },
    ],
    verdicts: {
      standard: {
        allowed: true,
        headline: 'Moderate — Clean 3-Ingredient Label',
        reason: 'Zero preservatives, no artificial colours, fried in high-oleic sunflower oil.',
        flagged: [],
      },
      jain: {
        allowed: false,
        headline: 'Cannot Eat — Violates Jain Diet',
        reason: 'Potato is a root vegetable (kandmul) strictly excluded in Jain observance.',
        flagged: ['Potato (82%)'],
      },
      swaminarayan: {
        allowed: true,
        headline: 'Permitted — Swaminarayan Compatible',
        reason: 'No onion, garlic, hing, eggs, or animal additives detected. Potato is allowed.',
        flagged: [],
      },
      pcos_nut: {
        allowed: true,
        headline: 'Moderate — Watch Portion Size',
        reason: 'Free from milk, nuts, and seed-oil inflammation; monitor carbohydrate portion.',
        flagged: [],
      },
    },
  },
  {
    id: 'roasted_makhana',
    name: 'Cold-Pressed Olive Roasted Makhana',
    brand: 'Sattva Harvest',
    category: 'Minimally Processed Whole Seed',
    priceInr: 120,
    score: 91,
    nova: 2,
    glycemic: 'Low',
    ingredients: ['Popped Lotus Seeds (Makhana 88%)', 'Extra Virgin Olive Oil', 'Rock Salt', 'Black Pepper'],
    synergies: [],
    greenwashing: null,
    swaps: [],
    verdicts: {
      standard: {
        allowed: true,
        headline: 'Clean Choice — Top 10% Pantry Score',
        reason: 'Minimally processed whole lotus seeds with anti-inflammatory olive oil and zero additives.',
        flagged: [],
      },
      jain: {
        allowed: true,
        headline: 'Permitted — Strict Jain Compatible',
        reason: 'Above-ground lotus seeds with zero onion, garlic, potato, honey, yeast, or animal additives.',
        flagged: [],
      },
      swaminarayan: {
        allowed: true,
        headline: 'Permitted — Swaminarayan Compatible',
        reason: 'Completely free from onion, garlic, hing, eggs, gelatin, and alcohol.',
        flagged: [],
      },
      pcos_nut: {
        allowed: true,
        headline: 'Excellent — Low Glycemic & Nut-Free',
        reason: 'Olive oil healthy fats, low insulin spike, zero dairy, zero peanuts or tree nuts.',
        flagged: [],
      },
    },
  },
  {
    id: 'citrus_soda',
    name: 'Sparkling Citrus Energy Fizz',
    brand: 'VoltPulse',
    category: 'Sweetened Stimulant Beverage',
    priceInr: 65,
    score: 18,
    nova: 4,
    glycemic: 'High',
    ingredients: [
      'Carbonated Water',
      'High Fructose Corn Syrup',
      'Citric Acid',
      'Sodium Benzoate (INS 211)',
      'Ascorbic Acid (Vitamin C)',
      'Tartrazine (E102)',
      'Carmine (E120)',
    ],
    synergies: [
      'Benzene Formation Precursor: Sodium Benzoate + Ascorbic Acid under heat/UV storage.',
      'Pediatric Neuro-Dye Load: Tartrazine (E102) synthetic azo colour.',
    ],
    greenwashing: 'Highlighted as "Vitamin C Enriched Energy" while delivering 34g added sugar + E120 insect-derived dye.',
    swaps: [
      { name: 'Unsweetened Botanical Kombucha (Ginger-Free Mint)', store: 'Amazon', priceInr: 130, score: 88 },
    ],
    verdicts: {
      standard: {
        allowed: false,
        headline: 'Avoid — High Toxicology Penalty',
        reason: 'Contains benzene-precursor preservative pair, HFCS, synthetic azo dye, and insect-derived E120.',
        flagged: ['Sodium Benzoate', 'HFCS', 'Tartrazine (E102)', 'Carmine (E120)'],
      },
      jain: {
        allowed: false,
        headline: 'Cannot Eat — Contains E120 (Carmine)',
        reason: 'E120 Carmine is derived from crushed cochineal insects — strictly non-Jain.',
        flagged: ['Carmine (E120)'],
      },
      swaminarayan: {
        allowed: false,
        headline: 'Cannot Eat — Contains E120 (Carmine)',
        reason: 'E120 Carmine is insect-derived non-vegetarian red colourant.',
        flagged: ['Carmine (E120)'],
      },
      pcos_nut: {
        allowed: false,
        headline: 'Avoid — Severe Insulin Spike',
        reason: 'High Fructose Corn Syrup drives rapid insulin elevation & hepatic lipogenesis.',
        flagged: ['High Fructose Corn Syrup'],
      },
    },
  },
]

const DIET_MODES: Array<{ id: DietMode; label: string; tag: string }> = [
  { id: 'jain', label: 'Jain Diet', tag: 'No Onion · Garlic · Roots' },
  { id: 'swaminarayan', label: 'Swaminarayan', tag: 'No Onion · Garlic · Hing' },
  { id: 'pcos_nut', label: 'PCOS + Nut-Free', tag: 'Low-GI · Zero Nuts/Dairy' },
  { id: 'standard', label: 'Clinical Score', tag: 'NOVA · Synergies · Toxins' },
]

export default function LuxuryPreviewPage() {
  const [selectedProdId, setSelectedProdId] = useState<string>(PREVIEW_PRODUCTS[0].id)
  const [dietMode, setDietMode] = useState<DietMode>('jain')
  const [billingCycle, setBillingCycle] = useState<'monthly' | '6m' | 'yearly'>('monthly')
  const [agentGoal, setAgentGoal] = useState<string>('Find safe snacks under budget')
  const [agentConstraints, setAgentConstraints] = useState<Constraint[]>(['swaminarayan'])
  const [agentBudget, setAgentBudget] = useState<string>('150')
  const [agentEvaluated, setAgentEvaluated] = useState<EvaluatedProduct[]>(() =>
    GUARDIAN_SANDBOX_CATALOG.map((p) => evaluateDeterministicSafety(p, ['swaminarayan'], 150))
  )

  const guardianSandboxRef = useRef<HTMLDivElement>(null)

  const runGuardianLive = (nextConstraints = agentConstraints, nextBudget = agentBudget) => {
    const parsedBudget = nextBudget ? Number(nextBudget) : undefined
    const evaluated = GUARDIAN_SANDBOX_CATALOG.map((p) =>
      evaluateDeterministicSafety(
        p,
        nextConstraints,
        parsedBudget && Number.isFinite(parsedBudget) && parsedBudget > 0 ? parsedBudget : undefined
      )
    )
    setAgentEvaluated(evaluated)
  }

  const toggleAgentConstraint = (id: Constraint) => {
    setAgentConstraints((prev) => {
      const next = prev.includes(id)
        ? prev.length > 1
          ? prev.filter((c) => c !== id)
          : prev
        : [...prev, id]
      runGuardianLive(next, agentBudget)
      return next
    })
  }

  const heroRef = useRef<HTMLDivElement>(null)
  const mouseX = useMotionValue(0)
  const mouseY = useMotionValue(0)
  const smoothX = useSpring(mouseX, { stiffness: 180, damping: 28 })
  const smoothY = useSpring(mouseY, { stiffness: 180, damping: 28 })
  const spotlightBg = useMotionTemplate`radial-gradient(620px circle at ${smoothX}px ${smoothY}px, rgba(16,185,129, 0.13), transparent 72%)`

  const handleHeroMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!heroRef.current) return
    const rect = heroRef.current.getBoundingClientRect()
    mouseX.set(e.clientX - rect.left)
    mouseY.set(e.clientY - rect.top)
  }

  const product = PREVIEW_PRODUCTS.find((p) => p.id === selectedProdId) || PREVIEW_PRODUCTS[0]
  const verdict = product.verdicts[dietMode]

  const scoreColor =
    product.score >= 75
      ? '#10b981'
      : product.score >= 45
      ? '#f59e0b'
      : '#f43f5e'

  const pricingByCycle = {
    monthly: { standard: 49, pro: 149, super: 299, suffix: '/mo' },
    '6m': { standard: 269, pro: 799, super: 1499, suffix: '/6 mo' },
    yearly: { standard: 499, pro: 1299, super: 2499, suffix: '/yr' },
  }[billingCycle]

  return (
    <div className="relative min-h-screen bg-[#030406] text-white selection:bg-emerald-400 selection:text-black overflow-x-clip font-sans">
      {/* Global Precision Dot Matrix + Grain Overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage:
            'radial-gradient(rgba(16,185,129,0.22) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-10%,rgba(16,185,129,0.16),transparent)]"
      />

      {/* Floating Capsule Navigation */}
      <header className="sticky top-4 z-50 mx-auto max-w-6xl px-4">
        <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#080A0E]/80 px-4 py-2.5 backdrop-blur-2xl shadow-[0_20px_50px_rgba(0,0,0,0.65)]">
          <div className="flex items-center gap-3">
            <Link href="/preview" className="flex items-center gap-2.5 group">
              <div className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 p-[1px] shadow-[0_0_20px_rgba(16,185,129,0.45)]">
                <img
                  src="/logo_icon.jpg"
                  alt="ScanSafe"
                  className="h-full w-full rounded-[11px] object-cover"
                />
              </div>
              <span className="text-lg font-black tracking-tight">
                SCAN<span className="text-emerald-400">SAFE</span>
              </span>
            </Link>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Localhost Redesign Concept
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1 text-xs font-semibold text-zinc-400">
            <Link href="/scan" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-white/5 transition">
              Live Scanner
            </Link>
            <Link href="/guardian/agent" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-white/5 transition flex items-center gap-1.5">
              Guardian AI <span className="text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded font-mono">PRO</span>
            </Link>
            <Link href="/compare" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-white/5 transition">
              Compare
            </Link>
            <Link href="/pricing" className="px-3 py-1.5 rounded-lg hover:text-white hover:bg-white/5 transition">
              Pricing
            </Link>
            <Link href="/" className="px-3 py-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 transition">
              Current Home →
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/scan"
              className="group inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 px-4 py-2 text-xs font-black text-black shadow-[0_0_25px_rgba(16,185,129,0.4)] hover:brightness-110 transition"
            >
              Open Studio
              <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </Link>
          </div>
        </div>
      </header>

      {/* ================= HERO SPLIT: TYPOGRAPHY + INTERACTIVE HOLOGRAPHIC LAB ================= */}
      <section
        ref={heroRef}
        onMouseMove={handleHeroMouseMove}
        className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-14 pb-20 lg:pt-20 lg:pb-28"
      >
        {/* Mouse-following Laboratory Spotlight */}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-3xl transition-opacity duration-300"
          style={{ background: spotlightBg }}
        />

        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
          {/* Left Hero Column */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6 space-y-6"
          >
            <div className="inline-flex items-center gap-2.5 rounded-full border border-emerald-500/30 bg-[#0B1110]/80 px-3.5 py-1.5 text-[11px] font-bold tracking-wide text-emerald-300 shadow-[0_0_30px_rgba(16,185,129,0.15)]">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              <span>Evidence-Locked Food Toxicology &amp; Cultural Diet OS</span>
            </div>

            <h1 className="text-4xl sm:text-5xl xl:text-6xl font-black tracking-[-0.04em] leading-[1.02] text-white">
              Decode Every Packet.{' '}
              <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                Before One Bite.
              </span>
            </h1>

            <p className="text-sm sm:text-base text-zinc-400 max-w-xl leading-relaxed">
              Point your camera at any packaged food. ScanSafe combines Optical Vision OCR with a deterministic toxicology firewall — catching hidden{' '}
              <strong className="text-zinc-200">chemical synergies</strong>,{' '}
              <strong className="text-zinc-200">greenwashing</strong>,{' '}
              <strong className="text-emerald-300">Jain roots</strong>,{' '}
              <strong className="text-emerald-300">Swaminarayan onion/garlic/hing rules</strong>, and{' '}
              <strong className="text-zinc-200">15 clinical allergens</strong>.
            </p>

            {/* Interactive Action Strip */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/scan"
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 px-7 py-3.5 text-sm font-black text-black shadow-[0_0_40px_rgba(16,185,129,0.45)] hover:scale-[1.02] active:scale-[0.98] transition"
              >
                <Camera className="w-4 h-4 stroke-[2.5]" />
                Scan Product Label
              </Link>
              <Link
                href="/guardian/agent"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-6 py-3.5 text-sm font-bold text-white backdrop-blur-xl transition"
              >
                <Bot className="w-4 h-4 text-emerald-400" />
                Launch Guardian Agent
              </Link>
            </div>

            {/* Proof Metrics Bar */}
            <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 max-w-lg">
              <div>
                <div className="text-xl sm:text-2xl font-black text-white tracking-tight">0%</div>
                <div className="text-[11px] text-zinc-500 font-medium">LLM Guesswork on Allergens</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-emerald-400 tracking-tight">17+</div>
                <div className="text-[11px] text-zinc-500 font-medium">Jain, Swaminarayan &amp; Clinical Profiles</div>
              </div>
              <div>
                <div className="text-xl sm:text-2xl font-black text-white tracking-tight">₹49<span className="text-xs text-zinc-500 font-semibold">/mo</span></div>
                <div className="text-[11px] text-zinc-500 font-medium">Student-First India Plans</div>
              </div>
            </div>
          </motion.div>

          {/* Right Hero Column: Live Interactive Holographic Analyzer */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-6"
          >
            <div className="relative rounded-[28px] p-[1px] bg-gradient-to-b from-emerald-400/50 via-white/15 to-zinc-900 shadow-[0_30px_100px_rgba(16,185,129,0.16)]">
              <div className="relative rounded-[27px] bg-[#07090D]/95 p-5 sm:p-6 backdrop-blur-3xl overflow-hidden">
                {/* Continuous subtle laser sweep */}
                <motion.div
                  aria-hidden="true"
                  animate={{ top: ['4%', '94%', '4%'] }}
                  transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
                  className="pointer-events-none absolute inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent shadow-[0_0_18px_rgba(16,185,129,0.85)] z-20"
                />

                {/* Top Console Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-widest text-emerald-300">
                      Interactive X-Ray Simulator
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500">
                    Click packets &amp; diets below ↓
                  </span>
                </div>

                {/* Product Switcher Pills */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-4">
                  {PREVIEW_PRODUCTS.map((item) => {
                    const active = item.id === selectedProdId
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedProdId(item.id)}
                        className={`rounded-xl px-2.5 py-2 text-left transition border cursor-pointer ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-400/50 text-white shadow-[0_0_20px_rgba(16,185,129,0.15)]'
                            : 'bg-white/[0.03] border-white/5 text-zinc-400 hover:text-white hover:border-white/15'
                        }`}
                      >
                        <div className="text-[11px] font-bold truncate">{item.name}</div>
                        <div className="text-[10px] text-zinc-500 font-mono">₹{item.priceInr} · NOVA-{item.nova}</div>
                      </button>
                    )
                  })}
                </div>

                {/* Diet Profile Switcher */}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {DIET_MODES.map((dm) => {
                    const active = dm.id === dietMode
                    return (
                      <button
                        key={dm.id}
                        type="button"
                        onClick={() => setDietMode(dm.id)}
                        className={`relative rounded-xl px-3 py-1.5 text-xs font-bold transition border cursor-pointer ${
                          active
                            ? 'text-black bg-emerald-400 border-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.45)]'
                            : 'text-zinc-300 bg-zinc-900/80 border-white/10 hover:border-white/25'
                        }`}
                      >
                        <span>{dm.label}</span>
                      </button>
                    )
                  })}
                </div>

                {/* Animated Result Telemetry Stage */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${product.id}_${dietMode}`}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22 }}
                    className="mt-5 space-y-4"
                  >
                    {/* Header Gauge + Scores */}
                    <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/50 p-4">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                          {product.brand} · {product.category}
                        </div>
                        <h3 className="text-base sm:text-lg font-black text-white truncate mt-0.5">
                          {product.name}
                        </h3>
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          <span className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                            NOVA Group {product.nova}
                          </span>
                          <span className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                            Glycemic: {product.glycemic}
                          </span>
                        </div>
                      </div>

                      {/* Radial Score Ring */}
                      <div className="relative h-20 w-20 shrink-0 flex items-center justify-center">
                        <svg className="h-20 w-20 -rotate-90" viewBox="0 0 80 80">
                          <circle
                            cx="40"
                            cy="40"
                            r="32"
                            stroke="rgba(255,255,255,0.08)"
                            strokeWidth="6"
                            fill="none"
                          />
                          <motion.circle
                            cx="40"
                            cy="40"
                            r="32"
                            stroke={scoreColor}
                            strokeWidth="6"
                            strokeLinecap="round"
                            fill="none"
                            initial={{ strokeDasharray: '0 201' }}
                            animate={{ strokeDasharray: `${(product.score / 100) * 201} 201` }}
                            transition={{ duration: 0.6, ease: 'easeOut' }}
                          />
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center">
                          <span className="text-xl font-black" style={{ color: scoreColor }}>
                            {product.score}
                          </span>
                          <span className="text-[8px] font-mono text-zinc-500 uppercase">/100</span>
                        </div>
                      </div>
                    </div>

                    {/* Deterministic Diet Firewall Verdict Banner */}
                    <div
                      className={`rounded-2xl border p-4 flex items-start gap-3 ${
                        verdict.allowed
                          ? 'border-emerald-500/40 bg-emerald-950/30'
                          : 'border-rose-500/45 bg-rose-950/35 shadow-[0_0_30px_rgba(244,63,94,0.12)]'
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                          verdict.allowed
                            ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-400'
                            : 'bg-rose-500/20 border-rose-500/40 text-rose-400'
                        }`}
                      >
                        {verdict.allowed ? <ShieldCheck className="w-5 h-5" /> : <Ban className="w-5 h-5" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div
                          className={`text-xs font-black uppercase tracking-wide ${
                            verdict.allowed ? 'text-emerald-300' : 'text-rose-200'
                          }`}
                        >
                          {verdict.headline}
                        </div>
                        <p className="text-xs text-zinc-200/90 mt-1 leading-relaxed">
                          {verdict.reason}
                        </p>
                        {verdict.flagged.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2.5">
                            {verdict.flagged.map((f) => (
                              <span
                                key={f}
                                className="rounded-md bg-rose-500/20 border border-rose-500/35 px-2 py-0.5 text-[10px] font-mono font-bold text-rose-200"
                              >
                                ✕ {f}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Synergies & Clean Swap Footer */}
                    {(product.synergies.length > 0 || product.swaps.length > 0) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        {product.synergies.length > 0 && (
                          <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 p-3">
                            <div className="flex items-center gap-1.5 font-bold text-amber-300 text-[11px] mb-1">
                              <Flame className="w-3.5 h-3.5" /> Chemical Synergy Flag
                            </div>
                            <p className="text-[11px] text-amber-100/80 leading-relaxed">
                              {product.synergies[0]}
                            </p>
                          </div>
                        )}
                        {product.swaps.length > 0 && (
                          <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-3">
                            <div className="flex items-center gap-1.5 font-bold text-emerald-300 text-[11px] mb-1">
                              <ShoppingBag className="w-3.5 h-3.5" /> Clean Swap ({product.swaps[0].store})
                            </div>
                            <p className="text-[11px] text-zinc-200 font-semibold">
                              {product.swaps[0].name}
                            </p>
                            <p className="text-[10px] text-emerald-400 font-mono mt-0.5">
                              Score {product.swaps[0].score}/100 · ₹{product.swaps[0].priceInr}
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ================= BENTO ARCHITECTURE: CULTURAL + CLINICAL ENGINE ================= */}
      <section className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-emerald-400 font-bold">
              Clinical + Cultural Architecture
            </span>
            <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white mt-2">
              Every Ingredient Audited Beyond Calories.
            </h2>
          </div>
          <p className="text-sm text-zinc-400 max-w-md">
            Designed in Gujarat for real Indian &amp; global packaged foods — separating marketing claims from forensic evidence.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          {/* Card A: Jain vs Swaminarayan Diff */}
          <div className="md:col-span-7 rounded-3xl p-[1px] bg-gradient-to-br from-emerald-500/35 via-white/10 to-transparent">
            <div className="h-full rounded-[23px] bg-[#090B0F]/95 p-6 sm:p-7 backdrop-blur-xl flex flex-col justify-between gap-5">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300 mb-3">
                  Dual Observance Precision
                </div>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  Jain vs. Swaminarayan Rule Firewall
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1.5 leading-relaxed">
                  Generic apps lump all vegetarian tags together. ScanSafe separates exact cultural exclusions so you never eat hidden onion, garlic, potato, or hing by mistake.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-2xl border border-rose-500/25 bg-rose-950/20 p-3.5">
                  <div className="font-bold text-rose-300 mb-2">Blocked in Both</div>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    <li>✕ Onion &amp; Garlic Powder</li>
                    <li>✕ Shallots, Leeks, Scallions</li>
                    <li>✕ Eggs, Meat, Fish, Gelatin</li>
                    <li>✕ E120, E631, Alcohol</li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-amber-500/25 bg-amber-950/20 p-3.5">
                  <div className="font-bold text-amber-300 mb-2">Jain-Only Exclusions</div>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    <li>✕ Potato &amp; Potato Starch</li>
                    <li>✕ Carrot, Radish, Beetroot</li>
                    <li>✕ Ginger, Yam, Tapioca</li>
                    <li>✕ Honey, Mushrooms, Yeast</li>
                  </ul>
                </div>
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-3.5">
                  <div className="font-bold text-emerald-300 mb-2">Swaminarayan Nuance</div>
                  <ul className="space-y-1 text-[11px] text-zinc-300">
                    <li>✓ Potato &amp; Roots Allowed</li>
                    <li>✓ Ginger &amp; Turmeric Allowed</li>
                    <li>✕ Hing (Asafoetida) Flagged</li>
                    <li>✕ Red Lentil (Masoor) Flagged</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Card B: Guardian Autonomous Agent Live Preview */}
          <div className="md:col-span-5 rounded-3xl p-[1px] bg-gradient-to-br from-cyan-400/35 via-white/10 to-transparent">
            <div className="h-full rounded-[23px] bg-[#090B0F]/95 p-6 sm:p-7 backdrop-blur-xl flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/25 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-cyan-300">
                    <Bot className="w-3.5 h-3.5" /> Guardian AI Agent
                  </span>
                  <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-black text-amber-300">
                    PRO FEATURE
                  </span>
                </div>
                <h3 className="text-xl font-black text-white">
                  Autonomous Safe Shopping Researcher
                </h3>
                <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                  Give Guardian one shopping goal &amp; budget. It searches catalogs, runs deterministic allergen checks, and builds your vetted shortlist.
                </p>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/60 p-4 space-y-2.5 font-mono text-[11px]">
                <div className="flex items-center justify-between text-zinc-400">
                  <span>Mode: Deterministic Firewall</span>
                  <button
                    type="button"
                    onClick={() => {
                      runGuardianLive()
                      guardianSandboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }}
                    className="rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-2.5 py-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    Try Live Below ↓
                  </button>
                </div>
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center gap-2 text-zinc-300">
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Screening {GUARDIAN_SANDBOX_CATALOG.length} items · {agentConstraints.length} rule(s)</span>
                  </div>
                  <div className="flex items-center gap-2 text-rose-300">
                    <Ban className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>Excluded: {agentEvaluated.filter((p) => p.status === 'excluded').length} unsafe / over-budget</span>
                  </div>
                  <div className="flex items-center gap-2 text-emerald-300 font-bold">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Safe Shortlist: {agentEvaluated.filter((p) => p.status === 'candidate').length} verified match(es)</span>
                  </div>
                </div>
              </div>

              <Link
                href="/guardian/agent"
                className="inline-flex items-center justify-between rounded-xl border border-cyan-500/30 bg-cyan-500/10 hover:bg-cyan-500/20 px-4 py-2.5 text-xs font-bold text-cyan-200 transition"
              >
                <span>Open Interactive Guardian Agent</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>

          {/* Card C: 3 Compact Deep Capabilities */}
          {[
            {
              icon: Microscope,
              title: 'Chemical Synergy Engine',
              desc: 'Detects additive combinations like Sodium Benzoate + Vitamin C (benzene risk) or Southampton Six dyes.',
              accent: 'text-rose-400',
            },
            {
              icon: Eye,
              title: 'Anti-Greenwashing Detector',
              desc: 'Exposes deceptive front-of-pack "No Sugar" or "Natural" claims when hidden syrups or maltodextrin appear.',
              accent: 'text-amber-400',
            },
            {
              icon: GitCompare,
              title: 'Side-by-Side Nutrition Diff',
              desc: 'Compare two products per 100g cleanly to reveal sugar density, sodium spikes, and NOVA gaps.',
              accent: 'text-emerald-400',
            },
          ].map((feat) => {
            const Icon = feat.icon
            return (
              <div
                key={feat.title}
                className="md:col-span-4 rounded-2xl border border-white/10 bg-[#090B0F]/90 p-5 hover:border-emerald-500/35 transition group"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] border border-white/10 mb-3.5 group-hover:scale-105 transition">
                  <Icon className={`w-5 h-5 ${feat.accent}`} />
                </div>
                <h4 className="text-sm font-bold text-white">{feat.title}</h4>
                <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">{feat.desc}</p>
              </div>
            )
          })}
        </div>
      </section>

      {/* ================= INTERACTIVE GUARDIAN AGENT LIVE SANDBOX ================= */}
      <section
        id="try-guardian"
        ref={guardianSandboxRef}
        className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14"
      >
        <div className="rounded-[28px] p-[1px] bg-gradient-to-b from-cyan-400/40 via-emerald-500/25 to-zinc-900 shadow-[0_24px_90px_rgba(6,182,212,0.12)]">
          <div className="rounded-[27px] bg-[#07090E]/95 p-6 sm:p-8 backdrop-blur-2xl space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-300 mb-2">
                  <Bot className="w-3.5 h-3.5" /> Interactive Guardian Agent Sandbox
                </div>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                  Try Guardian Agent Live Right Here
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
                  Toggle any dietary rules and set a ₹ budget — Guardian runs ScanSafe&apos;s real deterministic verifier live across 6 grocery products and explains what you can eat vs. why unsafe items are blocked.
                </p>
              </div>
              <Link
                href="/guardian/agent"
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-4 py-2.5 text-xs font-bold text-emerald-200 transition shrink-0 self-start md:self-auto"
              >
                Open Full Pro Workspace <ArrowUpRight className="w-4 h-4" />
              </Link>
            </div>

            {/* Interactive Controls */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
              <div className="lg:col-span-5">
                <label className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block mb-1.5">
                  Shopping Mission / Goal
                </label>
                <input
                  type="text"
                  value={agentGoal}
                  onChange={(e) => setAgentGoal(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-xs sm:text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="lg:col-span-3">
                <label className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 block mb-1.5">
                  Max Budget (INR ₹)
                </label>
                <input
                  type="number"
                  min="10"
                  value={agentBudget}
                  onChange={(e) => {
                    setAgentBudget(e.target.value)
                    runGuardianLive(agentConstraints, e.target.value)
                  }}
                  className="w-full rounded-xl border border-white/10 bg-black/70 px-3.5 py-2.5 text-xs sm:text-sm text-white focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <div className="lg:col-span-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => runGuardianLive()}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2.5 text-xs sm:text-sm font-black text-black shadow-[0_0_25px_rgba(16,185,129,0.3)] hover:brightness-110 transition cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  Run Guardian Filter
                </button>
              </div>
            </div>

            {/* Constraint Pills */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-mono text-zinc-500 mr-1">Active Rules:</span>
              {GUARDIAN_CONSTRAINT_CHOICES.map((c) => {
                const active = agentConstraints.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleAgentConstraint(c.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold border transition cursor-pointer ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                        : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white hover:border-white/25'
                    }`}
                  >
                    {active ? '✓ ' : ''}{c.label}
                  </button>
                )
              })}
            </div>

            {/* Evaluated Products Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {agentEvaluated.map((item) => {
                const isSafe = item.status === 'candidate'
                const isExcluded = item.status === 'excluded'
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition ${
                      isSafe
                        ? 'border-emerald-500/45 bg-emerald-950/20'
                        : isExcluded
                        ? 'border-rose-500/35 bg-rose-950/20'
                        : 'border-amber-500/35 bg-amber-950/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-white leading-snug">{item.name}</h4>
                          <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                            ₹{item.price} {item.currency} · {item.evidenceSource}
                          </p>
                        </div>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider shrink-0 border ${
                            isSafe
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : isExcluded
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}
                        >
                          {isSafe ? 'Safe Buy' : isExcluded ? 'Cannot Eat' : 'Review'}
                        </span>
                      </div>
                      <ul className="mt-3 space-y-1 text-[11px] text-zinc-300">
                        {item.reasons.slice(0, 2).map((reason, idx) => (
                          <li key={idx} className="leading-relaxed">
                            • {reason}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {isSafe && (
                      <div className="flex items-center gap-2 pt-2 border-t border-white/10 text-[10px] font-bold">
                        <a
                          href={`https://blinkit.com/s/?q=${encodeURIComponent(item.name)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-yellow-400/15 border border-yellow-400/30 px-2.5 py-1 text-yellow-200 hover:bg-yellow-400/25"
                        >
                          Blinkit <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <a
                          href={`https://www.zeptonow.com/search?q=${encodeURIComponent(item.name)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-purple-400/15 border border-purple-400/30 px-2.5 py-1 text-purple-200 hover:bg-purple-400/25"
                        >
                          Zepto <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* ================= PRICING SECTION PREVIEW ================= */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <span className="text-[11px] font-mono uppercase tracking-[0.22em] text-emerald-400 font-bold">
            Transparent Student-First Pricing
          </span>
          <h2 className="text-3xl sm:text-4xl font-black tracking-tight text-white mt-2">
            Start Free for 7 Days. Upgrade Only If You Love It.
          </h2>
          <p className="text-xs sm:text-sm text-zinc-400 mt-2">
            Every new user gets 5 free scans valid for 7 days. Unlocks Guardian Agent on Pro &amp; Super.
          </p>

          {/* Segmented Cycle Selector */}
          <div className="mt-6 inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-[#0B0D12] p-1.5">
            {(
              [
                { id: 'monthly', label: 'Monthly' },
                { id: '6m', label: '6 Months · SAVE' },
                { id: 'yearly', label: '1 Year · BEST VALUE' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBillingCycle(opt.id)}
                className={`relative rounded-xl px-4 py-2 text-xs font-bold transition cursor-pointer ${
                  billingCycle === opt.id ? 'text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {billingCycle === opt.id && (
                  <motion.span
                    layoutId="previewBillingTab"
                    transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-white"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Standard */}
          <div className="rounded-3xl border border-white/10 bg-[#090B0F]/90 p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <span className="text-lg font-black text-white">Standard</span>
                <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                  Student Friendly
                </span>
              </div>
              <div className="text-4xl font-black text-white">
                ₹{pricingByCycle.standard}
                <span className="text-sm text-zinc-500 font-medium">{pricingByCycle.suffix}</span>
              </div>
              <p className="text-xs text-zinc-400 mt-2">20 High-Precision Scans/month</p>
              <ul className="mt-6 space-y-2.5 text-xs text-zinc-300">
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Jain &amp; Swaminarayan Diet Firewall</li>
                <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Synergies &amp; Greenwashing Audit</li>
                <li className="flex items-center gap-2 text-zinc-500"><Lock className="w-3.5 h-3.5" /> Guardian Agent excluded</li>
              </ul>
            </div>
            <Link
              href="/pricing"
              className="mt-7 block text-center rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 py-3 text-xs font-bold text-white transition"
            >
              View Plan Details
            </Link>
          </div>

          {/* Pro (Highlighted) */}
          <div className="rounded-3xl p-[1.5px] bg-gradient-to-b from-emerald-400 via-teal-500/60 to-zinc-900 shadow-[0_25px_80px_rgba(16,185,129,0.2)]">
            <div className="h-full rounded-[22px] bg-[#070B0A] p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-lg font-black text-white flex items-center gap-1.5">
                    <Zap className="w-4 h-4 text-emerald-400" /> Pro
                  </span>
                  <span className="rounded-full bg-emerald-500 px-2.5 py-0.5 text-[10px] font-black text-black">
                    MOST POPULAR
                  </span>
                </div>
                <div className="text-4xl font-black text-white">
                  ₹{pricingByCycle.pro}
                  <span className="text-sm text-zinc-400 font-medium">{pricingByCycle.suffix}</span>
                </div>
                <p className="text-xs text-emerald-300 font-semibold mt-2">
                  40 Scans/mo + Autonomous Guardian Agent
                </p>
                <ul className="mt-6 space-y-2.5 text-xs text-zinc-200">
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Includes Guardian AI Shopping Agent</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> PCOS, Renal &amp; Pediatric Profiles</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-400" /> Clean Swaps &amp; Side-by-Side Compare</li>
                </ul>
              </div>
              <Link
                href="/pricing"
                className="mt-7 block text-center rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 py-3 text-xs font-black text-black shadow-[0_0_25px_rgba(16,185,129,0.35)] hover:brightness-110 transition"
              >
                Choose Pro Plan
              </Link>
            </div>
          </div>

          {/* Super */}
          <div className="rounded-3xl p-[1px] bg-gradient-to-b from-amber-400/50 via-amber-500/20 to-zinc-900">
            <div className="h-full rounded-[23px] bg-[#0B0A07] p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-lg font-black text-white flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-amber-400" /> Super
                  </span>
                  <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-black">
                    UNLIMITED
                  </span>
                </div>
                <div className="text-4xl font-black text-white">
                  ₹{pricingByCycle.super}
                  <span className="text-sm text-zinc-400 font-medium">{pricingByCycle.suffix}</span>
                </div>
                <p className="text-xs text-amber-300 font-semibold mt-2">
                  Unlimited Scans + Unlimited Guardian Runs
                </p>
                <ul className="mt-6 space-y-2.5 text-xs text-zinc-200">
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> Unrestricted Family Food Scanning</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> Unlimited Guardian Shortlists &amp; History</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-amber-400" /> Priority Vision Engine &amp; VIP Support</li>
                </ul>
              </div>
              <Link
                href="/pricing"
                className="mt-7 block text-center rounded-xl border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 py-3 text-xs font-black text-amber-200 transition"
              >
                Go Unlimited
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom Preview Notice Bar */}
      <footer className="relative z-10 border-t border-white/10 bg-black/80 py-8 px-4">
        <div className="mx-auto max-w-6xl flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-400" />
            <span>
              <strong className="text-zinc-200">ScanSafe Localhost Flagship Preview (`/preview`)</strong> — Production `/` untouched until approved.
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/scan" className="text-emerald-400 hover:underline font-semibold">Test Live Scanner</Link>
            <Link href="/guardian/agent" className="text-zinc-300 hover:underline">Guardian Agent</Link>
            <Link href="/" className="text-zinc-400 hover:underline">Compare Current Home</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
