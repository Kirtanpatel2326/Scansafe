'use client'

import React, { useState, useMemo, useEffect, useRef } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Ban,
  Bookmark,
  Bot,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  GitCompare,
  Globe,
  History,
  LogIn,
  LogOut,
  Mic,
  MicOff,
  Moon,
  Plus,
  RefreshCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Users,
  Volume2,
  X,
} from 'lucide-react'
import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import { stripDietaryQueryModifiers } from '@/lib/guardian-agent/orchestrator/planner'
import type { Constraint, ProductEvidence } from '@/lib/guardian-agent/orchestrator/types'
import {
  evaluateProductForFamily,
  SUPPORTED_ALLERGY_OPTIONS,
  SUPPORTED_DIET_PREF_OPTIONS,
  type FamilyMemberProfile,
} from '@/lib/family-shield'
import {
  parseGuardianNaturalLanguageRequest,
  buildGuardianConflictExplanation,
} from '@/lib/guardian-conversational'
import { compressImageFile } from '@/lib/image-compress'
import {
  getAllPacks,
  getIndiaPlansByCycle,
  getInternationalPlansByCycle,
  convertUsdToLocalCurrency,
  LIVE_PAYMENTS_ENABLED,
  type CurrencyConfig,
} from '@/lib/plans'
import {
  APP_LANGUAGES,
  COMPARE_HEALTH_PROFILES,
  DEMO_PRODUCT_REGISTRY,
  formatNutrientMetric,
  type AppProductRecord,
  type SafetyStatus,
} from '@/lib/app-preview-data'
import { createSpeechController, startSpeechPlayback, stopSpeechPlayback } from '@/lib/tts-player'

// ============================================================================
// COBALT BLUE BIOMETRIC SCORE RING (NEVER INVENTS FALLBACK SCORES)
// ============================================================================
export function AppScoreRing({
  score,
  status,
  size = 58,
  isLight = false,
}: {
  score: number | null
  status?: SafetyStatus
  size?: number
  isLight?: boolean
}) {
  const stroke = Math.max(4, Math.round(size * 0.088))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r

  const isUnavailable = score === null || !Number.isFinite(score)
  const boundedScore = isUnavailable ? 0 : Math.max(0, Math.min(100, score))
  const offset = isUnavailable ? c : c - (boundedScore / 100) * c

  // Precedence: Explicit danger overrides numeric score
  const ringColor = isUnavailable
    ? isLight
      ? '#94A3B8'
      : '#64748B'
    : status === 'danger' || boundedScore < 45
    ? '#FB7185'
    : status === 'caution' || boundedScore < 75
    ? '#F59E0B'
    : '#059669'

  return (
    <div className="relative flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg className="-rotate-90" width={size} height={size}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={isLight ? 'rgba(9,21,46,0.1)' : 'rgba(221,234,255,0.1)'}
          strokeWidth={stroke}
        />
        {!isUnavailable && (
          <motion.circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={ringColor}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            initial={{ strokeDashoffset: c }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className={`font-black leading-none tabular-nums ${isLight ? 'text-[#040B08]' : 'text-white'}`}
          style={{ fontSize: isUnavailable ? Math.round(size * 0.25) : Math.round(size * 0.32) }}
        >
          {isUnavailable ? '--' : boundedScore}
        </span>
        <span
          className={`text-[7px] font-bold uppercase tracking-widest mt-0.5 ${
            isLight ? 'text-slate-500' : 'text-[#9BB8AA]'
          }`}
        >
          {isUnavailable ? 'N/A' : status === 'danger' ? 'ALERT' : 'SCORE'}
        </span>
      </div>
    </div>
  )
}

export interface NutritionLogEntry {
  id: string
  scan_id?: string | null
  product_name: string
  brand?: string | null
  servings: number
  calories: number | null
  sugar_g: number | null
  protein_g: number | null
  sodium_mg: number | null
  fiber_g: number | null
  saturated_fat_g: number | null
  logged_at: string
}

export interface ShoppingListItem {
  id: string
  name: string
  brand?: string
  estimatedPrice: number | null
  purchased: boolean
  familySafe?: boolean
  note?: string
}

// ============================================================================
// 1. HOME TAB (PERSONALIZED, CLEAN EMPTY STATE OR EXPLICIT DEMO MODE)
// ============================================================================
interface AppHomePanelProps {
  userName: string | null
  isSignedIn: boolean
  planLabel: string
  creditsCount: number
  isDemoMode: boolean
  onToggleDemoMode: (enable: boolean) => void
  familyMembers: FamilyMemberProfile[]
  recentProducts: AppProductRecord[]
  nutritionLogs: NutritionLogEntry[]
  isRunningSample?: boolean
  isLight?: boolean
  onTrySampleDemo: () => void
  onLaunchScanner: () => void
  onOpenFamilyVault: () => void
  onLaunchGuardianWithGoal: (goal: string, constraints: Constraint[], currency: 'INR' | 'AED' | 'USD' | 'GBP', budget: string) => void
  onInspectProduct: (id: string) => void
  onTap: () => void
}

export function AppHomePanel({
  userName,
  isSignedIn,
  planLabel,
  creditsCount,
  isDemoMode,
  onToggleDemoMode,
  familyMembers,
  recentProducts,
  nutritionLogs,
  isRunningSample = false,
  isLight = false,
  onTrySampleDemo,
  onLaunchScanner,
  onOpenFamilyVault,
  onLaunchGuardianWithGoal,
  onInspectProduct,
  onTap,
}: AppHomePanelProps) {
  const cardBg = isLight ? 'bg-white border-slate-200' : 'bg-[#071710]/85 border-[#D1FAE5]/12'
  const subText = isLight ? 'text-slate-600' : 'text-[#9BB8AA]'
  const headingText = isLight ? 'text-[#040B08]' : 'text-white'

  // Today consumed summary (explicitly separate from scans!)
  const todayStr = new Date().toISOString().slice(0, 10)
  const todaysConsumed = useMemo(
    () => nutritionLogs.filter((l) => String(l.logged_at || '').startsWith(todayStr)),
    [nutritionLogs, todayStr]
  )
  const consumedSummary = useMemo(() => {
    const cal = todaysConsumed.reduce((acc, l) => acc + (typeof l.calories === 'number' ? l.calories * l.servings : 0), 0)
    const sug = todaysConsumed.reduce((acc, l) => acc + (typeof l.sugar_g === 'number' ? l.sugar_g * l.servings : 0), 0)
    const pro = todaysConsumed.reduce((acc, l) => acc + (typeof l.protein_g === 'number' ? l.protein_g * l.servings : 0), 0)
    return {
      count: todaysConsumed.length,
      calories: todaysConsumed.some((l) => l.calories !== null) ? Math.round(cal) : null,
      sugar: todaysConsumed.some((l) => l.sugar_g !== null) ? Number(sug.toFixed(1)) : null,
      protein: todaysConsumed.some((l) => l.protein_g !== null) ? Number(pro.toFixed(1)) : null,
    }
  }, [todaysConsumed])

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      {/* GREETING + ACCOUNT SUMMARY */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <p className={`text-xs font-medium ${subText}`}>
            {isSignedIn && userName ? `Welcome back, ${userName}` : 'ScanSafe 2.0 · Guardian Intelligence'}
          </p>
          <h1 className={`text-[21px] font-black tracking-tight leading-tight mt-0.5 ${headingText}`}>
            Clear Label Intelligence
          </h1>
        </div>
        <button
          type="button"
          onClick={() => {
            onTap()
            onOpenFamilyVault()
          }}
          className={`rounded-2xl border px-3 py-1.5 text-right shrink-0 cursor-pointer ${cardBg}`}
        >
          <div className="text-[9px] font-bold uppercase tracking-wider text-[#10B981]">
            {planLabel} · {isSignedIn ? `${creditsCount} Cr` : 'Guest'}
          </div>
          <div className={`text-xs font-black ${headingText}`}>
            {familyMembers.length} {familyMembers.length === 1 ? 'Profile' : 'Profiles'}
          </div>
        </button>
      </div>

      {/* PRIMARY SCAN HERO */}
      <div className="rounded-[26px] bg-gradient-to-br from-[#071710] via-[#0A2318] to-[#05120C] border border-[#10B981]/30 p-5 space-y-4 text-white shadow-[0_18px_40px_rgba(4,11,8,0.45)]">
        <div className="space-y-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/20 border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#D1FAE5]">
            <Sparkles className="w-3 h-3 text-[#10B981]" /> ScanSafe Vision + Guardian AI
          </span>
          <h2 className="text-[17px] font-black leading-snug">
            Verify ingredients, allergens, nutrition, and honest swaps before you buy.
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onTap()
              onLaunchScanner()
            }}
            className="rounded-2xl bg-[#059669] hover:bg-[#10B981] py-3 px-3 text-xs font-black text-white flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
          >
            <Camera className="w-4 h-4" />
            <span>Scan Product</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onTap()
              onLaunchGuardianWithGoal('Find Swaminarayan-friendly snacks under ₹200', ['swaminarayan'], 'INR', '200')
            }}
            className="rounded-2xl bg-white/10 hover:bg-white/15 border border-[#D1FAE5]/20 py-3 px-3 text-xs font-bold text-white flex items-center justify-center gap-2 cursor-pointer transition active:scale-[0.98]"
          >
            <Bot className="w-4 h-4 text-[#10B981]" />
            <span>Ask Guardian AI</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
          <button
            type="button"
            disabled={isRunningSample}
            onClick={() => {
              onTap()
              onTrySampleDemo()
            }}
            className="text-[11px] font-bold text-[#D1FAE5] hover:text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isRunningSample ? <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#10B981]" /> : <Activity className="w-3.5 h-3.5 text-[#10B981]" />}
            <span>{isRunningSample ? 'Running Demo Scan…' : 'Try Guest Sample (0 Credits)'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onTap()
              onToggleDemoMode(!isDemoMode)
            }}
            className={`rounded-full px-2.5 py-1 text-[10px] font-bold border cursor-pointer transition ${
              isDemoMode
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                : 'bg-white/5 border-white/15 text-[#9BB8AA] hover:text-white'
            }`}
          >
            {isDemoMode ? 'Demo Mode: ON' : 'Demo Showcase'}
          </button>
        </div>
      </div>

      {/* CONSUMED NUTRITION SUMMARY (SEPARATED FROM SCANS) */}
      <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
        <div className="flex items-center justify-between">
          <div>
            <div className={`text-xs font-black ${headingText}`}>Consumed Today</div>
            <p className={`text-[10.5px] ${subText}`}>Logged consumption only (separate from scanned items)</p>
          </div>
          <span className="rounded-full bg-[#059669]/15 border border-[#10B981]/30 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981] whitespace-nowrap shrink-0">
            {consumedSummary.count} logged
          </span>
        </div>

        {consumedSummary.count === 0 ? (
          <p className={`text-xs ${subText}`}>
            No consumed foods logged today. Open any scanned item and tap &ldquo;Log as Consumed&rdquo; to track intake.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className={`rounded-xl p-2 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/60 border-white/10'}`}>
              <div className={`text-[10px] ${subText}`}>Calories</div>
              <div className={`text-sm font-black tabular-nums ${headingText}`}>{formatNutrientMetric(consumedSummary.calories, ' kcal')}</div>
            </div>
            <div className={`rounded-xl p-2 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/60 border-white/10'}`}>
              <div className={`text-[10px] ${subText}`}>Sugar</div>
              <div className={`text-sm font-black tabular-nums ${headingText}`}>{formatNutrientMetric(consumedSummary.sugar, 'g')}</div>
            </div>
            <div className={`rounded-xl p-2 border ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/60 border-white/10'}`}>
              <div className={`text-[10px] ${subText}`}>Protein</div>
              <div className={`text-sm font-black tabular-nums ${headingText}`}>{formatNutrientMetric(consumedSummary.protein, 'g')}</div>
            </div>
          </div>
        )}
      </div>

      {/* RECENT SCANS (EMPTY BY DEFAULT UNTIL SCANNED OR EXPLICIT DEMO) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h3 className={`text-xs font-bold ${headingText}`}>
            Recent Scans {isDemoMode && <span className="text-amber-400">(Demo Fixtures)</span>}
          </h3>
          <span className="text-[11px] font-semibold text-[#10B981]">{recentProducts.length} items</span>
        </div>

        {recentProducts.length === 0 ? (
          <div className={`rounded-[22px] border p-5 text-center space-y-2.5 ${cardBg}`}>
            <p className={`text-xs ${subText}`}>
              Your scan history is clean. Scan a barcode, upload a package label photo, or turn on Demo Mode to inspect curated fixtures.
            </p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={onLaunchScanner}
                className="rounded-xl bg-[#059669] px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Open Scanner
              </button>
              <button
                type="button"
                onClick={() => onToggleDemoMode(true)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold cursor-pointer ${
                  isLight ? 'border-slate-300 text-slate-700' : 'border-white/15 text-[#D1FAE5]'
                }`}
              >
                Load Demo Items
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {recentProducts.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onTap()
                  onInspectProduct(item.id)
                }}
                className={`rounded-[22px] border p-3.5 text-left space-y-2.5 transition cursor-pointer hover:border-[#10B981]/50 ${cardBg}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <AppScoreRing score={item.score} status={item.status} size={46} isLight={isLight} />
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold border ${
                      item.status === 'danger'
                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                        : item.status === 'insufficient_evidence'
                        ? 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                        : item.status === 'caution'
                        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        : 'bg-[#059669]/15 text-[#10B981] border-[#10B981]/35'
                    }`}
                  >
                    {item.status === 'danger'
                      ? 'Concern'
                      : item.status === 'insufficient_evidence'
                      ? 'Unrated'
                      : item.status === 'caution'
                      ? 'Caution'
                      : 'Favorable'}
                  </span>
                </div>
                <div>
                  <div className={`text-[9.5px] font-semibold truncate ${subText}`}>{item.brand}</div>
                  <div className={`text-xs font-bold leading-snug line-clamp-2 mt-0.5 ${headingText}`}>{item.name}</div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* GUARDIAN AI CONVERSATIONAL QUICK PROMPTS */}
      <div className={`rounded-[24px] border p-4 space-y-2.5 ${cardBg}`}>
        <div className="flex items-center justify-between">
          <span className={`text-xs font-bold flex items-center gap-1.5 ${headingText}`}>
            <Bot className="w-4 h-4 text-[#10B981]" /> Guardian AI Assistant
          </span>
          <span className={`text-[10px] font-semibold ${subText}`}>Deterministic Rules</span>
        </div>
        {[
          { label: 'Find eggless white chocolate similar to Toblerone', q: 'Find eggless white chocolate similar to Toblerone', c: ['egg'] as Constraint[], cur: 'INR' as const, b: '500' },
          { label: 'Find Swaminarayan-friendly snacks under ₹200', q: 'Find Swaminarayan-friendly snacks under ₹200', c: ['swaminarayan'] as Constraint[], cur: 'INR' as const, b: '200' },
          { label: 'Find vegetarian protein products without milk', q: 'Find vegetarian protein products without milk', c: ['milk'] as Constraint[], cur: 'INR' as const, b: '400' },
        ].map((g) => (
          <button
            key={g.label}
            type="button"
            onClick={() => {
              onTap()
              onLaunchGuardianWithGoal(g.q, g.c, g.cur, g.b)
            }}
            className={`w-full rounded-xl border px-3 py-2.5 flex items-center justify-between text-left text-xs cursor-pointer transition hover:border-[#10B981]/50 ${
              isLight ? 'bg-slate-50 border-slate-200 text-slate-800' : 'bg-[#040B08]/60 border-white/10 text-[#D1FAE5]'
            }`}
          >
            <span className="truncate pr-2">{g.label}</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
          </button>
        ))}
      </div>
    </motion.div>
  )
}

