'use client'

import { useState, useRef } from 'react'
import Link from 'next/link'
import { motion } from 'framer-motion'
import Header from '@/components/Header'
import { compressImageFile } from '@/lib/image-compress'
import { ensurePersistentSession } from '@/lib/supabase'
import { runGuardian, type GuardianRequest } from '@/lib/guardian'
import {
  Sparkles,
  ShieldCheck,
  ArrowRight,
  Search,
  CheckCircle,
  AlertTriangle,
  Camera,
  Upload,
  ShoppingBag,
  ExternalLink,
  X,
  RefreshCw,
  Bot,
  Ban
} from 'lucide-react'

type GuardianResult = {
  runId: string
  mode: string
  products: Array<{
    id: string
    name: string
    price: number | null
    evidenceSource: string
    status: string
    reasons: string[]
  }>
  shortlist: string[]
  steps: Array<{ tool: string; detail: string }>
  limitations: string[]
}

const blankProduct = () => ({
  id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `prod_${Math.random().toString(36).substring(7)}`,
  name: '',
  ingredients: '',
  allergenStatement: '',
  labelComplete: false,
  evidenceSource: '',
  price: undefined as number | undefined
})

const choices = ['peanut', 'tree_nut', 'milk', 'egg', 'soy', 'wheat', 'sesame'] as const

