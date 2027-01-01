'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Header from '@/components/Header'
import ScanUpload from '@/components/ScanUpload'
import ResultCard, { IngredientAnalysisResult } from '@/components/ResultCard'
import { supabase, ensurePersistentSession } from '@/lib/supabase'
import { evaluateFreeTrial } from '@/lib/plans'
import { User } from '@supabase/supabase-js'
import { motion, AnimatePresence } from 'framer-motion'
import { 
  Sparkles, 
  ArrowLeft, 
  RefreshCw, 
  AlertCircle, 
  HelpCircle, 
  ChefHat, 
  Users, 
  TrendingUp, 
  Camera, 
  Trash2, 
  Plus, 
  Check, 
  FileText,
  X,
  Zap,
  GitCompare,
  ScanBarcode
} from 'lucide-react'
import BarcodeScannerModal from '@/components/BarcodeScannerModal'
import { VariantSelectorModal, ProductVariantItem } from '@/components/VariantSelectorModal'

export default function ScanPage() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'scan' | 'composer' | 'family' | 'trends'>('scan')
  
  // User Session
  const [user, setUser] = useState<User | null>(null)
  const [loadingSession, setLoadingSession] = useState(true)
  const [profile, setProfile] = useState<{ 
    plan: string 
    plan_type?: string
    plan_expires_at?: string | null
    scans_today: number
    scan_credits?: number
    dietary_profile?: {
      age?: number
      weight?: number
      allergies: string[]
      conditions: string[]
      goals: string[]
    }
  } | null>(null)

  // Scanner State
  const [scanResult, setScanResult] = useState<IngredientAnalysisResult | null>(null)
  const [scanId, setScanId] = useState<string>('')
  const [scanImageUrl, setScanImageUrl] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Barcode & Reviewed Catalog State
  const [isBarcodeModalOpen, setIsBarcodeModalOpen] = useState(false)
  const [isVariantModalOpen, setIsVariantModalOpen] = useState(false)
  const [variantsList, setVariantsList] = useState<ProductVariantItem[]>([])
  const [variantQuery, setVariantQuery] = useState('')
  const [isLookingUpBarcode, setIsLookingUpBarcode] = useState(false)

  const handleBarcodeDetected = async (barcode: string) => {
    setIsBarcodeModalOpen(false)
    setIsLookingUpBarcode(true)
    setErrorMsg(null)
    try {
      const res = await fetch(`/api/products/lookup?barcode=${encodeURIComponent(barcode)}`)
      const data = await res.json()

      if (data.is_ambiguous && data.variants) {
        setVariantQuery(barcode)
        setVariantsList(data.variants)
        setIsVariantModalOpen(true)
        return
      }

      if (data.found && data.product) {
        const prod = data.product
        const mappedResult: IngredientAnalysisResult = {
          id: prod.barcode || `catalog_${Date.now()}`,
          product_name: prod.product_name,
          brand: prod.brand || 'Unbranded',
          health_score: prod.health_score,
          health_score_reason: prod.health_score_reason,
          safety_level: prod.safety_level || 'moderate',
          description: prod.raw_data?.description || `Catalog record for ${prod.product_name}.`,
          image_url: prod.evidence_images?.[0] || undefined,
          evidence_images: prod.evidence_images || [],
          panel_status: 'extracted',
          review_status: prod.review_status,
          last_reviewed_at: prod.last_reviewed_at,
          version: prod.version,
          variant: prod.variant,
          pack_size: prod.pack_size,
          nutrition_basis: prod.nutrition_basis,
          ingredients: prod.ingredients || [],
          additives: prod.additives || [],
          allergens: prod.allergens || [],
          allergens_declared: prod.allergens_declared || [],
          recommendations: prod.recommendations || [],
          nutrition_facts: prod.nutrition_facts || undefined,
          upf_score: prod.upf_score || 3,
          glycemic_index_estimate: prod.glycemic_index_estimate || 'medium',
          dietary_compatibility: prod.dietary_compatibility || undefined
        }
        setScanResult(mappedResult)
        setScanId(mappedResult.id || '')
        setScanImageUrl(mappedResult.image_url || null)
        fetch('/api/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event_name: 'result_reviewed',
            metadata: { source: 'barcode_catalog', review_status: prod.review_status }
          })
        }).catch(() => {})
      } else {
        setErrorMsg(`Barcode "${barcode}" not yet in reviewed catalog. Please take a photo of the label to scan.`)
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Error looking up barcode')
    } finally {
      setIsLookingUpBarcode(false)
    }
  }

  const handleSelectVariant = async (variant: ProductVariantItem) => {
    setIsVariantModalOpen(false)
    handleBarcodeDetected(variant.id)
  }

  // History / Recent scans
  const [recentScans, setRecentScans] = useState<any[]>([])

  // Meal Composer State
  const [selectedScanIds, setSelectedScanIds] = useState<string[]>([])
  const [itemQuantities, setItemQuantities] = useState<Record<string, { quantity: number; unit: 'g' | 'ml' | 'servings' }>>({})
  const [mealName, setMealName] = useState('')
  const [compositing, setCompositing] = useState(false)
  const [composedMeal, setComposedMeal] = useState<any | null>(null)
  const [composerHistory, setComposerHistory] = useState<any[]>([])
  const [mealOpKey, setMealOpKey] = useState<string>(() => 
    typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
  )

  // Family Mode / Profiles State
  const [familyMembers, setFamilyMembers] = useState<any[]>([])
  const [newMemberName, setNewMemberName] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)

  // Dietary Preferences Options (local controls)
  const [userAge, setUserAge] = useState<number | ''>('')
  const [userWeight, setUserWeight] = useState<number | ''>('')
  const [selectedAllergies, setSelectedAllergies] = useState<string[]>([])
  const [selectedConditions, setSelectedConditions] = useState<string[]>([])
  const [customBlacklist, setCustomBlacklist] = useState<string[]>([])
  const [newBlacklistItem, setNewBlacklistItem] = useState('')

  useEffect(() => {
    let isMounted = true

    // Safety timeout: never leave user hanging on loading spinner if network hangs
    const safetyTimer = setTimeout(() => {
      if (isMounted) setLoadingSession(false)
    }, 3000)

    // 1. Restore persistent session automatically (cookies -> refresh -> localStorage backup)
    ensurePersistentSession().then(async (session) => {
      if (!isMounted) return
      const activeUser = session?.user ?? null

      setUser(activeUser)

      if (activeUser) {
        // Fast path: parallelize profile ensure & profile fetch
        try {
          await Promise.allSettled([
            fetch('/api/profile/ensure', { method: 'POST' }),
            fetchProfile(activeUser.id)
          ])
        } catch (e) {
          console.warn('Initial profile load warning:', e)
        }

        // Release UI block immediately so scanner is responsive
        if (isMounted) setLoadingSession(false)

        // Asynchronously hydrate secondary tabs without blocking scanner
        Promise.allSettled([
          fetchRecentScans(activeUser.id),
          fetchFamilyMembers(activeUser.id),
          fetchComposerHistory(activeUser.id),
          fetchBlacklist(activeUser.id)
        ]).catch(() => {})
      } else {
        if (isMounted) setLoadingSession(false)
      }

      clearTimeout(safetyTimer)
    }).catch((err) => {
      console.warn('Session check warning:', err)
      if (isMounted) setLoadingSession(false)
    })

    // 2. Listen for auth changes (token refreshes, sign ins, explicit sign outs)
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser(session.user)
        await fetchProfile(session.user.id)
      } else if (event === 'SIGNED_OUT') {
        setUser(null)
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [router])

  const fetchProfile = async (userId: string) => {
    try {
      // First attempt query with extended columns
      const { data, error } = await supabase
        .from('profiles')
        .select('plan, plan_type, scan_credits')
        .eq('id', userId)
        .maybeSingle()
      
      if (!error && data) {
        setProfile(data as any)
      }

      // Try reading dietary_profile separately without throwing if column absent
      try {
        const { data: dietData } = await supabase
          .from('profiles')
          .select('dietary_profile')
          .eq('id', userId)
          .maybeSingle()
        if (dietData?.dietary_profile) {
          const dp = dietData.dietary_profile || {}
          setUserAge(dp.age || '')
          setUserWeight(dp.weight || '')
          setSelectedAllergies(dp.allergies || [])
          setSelectedConditions(dp.conditions || [])
        } else if (typeof window !== 'undefined') {
          const localDiet = localStorage.getItem('scansafe_dietary_profile')
          if (localDiet) {
            const dp = JSON.parse(localDiet)
            setUserAge(dp.age || '')
            setUserWeight(dp.weight || '')
            setSelectedAllergies(dp.allergies || [])
            setSelectedConditions(dp.conditions || [])
          }
        }
      } catch {
        if (typeof window !== 'undefined') {
          const localDiet = localStorage.getItem('scansafe_dietary_profile')
          if (localDiet) {
            const dp = JSON.parse(localDiet)
            setUserAge(dp.age || '')
            setUserWeight(dp.weight || '')
            setSelectedAllergies(dp.allergies || [])
            setSelectedConditions(dp.conditions || [])
          }
        }
      }
    } catch (err) {
      console.error('Error loading profile:', err)
    }
  }

  const fetchRecentScans = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('scans')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(10)
      
      if (!error && data) {
        setRecentScans(data)
      }
    } catch (e) {
      console.error('Error fetching recent scans:', e)
    }
  }

  const fetchFamilyMembers = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('family_members')
        .select('*')
        .eq('user_id', userId)
      
      if (!error && data) {
        setFamilyMembers(data)
      }
    } catch (e) {
      console.error('Error loading family members:', e)
    }
  }

  const fetchComposerHistory = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('meal_compositions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      
      if (!error && data) {
        setComposerHistory(data)
      }
    } catch (e) {
      console.error('Error loading composite meals:', e)
    }
  }

  const fetchBlacklist = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('blacklist')
        .select('*')
        .eq('user_id', userId)
      
      if (!error && data) {
        setCustomBlacklist(data.map((b: any) => b.ingredient))
      }
    } catch (e) {
      console.error('Error loading blacklist:', e)
    }
  }

  const handleScanStart = () => {
    setScanResult(null)
    setScanId('')
    setScanImageUrl(null)
    setErrorMsg(null)
  }

  const handleScanComplete = async (result: any, newScanId?: string, imageUrl?: string) => {
    setScanResult(result)
    setScanId(newScanId || '')
    const finalImg = imageUrl || result?.image_url || result?.image || null
    setScanImageUrl(finalImg)
    setErrorMsg(null)
    setCompositing(false)
    setMealName('')
    
    // Refresh credits and history in the background without blocking UI
    if (user) {
      Promise.allSettled([
        fetchProfile(user.id),
        fetchRecentScans(user.id)
      ]).catch(() => {})
    }
  }

  const handleScanError = (error: string) => {
    if (error.startsWith('LIMIT_EXCEEDED:')) {
      const msg = error.replace('LIMIT_EXCEEDED:', '')
      setErrorMsg(msg)
    } else {
      setErrorMsg(error)
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }

  const [loadingGuestSample, setLoadingGuestSample] = useState(false)

  const handleGuestSampleScan = async (sampleName: string = 'Lotte Choco Pie') => {
    setLoadingGuestSample(true)
    setErrorMsg(null)
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isSample: true,
          productName: sampleName,
          preferences: selectedAllergies,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data?.analysis) {
        throw new Error(data?.message || data?.error || 'Could not load sample analysis.')
      }
      await handleScanComplete(data.analysis, data.scanId || 'sample_demo_id')
    } catch (err: any) {
      handleScanError(err?.message || 'Could not load sample analysis.')
    } finally {
      setLoadingGuestSample(false)
    }
  }

  const resetScanner = () => {
    setScanResult(null)
    setScanId('')
    setScanImageUrl(null)
    setErrorMsg(null)
  }

  // Meal Composer Submissions
  const handleQuantityChange = (id: string, qty: number) => {
    setMealOpKey(typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`)
    setItemQuantities((prev) => ({
      ...prev,
      [id]: {
        quantity: isNaN(qty) ? 1 : Math.max(0.1, qty),
        unit: prev[id]?.unit || 'g'
      }
    }))
  }

  const handleUnitChange = (id: string, newUnit: 'g' | 'ml' | 'servings') => {
    setMealOpKey(typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`)
    setItemQuantities((prev) => {
      const current = prev[id] || { quantity: 100, unit: 'g' }
      let newQty = current.quantity
      if (newUnit === 'servings' && current.unit !== 'servings') {
        newQty = 1
      } else if (newUnit !== 'servings' && current.unit === 'servings') {
        newQty = 100
      }
      return {
        ...prev,
        [id]: {
          quantity: newQty,
          unit: newUnit
        }
      }
    })
  }

  const handleComposeMeal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedScanIds.length === 0 || compositing) return
    setCompositing(true)
    setComposedMeal(null)
    setErrorMsg(null)
    try {
      const activeSession = await Promise.race([
        ensurePersistentSession(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000))
      ]).catch(() => null)

      const authHeader: Record<string, string> = {}
      if (activeSession?.access_token) {
        authHeader['Authorization'] = `Bearer ${activeSession.access_token}`
      }

      const items = selectedScanIds.map((id) => ({
        scanId: id,
        quantity: itemQuantities[id]?.quantity ?? 100,
        unit: itemQuantities[id]?.unit ?? 'g'
      }))

      const idempotencyKey = mealOpKey || (typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`)
      const res = await fetch('/api/meal-composer', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
          ...authHeader
        },
        body: JSON.stringify({
          items,
          mealName: mealName || 'Balanced Mix',
          idempotencyKey
        })
      })
      const data = await res.json()
      if (res.ok && data.success) {
        setComposedMeal(data.meal)
        setMealOpKey(typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`)
        if (user) fetchComposerHistory(user.id)
      } else {
        setErrorMsg(data.message || data.error || 'Failed to compose meal analysis.')
      }
    } catch (err: any) {
      console.error(err)
      setErrorMsg(err?.message || 'Network error while analyzing combined items.')
    } finally {
      setCompositing(false)
    }
  }

  const toggleSelectScan = (id: string) => {
    setMealOpKey(typeof crypto !== 'undefined' && crypto.randomUUID ? `meal_${crypto.randomUUID()}` : `meal_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`)
    setSelectedScanIds((prev) => 
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    )
  }

  // Profile Customizations
  const handleSaveProfileSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user) return
    setSavingProfile(true)
    try {
      const dietaryProfile = {
        age: userAge ? Number(userAge) : null,
        weight: userWeight ? Number(userWeight) : null,
        allergies: selectedAllergies,
        conditions: selectedConditions
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('scansafe_dietary_profile', JSON.stringify(dietaryProfile))
      }

      try {
        await supabase
          .from('profiles')
          .update({ dietary_profile: dietaryProfile })
          .eq('id', user.id)
      } catch (dbErr) {
        // column may not exist yet in schema cache; saved locally
      }

      alert('Dietary & FCS health settings updated successfully!')
      fetchProfile(user.id)
    } catch (err: any) {
      alert(err.message || 'Error updating settings.')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleAddFamilyMember = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !newMemberName.trim()) return
    try {
      const { error } = await supabase
        .from('family_members')
        .insert({
          user_id: user.id,
          name: newMemberName.trim().replace(/[<>]/g, ''),
          dietary_profile: { allergies: [], conditions: [] }
        })
      if (!error) {
        setNewMemberName('')
        fetchFamilyMembers(user.id)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const handleDeleteFamilyMember = async (id: string) => {
    try {
      const { error } = await supabase
        .from('family_members')
        .delete()
        .eq('id', id)
      if (!error && user) {
        fetchFamilyMembers(user.id)
      }
    } catch (e) {
      console.error(e)
    }
  }

  const handleAddBlacklist = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!user || !newBlacklistItem.trim()) return
    try {
      const item = newBlacklistItem.trim().toLowerCase().replace(/[<>]/g, '')
      const { error } = await supabase
        .from('blacklist')
        .insert({ user_id: user.id, ingredient: item })
      if (!error) {
        setNewBlacklistItem('')
        fetchBlacklist(user.id)
      } else {
        if (error.code === '23505') alert('Ingredient is already blacklisted.')
      }
    } catch (e) {
      console.error(e)
    }
  }

  const handleRemoveBlacklist = async (ingredient: string) => {
    if (!user) return
    try {
      const { error } = await supabase
        .from('blacklist')
        .delete()
        .eq('user_id', user.id)
        .eq('ingredient', ingredient)
      if (!error) {
        fetchBlacklist(user.id)
      }
    } catch (e) {
      console.error(e)
    }
  }

  if (loadingSession) {
    return (
      <div className="relative min-h-screen bg-[#050608] text-white flex flex-col items-center justify-center overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 opacity-45"
          style={{
            backgroundImage: 'radial-gradient(rgba(16,185,129,0.28) 1px, transparent 1px)',
            backgroundSize: '28px 28px',
          }}
        />
        <div className="relative z-10 flex flex-col items-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 shadow-[0_0_30px_rgba(16,185,129,0.2)]">
            <RefreshCw className="w-6 h-6 text-emerald-400 animate-spin" />
          </div>
          <span className="text-zinc-400 text-xs mt-4 font-bold uppercase tracking-[0.18em]">
            Validating clinical session...
          </span>
        </div>
      </div>
    )
  }

  // Calculate trends index counts
  const safetyStats = { safe: 0, moderate: 0, danger: 0 }
  let averageHistoryScore = 0
  if (recentScans.length > 0) {
    let sum = 0
    recentScans.forEach((s) => {
      sum += s.health_score || 0
      const safety = s.safety_level || 'moderate'
      if (safety === 'safe') safetyStats.safe++
      else if (safety === 'moderate') safetyStats.moderate++
      else if (safety === 'danger') safetyStats.danger++
    })
    averageHistoryScore = Math.round(sum / recentScans.length)
  }

  const workspaceTabs = [
    { id: 'scan' as const, label: 'Scanner', icon: Camera, locked: false },
    { id: 'compare' as const, label: 'Compare Mode', icon: GitCompare, locked: false, href: '/compare' },
    { id: 'composer' as const, label: 'Meal Composer', icon: ChefHat, locked: !user, lockAlert: 'Please sign in to use the Meal Composer.' },
    { id: 'family' as const, label: 'Family Mode', icon: Users, locked: !user, lockAlert: 'Please sign in to manage family profiles.' },
    { id: 'trends' as const, label: 'Trends', icon: TrendingUp, locked: !user, lockAlert: 'Please sign in to view trends.' },
  ]

  return (
    <div className="relative min-h-screen bg-[#050608] text-white selection:bg-emerald-500 selection:text-black overflow-x-clip">
      {/* Tech dot-grid backdrop & ambient floating orbs matching /auth */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 opacity-45"
        style={{
          backgroundImage: 'radial-gradient(rgba(16,185,129,0.24) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.08, 1], opacity: [0.16, 0.24, 0.16] }}
        transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none fixed -top-36 -left-32 h-[420px] w-[420px] rounded-full bg-emerald-500/20 blur-[130px]"
      />
      <motion.div
        aria-hidden="true"
        animate={{ scale: [1, 1.1, 1], opacity: [0.12, 0.2, 0.12] }}
        transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
        className="pointer-events-none fixed -bottom-40 -right-32 h-[440px] w-[440px] rounded-full bg-cyan-500/15 blur-[140px]"
      />

      <div className="relative z-10">
        <Header />

        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          {/* Banner Details */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4 }}
            className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between mb-7 pb-6 border-b border-zinc-800/80"
          >
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300 mb-3">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Clinical Toxicology Workspace
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white flex items-center gap-2.5">
                ScanSafe{' '}
                <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-cyan-300 bg-clip-text text-transparent">
                  ULTRA
                </span>
                <Sparkles className="w-6 h-6 text-emerald-400" />
              </h1>
              <p className="text-zinc-400 text-xs sm:text-sm mt-1.5 max-w-xl leading-relaxed">
                Food Toxicology Audit, Personalized Allergen Analytics, &amp; Deep Marketplace Alternative Sourcing.
              </p>
            </div>

            {user && profile ? (() => {
              const freeTrial = evaluateFreeTrial(profile.plan, user.created_at)
              const displayedCredits = freeTrial.expired ? 0 : (profile.scan_credits ?? 0)
              return (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-zinc-800/90 bg-[#0B0D10]/85 backdrop-blur-xl px-4 py-3 text-xs text-zinc-300 shadow-[0_12px_36px_rgba(0,0,0,0.45)] self-start md:self-auto">
                  <span>
                    Plan:{' '}
                    <strong className="text-white uppercase tracking-wide">
                      {profile.plan === 'pro' ? `PRO (${profile.plan_type || 'Pack'})` : 'Free'}
                    </strong>
                  </span>
                  <div className="w-[1px] h-4 bg-zinc-800" />
                  <span>
                    Available Credits:{' '}
                    <strong className={`font-black text-sm ${freeTrial.expired ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {displayedCredits}
                    </strong>
                    {freeTrial.isFreePlan && (
                      <span className={`ml-1.5 text-[11px] font-semibold ${freeTrial.expired ? 'text-rose-400' : 'text-zinc-400'}`}>
                        {freeTrial.expired
                          ? '(7-day trial expired)'
                          : `(${freeTrial.daysRemaining}d left)`}
                      </span>
                    )}
                  </span>
                  <div className="w-[1px] h-4 bg-zinc-800" />
                  <Link
                    href="/pricing"
                    className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-emerald-300 font-bold hover:bg-emerald-500/25 transition"
                  >
                    {freeTrial.expired ? 'Upgrade Plan' : '+ Refill Pack'}
                  </Link>
                </div>
              )
            })() : user ? (
              <div className="flex items-center gap-3 rounded-2xl border border-zinc-800/90 bg-[#0B0D10]/85 backdrop-blur-xl px-4 py-3 text-xs text-zinc-400 self-start md:self-auto">
                <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Syncing account profile...</span>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-2xl border border-zinc-800/90 bg-[#0B0D10]/85 backdrop-blur-xl px-4 py-3 text-xs text-zinc-300 shadow-[0_12px_36px_rgba(0,0,0,0.45)] self-start md:self-auto">
                <span>Plan: <strong className="text-white uppercase">Guest</strong></span>
                <div className="w-[1px] h-4 bg-zinc-800" />
                <Link
                  href="/auth"
                  className="rounded-lg bg-emerald-500 px-3 py-1 text-black font-black hover:bg-emerald-400 transition"
                >
                  Sign In to Scan
                </Link>
              </div>
            )}
          </motion.div>

          {/* Segmented Navigation Dock */}
          <div className="mb-8 flex justify-start overflow-x-auto pb-1">
            <div className="inline-flex items-center gap-1 rounded-2xl border border-zinc-800/90 bg-[#0B0D10]/90 p-1.5 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
              {workspaceTabs.map((tab) => {
                const Icon = tab.icon
                const isActive = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.href) {
                        router.push(tab.href)
                        return
                      }
                      if (tab.locked) {
                        alert(tab.lockAlert)
                        return
                      }
                      if (tab.id !== 'compare') {
                        setActiveTab(tab.id)
                      }
                    }}
                    className={`relative flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-100'
                    } ${tab.locked ? 'opacity-50' : ''}`}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="scanWorkspaceTab"
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-xl bg-emerald-500/15 border border-emerald-500/35 shadow-[0_0_20px_rgba(16,185,129,0.12)]"
                      />
                    )}
                    <Icon
                      className={`relative z-10 w-4 h-4 ${
                        tab.id === 'compare' ? 'text-emerald-400' : isActive ? 'text-emerald-400' : ''
                      }`}
                    />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* SCANNER PANEL */}
          {activeTab === 'scan' && (
            <div className="flex flex-col gap-6">
              <AnimatePresence>
                {errorMsg && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="max-w-2xl mx-auto w-full rounded-2xl border border-rose-500/35 bg-rose-950/25 backdrop-blur-xl p-4 sm:p-5 flex gap-3.5 items-start justify-between shadow-[0_12px_36px_rgba(244,63,94,0.1)]"
                  >
                    <div className="flex gap-3.5 items-start">
                      <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-bold text-rose-200">Analysis Notice</h4>
                        <p className="text-rose-200/85 text-xs sm:text-sm mt-1 leading-relaxed">{errorMsg}</p>

                        {/* Contextual CTAs based on error message */}
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg('')
                              // Find and trigger scan submit if image is present
                              const analyzeBtn = document.querySelector('button[data-testid="analyze-btn"]') as HTMLButtonElement
                              if (analyzeBtn) analyzeBtn.click()
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800/90 hover:bg-zinc-700 text-white font-bold text-xs transition cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Retry Scan
                          </button>
                          {(errorMsg.toLowerCase().includes('sign in') || errorMsg.toLowerCase().includes('auth')) && (
                            <Link
                              href="/auth"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs transition"
                            >
                              Sign In Now
                            </Link>
                          )}
                          {(errorMsg.toLowerCase().includes('credit') || errorMsg.toLowerCase().includes('pack')) && (
                            <Link
                              href="/pricing"
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs transition"
                            >
                              Refill Scan Credits
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      onClick={() => setErrorMsg('')}
                      className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 transition cursor-pointer shrink-0"
                      title="Dismiss notice"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {!user && !scanResult ? (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="max-w-2xl mx-auto w-full rounded-3xl p-[1px] bg-gradient-to-b from-emerald-500/35 via-zinc-800/70 to-zinc-900/90 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
                >
                  <div className="rounded-[23px] bg-[#0B0D10]/95 backdrop-blur-2xl p-8 py-14 text-center">
                    <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 shadow-[0_0_30px_rgba(16,185,129,0.18)]">
                      <Camera className="w-7 h-7" />
                    </div>
                    <h3 className="text-2xl font-black tracking-tight text-white mb-2">Scan Food Ingredients</h3>
                    <p className="text-zinc-400 text-sm max-w-md mx-auto mb-7 leading-relaxed">
                      Sign in or create a free account to scan packaged food labels and detect hidden toxins, allergens, and harmful additives—or try an instant zero-credit sample first.
                    </p>
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                      <Link
                        href="/auth"
                        className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 px-7 py-3 text-sm font-black text-black hover:brightness-110 transition shadow-[0_0_24px_rgba(16,185,129,0.3)] cursor-pointer"
                      >
                        Sign In to Scan
                      </Link>
                      <button
                        type="button"
                        disabled={loadingGuestSample}
                        onClick={() => handleGuestSampleScan('Lotte Choco Pie')}
                        className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 disabled:opacity-60 px-6 py-3 text-sm font-bold text-emerald-300 transition cursor-pointer"
                      >
                        {loadingGuestSample ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            Loading Sample...
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" />
                            Try Sample Scan (0 Credits)
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </motion.div>
              ) : !scanResult ? (
                <div className="max-w-2xl mx-auto w-full">
                  {/* Barcode Quick Lookup CTA */}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="mb-5 rounded-2xl p-[1px] bg-gradient-to-r from-emerald-500/30 via-zinc-800/70 to-zinc-900/80 shadow-[0_12px_36px_rgba(0,0,0,0.4)]"
                  >
                    <div className="rounded-[15px] bg-[#0B0D10]/95 backdrop-blur-xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3.5">
                      <div className="flex items-center gap-3.5">
                        <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.12)] shrink-0">
                          <ScanBarcode className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm font-bold text-white">Scan Barcode / Reviewed Catalog</h4>
                            <span className="text-[10px] bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono font-bold">
                              0 Credits
                            </span>
                          </div>
                          <p className="text-xs text-zinc-400 mt-0.5">
                            Instant lookup of reviewed records, formulations, and version history.
                          </p>
                        </div>
                      </div>
                      <motion.button
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        type="button"
                        onClick={() => setIsBarcodeModalOpen(true)}
                        disabled={isLookingUpBarcode}
                        className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-110 text-black text-xs font-black transition shadow-[0_0_20px_rgba(16,185,129,0.22)] shrink-0 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ScanBarcode className="w-4 h-4 stroke-[2.5]" />
                        {isLookingUpBarcode ? 'Looking up...' : 'Scan Barcode'}
                      </motion.button>
                    </div>
                  </motion.div>

                <ScanUpload
                  isSignedIn={Boolean(user)}
                  onScanStart={handleScanStart}
                  onScanSuccess={handleScanComplete}
                  onScanError={handleScanError}
                />

                <BarcodeScannerModal
                  isOpen={isBarcodeModalOpen}
                  onClose={() => setIsBarcodeModalOpen(false)}
                  onBarcodeDetected={handleBarcodeDetected}
                  onFallbackToCameraScan={() => setIsBarcodeModalOpen(false)}
                />

                <VariantSelectorModal
                  isOpen={isVariantModalOpen}
                  onClose={() => setIsVariantModalOpen(false)}
                  query={variantQuery}
                  variants={variantsList}
                  onSelectVariant={handleSelectVariant}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-6">


                <div className="flex flex-col gap-6 items-start">
                  <div className="w-full">
                    <ResultCard result={scanResult} scanId={scanId} imageUrl={scanImageUrl} onScanAnother={resetScanner} />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MEAL COMPOSER PANEL */}
        {activeTab === 'composer' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-1 border border-zinc-850 rounded-2xl p-6 bg-zinc-950/10 self-start">
              <h3 className="text-base font-bold text-white mb-4 uppercase tracking-wider flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-emerald-400" /> New Composition
              </h3>
              
              <form onSubmit={handleComposeMeal} className="flex flex-col gap-4">
                <div>
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-1.5">Meal Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. My Breakfast Blend"
                    value={mealName}
                    onChange={(e) => setMealName(e.target.value)}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500 transition"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-2">Select Items to Combine</label>
                  <div className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto pr-1">
                    {recentScans.length > 0 ? (
                      recentScans.map((s) => {
                        const isSelected = selectedScanIds.includes(s.id);
                        return (
                          <div
                            key={s.id}
                            className={`rounded-xl border p-3 transition text-xs ${
                              isSelected
                                ? 'bg-emerald-950/20 border-emerald-500 text-emerald-350'
                                : 'bg-zinc-900/50 border-zinc-850 text-zinc-300'
                            }`}
                          >
                            <div
                              onClick={() => toggleSelectScan(s.id)}
                              className="flex items-center justify-between cursor-pointer"
                            >
                              <div className="min-w-0 pr-2">
                                <span className="font-semibold text-white block truncate">{s.product_name}</span>
                                <span className="text-[10px] text-zinc-500">Score: {s.health_score ?? 'N/A'}</span>
                              </div>
                              <div className={`h-5 w-5 shrink-0 rounded-full border flex items-center justify-center ${
                                isSelected ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-zinc-700'
                              }`}>
                                {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                              </div>
                            </div>

                            {isSelected && (
                              <div className="mt-2.5 pt-2 border-t border-emerald-900/40 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Portion:</span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min="0.1"
                                    max="5000"
                                    step="any"
                                    value={itemQuantities[s.id]?.quantity ?? (itemQuantities[s.id]?.unit === 'servings' ? 1 : 100)}
                                    onChange={(e) => handleQuantityChange(s.id, parseFloat(e.target.value))}
                                    className="w-16 bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white text-right focus:outline-none focus:border-emerald-500"
                                  />
                                  <select
                                    value={itemQuantities[s.id]?.unit ?? 'g'}
                                    onChange={(e) => handleUnitChange(s.id, e.target.value as 'g' | 'ml' | 'servings')}
                                    className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-emerald-500"
                                  >
                                    <option value="g">g</option>
                                    <option value="ml">ml</option>
                                    <option value="servings">servings</option>
                                  </select>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-zinc-500 text-center py-4 text-xs">No recent scans available. Go scan some foods first!</p>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={selectedScanIds.length === 0 || compositing}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold py-3.5 rounded-xl text-sm transition disabled:bg-zinc-850 disabled:text-zinc-500 cursor-pointer"
                >
                  {compositing ? 'Analyzing Composite Meal...' : `Analyze Combined Items (${selectedScanIds.length})`}
                </button>
              </form>
            </div>

            <div className="lg:col-span-2 flex flex-col gap-6">
              {composedMeal ? (
                /* Composition Results */
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/40 p-6 flex flex-col gap-6">
                  <div className="flex justify-between items-center border-b border-zinc-850 pb-4">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-400">Analysis Result</span>
                      <h3 className="text-xl font-bold text-white mt-1">{composedMeal.meal_name}</h3>
                    </div>
                    {composedMeal.id && (
                      <a
                        href={`/api/export-pdf?mealId=${composedMeal.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-zinc-900 border border-zinc-800 hover:bg-zinc-850 text-zinc-300 text-xs font-bold px-4 py-2 rounded-xl transition flex items-center gap-1.5"
                      >
                        <FileText className="w-4 h-4 text-emerald-400" /> Export PDF
                      </a>
                    )}
                  </div>

                  {composedMeal.quantity_breakdown && composedMeal.quantity_breakdown.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {composedMeal.quantity_breakdown.map((q: any, idx: number) => (
                        <span key={idx} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300">
                          <span className="font-bold text-emerald-400">{q.quantity}</span> {q.name}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-4 bg-zinc-900/40 border border-zinc-850 p-4 rounded-xl">
                    <div className="h-16 w-16 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full flex flex-col items-center justify-center shrink-0">
                      <span className="text-lg font-black">{composedMeal.health_score}</span>
                      <span className="text-[8px] uppercase font-bold text-zinc-500 tracking-wider">Score</span>
                    </div>
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-400">Composite Health Score</h4>
                      <p className="text-zinc-350 text-xs mt-1 leading-relaxed">{composedMeal.composite_verdict}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="bg-zinc-900/20 border border-zinc-850 p-3 rounded-xl text-center">
                      <span className="text-[9px] uppercase tracking-wider text-zinc-500 block mb-1">Calories</span>
                      <span className="text-white font-black text-sm">{composedMeal.nutrition_summary.calories} kcal</span>
                    </div>
                    <div className="bg-zinc-900/20 border border-zinc-850 p-3 rounded-xl text-center">
                      <span className="text-[9px] uppercase tracking-wider text-zinc-500 block mb-1">Sugars</span>
                      <span className="text-white font-black text-sm">{composedMeal.nutrition_summary.sugar}</span>
                    </div>
                    <div className="bg-zinc-900/20 border border-zinc-850 p-3 rounded-xl text-center">
                      <span className="text-[9px] uppercase tracking-wider text-zinc-500 block mb-1">Sodium</span>
                      <span className="text-white font-black text-sm">{composedMeal.nutrition_summary.sodium}</span>
                    </div>
                    <div className="bg-zinc-900/20 border border-zinc-850 p-3 rounded-xl text-center">
                      <span className="text-[9px] uppercase tracking-wider text-zinc-500 block mb-1">Protein</span>
                      <span className="text-white font-black text-sm">{composedMeal.nutrition_summary.protein}</span>
                    </div>
                  </div>

                  <div className="border-t border-zinc-850 pt-5">
                    <h4 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-3">Additives & Allergens Warning Log</h4>
                    <ul className="text-zinc-300 text-xs space-y-2.5 list-disc pl-4">
                      {composedMeal.additives.map((a: any, idx: number) => (
                        <li key={idx}>
                          <strong className="text-zinc-200">{a.name} ({a.code || 'Stabilizer'})</strong>: {a.description}
                        </li>
                      ))}
                      {composedMeal.allergens.length > 0 && (
                        <li className="text-rose-400 font-bold list-none pl-0">
                          ⚠️ Combined Allergen Warning: Contains {composedMeal.allergens.join(', ')}
                        </li>
                      )}
                    </ul>
                  </div>
                </div>
              ) : (
                /* History of Meals */
                <div className="rounded-2xl border border-zinc-800 bg-zinc-950/20 p-6">
                  <h3 className="text-sm font-bold text-zinc-400 mb-4 uppercase tracking-widest">Past Composed Meals</h3>
                  <div className="flex flex-col gap-3">
                    {composerHistory.length > 0 ? (
                      composerHistory.map((meal) => {
                        const m = meal.analysis_json
                        return (
                          <div
                            key={meal.id}
                            className="bg-zinc-900/50 border border-zinc-850 hover:border-zinc-800 transition p-4 rounded-xl flex justify-between items-center"
                          >
                            <div>
                              <h4 className="font-bold text-white text-sm">{meal.name}</h4>
                              <p className="text-[10px] text-zinc-500 mt-0.5">
                                Scanned {m.product_count} items · Score: {m.health_score}/100
                              </p>
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => setComposedMeal({ ...m, id: meal.id })}
                                className="bg-zinc-800 hover:bg-zinc-750 text-[10px] font-bold text-zinc-200 px-3 py-1.5 rounded-lg transition"
                              >
                                View Details
                              </button>
                              <a
                                href={`/api/export-pdf?mealId=${meal.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="bg-zinc-800 hover:bg-zinc-750 p-1.5 rounded-lg text-emerald-400 transition"
                                title="Print Report"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        )
                      })
                    ) : (
                      <p className="text-zinc-500 text-center py-10 text-xs">No composite meals composed yet. Combine items above to evaluate recipes!</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* FAMILY / PROFILES PANEL */}
        {activeTab === 'family' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            {/* Primary Profile Settings */}
            <div className="rounded-2xl border border-zinc-850 bg-zinc-950/15 p-6">
              <h3 className="text-base font-bold text-white mb-6 uppercase tracking-wider flex items-center gap-2">
                <Users className="w-5 h-5 text-emerald-400" /> Primary Health Profile
              </h3>

              <form onSubmit={handleSaveProfileSettings} className="flex flex-col gap-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-1">Age</label>
                    <input
                      type="number"
                      placeholder="e.g. 28"
                      value={userAge}
                      onChange={(e) => setUserAge(e.target.value ? Number(e.target.value) : '')}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      placeholder="e.g. 70"
                      value={userWeight}
                      onChange={(e) => setUserWeight(e.target.value ? Number(e.target.value) : '')}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 transition"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block mb-2">Dietary Concerns & Restrictions</label>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { id: 'gluten-free', label: 'Gluten-Free' },
                      { id: 'dairy-free', label: 'Dairy-Free (Milk Allergy)' },
                      { id: 'lactose-free', label: 'Lactose Intolerant' },
                      { id: 'nut-free', label: 'Nut-Free' },
                      { id: 'vegan', label: 'Vegan' },
                      { id: 'vegetarian', label: 'Vegetarian' },
                      { id: 'jain', label: 'Jain Diet (No Onion, Garlic, Roots)' },
                      { id: 'swaminarayan', label: 'Swaminarayan (No Onion, Garlic, Hing)' },
                      { id: 'diabetic', label: 'Diabetes' },
                      { id: 'hypertension', label: 'Hypertension' },
                      { id: 'pregnancy', label: 'Pregnancy-Safe' },
                      { id: 'cardiovascular', label: 'Heart-Conscious' },
                      { id: 'pcod-pcos', label: 'PCOD / PCOS Care' },
                      { id: 'kids-safe', label: 'Kids Clean Screen' },
                      { id: 'renal-kidney', label: 'Renal / Kidney Care' },
                      { id: 'fssai-fcs', label: 'FSSAI / FCS Food Safety' }
                    ].map((pref) => {
                      const isSelected = selectedAllergies.includes(pref.id) || selectedConditions.includes(pref.id)
                      const togglePref = () => {
                        if (['gluten-free', 'dairy-free', 'lactose-free', 'nut-free', 'vegan', 'vegetarian'].includes(pref.id)) {
                          setSelectedAllergies((prev) => 
                            prev.includes(pref.id) ? prev.filter((p) => p !== pref.id) : [...prev, pref.id]
                          )
                        } else {
                          setSelectedConditions((prev) => 
                            prev.includes(pref.id) ? prev.filter((p) => p !== pref.id) : [...prev, pref.id]
                          )
                        }
                      }
                      return (
                        <button
                          key={pref.id}
                          type="button"
                          onClick={togglePref}
                          className={`flex items-center gap-2 rounded-xl border p-3 text-left transition cursor-pointer ${
                            isSelected 
                              ? 'bg-emerald-950/20 border-emerald-500 text-emerald-350' 
                              : 'bg-zinc-900/40 border-zinc-850 text-zinc-400'
                          }`}
                        >
                          <div className={`h-4 w-4 rounded border flex items-center justify-center ${
                            isSelected ? 'bg-emerald-500 border-emerald-500 text-black' : 'border-zinc-700'
                          }`}>
                            {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                          </div>
                          <span>{pref.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="w-full bg-emerald-500 hover:bg-emerald-400 text-black font-bold py-3 rounded-xl text-sm transition"
                >
                  {savingProfile ? 'Updating dietary rules...' : 'Save Settings'}
                </button>
              </form>
            </div>

            {/* Custom Blacklist & Family Members */}
            <div className="flex flex-col gap-6">
              {/* Blacklist */}
              <div className="rounded-2xl border border-zinc-850 bg-zinc-950/15 p-6">
                <h3 className="text-sm font-bold text-white mb-4 uppercase tracking-widest">Custom Ingredients Blacklist</h3>
                <p className="text-zinc-500 text-xs mb-3 leading-relaxed">
                  Flag products immediately if they contain any of these specific ingredients:
                </p>

                <form onSubmit={handleAddBlacklist} className="flex gap-2 mb-4">
                  <input
                    type="text"
                    placeholder="e.g. Palm oil, MSG, Gelatin"
                    value={newBlacklistItem}
                    onChange={(e) => setNewBlacklistItem(e.target.value)}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="bg-zinc-800 border border-zinc-750 hover:bg-zinc-700 text-white text-xs font-bold px-4 rounded-xl transition flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Add
                  </button>
                </form>

                <div className="flex flex-wrap gap-2">
                  {customBlacklist.length > 0 ? (
                    customBlacklist.map((item) => (
                      <span
                        key={item}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/10 bg-rose-500/5 px-2.5 py-1 text-xs font-semibold text-rose-350"
                      >
                        {item}
                        <button
                          type="button"
                          onClick={() => handleRemoveBlacklist(item)}
                          className="hover:text-rose-200 transition"
                        >
                          <X className="w-3 h-3 cursor-pointer" />
                        </button>
                      </span>
                    ))
                  ) : (
                    <p className="text-zinc-500 text-xs italic py-2">No custom blacklisted items.</p>
                  )}
                </div>
              </div>

              {/* Family Members Mode */}
              <div className="rounded-2xl border border-zinc-850 bg-zinc-950/15 p-6">
                <h3 className="text-sm font-bold text-white mb-4 uppercase tracking-widest">Family Profiles</h3>
                <p className="text-zinc-500 text-xs mb-4">
                  Create and manage sub-profiles to check allergen compatibility for family members:
                </p>

                <form onSubmit={handleAddFamilyMember} className="flex gap-2 mb-4">
                  <input
                    type="text"
                    placeholder="e.g. Son, Daughter, Spouse"
                    value={newMemberName}
                    onChange={(e) => setNewMemberName(e.target.value)}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2 text-xs text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="bg-zinc-800 border border-zinc-750 hover:bg-zinc-700 text-white text-xs font-bold px-4 rounded-xl transition flex items-center gap-1 shrink-0"
                  >
                    <Plus className="w-4 h-4" /> Create
                  </button>
                </form>

                <div className="flex flex-col gap-2">
                  {familyMembers.length > 0 ? (
                    familyMembers.map((member) => (
                      <div
                        key={member.id}
                        className="bg-zinc-900/50 border border-zinc-850 p-3.5 rounded-xl flex justify-between items-center text-xs"
                      >
                        <div>
                          <strong className="text-white">{member.name}</strong>
                          <span className="text-zinc-500 text-[10px] block mt-0.5">Family Profile Active</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteFamilyMember(member.id)}
                          className="text-zinc-500 hover:text-rose-400 p-1.5 transition"
                        >
                          <Trash2 className="w-4 h-4 cursor-pointer" />
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="text-zinc-500 text-xs italic py-2">No secondary family profiles created.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TRENDS PANEL */}
        {activeTab === 'trends' && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="md:col-span-1 border border-zinc-850 rounded-2xl p-6 bg-zinc-950/10 text-center">
              <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-widest block mb-2">Audited Average</span>
              <h3 className="text-4xl font-black text-white">{averageHistoryScore || 'N/A'}</h3>
              <p className="text-zinc-400 text-xs mt-2 leading-relaxed">
                Your average product safety scan score over the last 10 analyzed items.
              </p>
            </div>

            <div className="md:col-span-2 border border-zinc-850 rounded-2xl p-6 bg-zinc-950/10">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-4">Safety Verdict Distribution</h3>
              
              {recentScans.length > 0 ? (
                <div className="flex flex-col gap-4">
                  {/* Danger verdict */}
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-rose-400">High Risk / Avoid</span>
                      <span>{safetyStats.danger} items</span>
                    </div>
                    <div className="w-full bg-zinc-900 rounded-full h-2">
                      <div
                        className="bg-rose-500 h-2 rounded-full transition-all duration-1000"
                        style={{ width: `${(safetyStats.danger / recentScans.length) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Moderate verdict */}
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-amber-400">Moderate Caution</span>
                      <span>{safetyStats.moderate} items</span>
                    </div>
                    <div className="w-full bg-zinc-900 rounded-full h-2">
                      <div
                        className="bg-amber-400 h-2 rounded-full transition-all duration-1000"
                        style={{ width: `${(safetyStats.moderate / recentScans.length) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Safe verdict */}
                  <div>
                    <div className="flex justify-between text-xs font-bold mb-1.5">
                      <span className="text-emerald-400">Safe & Clean</span>
                      <span>{safetyStats.safe} items</span>
                    </div>
                    <div className="w-full bg-zinc-900 rounded-full h-2">
                      <div
                        className="bg-emerald-500 h-2 rounded-full transition-all duration-1000"
                        style={{ width: `${(safetyStats.safe / recentScans.length) * 100}%` }}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <p className="text-zinc-550 text-xs italic text-center py-8">Not enough data to calculate trends. Go scan some items first!</p>
              )}
            </div>

            {/* List of recent scans */}
            <div className="col-span-full border border-zinc-850 rounded-2xl p-6">
              <h3 className="text-xs font-bold text-zinc-400 uppercase tracking-widest mb-4">Recent Audit Log</h3>
              <div className="flex flex-col gap-3">
                {recentScans.length > 0 ? (
                  recentScans.map((scan) => (
                    <div
                      key={scan.id}
                      className="flex justify-between items-center bg-zinc-900/40 p-4 rounded-xl border border-zinc-850 hover:border-zinc-800 transition"
                    >
                      <div>
                        <strong className="text-sm text-zinc-200">{scan.product_name}</strong>
                        <span className="text-[10px] text-zinc-500 block mt-0.5">
                          Audited: {new Date(scan.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`text-[10px] font-bold uppercase tracking-wider rounded-full border px-2 py-0.5 ${
                          scan.safety_level === 'safe' 
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' 
                            : scan.safety_level === 'moderate' 
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' 
                            : 'bg-rose-500/10 text-rose-400 border-rose-500/20'
                        }`}>
                          {scan.safety_level} ({scan.health_score})
                        </span>
                        <button
                          onClick={() => {
                            setScanResult(scan.result_json)
                            setScanId(scan.id)
                            setScanImageUrl(scan.result_json?.image_url || scan.result_json?.image || null)
                            setActiveTab('scan')
                          }}
                          className="bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-bold px-3 py-1.5 rounded-lg transition"
                        >
                          Recall
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-zinc-550 text-xs italic text-center py-6">Your scanned items will show up here.</p>
                )}
              </div>
            </div>

            {/* Dietary Patterns & Habits Card */}
            <div className="col-span-full border border-indigo-500/20 bg-indigo-500/5 rounded-3xl p-8 relative overflow-hidden group">
              <div className="absolute right-10 top-1/2 -translate-y-1/2 opacity-10 group-hover:rotate-12 transition-transform duration-700">
                <Zap className="w-32 h-32 text-indigo-500" />
              </div>
              <div className="relative z-10">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 px-3 py-1 text-[10px] font-bold text-indigo-400 uppercase tracking-widest mb-4">
                  Feature In Development
                </span>
                <h3 className="text-2xl font-black text-white mb-2">Nutritional Habit Tracking</h3>
                <p className="text-zinc-400 text-sm leading-relaxed max-w-2xl">
                  We are developing tools to monitor your dietary choices and scanned food patterns over time to provide longitudinal nutritional insights.
                </p>
              </div>
            </div>
          </div>
        )}
        </main>
      </div>
    </div>
  )
}