// ============================================================================
// 2. GUARDIAN AI 2.0 (MULTI-TURN NL CONCIERGE, VOICE, FAMILY & SAVED THREADS)
// ============================================================================
const GUARDIAN_CRITERIA: Array<{ id: Constraint; short: string }> = [
  { id: 'halal', short: 'Halal' },
  { id: 'jain', short: 'Jain Diet' },
  { id: 'swaminarayan', short: 'Swaminarayan' },
  { id: 'peanut', short: 'Peanut-Free' },
  { id: 'tree_nut', short: 'Tree Nut-Free' },
  { id: 'milk', short: 'Dairy-Free' },
  { id: 'egg', short: 'Egg-Free' },
  { id: 'soy', short: 'Soy-Free' },
  { id: 'wheat', short: 'Wheat-Free' },
  { id: 'gluten', short: 'Gluten-Free' },
  { id: 'sesame', short: 'Sesame-Free' },
  { id: 'crustacean', short: 'Crustacean-Free' },
  { id: 'fish', short: 'Fish-Free' },
  { id: 'mustard', short: 'Mustard-Free' },
  { id: 'celery', short: 'Celery-Free' },
  { id: 'lupin', short: 'Lupin-Free' },
  { id: 'mollusc', short: 'Mollusc-Free' },
  { id: 'sulphite', short: 'Sulphite-Free' },
]

interface GuardianEvaluatedItem {
  id: string
  name: string
  brand?: string
  price: number | null
  currency: 'INR' | 'AED' | 'USD' | 'GBP'
  evidenceSource: string
  sourceType?: string
  status: 'candidate' | 'excluded' | 'needs_review'
  reasons: string[]
  uncertaintyScore?: number
  sourceUrl?: string
}

interface GuardianAgentReport {
  runId: string
  mode: string
  sourceMode: string
  plan: string[]
  shortlist: string[]
  saved: boolean
  retrievalError?: string | null
  steps: Array<{ id: number; tool: string; status: string; description: string; durationMs: number }>
  products: GuardianEvaluatedItem[]
}

interface GuardianChatTurn {
  id: string
  role: 'user' | 'assistant'
  text: string
  createdAt: string
  followUps?: string[]
  uncertaintyNote?: string
  evaluatedItems?: GuardianEvaluatedItem[]
  agentReport?: GuardianAgentReport
}

interface AppGuardianPanelProps {
  goal: string
  onGoalChange: (val: string) => void
  constraints: Constraint[]
  onSetConstraints: (next: Constraint[]) => void
  budget: string
  onBudgetChange: (val: string) => void
  currency: 'INR' | 'AED' | 'USD' | 'GBP'
  onCurrencyChange: (val: 'INR' | 'AED' | 'USD') => void
  isSignedIn: boolean
  accessToken?: string | null
  lang: string
  familyMembers: FamilyMemberProfile[]
  activeProduct: AppProductRecord | null
  isLight?: boolean
  onNotify: (msg: string) => void
  onTap: () => void
}