export default function GuardianPage() {
  const [goal, setGoal] = useState('Compare products for my dietary restrictions and budget.')
  const [constraints, setConstraints] = useState<string[]>(['peanut'])
  const [budget, setBudget] = useState('500')
  const [products, setProducts] = useState([blankProduct(), blankProduct()])
  const [result, setResult] = useState<GuardianResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Camera & Photo Evidence Extraction State
  const [isCameraOpen, setIsCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [isOcrProcessing, setIsOcrProcessing] = useState(false)
  const [ocrStatusText, setOcrStatusText] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const startCamera = async () => {
    setCameraError(null)
    setIsCameraOpen(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
      })
      streamRef.current = stream
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          videoRef.current.play().catch(e => console.error('Video play error:', e))
        }
      }, 100)
    } catch (err: any) {
      console.error('Camera access error:', err)
      setCameraError('Unable to access device camera. Please allow camera permissions or upload an image.')
    }
  }

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop())
      streamRef.current = null
    }
    setIsCameraOpen(false)
  }

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return
    const video = videoRef.current
    const canvas = canvasRef.current
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const base64 = canvas.toDataURL('image/jpeg', 0.85)
    stopCamera()
    processImageEvidence(base64, 'Live Camera Snapshot')
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    try {
      const base64 = await compressImageFile(file)
      processImageEvidence(base64, file.name)
    } catch {
      // ignore invalid file
    }
  }

  const processImageEvidence = async (base64Image: string, sourceName: string) => {
    setIsOcrProcessing(true)
    setOcrStatusText('Reading packaging label via Vision OCR...')
    try {
      const activeSession = await ensurePersistentSession()
      const authHeader: Record<string, string> = {}
      if (activeSession?.access_token) {
        authHeader['Authorization'] = `Bearer ${activeSession.access_token}`
      }
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeader },
        body: JSON.stringify({
          image: base64Image,
          filename: sourceName,
          isSample: false
        })
      })
      const data = await res.json()
      if (res.ok && data.success && data.analysis) {
        const a = data.analysis
        const ingText = Array.isArray(a.ingredients)
          ? a.ingredients.map((i: any) => typeof i === 'string' ? i : i.name).join(', ')
          : (a.ingredients || '')
        const allergensText = Array.isArray(a.allergens_declared) && a.allergens_declared.length > 0
          ? a.allergens_declared.join(', ')
          : (Array.isArray(a.allergens) ? a.allergens.join(', ') : '')

        const newProd = {
          id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `photo_${Date.now()}_${Math.random().toString(36).substring(7)}`,
          name: a.product_name || 'Scanned Food Product',
          ingredients: ingText || 'Extracted from packaging photo',
          allergenStatement: allergensText ? `Contains / May Contain: ${allergensText}` : 'No explicit allergens declared on visible label',
          labelComplete: Boolean(ingText && ingText.length > 5),
          evidenceSource: `Packaging Photo (${sourceName})`,
          price: undefined
        }

        setProducts(curr => {
          // Replace first blank product if present, otherwise append
          const firstBlankIdx = curr.findIndex(p => !p.name && !p.ingredients)
          if (firstBlankIdx >= 0) {
            const next = [...curr]
            next[firstBlankIdx] = newProd
            return next
          }
          return [...curr, newProd]
        })
        setOcrStatusText(`Extracted label: "${a.product_name || 'Product'}" successfully!`)
      } else if (res.status === 401) {
        setOcrStatusText('Note: OCR Vision requires sign-in, or use sample evidence.')
        alert('Please sign in to run live AI Vision OCR on photos, or test with sample products.')
      } else {
        setOcrStatusText(`Extraction notice: ${data.error || 'Could not parse text'}`)
      }
    } catch (e: any) {
      console.error('OCR Error:', e)
      setOcrStatusText('Network error during image recognition.')
    } finally {
      setTimeout(() => setIsOcrProcessing(false), 2000)
    }
  }

  const update = (id: string, patch: Partial<(typeof products)[number]>) =>
    setProducts(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)))

  async function run() {
    setError('')
    setResult(null)
    setBusy(true)
    try {
      const payload: GuardianRequest = {
        goal,
        constraints: constraints as GuardianRequest['constraints'],
        currency: 'INR',
        ...(budget.trim() ? { budget: Number(budget) } : {}),
        products
      }
      const response = await fetch('/api/guardian', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = await response.json()
      if (response.status === 503) {
        const localEval = runGuardian(payload)
        setResult({
          ...localEval,
          steps: [
            {
              tool: 'browser_deterministic_fallback',
              detail: 'Cloud shared rate-limit tables (schema_guardian.sql) are unmigrated; evaluated deterministically in browser.'
            },
            ...localEval.steps
          ]
        })
        return
      }
      if (!response.ok) throw new Error(data.error || 'Unable to evaluate products. Complete all required fields.')
      setResult(data)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Request failed')
    } finally {
      setBusy(false)
    }
  }

  const loadSampleProducts = () => {
    setProducts([
      {
        id: `sample_1_${Date.now()}`,
        name: 'Roasted Oats & Peanut Crunch Bar',
        ingredients: 'Rolled Oats, Roasted Peanuts, Honey, Dark Chocolate',
        allergenStatement: 'Contains: Peanuts. Manufactured on equipment sharing milk.',
        labelComplete: true,
        evidenceSource: 'Sample Package Label #1',
        price: 120
      },
      {
        id: `sample_2_${Date.now()}`,
        name: 'Olive Roasted Fox Nuts (Makhana)',
        ingredients: 'Popped Lotus Seeds, Extra Virgin Olive Oil, Rock Salt, Black Pepper',
        allergenStatement: 'No declared allergens on label.',
        labelComplete: true,
        evidenceSource: 'Sample Package Label #2',
        price: 110
      }
    ])
    setError('')
  }

  return (
    <div className="relative min-h-screen bg-[#030406] text-white selection:bg-emerald-400 selection:text-black overflow-x-clip">
      {/* Precision Tech Dot-Matrix & Volumetric Lighting Blooms */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage: 'radial-gradient(rgba(16,185,129,0.22) 1px, transparent 1px)',
          backgroundSize: '26px 26px',
        }}
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.08, 1], opacity: [0.16, 0.25, 0.16] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-36 -left-32 h-[440px] w-[440px] rounded-full bg-emerald-500/20 blur-[140px]"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.1, 1], opacity: [0.12, 0.22, 0.12] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
        className="pointer-events-none fixed -bottom-40 -right-32 h-[460px] w-[460px] rounded-full bg-cyan-500/15 blur-[150px]"
      />

      <div className="relative z-10">
        <Header />
        <main className="mx-auto max-w-6xl px-4 py-10 sm:py-12 space-y-10">
          {/* HERO BANNER: AUTONOMOUS AGENT WORKSPACE */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="rounded-[28px] p-[1px] bg-gradient-to-br from-emerald-400/50 via-cyan-400/25 to-zinc-900 shadow-[0_30px_90px_rgba(16,185,129,0.16)]"
          >
            <div className="relative rounded-[27px] bg-[#070A0E]/95 p-6 sm:p-9 backdrop-blur-2xl overflow-hidden">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.12),transparent_65%)]" />
              <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-[11px] font-bold text-emerald-300 uppercase tracking-widest mb-3.5">
                    <Bot className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Guardian AI Phase 2 Autonomous Agent</span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-black tracking-[-0.03em] text-white">
                    Autonomous Food Safety{' '}
                    <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                      Control Center
                    </span>
                  </h1>
                  <p className="text-zinc-400 text-sm sm:text-base mt-2.5 leading-relaxed">
                    Launch multi-source catalog research, Jain &amp; Swaminarayan cultural firewalls, and 15-allergen cross-contact checks inside the full Guardian Agent Cockpit.
                  </p>
                </div>
                <Link
                  href="/guardian/agent"
                  className="inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 hover:brightness-110 text-black px-7 py-4 font-black text-sm sm:text-base transition-transform hover:scale-[1.02] shadow-[0_0_35px_rgba(16,185,129,0.35)] shrink-0"
                >
                  <span>Open Agent Cockpit</span>
                  <ArrowRight className="w-4 h-4 text-black stroke-[2.5]" />
                </Link>
              </div>
            </div>
          </motion.div>

          {/* SECTION: MANUAL LABEL EVALUATOR */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-emerald-400 font-bold">
                Deterministic Sandbox
              </span>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white mt-1">
                Custom Label Evaluation Studio
              </h2>
              <p className="text-zinc-400 text-xs sm:text-sm mt-1">
                Evaluate verbatim ingredient &amp; allergen statements with zero LLM guesswork.
              </p>
            </div>
            <button
              type="button"
              onClick={loadSampleProducts}
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 px-4 py-2.5 text-xs font-bold text-emerald-300 transition cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <Sparkles className="w-3.5 h-3.5" /> Load Sample Comparison
            </button>
          </div>

          <section className="rounded-3xl p-[1px] bg-gradient-to-b from-white/15 to-zinc-900/90">
            <div className="rounded-[23px] bg-[#080B0F]/95 p-6 sm:p-7 backdrop-blur-xl space-y-6">
              <div className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-400">
                  1
                </span>
                <h3 className="text-lg font-bold text-white">Set Shopping Goal &amp; Avoid Rules</h3>
              </div>

              <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400">
                What are you researching?
                <textarea
                  value={goal}
                  onChange={e => setGoal(e.target.value)}
                  maxLength={500}
                  rows={2}
                  className="mt-2 w-full rounded-xl bg-black/70 border border-white/10 p-3.5 text-white text-sm font-sans normal-case focus:border-emerald-400 outline-none transition"
                />
              </label>

              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-3">
                  Ingredients to avoid (select at least one):
                </p>
                <div className="flex gap-2 flex-wrap">
                  {choices.map(c => {
                    const active = constraints.includes(c)
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() =>
                          setConstraints(old => (old.includes(c) ? old.filter(v => v !== c) : [...old, c]))
                        }
                        className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                          active
                            ? 'bg-emerald-500/15 border-emerald-400 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.18)]'
                            : 'bg-white/[0.03] border-white/10 text-zinc-400 hover:text-zinc-200 hover:border-white/25'
                        }`}
                      >
                        {active ? `✓ ${c.replace('_', ' ')}` : `+ ${c.replace('_', ' ')}`}
                      </button>
                    )
                  })}
                </div>
              </div>

              <label className="block text-xs font-mono uppercase tracking-wider text-zinc-400">
                Maximum price per product (INR ₹, optional):
                <input
                  value={budget}
                  onChange={e => setBudget(e.target.value)}
                  type="number"
                  min="0"
                  className="mt-2 block w-full sm:w-64 rounded-xl bg-black/70 border border-white/10 p-3 text-white text-sm font-sans focus:border-emerald-400 outline-none transition"
                />
              </label>
            </div>
          </section>

          <section className="rounded-3xl p-[1px] bg-gradient-to-b from-white/15 to-zinc-900/90">
            <div className="rounded-[23px] bg-[#080B0F]/95 p-6 sm:p-7 backdrop-blur-xl space-y-5">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs font-black text-emerald-400">
                    2
                  </span>
                  <h3 className="text-lg font-bold text-white">Product Label Evidence</h3>
                </div>
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-mono text-zinc-300">
                  {products.length} Item{products.length > 1 ? 's' : ''} Loaded
                </span>
              </div>

              <p className="text-xs text-amber-300/90 flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                Copy the printed ingredient list and allergen statement accurately, or snap a photo for automatic OCR extraction.
              </p>

              {/* CAMERA & PHOTO UPLOAD TOOLBAR */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 flex flex-col sm:flex-row items-center justify-between gap-3.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/35 shrink-0">
                    <Camera className="w-5 h-5" />
                  </span>
                  <div>
                    <h4 className="text-sm font-bold text-white">Snap or Upload Packaging Photo</h4>
                    <p className="text-xs text-zinc-400">
                      ScanSafe Vision OCR extracts product name, ingredients &amp; allergens automatically.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={isOcrProcessing}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 disabled:opacity-50 text-black px-4 py-2.5 text-xs font-black transition shadow-[0_0_20px_rgba(16,185,129,0.25)] cursor-pointer"
                  >
                    <Camera className="w-4 h-4 text-black" />
                    Take Photo
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isOcrProcessing}
                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 text-zinc-200 px-4 py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-zinc-400" />
                    Upload Image
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={handleFileUpload}
                  />
                </div>
              </div>

              {isOcrProcessing && (
                <div className="rounded-xl border border-emerald-500/40 bg-black/70 p-3 flex items-center gap-2.5 text-xs text-emerald-300">
                  <RefreshCw className="w-4 h-4 text-emerald-400 animate-spin" />
                  <span>{ocrStatusText || 'Extracting ingredients from packaging image via Vision OCR...'}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4">
                {products.map((p, i) => (
                  <div key={p.id} className="rounded-2xl bg-black/60 border border-white/10 p-5 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-xs font-mono font-bold uppercase tracking-wider text-emerald-400">
                        Product #{i + 1}
                      </span>
                      <button
                        type="button"
                        className="text-rose-400 hover:text-rose-300 text-xs font-semibold cursor-pointer disabled:opacity-30"
                        disabled={products.length === 1}
                        onClick={() => setProducts(old => old.filter(x => x.id !== p.id))}
                      >
                        Remove
                      </button>
                    </div>
                    <div className="grid md:grid-cols-2 gap-3">
                      <input
                        aria-label="Product name"
                        placeholder="Product name"
                        value={p.name}
                        onChange={e => update(p.id, { name: e.target.value })}
                        className="p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-sm text-white focus:border-emerald-400 outline-none"
                      />
                      <input
                        aria-label="Price in INR"
                        type="number"
                        min="0"
                        placeholder="Price in INR (optional)"
                        value={p.price ?? ''}
                        onChange={e => update(p.id, { price: e.target.value ? Number(e.target.value) : undefined })}
                        className="p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-sm text-white focus:border-emerald-400 outline-none"
                      />
                    </div>
                    <textarea
                      aria-label="Exact ingredients"
                      placeholder="Exact ingredients printed on package"
                      rows={2}
                      value={p.ingredients}
                      onChange={e => update(p.id, { ingredients: e.target.value })}
                      className="w-full p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-sm text-white focus:border-emerald-400 outline-none"
                    />
                    <textarea
                      aria-label="Exact allergen statement"
                      placeholder="Exact allergen or may-contain statement"
                      rows={2}
                      value={p.allergenStatement}
                      onChange={e => update(p.id, { allergenStatement: e.target.value })}
                      className="w-full p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-sm text-white focus:border-emerald-400 outline-none"
                    />
                    <input
                      aria-label="Source reference"
                      placeholder="Source: batch number, packaging photo reference, or URL"
                      value={p.evidenceSource}
                      onChange={e => update(p.id, { evidenceSource: e.target.value })}
                      className="w-full p-3 rounded-xl bg-[#0B0E14] border border-white/10 text-sm text-white focus:border-emerald-400 outline-none"
                    />
                    <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.labelComplete}
                        onChange={e => update(p.id, { labelComplete: e.target.checked })}
                        className="rounded border-zinc-700 text-emerald-500 focus:ring-emerald-500"
                      />
                      I have verified the complete legible ingredients and allergen statements
                    </label>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={products.length >= 20}
                  onClick={() => setProducts(p => [...p, blankProduct()])}
                  className="px-4 py-2.5 border border-white/15 hover:border-white/30 bg-white/[0.04] rounded-xl text-xs font-bold text-zinc-200 transition cursor-pointer"
                >
                  + Add Another Product
                </button>

                <button
                  type="button"
                  disabled={busy || constraints.length === 0}
                  onClick={run}
                  className="w-full sm:w-auto bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 hover:brightness-110 disabled:opacity-50 text-black font-black rounded-2xl px-8 py-3.5 text-sm transition shadow-[0_0_30px_rgba(16,185,129,0.3)] cursor-pointer"
                >
                  {busy ? 'Evaluating Evidence…' : 'Run Guardian Evaluation'}
                </button>
              </div>
            </div>
          </section>

          {error && (
            <div role="alert" className="p-4 rounded-2xl bg-rose-950/35 border border-rose-500/40 text-rose-200 text-sm flex items-center gap-2.5">
              <Ban className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <section aria-live="polite" className="space-y-6 pt-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <span className="text-xs font-mono text-emerald-400 uppercase tracking-widest">
                    Run ID: {result.runId}
                  </span>
                  <h3 className="text-2xl font-black text-white mt-1">Guardian Audit Findings</h3>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {result.products.map(p => (
                  <div
                    key={p.id}
                    className={`border p-5 rounded-2xl space-y-3 backdrop-blur-xl ${
                      p.status === 'excluded'
                        ? 'bg-rose-950/20 border-rose-500/35'
                        : p.status === 'needs_review'
                        ? 'bg-amber-950/20 border-amber-500/35'
                        : 'bg-emerald-950/20 border-emerald-500/40'
                    }`}
                  >
                    <div className="flex justify-between items-start gap-2">
                      <h4 className="font-bold text-white text-base">{p.name || 'Untitled Product'}</h4>
                      <span
                        className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full shrink-0 ${
                          p.status === 'excluded'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : p.status === 'needs_review'
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        }`}
                      >
                        {p.status.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 font-mono">Source: {p.evidenceSource || 'User input'}</p>
                    <p className="text-xs text-zinc-200 leading-relaxed">{p.reasons.join(' ')}</p>

                    {/* GO TO PRODUCT / BUY LINKS */}
                    <div className="flex items-center gap-1.5 flex-wrap pt-3 border-t border-white/10">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1 mr-1">
                        <ShoppingBag className="w-3 h-3 text-emerald-400" /> Go to Product:
                      </span>
                      <a
                        href={`https://blinkit.com/s/?q=${encodeURIComponent(p.name || 'grocery')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-yellow-400/10 hover:bg-yellow-400/20 text-yellow-300 border border-yellow-400/30 px-2.5 py-1 text-[10px] font-bold transition"
                      >
                        Blinkit <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a
                        href={`https://www.zeptonow.com/search?q=${encodeURIComponent(p.name || 'grocery')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                      >
                        Zepto <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a
                        href={`https://www.bigbasket.com/ps/?q=${encodeURIComponent(p.name || 'grocery')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                      >
                        BigBasket <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a
                        href={`https://www.amazon.in/s?k=${encodeURIComponent(p.name || 'grocery')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 border border-orange-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                      >
                        Amazon <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>

              <div className="border border-emerald-500/40 bg-emerald-950/20 rounded-3xl p-6 space-y-3 backdrop-blur-xl">
                <h4 className="font-bold text-emerald-300 mb-2 flex items-center gap-2">
                  <CheckCircle className="w-4 h-4 text-emerald-400" />
                  <span>Candidate Shortlist (Evidence-Verified)</span>
                </h4>
                {result.shortlist.length ? (
                  <div className="space-y-3">
                    {result.shortlist.map(id => {
                      const candidateProd = result.products.find(p => p.id === id)
                      const cName = candidateProd?.name || id
                      return (
                        <div key={id} className="p-3.5 rounded-2xl bg-black/60 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="text-sm font-bold text-white flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-400" />
                            {cName}
                          </span>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <a
                              href={`https://blinkit.com/s/?q=${encodeURIComponent(cName)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-yellow-400/10 hover:bg-yellow-400/20 text-yellow-300 border border-yellow-400/30 px-2.5 py-1 text-[10px] font-bold transition"
                            >
                              Blinkit <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href={`https://www.zeptonow.com/search?q=${encodeURIComponent(cName)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                            >
                              Zepto <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href={`https://www.bigbasket.com/ps/?q=${encodeURIComponent(cName)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                            >
                              BigBasket <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href={`https://www.amazon.in/s?k=${encodeURIComponent(cName)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-lg bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 border border-orange-500/30 px-2.5 py-1 text-[10px] font-bold transition"
                            >
                              Amazon <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-400">
                    No candidate has sufficient verified packaging evidence to qualify for the safe shortlist.
                  </p>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {/* LIVE CAMERA VIEWFINDER MODAL */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-950 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-emerald-400" />
                <h3 className="text-sm font-bold text-white">Capture Food Package Label</h3>
              </div>
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {cameraError ? (
              <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300 space-y-3">
                <p>{cameraError}</p>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white px-3 py-1.5 text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-zinc-800 bg-black flex items-center justify-center">
                  <video
                    ref={videoRef}
                    playsInline
                    autoPlay
                    muted
                    className="h-full w-full object-cover"
                  />
                  {/* Framing Crosshair Overlay */}
                  <div className="absolute inset-6 border-2 border-dashed border-emerald-400/60 rounded-lg pointer-events-none flex flex-col justify-between p-2">
                    <span className="text-[10px] uppercase font-mono tracking-wider text-emerald-400 bg-black/60 px-1.5 py-0.5 rounded self-start">
                      Align Ingredients & Allergen Box
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 bg-black/60 px-1.5 py-0.5 rounded self-end">
                      ScanSafe High-Res Capture
                    </span>
                  </div>
                </div>

                <canvas ref={canvasRef} className="hidden" />

                <div className="flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={capturePhoto}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black px-4 py-2.5 text-xs font-bold transition shadow-lg shadow-emerald-500/20"
                  >
                    <Camera className="w-4 h-4 text-black" />
                    Snap Photo & Extract Evidence
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