export function AppGuardianPanel({
  goal,
  onGoalChange,
  constraints,
  onSetConstraints,
  budget,
  onBudgetChange,
  currency,
  onCurrencyChange,
  isSignedIn,
  accessToken,
  lang,
  familyMembers,
  activeProduct,
  isLight = false,
  onNotify,
  onTap,
}: AppGuardianPanelProps) {
  const cardBg = isLight ? 'bg-white border-slate-200' : 'bg-[#071710]/85 border-[#D1FAE5]/12'
  const subText = isLight ? 'text-slate-600' : 'text-[#9BB8AA]'
  const headingText = isLight ? 'text-[#040B08]' : 'text-white'

  const [messages, setMessages] = useState<GuardianChatTurn[]>([])
  const [familyAware, setFamilyAware] = useState(true)
  const [memoryApproved, setMemoryApproved] = useState(true)
  const [showCustomize, setShowCustomize] = useState(false)
  const [showSavedConvos, setShowSavedConvos] = useState(false)
  const [savedConversations, setSavedConversations] = useState<Array<{ id: string; title: string; updated_at?: string; messages: GuardianChatTurn[] }>>([])

  const [isRunning, setIsRunning] = useState(false)
  const [progressText, setProgressText] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isListeningVoice, setIsListeningVoice] = useState(false)
  const [showAttachEvidence, setShowAttachEvidence] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualIngredients, setManualIngredients] = useState('')
  const [manualAllergens, setManualAllergens] = useState('')
  const [manualPrice, setManualPrice] = useState('')
  const [attachedProducts, setAttachedProducts] = useState<ProductEvidence[]>([])
  const [expandedTraceIds, setExpandedTraceIds] = useState<Record<string, boolean>>({})
  const abortCtrlRef = useRef<AbortController | null>(null)
  const speechCtrlRef = useRef(createSpeechController())
  const labelUploadRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    // Load local or cloud saved conversations
    if (isSignedIn) {
      fetch('/api/guardian/conversations')
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.conversations) setSavedConversations(data.conversations)
        })
        .catch(() => {})
    } else if (typeof window !== 'undefined') {
      try {
        const local = localStorage.getItem('scansafe_guardian_conversations_v2')
        if (local) setSavedConversations(JSON.parse(local))
      } catch {}
    }
    return () => {
      abortCtrlRef.current?.abort()
      stopSpeechPlayback(speechCtrlRef.current)
    }
  }, [isSignedIn])

  const effectiveConstraints = useMemo(() => {
    const merged = new Set<Constraint>(constraints)
    if (familyAware) {
      for (const m of familyMembers) {
        for (const a of m.allergies) {
          const lower = a.toLowerCase()
          if (GUARDIAN_CRITERIA.some((g) => g.id === lower)) merged.add(lower as Constraint)
        }
        for (const d of m.dietaryPreferences) {
          const lower = d.toLowerCase()
          if (GUARDIAN_CRITERIA.some((g) => g.id === lower)) merged.add(lower as Constraint)
        }
      }
    }
    return Array.from(merged)
  }, [constraints, familyAware, familyMembers])

  const toggleRule = (id: Constraint) => {
    onTap()
    onSetConstraints(constraints.includes(id) ? constraints.filter((c) => c !== id) : [...constraints, id])
  }

  const handleVoiceInput = () => {
    onTap()
    const SR =
      typeof window !== 'undefined'
        ? (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).SpeechRecognition ||
          (window as unknown as { SpeechRecognition?: any; webkitSpeechRecognition?: any }).webkitSpeechRecognition
        : null

    if (!SR) {
      setErrorMsg('Browser speech recognition is not supported here — type your question directly.')
      return
    }
    try {
      const rec = new SR()
      rec.lang = lang === 'hi' ? 'hi-IN' : lang === 'gu' ? 'gu-IN' : 'en-US'
      rec.interimResults = false
      rec.onstart = () => setIsListeningVoice(true)
      rec.onend = () => setIsListeningVoice(false)
      rec.onerror = () => {
        setIsListeningVoice(false)
        setErrorMsg('Microphone permission denied or no speech detected.')
      }
      rec.onresult = (evt: any) => {
        const transcript = evt?.results?.[0]?.[0]?.transcript || ''
        if (transcript) onGoalChange(transcript)
      }
      rec.start()
    } catch {
      setErrorMsg('Could not start voice microphone input.')
    }
  }

  const cancelRun = () => {
    abortCtrlRef.current?.abort()
    setIsRunning(false)
    setProgressText('')
    setErrorMsg('Request cancelled cleanly.')
  }

  const runConversationalQuery = async (customQuery?: string) => {
    const rawGoal = (customQuery ?? goal).trim()
    const inputText = rawGoal || (attachedProducts.length > 0 ? `Verify attached label ${attachedProducts[0].name}` : '')
    if (!inputText) return
    onTap()
    setErrorMsg(null)
    setIsRunning(true)

    const userTurn: GuardianChatTurn = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: inputText,
      createdAt: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, userTurn])

    const parsed = parseGuardianNaturalLanguageRequest(inputText, currency)
    const inferredExtra: Constraint[] = []
    if (parsed.extractedExtraTerms.includes('onion') || parsed.extractedExtraTerms.includes('garlic')) {
      inferredExtra.push('jain')
    }
    if (parsed.extractedExtraTerms.includes('vegetarian')) {
      inferredExtra.push('egg')
    }

    const mergedConstraints = Array.from(
      new Set<Constraint>([...effectiveConstraints, ...parsed.extractedConstraints, ...inferredExtra])
    )
    const activeConstraints: Constraint[] = mergedConstraints.length > 0 ? mergedConstraints : ['milk']
    if (parsed.extractedConstraints.length > 0 || inferredExtra.length > 0) {
      onSetConstraints(Array.from(new Set([...constraints, ...parsed.extractedConstraints, ...inferredExtra])))
    }
    const activeBudget = parsed.budget ?? (budget ? Number(budget) : undefined)
    const activeCurrency = parsed.currency || currency
    const safeApiGoal = inputText.length >= 5 ? inputText : `${inputText} food safety check`

    const ctrl = new AbortController()
    abortCtrlRef.current = ctrl

    try {
      // Handle explicit conflict explanation if an active scanned product is open
      if (parsed.intent === 'explain_conflict' && activeProduct && attachedProducts.length === 0) {
        setProgressText('Evaluating active product against family restrictions…')
        const exp = buildGuardianConflictExplanation(activeProduct, familyMembers, lang)
        const assistantTurn: GuardianChatTurn = {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: `${exp.headline}\n${exp.details.map((d) => `• ${d}`).join('\n')}`,
          createdAt: new Date().toISOString(),
          followUps: exp.followUps,
          uncertaintyNote: exp.uncertaintyNote,
        }
        setMessages((prev) => [...prev, assistantTurn])
        setIsRunning(false)
        setProgressText('')
        return
      }

      // 1. Run full Autonomous Guardian Agent API when signed in
      if (isSignedIn) {
        setProgressText('Executing Autonomous Guardian Cloud Agent…')
        const headers: Record<string, string> = { 'Content-Type': 'application/json' }
        if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`
        const res = await fetch('/api/guardian/agent', {
          method: 'POST',
          credentials: 'include',
          signal: ctrl.signal,
          headers,
          body: JSON.stringify({
            goal: safeApiGoal,
            constraints: activeConstraints,
            budget: activeBudget,
            currency: activeCurrency,
            allowCatalogSearch: true,
            allowInternalCatalog: true,
            allowPublicOffCatalog: true,
            allowPartnerCatalog: true,
            products: attachedProducts.length > 0 ? attachedProducts : undefined,
            maxResults: 6,
            approvedActions: memoryApproved ? ['save_shortlist'] : [],
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok && Array.isArray(data?.products)) {
          const candidates = data.products.filter((p: any) => p.status === 'candidate')
          const blocked = data.products.filter((p: any) => p.status === 'excluded')
          const replyText =
            candidates.length > 0
              ? `Guardian Agent verified ${candidates.length} safe candidate(s) and blocked ${blocked.length} conflicting item(s) across ${activeConstraints.length} rule(s).`
              : `Screened ${data.products.length} product(s) across ${activeConstraints.length} rule(s). No item cleared all criteria unflagged; inspect report below.`

          const report: GuardianAgentReport = {
            runId: String(data.runId || `run_${Date.now()}`),
            mode: String(data.mode || 'AUTONOMOUS_AGENT'),
            sourceMode: String(data.sourceMode || 'GUARDIAN_CLOUD_AGENT'),
            plan: Array.isArray(data.plan) ? data.plan : [],
            shortlist: Array.isArray(data.shortlist) ? data.shortlist : candidates.map((c: any) => c.id),
            saved: Boolean(data.saved),
            retrievalError: data.retrievalError || null,
            steps: Array.isArray(data.steps) ? data.steps : [],
            products: data.products,
          }

          const assistantTurn: GuardianChatTurn = {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: replyText,
            createdAt: new Date().toISOString(),
            evaluatedItems: data.products,
            agentReport: report,
            followUps: [
              'Show why blocked items failed',
              'Relax budget limit by 50%',
              'Check family cross-contact risks',
            ],
            uncertaintyNote:
              'Results are bounded to verified catalog, uploaded labels, & Open Food Facts records. Missing allergen declarations do not prove absence.',
          }
          setMessages((prev) => [...prev, assistantTurn])
          setIsRunning(false)
          setProgressText('')
          return
        }
      }

      // 2. Deterministic Local Agent Execution (Guest / HTTP 503 fallback with Open Food Facts + Attached Labels)
      const startedAt = Date.now()
      setProgressText('Running Autonomous State Machine & Open Food Facts screening…')
      const cleanQuery = stripDietaryQueryModifiers(parsed.cleanProductQuery, activeConstraints) || 'snacks'
      let sourceItems: ProductEvidence[] = [...attachedProducts]
      let retrievalAdvisory: string | null = isSignedIn
        ? 'Cloud coordination offline (HTTP 503): executed deterministically in browser without DB save.'
        : 'Guest preview mode: executed deterministically in browser (sign in for cloud vault saving).'

      if (sourceItems.length === 0) {
        try {
          const proxyRes = await fetch(
            `/api/guardian/public-search?q=${encodeURIComponent(cleanQuery)}&currency=${encodeURIComponent(activeCurrency)}`,
            { signal: ctrl.signal }
          )
          if (proxyRes.ok) {
            const proxyJson = await proxyRes.json()
            if (Array.isArray(proxyJson?.products) && proxyJson.products.length > 0) {
              sourceItems = proxyJson.products
            }
          }
        } catch (fetchErr: any) {
          if (fetchErr?.name === 'AbortError') throw fetchErr
          retrievalAdvisory = 'Catalog search timed out. Attach label photo or wrapper text below to verify directly.'
        }
      }

      const evaluated = sourceItems.map((it) => evaluateDeterministicSafety(it, activeConstraints, activeBudget))
      const candidates = evaluated.filter((e) => e.status === 'candidate')
      const blocked = evaluated.filter((e) => e.status === 'excluded')
      const shortlistIds = candidates.map((c) => c.id)

      const evaluatedMapped: GuardianEvaluatedItem[] = evaluated.map((ev) => ({
        id: ev.id,
        name: ev.name,
        brand: ev.brand,
        price: ev.price ?? null,
        currency: ev.currency,
        evidenceSource: ev.evidenceSource,
        sourceType: ev.sourceType,
        status: ev.status,
        reasons: ev.reasons,
        uncertaintyScore: ev.uncertaintyScore,
        sourceUrl: ev.sourceUrl,
      }))

      const report: GuardianAgentReport = {
        runId: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `local_${Date.now()}`,
        mode: isSignedIn ? 'CLIENT_DETERMINISTIC_FALLBACK' : 'GUEST_AUTONOMOUS_AGENT',
        sourceMode: attachedProducts.length > 0 ? 'USER_SUPPLIED_EVIDENCE_ONLY' : 'OPEN_FOOD_FACTS_PUBLIC',
        plan: [
          `Decompose goal "${safeApiGoal}" with ${activeConstraints.length} rule(s) (${activeConstraints.join(', ')})`,
          attachedProducts.length > 0
            ? `Evaluate ${attachedProducts.length} attached product label(s)`
            : `Retrieve candidate evidence for "${cleanQuery}" from Open Food Facts`,
          'Execute deterministic allergen, cross-contact & contradictory claim verifier',
          'Rank verified shortlist without inventing unverified prices or products',
        ],
        shortlist: shortlistIds,
        saved: false,
        retrievalError: retrievalAdvisory,
        steps: [
          {
            id: 1,
            tool: 'goal_decomposer',
            status: 'completed',
            description: `Extracted query "${cleanQuery}" and ${activeConstraints.length} deterministic rule(s).`,
            durationMs: 2,
          },
          {
            id: 2,
            tool: attachedProducts.length > 0 ? 'label_evidence_loader' : 'open_food_facts_search',
            status: 'completed',
            description: `Loaded ${sourceItems.length} product record(s) for verification.`,
            durationMs: Math.max(10, Date.now() - startedAt - 2),
          },
          {
            id: 3,
            tool: 'deterministic_verifier',
            status: 'completed',
            description: `Screened ${evaluated.length} item(s): ${candidates.length} safe, ${blocked.length} excluded, ${evaluated.length - candidates.length - blocked.length} needs review.`,
            durationMs: 2,
          },
        ],
        products: evaluatedMapped,
      }

      const assistantTurn: GuardianChatTurn = {
        id: `a_${Date.now()}`,
        role: 'assistant',
        text:
          evaluated.length === 0
            ? `Open Food Facts did not return matching packaged records for "${cleanQuery}". Attach label photo/ingredients below or use Scan.`
            : `Guardian Agent screened ${evaluated.length} product(s): ${candidates.length} cleared active rules, ${blocked.length} blocked for conflicts, and ${evaluated.length - candidates.length - blocked.length} require physical label verification.`,
        createdAt: new Date().toISOString(),
        evaluatedItems: evaluatedMapped,
        agentReport: report,
        followUps: [
          'Find lower-sugar alternative',
          activeProduct ? `Explain why ${activeProduct.name} conflicts` : 'Compare options for my family',
        ],
        uncertaintyNote:
          'Open Food Facts relies on community submissions; prices and merchant stock are omitted unless directly verified.',
      }
      setMessages((prev) => [...prev, assistantTurn])
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        setErrorMsg(err instanceof Error ? err.message : 'Guardian AI encountered a network error.')
      }
    } finally {
      setIsRunning(false)
      setProgressText('')
    }
  }

  const handleAttachLabelPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    onTap()
    setIsRunning(true)
    setProgressText('Extracting ingredients from package photo via ScanSafe Vision OCR…')
    try {
      const b64 = await compressImageFile(file)
      const headers: Record<string, string> = { 'Content-Type': 'application/json' }
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`
      const res = await fetch('/api/analyze', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ image: b64, filename: file.name, preferences: constraints }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        setErrorMsg(json?.error || `Photo OCR returned HTTP ${res.status}. You can type ingredients manually below.`)
        return
      }
      const analysis = json?.analysis ?? json?.result ?? json
      const rawIng = Array.isArray(analysis?.ingredients)
        ? analysis.ingredients.map((i: any) => (typeof i === 'string' ? i : i?.name)).filter(Boolean).join(', ')
        : String(analysis?.ingredients_text || '')
      const newEvidence: ProductEvidence = {
        id: `label_${Date.now()}`,
        name: String(analysis?.product_name || file.name.replace(/\.[^.]+$/, '')),
        brand: analysis?.brand ? String(analysis.brand) : undefined,
        ingredients: rawIng,
        allergenStatement: Array.isArray(analysis?.allergens_detected) ? analysis.allergens_detected.join(', ') : '',
        labelComplete: Boolean(rawIng),
        evidenceSource: `Packaging Photo (${file.name})`,
        sourceType: 'USER_UPLOADED_LABEL',
        verificationStatus: 'MANUALLY_PROVIDED',
        evidenceLimitations: ['Extracted via OCR — verify physical label spelling.'],
        currency,
      }
      setAttachedProducts((prev) => [newEvidence, ...prev])
      setShowAttachEvidence(true)
      onNotify(`Attached "${newEvidence.name}" to Guardian Agent`)
    } catch (err: any) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to attach label photo.')
    } finally {
      setIsRunning(false)
      setProgressText('')
    }
  }

  const addManualAttachedProduct = () => {
    if (!manualName.trim() || !manualIngredients.trim()) {
      setErrorMsg('Enter both Product Name and Ingredients text to attach label evidence.')
      return
    }
    const priceNum = manualPrice && Number(manualPrice) > 0 ? Number(manualPrice) : undefined
    const item: ProductEvidence = {
      id: `manual_${Date.now()}`,
      name: manualName.trim(),
      ingredients: manualIngredients.trim(),
      allergenStatement: manualAllergens.trim(),
      labelComplete: true,
      evidenceSource: 'User Manual Wrapper Input',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: ['Manually entered wrapper evidence evaluated deterministically.'],
      price: priceNum,
      currency,
    }
    setAttachedProducts((prev) => [item, ...prev])
    setManualName('')
    setManualIngredients('')
    setManualAllergens('')
    setManualPrice('')
    onNotify(`Added "${item.name}" to Guardian queue`)
  }

  const saveCurrentConversation = async () => {
    if (messages.length === 0 || !memoryApproved) {
      onNotify(memoryApproved ? 'Ask a question first before saving' : 'Enable user-approved memory first')
      return
    }
    const title = messages[0].text.slice(0, 80)
    if (isSignedIn) {
      const res = await fetch('/api/guardian/conversations', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, messages, memory_approved: memoryApproved }),
      }).catch(() => null)
      if (res && res.ok) {
        const json = await res.json().catch(() => ({}))
        if (json?.conversation) setSavedConversations((prev) => [json.conversation, ...prev])
        onNotify('Conversation saved securely to Vault')
        return
      }
    }
    const localItem = { id: `loc_${Date.now()}`, title, messages, updated_at: new Date().toISOString() }
    const next = [localItem, ...savedConversations].slice(0, 15)
    setSavedConversations(next)
    try {
      localStorage.setItem('scansafe_guardian_conversations_v2', JSON.stringify(next))
    } catch {}
    onNotify('Conversation saved locally')
  }

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/15 border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981]">
            <Bot className="w-3 h-3" /> Guardian AI 2.0
          </span>
          <h2 className={`text-xl font-black mt-1 ${headingText}`}>Food Shopping Assistant</h2>
        </div>

        <button
          type="button"
          onClick={() => setShowSavedConvos((v) => !v)}
          className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${cardBg} ${headingText}`}
        >
          <History className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Saved ({savedConversations.length})</span>
        </button>
      </div>

      {showSavedConvos && (
        <div className={`rounded-[22px] border p-3.5 space-y-2 ${cardBg}`}>
          <div className={`text-xs font-bold ${headingText}`}>Saved Conversations</div>
          {savedConversations.length === 0 ? (
            <p className={`text-xs ${subText}`}>No saved conversations yet.</p>
          ) : (
            savedConversations.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setMessages(c.messages || [])
                  setShowSavedConvos(false)
                }}
                className={`w-full rounded-xl border p-2.5 text-left text-xs cursor-pointer ${
                  isLight ? 'border-slate-200 bg-slate-50 text-slate-800' : 'border-white/10 bg-[#040B08]/60 text-[#D1FAE5]'
                }`}
              >
                <div className="font-bold truncate">{c.title}</div>
                <div className={`text-[10px] ${subText}`}>{c.messages?.length || 0} messages</div>
              </button>
            ))
          )}
        </div>
      )}

      {/* CONVERSATION THREAD */}
      <div className="space-y-3">
        {messages.length === 0 ? (
          <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
            <div className={`text-xs font-bold ${headingText}`}>Try a natural language request</div>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Find eggless white chocolate similar to Toblerone',
                'Find Swaminarayan-friendly snacks under ₹200',
                'Find vegetarian protein products without milk',
                'Find products without onion, garlic or eggs',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => {
                    onGoalChange(prompt)
                    runConversationalQuery(prompt)
                  }}
                  className={`rounded-full border px-3 py-1.5 text-[11px] font-semibold cursor-pointer text-left transition hover:border-[#10B981] ${
                    isLight ? 'bg-slate-50 border-slate-200 text-slate-700' : 'bg-[#040B08]/65 border-white/10 text-[#D1FAE5]'
                  }`}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-[22px] border p-4 space-y-2.5 ${
                msg.role === 'user'
                  ? 'bg-[#059669] border-[#10B981] text-white ml-6'
                  : `${cardBg} mr-2`
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className={`text-xs whitespace-pre-line leading-relaxed ${msg.role === 'user' ? 'text-white font-semibold' : headingText}`}>
                  {msg.text}
                </p>
                {msg.role === 'assistant' && (
                  <button
                    type="button"
                    aria-label="Speak response"
                    onClick={() => {
                      startSpeechPlayback({
                        controller: speechCtrlRef.current,
                        text: msg.text,
                        lang,
                        voice: 'Aoede',
                      })
                    }}
                    className="w-7 h-7 rounded-full bg-[#059669]/20 text-[#10B981] flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {msg.agentReport && (
                <div className="space-y-2.5 pt-1">
                  {/* Agent Telemetry Strip */}
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className={`rounded-xl border p-2 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/75 border-white/10'}`}>
                      <div className={`text-[9px] uppercase font-bold ${subText}`}>Screened</div>
                      <div className={`text-sm font-black ${headingText}`}>{msg.agentReport.products.length}</div>
                    </div>
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/30 p-2">
                      <div className="text-[9px] uppercase font-bold text-[#D1FAE5]">Safe</div>
                      <div className="text-sm font-black text-[#10B981]">{msg.agentReport.shortlist.length}</div>
                    </div>
                    <div className="rounded-xl border border-rose-500/35 bg-rose-950/30 p-2">
                      <div className="text-[9px] uppercase font-bold text-rose-200">Blocked</div>
                      <div className="text-sm font-black text-rose-400">
                        {msg.agentReport.products.filter((p) => p.status === 'excluded').length}
                      </div>
                    </div>
                    <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 p-2">
                      <div className="text-[9px] uppercase font-bold text-amber-200">Review</div>
                      <div className="text-sm font-black text-amber-400">
                        {msg.agentReport.products.filter((p) => p.status === 'needs_review').length}
                      </div>
                    </div>
                  </div>

                  {/* State Machine Plan */}
                  {msg.agentReport.plan.length > 0 && (
                    <div className={`rounded-xl border p-2.5 space-y-1 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/65 border-white/10'}`}>
                      <div className="flex items-center justify-between text-[9.5px] font-bold uppercase tracking-wider text-[#10B981]">
                        <span>State Machine Plan · {msg.agentReport.runId.slice(0, 8)}</span>
                        <span>{msg.agentReport.saved ? '✓ Vault Saved' : msg.agentReport.sourceMode}</span>
                      </div>
                      {msg.agentReport.plan.map((st, idx) => (
                        <div key={idx} className={`text-[10.5px] flex items-start gap-1.5 ${subText}`}>
                          <Check className="w-3 h-3 text-[#10B981] shrink-0 mt-0.5" />
                          <span>{st}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Execution Trace Toggle */}
                  {msg.agentReport.steps.length > 0 && (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTraceIds((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                        }
                        className="text-[10px] font-bold text-[#10B981] flex items-center gap-1 cursor-pointer"
                      >
                        <History className="w-3 h-3" />
                        {expandedTraceIds[msg.id]
                          ? 'Hide Execution Trace'
                          : `View Execution Trace (${msg.agentReport.steps.length} steps)`}
                      </button>
                      {expandedTraceIds[msg.id] && (
                        <div className={`mt-1.5 rounded-xl border p-2 space-y-1 text-[10px] ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-black/60 border-white/10'}`}>
                          {msg.agentReport.steps.map((s) => (
                            <div key={s.id} className="flex items-start justify-between gap-2">
                              <span className={subText}>
                                <strong className="text-[#10B981]">{s.tool}:</strong> {s.description}
                              </span>
                              <span className={`font-mono shrink-0 ${subText}`}>{s.durationMs}ms</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {msg.evaluatedItems && msg.evaluatedItems.length > 0 && (
                <div className="space-y-2 pt-1">
                  {msg.evaluatedItems.map((it) => (
                    <div
                      key={it.id}
                      className={`rounded-xl border p-3 space-y-1.5 ${
                        it.status === 'candidate'
                          ? 'border-emerald-500/35 bg-emerald-950/20'
                          : it.status === 'excluded'
                          ? 'border-rose-500/35 bg-rose-950/20'
                          : 'border-amber-500/35 bg-amber-950/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold ${headingText}`}>
                          {it.name}
                          {it.price !== null && it.price !== undefined ? ` (${it.price} ${it.currency})` : ''}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[9px] font-black uppercase shrink-0 ${
                            it.status === 'candidate'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : it.status === 'excluded'
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {it.status === 'candidate' ? 'Verified Pass' : it.status === 'excluded' ? 'Cannot Eat' : 'Needs Review'}
                        </span>
                      </div>
                      <div className={`text-[10px] flex items-center justify-between ${subText}`}>
                        <span>Source: {it.evidenceSource}</span>
                        {it.uncertaintyScore !== undefined && (
                          <span className="font-mono">Uncertainty: {Math.round(it.uncertaintyScore * 100)}%</span>
                        )}
                      </div>
                      {it.reasons[0] && <p className="text-[11px] text-[#D1FAE5]">{it.reasons[0]}</p>}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {it.status === 'candidate' && (
                          <>
                            <a
                              href={`https://blinkit.com/s/?q=${encodeURIComponent(it.name)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded bg-yellow-400/15 border border-yellow-400/30 px-1.5 py-0.5 text-[9.5px] font-bold text-yellow-300"
                            >
                              Blinkit ↗
                            </a>
                            <a
                              href={`https://www.zeptonow.com/search?q=${encodeURIComponent(it.name)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded bg-purple-500/15 border border-purple-500/30 px-1.5 py-0.5 text-[9.5px] font-bold text-purple-300"
                            >
                              Zepto ↗
                            </a>
                            <a
                              href={`https://www.amazon.in/s?k=${encodeURIComponent(it.name)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="rounded bg-orange-500/15 border border-orange-500/30 px-1.5 py-0.5 text-[9.5px] font-bold text-orange-300"
                            >
                              Amazon ↗
                            </a>
                          </>
                        )}
                        {it.sourceUrl && (
                          <a
                            href={it.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-bold text-[#10B981] inline-flex items-center gap-1 hover:underline"
                          >
                            Source Data <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {msg.uncertaintyNote && (
                <p className={`text-[10.5px] italic ${subText}`}>Uncertainty: {msg.uncertaintyNote}</p>
              )}

              {msg.followUps && msg.followUps.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {msg.followUps.map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => runConversationalQuery(f)}
                      className="rounded-full bg-[#059669]/15 border border-[#10B981]/35 px-2.5 py-1 text-[10px] font-bold text-[#10B981] cursor-pointer"
                    >
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* PROGRESS & RETRY/CANCEL BAR */}
      {isRunning && (
        <div className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${cardBg}`}>
          <div className="flex items-center gap-2 text-xs text-[#10B981] font-semibold">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>{progressText || 'Verifying…'}</span>
          </div>
          <button
            type="button"
            onClick={cancelRun}
            className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-[10.5px] font-bold text-rose-300 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/25 p-3 flex items-center justify-between gap-2 text-xs text-rose-200">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => runConversationalQuery()}
            className="rounded-lg bg-rose-500/25 px-2.5 py-1 font-bold text-white shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* INPUT COMPOSER + SETTINGS + ATTACH LABEL */}
      <div className={`rounded-[24px] border p-3.5 space-y-3 ${cardBg}`}>
        <input
          ref={labelUploadRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleAttachLabelPhoto}
        />

        {attachedProducts.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachedProducts.map((ap) => (
              <span
                key={ap.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#059669]/20 border border-[#10B981]/40 px-2.5 py-1 text-[10px] font-bold text-[#D1FAE5]"
              >
                <span>{ap.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachedProducts((prev) => prev.filter((x) => x.id !== ap.id))}
                  className="text-white/70 hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2">
          <textarea
            rows={3}
            value={goal}
            onChange={(e) => onGoalChange(e.target.value)}
            placeholder="Run Guardian Agent (e.g. Swaminarayan snacks under ₹200)…"
            className={`flex-1 rounded-xl border p-2.5 text-xs outline-none resize-none ${
              isLight
                ? 'bg-slate-50 border-slate-200 text-slate-900 focus:border-[#059669]'
                : 'bg-[#040B08] border-white/10 text-white focus:border-[#10B981]'
            }`}
          />
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              aria-label="Voice input"
              onClick={handleVoiceInput}
              className={`w-10 h-9 rounded-xl border flex items-center justify-center cursor-pointer ${
                isListeningVoice
                  ? 'bg-rose-500 border-rose-400 text-white'
                  : 'bg-[#059669]/15 border-[#10B981]/35 text-[#10B981]'
              }`}
            >
              {isListeningVoice ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              disabled={isRunning}
              aria-label="Run Guardian Agent"
              onClick={() => runConversationalQuery()}
              className="w-10 h-9 rounded-xl bg-[#059669] hover:bg-[#10B981] text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={isRunning}
          onClick={() => runConversationalQuery()}
          className="w-full rounded-xl bg-[#059669] hover:bg-[#10B981] text-white py-2.5 text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isRunning ? 'Executing Autonomous Agent…' : 'Run Working Guardian Agent'}</span>
        </button>

        <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
          <label className={`flex items-center gap-1.5 cursor-pointer ${subText}`}>
            <input type="checkbox" className="accent-emerald-500" checked={familyAware} onChange={(e) => setFamilyAware(e.target.checked)} />
            <span>Family-Aware ({familyMembers.length})</span>
          </label>
          <label className={`flex items-center gap-1.5 cursor-pointer ${subText}`}>
            <input type="checkbox" className="accent-emerald-500" checked={memoryApproved} onChange={(e) => setMemoryApproved(e.target.checked)} />
            <span>Vault Save</span>
          </label>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowAttachEvidence((v) => !v)}
              className="text-[11px] font-bold text-[#10B981] flex items-center gap-1 cursor-pointer"
            >
              <Camera className="w-3 h-3" /> {showAttachEvidence ? 'Hide Label' : 'Attach Label'}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={saveCurrentConversation}
                className="text-[11px] font-bold text-[#10B981] cursor-pointer hover:underline"
              >
                Save Chat
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCustomize((v) => !v)}
              className="text-[11px] font-bold text-[#10B981] flex items-center gap-1 cursor-pointer"
            >
              <Sliders className="w-3 h-3" /> {showCustomize ? 'Hide Rules' : `Rules (${effectiveConstraints.length})`}
            </button>
          </div>
        </div>

        {showAttachEvidence && (
          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className={`text-[10.5px] font-bold ${headingText}`}>Screen Any Wrapper Directly</span>
              <button
                type="button"
                onClick={() => labelUploadRef.current?.click()}
                className="rounded-lg bg-[#059669]/20 border border-[#10B981]/35 px-2.5 py-1 text-[10px] font-bold text-[#10B981] flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" /> Photo OCR
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Product Name"
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
              <input
                type="number"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder={`Price (${currency})`}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
            </div>
            <textarea
              rows={2}
              value={manualIngredients}
              onChange={(e) => setManualIngredients(e.target.value)}
              placeholder="Paste exact ingredients (e.g. Milk solids, sugar, palm oil, almonds)…"
              className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] outline-none ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
              }`}
            />
            <input
              value={manualAllergens}
              onChange={(e) => setManualAllergens(e.target.value)}
              placeholder="Allergen / may-contain box (optional)"
              className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] outline-none ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
              }`}
            />
            <button
              type="button"
              onClick={addManualAttachedProduct}
              className="rounded-lg bg-[#059669] px-3 py-1.5 text-[10.5px] font-bold text-white cursor-pointer"
            >
              + Attach Label to Agent Queue
            </button>
          </div>
        )}

        {showCustomize && (
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                value={budget}
                onChange={(e) => onBudgetChange(e.target.value)}
                placeholder="Max Budget"
                className={`rounded-xl border px-3 py-1.5 text-xs outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
              <select
                value={currency}
                onChange={(e) => onCurrencyChange(e.target.value as 'INR' | 'AED' | 'USD')}
                className={`rounded-xl border px-2.5 py-1.5 text-xs outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              >
                <option value="INR">INR (₹)</option>
                <option value="AED">AED (د.إ)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {GUARDIAN_CRITERIA.map((c) => {
                const active = constraints.includes(c.id)
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleRule(c.id)}
                    className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold border cursor-pointer ${
                      active
                        ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]'
                        : isLight
                        ? 'border-slate-200 bg-slate-50 text-slate-600'
                        : 'border-white/10 bg-[#040B08] text-[#9BB8AA]'
                    }`}
                  >
                    {active ? '✓ ' : '+ '}
                    {c.short}
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </motion.div>
  )
}

// ============================================================================
// 3. COMPARE TAB (2 OR 3 PRODUCTS + LIVE PHOTO COMPARE + FAMILY COMPATIBILITY)
// ============================================================================
interface AppComparePanelProps {
  productRegistry: Record<string, AppProductRecord>
  allProductIds: string[]
  familyMembers: FamilyMemberProfile[]
  isSignedIn: boolean
  accessToken?: string | null
  isLight?: boolean
  onNotify: (msg: string) => void
  onTap: () => void
  onSelectInspect: (id: string) => void
}

export function AppComparePanel({
  productRegistry,
  allProductIds,
  familyMembers,
  isSignedIn,
  accessToken,
  isLight = false,
  onNotify,
  onTap,
  onSelectInspect,
}: AppComparePanelProps) {
  const cardBg = isLight ? 'bg-white border-slate-200' : 'bg-[#071710]/85 border-[#D1FAE5]/12'
  const subText = isLight ? 'text-slate-600' : 'text-[#9BB8AA]'
  const headingText = isLight ? 'text-[#040B08]' : 'text-white'

  const [mode, setMode] = useState<'scanned' | 'photo'>('scanned')
  const [slotIds, setSlotIds] = useState<string[]>(() => allProductIds.slice(0, Math.min(2, allProductIds.length)))
  const [selectedProfileIds, setSelectedProfileIds] = useState<string[]>([])
  const [showAllProfiles, setShowAllProfiles] = useState(false)

  // Live Photo AI Compare state
  const [imageA, setImageA] = useState<string | null>(null)
  const [imageB, setImageB] = useState<string | null>(null)
  const [comparing, setComparing] = useState(false)
  const [compareError, setCompareError] = useState<string | null>(null)
  const [liveCompare, setLiveCompare] = useState<any>(null)
  const inputARef = useRef<HTMLInputElement>(null)
  const inputBRef = useRef<HTMLInputElement>(null)

  const effectiveSlotIds = useMemo(
    () => (slotIds.length > 0 ? slotIds : allProductIds.slice(0, Math.min(2, allProductIds.length))),
    [slotIds, allProductIds]
  )

  const comparedProducts = useMemo(
    () => effectiveSlotIds.map((id) => productRegistry[id]).filter(Boolean),
    [effectiveSlotIds, productRegistry]
  )

  const cycleSlot = (slotIdx: number) => {
    onTap()
    if (allProductIds.length < 2) return
    const curr = slotIds[slotIdx]
    const curPos = allProductIds.indexOf(curr)
    for (let i = 1; i <= allProductIds.length; i++) {
      const nextId = allProductIds[(curPos + i) % allProductIds.length]
      if (!slotIds.includes(nextId) || allProductIds.length <= slotIds.length) {
        setSlotIds((prev) => prev.map((val, idx) => (idx === slotIdx ? nextId : val)))
        return
      }
    }
  }

  const addThirdSlot = () => {
    onTap()
    if (slotIds.length >= 3) return
    const nextCandidate = allProductIds.find((id) => !slotIds.includes(id))
    if (nextCandidate) setSlotIds((prev) => [...prev, nextCandidate])
  }

  // Strict fair winner calculation: never declare winner if any slot is danger/insufficient_evidence unless separating conflict from nutrition
  const winnerProduct = useMemo(() => {
    const safeCandidates = comparedProducts.filter((p) => p.score !== null && p.status !== 'danger' && p.status !== 'insufficient_evidence')
    if (safeCandidates.length === 0) return null
    return [...safeCandidates].sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]
  }, [comparedProducts])

  const pickCompareImage = async (e: React.ChangeEvent<HTMLInputElement>, slot: 'A' | 'B') => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    try {
      const compressed = await compressImageFile(file)
      if (slot === 'A') setImageA(compressed)
      else setImageB(compressed)
      setLiveCompare(null)
      setCompareError(null)
    } catch {
      setCompareError('Could not load image file.')
    }
  }

  const runLivePhotoCompare = async () => {
    onTap()
    if (!isSignedIn) {
      setCompareError('Please sign in under Vault -> Account to run AI photo comparisons.')
      return
    }
    if (!imageA || !imageB) {
      setCompareError('Select photos for both Product A and Product B.')
      return
    }
    setComparing(true)
    setCompareError(null)
    try {
      const key = typeof crypto !== 'undefined' && crypto.randomUUID ? `cmp_${crypto.randomUUID()}` : `cmp_${Date.now()}`
      const headers: Record<string, string> = { 'Content-Type': 'application/json', 'X-Idempotency-Key': key }
      if (accessToken) headers['Authorization'] = `Bearer ${accessToken}`
      const mappedPrefs = selectedProfileIds.map((id) => COMPARE_HEALTH_PROFILES.find((p) => p.id === id)?.label || id)
      const res = await fetch('/api/compare', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({ preferences: mappedPrefs, idempotencyKey: key, imageA, imageB }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.success || !data?.comparison) {
        throw new Error(data?.message || data?.error || 'Comparison failed.')
      }
      setLiveCompare(data.comparison)
      onNotify('Live AI comparison completed')
    } catch (err) {
      setCompareError(err instanceof Error ? err.message : 'Unable to compare photos.')
    } finally {
      setComparing(false)
    }
  }

  const shareComparisonSummary = () => {
    if (comparedProducts.length < 2) return
    const summary = comparedProducts
      .map((p) => `${p.name}: ${p.score !== null ? `${p.score}/100` : 'Unable to calculate score'} (${p.statusTitle})`)
      .join('\n')
    const full = `ScanSafe 2.0 Side-by-Side Comparison:\n${summary}`
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(full).catch(() => {})
    }
    onNotify('Comparison summary copied to clipboard')
  }

  const visibleProfiles = showAllProfiles ? COMPARE_HEALTH_PROFILES : COMPARE_HEALTH_PROFILES.slice(0, 4)

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      <input ref={inputARef} type="file" accept="image/*" className="hidden" onChange={(e) => pickCompareImage(e, 'A')} />
      <input ref={inputBRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickCompareImage(e, 'B')} />

      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className={`text-xl font-black ${headingText}`}>Compare Foods</h2>
          <p className={`text-xs ${subText}`}>Same-basis per 100g/100ml verification</p>
        </div>
        <div className={`inline-flex rounded-xl border p-0.5 text-[11px] font-bold ${cardBg}`}>
          <button
            type="button"
            onClick={() => setMode('scanned')}
            className={`rounded-lg px-2.5 py-1 cursor-pointer ${mode === 'scanned' ? 'bg-[#059669] text-white' : subText}`}
          >
            Products
          </button>
          <button
            type="button"
            onClick={() => setMode('photo')}
            className={`rounded-lg px-2.5 py-1 whitespace-nowrap cursor-pointer ${mode === 'photo' ? 'bg-[#059669] text-white' : subText}`}
          >
            Photo AI
          </button>
        </div>
      </div>

      {mode === 'scanned' ? (
        comparedProducts.length < 2 ? (
          <div className={`rounded-[22px] border p-5 text-center space-y-2 ${cardBg}`}>
            <p className={`text-xs ${subText}`}>
              Scan or load at least two products (or enable Demo Showcase on Home) to run a multi-product comparison.
            </p>
          </div>
        ) : (
          <>
            <div className={`grid gap-2 ${comparedProducts.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
              {comparedProducts.map((prod, idx) => {
                const isWinner = winnerProduct?.id === prod.id
                const famEvals = familyMembers.length > 0 ? evaluateProductForFamily(prod, familyMembers) : []
                const famIssues = famEvals.filter((f) => f.status === 'conflict_detected').length

                return (
                  <div key={`${prod.id}_${idx}`} className={`rounded-[22px] border p-3 flex flex-col justify-between space-y-2.5 ${cardBg} ${isWinner ? 'ring-1 ring-[#10B981]' : ''}`}>
                    <div className="flex items-center justify-between gap-1">
                      <AppScoreRing score={prod.score} status={prod.status} size={46} isLight={isLight} />
                      {isWinner && (
                        <span className="rounded-full bg-[#059669] px-2 py-0.5 text-[8.5px] font-black text-white">TOP</span>
                      )}
                    </div>
                    <div>
                      <div className={`text-[9px] font-bold truncate ${subText}`}>{prod.brand}</div>
                      <div className={`text-xs font-bold leading-snug line-clamp-2 ${headingText}`}>{prod.name}</div>
                      <div className={`text-[10px] mt-1 ${subText}`}>
                        {prod.priceInr ? `₹${prod.priceInr}` : 'Price unlisted'}
                      </div>
                      {familyMembers.length > 0 && (
                        <div className={`text-[10px] font-bold mt-0.5 ${famIssues > 0 ? 'text-rose-400' : 'text-[#10B981]'}`}>
                          {famIssues > 0 ? `${famIssues} family conflict(s)` : 'No family conflict'}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => cycleSlot(idx)}
                      className={`w-full rounded-xl border py-1.5 text-[10px] font-bold cursor-pointer ${
                        isLight ? 'border-slate-200 bg-slate-50 text-slate-700' : 'border-white/10 bg-[#040B08] text-[#D1FAE5]'
                      }`}
                    >
                      Swap ↻
                    </button>
                  </div>
                )
              })}
            </div>

            {slotIds.length < 3 && allProductIds.length >= 3 && (
              <button
                type="button"
                onClick={addThirdSlot}
                className="w-full rounded-xl border border-dashed border-[#10B981]/45 py-2 text-xs font-bold text-[#10B981] cursor-pointer"
              >
                + Add 3rd Product to Compare
              </button>
            )}

            {/* SIDE-BY-SIDE METRICS TABLE (NULL-SAFE) */}
            <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold ${headingText}`}>Per-100g / 100ml Comparison</span>
                <button
                  type="button"
                  onClick={shareComparisonSummary}
                  className="text-[11px] font-bold text-[#10B981] flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3 h-3" /> Share
                </button>
              </div>
              <div className="divide-y divide-white/10 text-[11px]">
                {[
                  { label: 'Sugar / 100g', fn: (p: AppProductRecord) => formatNutrientMetric(p.nutrition.sugarPer100g, 'g') },
                  { label: 'Protein / 100g', fn: (p: AppProductRecord) => formatNutrientMetric(p.nutrition.proteinPer100g, 'g') },
                  { label: 'Fiber / 100g', fn: (p: AppProductRecord) => formatNutrientMetric(p.nutrition.fiberPer100g, 'g') },
                  { label: 'Sodium / 100g', fn: (p: AppProductRecord) => formatNutrientMetric(p.nutrition.sodiumPer100g, 'mg') },
                ].map((row) => (
                  <div key={row.label} className="py-2 flex items-center justify-between gap-2">
                    <span className={subText}>{row.label}</span>
                    <div className="flex items-center gap-3 font-mono font-bold tabular-nums">
                      {comparedProducts.map((p, idx) => (
                        <span key={`${p.id}_${idx}`} className={headingText}>
                          {row.fn(p)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {winnerProduct && (
              <div className="rounded-[22px] border border-[#10B981]/40 bg-[#059669]/12 p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#10B981]">Transparent Recommendation</div>
                  <div className={`text-sm font-black mt-0.5 ${headingText}`}>
                    {winnerProduct.name} ({winnerProduct.score}/100)
                  </div>
                  <p className={`text-[11px] mt-0.5 ${subText}`}>
                    Highest verified score with no danger override among compared products.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectInspect(winnerProduct.id)}
                  className="rounded-xl bg-[#059669] px-3 py-2 text-[11px] font-black text-white shrink-0 cursor-pointer"
                >
                  Inspect →
                </button>
              </div>
            )}
          </>
        )
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { slotKey: 'A' as const, label: 'Product A Label', img: imageA },
              { slotKey: 'B' as const, label: 'Product B Label', img: imageB },
            ].map((slot) => (
              <div key={slot.label} className={`rounded-[22px] border border-dashed p-3 flex flex-col items-center justify-center min-h-[130px] relative ${cardBg}`}>
                {slot.img ? (
                  <>
                    <img src={slot.img} alt={slot.label} className="w-full h-24 object-contain" />
                    <button
                      type="button"
                      onClick={() => (slot.slotKey === 'A' ? setImageA(null) : setImageB(null))}
                      className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/75 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => (slot.slotKey === 'A' ? inputARef.current?.click() : inputBRef.current?.click())}
                    className="flex flex-col items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-5 h-5 text-[#10B981]" />
                    <span className={`text-xs font-bold ${headingText}`}>{slot.label}</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={comparing}
            onClick={runLivePhotoCompare}
            className="w-full rounded-2xl bg-[#059669] hover:bg-[#10B981] py-3 text-xs font-black text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {comparing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <GitCompare className="w-4 h-4" />}
            <span>{comparing ? 'Analyzing via AI…' : 'Compare Two Labels (2 Credits)'}</span>
          </button>

          {compareError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-3 text-xs text-rose-200">{compareError}</div>
          )}

          {liveCompare && (
            <div className={`rounded-[22px] border border-[#10B981]/40 p-4 space-y-1.5 ${cardBg}`}>
              <div className="text-[10px] font-bold uppercase text-[#10B981]">Verdict: {liveCompare.winner}</div>
              <div className={`text-sm font-black ${headingText}`}>
                {liveCompare.product_a?.name} ({liveCompare.product_a?.health_score ?? 'Unrated'}) vs{' '}
                {liveCompare.product_b?.name} ({liveCompare.product_b?.health_score ?? 'Unrated'})
              </div>
              <p className={`text-xs ${subText}`}>{liveCompare.winner_reason}</p>
            </div>
          )}
        </div>
      )}

      {/* DIETARY COMPARE FILTERS */}
      <div className={`rounded-[22px] border p-3.5 space-y-2 ${cardBg}`}>
        <div className="flex items-center justify-between">
          <span className={`text-xs font-bold ${headingText}`}>Profile Filters ({selectedProfileIds.length})</span>
          <button
            type="button"
            onClick={() => setShowAllProfiles(!showAllProfiles)}
            className="text-[11px] font-bold text-[#10B981] cursor-pointer"
          >
            {showAllProfiles ? 'Show Less' : `All ${COMPARE_HEALTH_PROFILES.length}`}
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {visibleProfiles.map((opt) => {
            const active = selectedProfileIds.includes(opt.id)
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  setSelectedProfileIds((p) => (p.includes(opt.id) ? p.filter((x) => x !== opt.id) : [...p, opt.id]))
                }
                className={`rounded-full border px-2.5 py-1 text-[10.5px] font-semibold cursor-pointer ${
                  active
                    ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]'
                    : isLight
                    ? 'border-slate-200 bg-slate-50 text-slate-600'
                    : 'border-white/10 bg-[#040B08] text-[#9BB8AA]'
                }`}
              >
                {active ? '✓ ' : ''}
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>
    </motion.div>
  )
}

// ============================================================================
// 4. VAULT TAB (SAVED, HISTORY, FAMILY MULTI-RULES, NUTRITION LOGS, SHOPPING, PLANS, EXPORT/DELETE)
// ============================================================================
interface AppVaultPricingPanelProps {
  userEmail?: string | null
  userInitial: string
  planLabel: string
  creditsCount: number
  isSignedIn: boolean
  savedProducts: AppProductRecord[]
  historyProducts: AppProductRecord[]
  familyMembers: FamilyMemberProfile[]
  onSaveFamilyMember: (member: FamilyMemberProfile) => void
  onDeleteFamilyMember: (id: string) => void
  onDeleteSavedProduct: (product: AppProductRecord) => void
  nutritionLogs: NutritionLogEntry[]
  shoppingList: ShoppingListItem[]
  shoppingBudget: string
  onUpdateShoppingBudget: (b: string) => void
  onAddShoppingItem: (item: ShoppingListItem) => void
  onToggleShoppingItem: (id: string) => void
  onDeleteShoppingItem: (id: string) => void
  selectedLang: string
  onSelectLang: (code: string) => void
  isLight: boolean
  onToggleTheme: () => void
  reducedMotion: boolean
  onToggleReducedMotion: () => void
  onInspectProduct: (id: string) => void
  onSignOut: () => void
  onNotify: (msg: string) => void
  onTap: () => void
}

export function AppVaultPricingPanel({
  userEmail,
  userInitial,
  planLabel,
  creditsCount,
  isSignedIn,
  savedProducts,
  historyProducts,
  familyMembers,
  onSaveFamilyMember,
  onDeleteFamilyMember,
  onDeleteSavedProduct,
  nutritionLogs,
  shoppingList,
  shoppingBudget,
  onUpdateShoppingBudget,
  onAddShoppingItem,
  onToggleShoppingItem,
  onDeleteShoppingItem,
  selectedLang,
  onSelectLang,
  isLight,
  onToggleTheme,
  reducedMotion,
  onToggleReducedMotion,
  onInspectProduct,
  onSignOut,
  onNotify,
  onTap,
}: AppVaultPricingPanelProps) {
  const cardBg = isLight ? 'bg-white border-slate-200' : 'bg-[#071710]/85 border-[#D1FAE5]/12'
  const subText = isLight ? 'text-slate-600' : 'text-[#9BB8AA]'
  const headingText = isLight ? 'text-[#040B08]' : 'text-white'

  const [subTab, setSubTab] = useState<'saved' | 'family' | 'nutrition' | 'account'>('saved')
  const [trendRange, setTrendRange] = useState<'daily' | 'weekly' | 'monthly'>('daily')
  const [billing, setBilling] = useState<'monthly' | '6m' | 'yearly'>('monthly')
  const [isIndia, setIsIndia] = useState(true)
  const [regionCurrency, setRegionCurrency] = useState<CurrencyConfig>({
    code: 'USD',
    symbol: '$',
    rateFromUsd: 1.0,
    countryName: 'Global',
  })

  // Family multi-restriction form state
  const [newName, setNewName] = useState('')
  const [newAllergies, setNewAllergies] = useState<string[]>([])
  const [newDiets, setNewDiets] = useState<string[]>([])
  const [newCustomAvoidText, setNewCustomAvoidText] = useState('')

  // Shopping item input
  const [shopName, setShopName] = useState('')
  const [shopPrice, setShopPrice] = useState('')

  // Account delete confirm state
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('')
  const [showDeleteBox, setShowDeleteBox] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)

  useEffect(() => {
    fetch('/api/region', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (typeof data?.isIndia === 'boolean') {
          setIsIndia(data.isIndia)
          if (!data.isIndia && data.currency && data.symbol && typeof data.rateFromUsd === 'number') {
            setRegionCurrency({
              code: data.currency,
              symbol: data.symbol,
              rateFromUsd: data.rateFromUsd,
              zeroDecimal: Boolean(data.zeroDecimal),
              countryName: data.countryName || 'International',
            })
          }
        }
      })
      .catch(() => {})
  }, [])

  const activePlans = isIndia ? getIndiaPlansByCycle(billing) : getInternationalPlansByCycle(billing)

  // Filter consumed nutrition logs by Daily / Weekly / Monthly window
  const filteredNutritionLogs = useMemo(() => {
    const now = Date.now()
    const days = trendRange === 'daily' ? 1 : trendRange === 'weekly' ? 7 : 30
    const cutoff = now - days * 86400 * 1000
    return nutritionLogs.filter((l) => new Date(l.logged_at).getTime() >= cutoff)
  }, [nutritionLogs, trendRange])

  const nutritionTotals = useMemo(() => {
    const sumField = (fn: (l: NutritionLogEntry) => number | null) => {
      const hasAny = filteredNutritionLogs.some((l) => fn(l) !== null)
      if (!hasAny) return null
      return Number(
        filteredNutritionLogs.reduce((acc, l) => acc + (fn(l) ?? 0) * (l.servings || 1), 0).toFixed(1)
      )
    }
    return {
      calories: sumField((l) => l.calories),
      sugar: sumField((l) => l.sugar_g),
      sodium: sumField((l) => l.sodium_mg),
      protein: sumField((l) => l.protein_g),
      fiber: sumField((l) => l.fiber_g),
    }
  }, [filteredNutritionLogs])

  const shoppingSpent = useMemo(
    () => shoppingList.reduce((acc, it) => acc + (it.purchased && it.estimatedPrice ? it.estimatedPrice : 0), 0),
    [shoppingList]
  )

  const handleSaveNewMember = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newName.trim()) return
    const customList = newCustomAvoidText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    onSaveFamilyMember({
      id: `fam_${Date.now()}`,
      name: newName.trim(),
      allergies: newAllergies,
      dietaryPreferences: newDiets,
      conditions: [],
      customAvoid: customList,
    })
    setNewName('')
    setNewAllergies([])
    setNewDiets([])
    setNewCustomAvoidText('')
  }

  const handleAccountDelete = async () => {
    if (deleteConfirmInput !== 'DELETE_MY_ACCOUNT') return
    setDeletingAccount(true)
    try {
      const res = await fetch('/api/account/delete', {
        method: 'DELETE',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' }),
      })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        onNotify(d?.message || 'Account deletion failed')
        setDeletingAccount(false)
        return
      }
      onNotify('Account permanently deleted')
      onSignOut()
    } catch {
      onNotify('Network error deleting account')
    } finally {
      setDeletingAccount(false)
    }
  }

  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
      {/* ACCOUNT HEADER CARD */}
      <div className="rounded-[24px] border border-[#10B981]/35 bg-gradient-to-br from-[#071710] to-[#040B08] p-4 flex items-center justify-between gap-3 text-white">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-11 h-11 rounded-2xl bg-[#059669] text-white font-black text-base flex items-center justify-center shrink-0">
            {userInitial}
          </span>
          <div className="min-w-0">
            <div className="text-sm font-black truncate">{isSignedIn ? userEmail : 'Guest Session'}</div>
            <div className="text-[11px] text-[#10B981] font-semibold">{planLabel}</div>
          </div>
        </div>
        <div className="text-right shrink-0 flex flex-col items-end gap-1">
          <div className="text-[10px] text-[#9BB8AA] uppercase font-bold">
            Credits: <span className="text-white font-black">{creditsCount}</span>
          </div>
          {isSignedIn ? (
            <button
              type="button"
              onClick={onSignOut}
              className="text-[10.5px] font-bold text-[#9BB8AA] hover:text-rose-300 flex items-center gap-1 cursor-pointer"
            >
              <LogOut className="w-3 h-3" /> Sign Out
            </button>
          ) : (
            <Link
              href="/auth?next=/app"
              className="rounded-lg bg-[#059669] px-2.5 py-1 text-[10.5px] font-black text-white inline-flex items-center gap-1"
            >
              <LogIn className="w-3 h-3" /> Sign In
            </Link>
          )}
        </div>
      </div>

      {/* VAULT SECTION PILLS */}
      <div className={`grid grid-cols-4 gap-1 rounded-2xl border p-1 ${cardBg}`}>
        {[
          { id: 'saved', label: `Saved (${savedProducts.length})` },
          { id: 'family', label: `Family (${familyMembers.length})` },
          { id: 'nutrition', label: 'Intake & Shop' },
          { id: 'account', label: 'Account' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              onTap()
              setSubTab(t.id as typeof subTab)
            }}
            className={`py-2 rounded-xl text-[10.5px] font-bold transition cursor-pointer ${
              subTab === t.id ? 'bg-[#059669] text-white' : subText
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* SAVED & HISTORY + OFFLINE CACHE INDICATOR */}
      {subTab === 'saved' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className={`text-xs font-bold flex items-center justify-between px-0.5 ${headingText}`}>
              <span>Saved Products ({savedProducts.length})</span>
              <span className={`text-[10px] ${subText}`}>Offline Cache Available</span>
            </div>
            {savedProducts.length === 0 ? (
              <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>
                No saved products yet. Save any scanned item to access it offline and cross-device.
              </div>
            ) : (
              savedProducts.map((p) => (
                <div key={p.id} className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${cardBg}`}>
                  <button
                    type="button"
                    onClick={() => onInspectProduct(p.id)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <AppScoreRing score={p.score} status={p.status} size={40} isLight={isLight} />
                    <div className="min-w-0">
                      <div className={`text-[9.5px] font-semibold ${subText}`}>{p.brand}</div>
                      <div className={`text-xs font-bold truncate ${headingText}`}>{p.name}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    onClick={() => onDeleteSavedProduct(p)}
                    className="p-2 rounded-xl text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <div className={`text-xs font-bold px-0.5 ${headingText}`}>Scan History ({historyProducts.length})</div>
            {historyProducts.length === 0 ? (
              <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>No scan history recorded yet.</div>
            ) : (
              historyProducts.map((p) => (
                <button
                  key={`hist_${p.id}`}
                  type="button"
                  onClick={() => onInspectProduct(p.id)}
                  className={`w-full rounded-xl border px-3 py-2.5 flex items-center justify-between text-left text-xs cursor-pointer ${cardBg}`}
                >
                  <span className={`font-semibold truncate pr-2 ${headingText}`}>{p.name}</span>
                  <span className={`font-mono text-[10.5px] font-bold ${subText}`}>
                    {p.score !== null ? `${p.score}/100` : 'Unrated'}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      )}

      {/* MULTI-RESTRICTION FAMILY SHIELD */}
      {subTab === 'family' && (
        <div className="space-y-4">
          <div className="space-y-2.5">
            {familyMembers.length === 0 ? (
              <div className={`rounded-2xl border p-4 text-xs ${cardBg} ${subText}`}>
                No family members configured yet. Add a member below with exact multi-allergen, dietary, and custom avoid lists.
              </div>
            ) : (
              familyMembers.map((m) => (
                <div key={m.id} className={`rounded-[20px] border p-3.5 space-y-1.5 ${cardBg}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-sm font-black ${headingText}`}>{m.name}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteFamilyMember(m.id)}
                      className="text-rose-400 hover:text-rose-300 p-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {m.allergies.map((a) => (
                      <span key={a} className="rounded-full bg-rose-500/15 border border-rose-500/35 px-2 py-0.5 text-[10px] font-bold text-rose-300">
                        Allergy: {a}
                      </span>
                    ))}
                    {m.dietaryPreferences.map((d) => (
                      <span key={d} className="rounded-full bg-[#059669]/20 border border-[#10B981]/35 px-2 py-0.5 text-[10px] font-bold text-[#10B981]">
                        Diet: {d}
                      </span>
                    ))}
                    {m.customAvoid.map((c) => (
                      <span key={c} className="rounded-full bg-amber-500/15 border border-amber-500/35 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                        Avoid: {c}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>

          <form onSubmit={handleSaveNewMember} className={`rounded-[22px] border p-4 space-y-3 ${cardBg}`}>
            <div className={`text-xs font-black ${headingText}`}>Add Multi-Restriction Family Profile</div>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Member name (e.g. Aarav, Dadi)"
              className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
              }`}
            />

            <div>
              <div className={`text-[10.5px] font-bold mb-1 ${subText}`}>Allergies (Select multiple)</div>
              <div className="flex flex-wrap gap-1">
                {SUPPORTED_ALLERGY_OPTIONS.map((opt) => {
                  const sel = newAllergies.includes(opt.id)
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setNewAllergies((p) => (p.includes(opt.id) ? p.filter((x) => x !== opt.id) : [...p, opt.id]))
                      }
                      className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border cursor-pointer ${
                        sel ? 'border-rose-400 bg-rose-500/20 text-rose-200' : isLight ? 'border-slate-200 text-slate-600' : 'border-white/10 text-[#9BB8AA]'
                      }`}
                    >
                      {sel ? '✓ ' : ''}
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <div className={`text-[10.5px] font-bold mb-1 ${subText}`}>Dietary &amp; Religious Preferences</div>
              <div className="flex flex-wrap gap-1">
                {SUPPORTED_DIET_PREF_OPTIONS.slice(0, 10).map((opt) => {
                  const sel = newDiets.includes(opt.id)
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setNewDiets((p) => (p.includes(opt.id) ? p.filter((x) => x !== opt.id) : [...p, opt.id]))}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-semibold border cursor-pointer ${
                        sel ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]' : isLight ? 'border-slate-200 text-slate-600' : 'border-white/10 text-[#9BB8AA]'
                      }`}
                    >
                      {sel ? '✓ ' : ''}
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <input
              type="text"
              value={newCustomAvoidText}
              onChange={(e) => setNewCustomAvoidText(e.target.value)}
              placeholder="Custom avoided ingredients (comma-separated, e.g. kiwi, msg, maltodextrin)"
              className={`w-full rounded-xl border px-3 py-2 text-xs outline-none ${
                isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
              }`}
            />

            <button
              type="submit"
              className="w-full rounded-xl bg-[#059669] hover:bg-[#10B981] py-2.5 text-xs font-black text-white cursor-pointer"
            >
              Save Family Member Profile
            </button>
          </form>
        </div>
      )}

      {/* NUTRITION DASHBOARD & SHOPPING LIST */}
      {subTab === 'nutrition' && (
        <div className="space-y-4">
          <div className={`rounded-[22px] border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className={`text-sm font-black ${headingText}`}>Nutrition Dashboard</h3>
                <p className={`text-[10.5px] ${subText}`}>Consumed intake totals (scans excluded)</p>
              </div>
              <div className="inline-flex rounded-xl border border-white/10 p-0.5 text-[10px] font-bold">
                {(['daily', 'weekly', 'monthly'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setTrendRange(r)}
                    className={`rounded-lg px-2 py-1 capitalize cursor-pointer ${
                      trendRange === r ? 'bg-[#059669] text-white' : subText
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5 text-center">
              {[
                { k: 'Cal', v: formatNutrientMetric(nutritionTotals.calories, '') },
                { k: 'Sugar', v: formatNutrientMetric(nutritionTotals.sugar, 'g') },
                { k: 'Sodium', v: formatNutrientMetric(nutritionTotals.sodium, 'mg') },
                { k: 'Protein', v: formatNutrientMetric(nutritionTotals.protein, 'g') },
                { k: 'Fiber', v: formatNutrientMetric(nutritionTotals.fiber, 'g') },
              ].map((stat) => (
                <div key={stat.k} className={`rounded-xl border p-2 ${isLight ? 'bg-slate-50 border-slate-200' : 'bg-[#040B08]/70 border-white/10'}`}>
                  <div className={`text-[9px] font-bold ${subText}`}>{stat.k}</div>
                  <div className={`text-[11px] font-black tabular-nums mt-0.5 truncate ${headingText}`}>{stat.v}</div>
                </div>
              ))}
            </div>
          </div>

          <div className={`rounded-[22px] border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <div className={`text-sm font-black flex items-center gap-1.5 ${headingText}`}>
                <ShoppingBag className="w-4 h-4 text-[#10B981]" /> Shopping Assistant
              </div>
              <span className="text-[11px] font-bold text-[#10B981]">
                Spent: ₹{shoppingSpent} / ₹{shoppingBudget || '∞'}
              </span>
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                value={shoppingBudget}
                onChange={(e) => onUpdateShoppingBudget(e.target.value)}
                placeholder="Budget ₹"
                className={`w-24 rounded-xl border px-2.5 py-1.5 text-xs outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
              <input
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="Add grocery item…"
                className={`flex-1 rounded-xl border px-3 py-1.5 text-xs outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
              <input
                type="number"
                value={shopPrice}
                onChange={(e) => setShopPrice(e.target.value)}
                placeholder="₹"
                className={`w-16 rounded-xl border px-2 py-1.5 text-xs outline-none ${
                  isLight ? 'bg-slate-50 border-slate-200 text-slate-900' : 'bg-[#040B08] border-white/10 text-white'
                }`}
              />
              <button
                type="button"
                onClick={() => {
                  if (!shopName.trim()) return
                  onAddShoppingItem({
                    id: `shop_${Date.now()}`,
                    name: shopName.trim(),
                    estimatedPrice: shopPrice ? Number(shopPrice) : null,
                    purchased: false,
                  })
                  setShopName('')
                  setShopPrice('')
                }}
                className="rounded-xl bg-[#059669] px-3 py-1.5 text-xs font-black text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {shoppingList.length === 0 ? (
              <p className={`text-xs ${subText}`}>No grocery items added yet.</p>
            ) : (
              <div className="space-y-1.5">
                {shoppingList.map((it) => (
                  <div key={it.id} className={`rounded-xl border px-3 py-2 flex items-center justify-between text-xs ${isLight ? 'border-slate-200' : 'border-white/10'}`}>
                    <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-0">
                      <input type="checkbox" checked={it.purchased} onChange={() => onToggleShoppingItem(it.id)} />
                      <span className={`truncate ${it.purchased ? 'line-through opacity-60' : headingText}`}>{it.name}</span>
                    </label>
                    <div className="flex items-center gap-2 shrink-0">
                      {it.estimatedPrice !== null && <span className={`font-mono ${subText}`}>₹{it.estimatedPrice}</span>}
                      <button type="button" onClick={() => onDeleteShoppingItem(it.id)} className="text-rose-400 cursor-pointer">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ACCOUNT, PLANS, LANGUAGES, ACCESSIBILITY, EXPORT & DELETION */}
      {subTab === 'account' && (
        <div className="space-y-4">
          {/* APPEARANCE & ACCESSIBILITY */}
          <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
            <div className={`text-xs font-black ${headingText}`}>Appearance &amp; Accessibility</div>
            <div className="flex items-center justify-between text-xs">
              <span className={subText}>Theme Mode</span>
              <button
                type="button"
                onClick={onToggleTheme}
                className="rounded-xl border border-[#10B981]/35 bg-[#059669]/15 px-3 py-1.5 font-bold text-[#10B981] flex items-center gap-1.5 cursor-pointer"
              >
                {isLight ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isLight ? 'Light Mode' : 'Dark Midnight'}</span>
              </button>
            </div>
            <label className="flex items-center justify-between text-xs cursor-pointer">
              <span className={subText}>Reduced Motion</span>
              <input type="checkbox" checked={reducedMotion} onChange={onToggleReducedMotion} />
            </label>
          </div>

          {/* 18 LANGUAGES */}
          <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
            <div className={`text-xs font-bold flex items-center gap-1.5 ${headingText}`}>
              <Globe className="w-4 h-4 text-[#10B981]" /> Language ({APP_LANGUAGES.length})
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {APP_LANGUAGES.map((langItem) => {
                const active = selectedLang === langItem.code
                return (
                  <button
                    key={langItem.code}
                    type="button"
                    onClick={() => onSelectLang(langItem.code)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs font-semibold flex items-center justify-between cursor-pointer ${
                      active
                        ? 'border-[#10B981] bg-[#059669]/20 text-[#10B981]'
                        : isLight
                        ? 'border-slate-200 text-slate-700'
                        : 'border-white/10 text-[#D1FAE5]'
                    }`}
                  >
                    <span className="truncate pr-1">{langItem.label}</span>
                    {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                )
              })}
            </div>
          </div>

          {/* PLANS (EXACT SERVER-OWNED lib/plans.ts PRICING) */}
          <div className={`rounded-[22px] border p-4 space-y-3 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-black ${headingText}`}>Subscription Plans (lib/plans.ts)</span>
              <div className="inline-flex rounded-xl border border-white/10 p-0.5 text-[10px] font-bold">
                {(['monthly', '6m', 'yearly'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setBilling(b)}
                    className={`rounded-lg px-2 py-1 capitalize cursor-pointer ${billing === b ? 'bg-[#059669] text-white' : subText}`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              {activePlans.map((pack) => {
                const priceText = isIndia
                  ? `₹${(pack.pricePaise / 100).toLocaleString('en-IN')}`
                  : convertUsdToLocalCurrency(pack.priceUsd || 5, regionCurrency).formatted
                return (
                  <div key={pack.id} className={`rounded-2xl border p-3 flex items-center justify-between gap-2 ${isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-[#040B08]/65'}`}>
                    <div>
                      <div className={`text-sm font-black ${headingText}`}>{pack.name} · {priceText}</div>
                      <div className={`text-[10.5px] ${subText}`}>{pack.description}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNotify(
                          LIVE_PAYMENTS_ENABLED
                            ? `Opening checkout for ${pack.name}`
                            : 'Live checkout disabled during development (LIVE_PAYMENTS_ENABLED=false).'
                        )
                      }
                      className="rounded-xl bg-[#059669] px-3 py-1.5 text-[11px] font-black text-white shrink-0 cursor-pointer"
                    >
                      Select
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* DATA EXPORT & PERMANENT ACCOUNT DELETION */}
          <div className={`rounded-[22px] border p-4 space-y-2.5 ${cardBg}`}>
            <div className={`text-xs font-black ${headingText}`}>Privacy, Export &amp; Account Controls</div>
            <a
              href="/api/account/export"
              className="w-full rounded-xl border border-[#10B981]/40 bg-[#059669]/15 py-2.5 text-xs font-bold text-[#10B981] flex items-center justify-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" /> Export Full Account JSON
            </a>

            {isSignedIn && (
              <>
                <button
                  type="button"
                  onClick={() => setShowDeleteBox((v) => !v)}
                  className="w-full rounded-xl border border-rose-500/35 py-2 text-xs font-bold text-rose-400 cursor-pointer"
                >
                  Delete Account Permanently
                </button>
                {showDeleteBox && (
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={deleteConfirmInput}
                      onChange={(e) => setDeleteConfirmInput(e.target.value)}
                      placeholder='Type "DELETE_MY_ACCOUNT" to confirm'
                      className="w-full rounded-xl border border-rose-500/40 bg-black px-3 py-2 text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={deletingAccount || deleteConfirmInput !== 'DELETE_MY_ACCOUNT'}
                      onClick={handleAccountDelete}
                      className="w-full rounded-xl bg-rose-600 disabled:opacity-40 py-2 text-xs font-black text-white cursor-pointer"
                    >
                      {deletingAccount ? 'Deleting Account…' : 'Confirm Permanent Deletion'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </motion.div>
  )
}
