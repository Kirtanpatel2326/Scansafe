'use client'

import React, { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import { 
  Upload, 
  Camera, 
  Check, 
  X, 
  ShieldAlert, 
  ShieldCheck,
  Sparkles, 
  Barcode, 
  Mic, 
  MicOff, 
  ListOrdered,
  FileText,
  Search,
  ScanLine
} from 'lucide-react'
import { supabase, ensurePersistentSession } from '@/lib/supabase'

interface ScanUploadProps {
  isSignedIn?: boolean
  onScanStart: () => void
  onScanSuccess: (result: any, scanId?: string, imageUrl?: string) => void
  onScanError: (error: string) => void
}

const DIETARY_PREFERENCES = [
  { id: 'gluten-free', label: 'Gluten-Free' },
  { id: 'dairy-free', label: 'Dairy-Free' },
  { id: 'nut-free', label: 'Nut-Free' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'jain', label: 'Jain Diet (No Roots)' },
  { id: 'swaminarayan', label: 'Swaminarayan (No Onion/Garlic)' },
  { id: 'diabetic', label: 'Diabetes' },
  { id: 'hypertension', label: 'Hypertension' },
  { id: 'pregnancy', label: 'Pregnancy-Safe' },
  { id: 'cardiovascular', label: 'Heart-Conscious' },
  { id: 'pcod-pcos', label: 'PCOD / PCOS Care' },
  { id: 'kids-safe', label: 'Kids Clean Screen' },
  { id: 'renal-kidney', label: 'Renal / Kidney Care' },
  { id: 'fssai-fcs', label: 'FSSAI / FCS Food Safety' }
]

const MOCK_PRESETS = [
  { id: 'lotte-choco-pie', name: 'Lotte Choco Pie', brand: 'Lotte', emoji: '🍩', barcode: '8901058860269' },
  { id: 'oreo', name: 'Oreo Cookies', brand: 'Nabisco', emoji: '🍪', barcode: '7622300744115' },
  { id: 'coca-cola', name: 'Coca-Cola', brand: 'The Coca-Cola Company', emoji: '🥤', barcode: '5449000000996' },
  { id: 'lays', name: 'Lay\'s Chips', brand: 'Frito-Lay', emoji: '🥔', barcode: '028400070566' },
  { id: 'heinz', name: 'Heinz Ketchup', brand: 'Kraft Heinz', emoji: '🍅', barcode: '013000006038' },
  { id: 'quaker-oats', name: 'Quaker Oats', brand: 'Quaker Oats', emoji: '🌾', barcode: '030000010204' },
  { id: 'chobani-yogurt', name: 'Chobani Yogurt', brand: 'Chobani', emoji: '🥛', barcode: '894700010074' }
]

function generateClientOpKey(prefix = 'scan'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
}

export default function ScanUpload({ isSignedIn = false, onScanStart, onScanSuccess, onScanError }: ScanUploadProps) {
  const [activeSubTab, setActiveSubTab] = useState<'vision' | 'barcode' | 'batch'>('vision')
  const [dragActive, setDragActive] = useState(false)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [selectedPrefs, setSelectedPrefs] = useState<string[]>([])
  const [productNameInput, setProductNameInput] = useState('')
  const [fileName, setFileName] = useState('')
  const [selectionRequired, setSelectionRequired] = useState(false)
  const [inlineError, setInlineError] = useState<string | null>(null)
  const [activeOpKey, setActiveOpKey] = useState<string>(() => generateClientOpKey('scan'))

  const reportError = (msg: string) => {
    setInlineError(msg)
    onScanError(msg)
  }
  
  // Load saved dietary profile preferences
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('scansafe_dietary_profile')
        if (saved) {
          const parsed = JSON.parse(saved)
          const combined = Array.from(new Set([...(parsed.allergies || []), ...(parsed.conditions || [])]))
          if (combined.length > 0) {
            setSelectedPrefs(combined)
          }
        }
      } catch (e) {
        console.error('Failed to load local preferences', e)
      }
    }
  }, [])

  // Barcode search input
  const [barcodeInput, setBarcodeInput] = useState('')

  // Batch queue
  const [batchQueue, setBatchQueue] = useState<Array<{ file: File, preview: string, status: 'pending' | 'scanning' | 'success' | 'failed', result?: any, idempotencyKey?: string }>>([])
  
  // Camera state
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [loading, setLoading] = useState(false)
  const [verifyingSession, setVerifyingSession] = useState(false)
  const [loadingStep, setLoadingStep] = useState(0)

  // Voice Recognition
  const [isListening, setIsListening] = useState(false)
  const [speechTranscript, setSpeechTranscript] = useState('')
  const recognitionRef = useRef<any>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const batchInputRef = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const loadingSteps = [
    'Preparing packaging label image...',
    'Extracting ingredients & nutritional panel via Vision OCR...',
    'Analyzing food additive safety & NOVA processing levels...',
    'Computing evidence-based health score...',
  ]

  useEffect(() => {
    let interval: NodeJS.Timeout
    if (loading) {
      setLoadingStep(0)
      interval = setInterval(() => {
        setLoadingStep((prev) => (prev < loadingSteps.length - 1 ? prev + 1 : prev))
      }, 750)
    }
    return () => clearInterval(interval)
  }, [loading])

  useEffect(() => {
    // Check speech recognition support
    if (typeof window !== 'undefined') {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
      if (SpeechRecognition) {
        const rec = new SpeechRecognition()
        rec.continuous = false
        rec.interimResults = false
        rec.lang = 'en-US'
        
        rec.onstart = () => setIsListening(true)
        rec.onend = () => setIsListening(false)
        rec.onresult = (event: any) => {
          const text = event.results[0][0].transcript.toLowerCase()
          setSpeechTranscript(text)
          processVoiceCommand(text)
        }
        recognitionRef.current = rec
      }
    }
    return () => {
      stopCamera()
    }
  }, [])

  const processVoiceCommand = (command: string) => {
    console.log('Voice Command Received:', command)
    if (command.includes('cereal') || command.includes('demo') || command.includes('sample')) {
      handleScanSubmit(undefined, true)
    } else if (command.includes('reset') || command.includes('clear') || command.includes('back')) {
      clearSelection()
    } else if (command.includes('scan') || command.includes('submit') || command.includes('analyze')) {
      if (imagePreview) handleScanSubmit()
    } else if (command.includes('barcode')) {
      const numbers = command.replace(/[^0-9]/g, '')
      if (numbers) {
        setBarcodeInput(numbers)
        handleScanSubmit(undefined, false, undefined, undefined, numbers)
      }
    }
  }

  const toggleVoiceListening = () => {
    if (isListening) {
      recognitionRef.current?.stop()
    } else {
      setSpeechTranscript('')
      recognitionRef.current?.start()
    }
  }

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true)
    } else if (e.type === 'dragleave') {
      setDragActive(false)
    }
  }

  const processFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      reportError('Please select a valid image file.')
      return
    }
    setInlineError(null)
    setFileName(file.name)
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onloadend = () => {
      const img = new Image()
      img.onerror = () => {
        reportError('Could not load this image format in your browser. Please upload a PNG, JPG, or WebP photo.')
      }
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height
        const maxDim = 800 // Reduced from 1080 for faster upload
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = (height / width) * maxDim
            width = maxDim
          } else {
            width = (width / height) * maxDim
            height = maxDim
          }
        }
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
          if (ctx) {
            ctx.drawImage(img, 0, 0, width, height)
            const dataUrl = canvas.toDataURL('image/jpeg', 0.4) // Reduced quality to 0.4 for extremely fast upload
            setImagePreview(dataUrl)
            setSelectionRequired(false)
          }
      }
      img.src = reader.result as string
    }
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0])
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0])
    }
  }

  // Batch queue handlers
  const handleBatchFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const files = Array.from(e.target.files)
      const newItems = files.map(file => {
        return {
          file,
          preview: URL.createObjectURL(file),
          status: 'pending' as const,
          idempotencyKey: generateClientOpKey('batch')
        }
      })
      setBatchQueue(prev => [...prev, ...newItems])
    }
  }

  const removeBatchItem = (index: number) => {
    setBatchQueue(prev => prev.filter((_, i) => i !== index))
  }

  const handleScanBatch = async () => {
    if (batchQueue.length === 0 || loading || verifyingSession) return
    setLoading(true)
    onScanStart()
    
    const updatedQueue = [...batchQueue]
    try {
      let activeSession = null
      try {
        activeSession = await Promise.race([
          ensurePersistentSession(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 4500))
        ])
      } catch {
        activeSession = null
      }
      const authHeader: Record<string, string> = {}
      if (activeSession?.access_token) {
        authHeader['Authorization'] = `Bearer ${activeSession.access_token}`
      }

      for (let i = 0; i < updatedQueue.length; i++) {
        if (updatedQueue[i].status === 'success') continue
        updatedQueue[i].status = 'scanning'
        setBatchQueue([...updatedQueue])

        const base64 = await fileToBase64(updatedQueue[i].file)
        const batchIdempotencyKey = updatedQueue[i].idempotencyKey || generateClientOpKey('batch')
        updatedQueue[i].idempotencyKey = batchIdempotencyKey

        const response = await fetch('/api/analyze', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'X-Idempotency-Key': batchIdempotencyKey,
            ...authHeader
          },
          body: JSON.stringify({
            image: base64,
            preferences: selectedPrefs,
            filename: updatedQueue[i].file.name,
            idempotencyKey: batchIdempotencyKey
          }),
        })
        const data = await response.json()
        if (response.ok && data.success) {
          updatedQueue[i].status = 'success'
          updatedQueue[i].result = data.analysis
        } else {
          updatedQueue[i].status = 'failed'
        }
        setBatchQueue([...updatedQueue])
      }

      // Automatically recall first successful scan results
      const firstSuccess = updatedQueue.find(item => item.status === 'success')
      if (firstSuccess && firstSuccess.result) {
        onScanSuccess(firstSuccess.result, undefined, firstSuccess.preview || firstSuccess.result?.image_url)
      } else {
        onScanError('Batch scans completed, but all items failed analysis.')
      }
    } catch (err: any) {
      onScanError(err.message || 'Error executing batch analysis.')
    } finally {
      setLoading(false)
    }
  }

  const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.readAsDataURL(file)
      reader.onload = () => resolve(reader.result as string)
      reader.onerror = error => reject(error)
    })
  }

  // Toggle dietary preference
  const togglePreference = (prefId: string) => {
    setActiveOpKey(generateClientOpKey('scan'))
    setSelectedPrefs((prev) => {
      const next = prev.includes(prefId) ? prev.filter((p) => p !== prefId) : [...prev, prefId]
      if (typeof window !== 'undefined') {
        try {
          const saved = localStorage.getItem('scansafe_dietary_profile')
          const existing = saved ? JSON.parse(saved) : {}
          localStorage.setItem('scansafe_dietary_profile', JSON.stringify({
            ...existing,
            conditions: next
          }))
        } catch (e) {
          console.error('Error persisting preferences', e)
        }
      }
      return next
    })
  }

  // Camera operations
  const startCamera = async () => {
    setIsCameraActive(true)
    setImagePreview(null)
    setActiveOpKey(generateClientOpKey('scan'))
    try {
      let stream
      try {
        // Try rear camera first (ideal for mobile)
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        })
      } catch (e) {
        // Fallback to any available camera (desktop/laptop) without strict constraints
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
        })
      }
      
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
      }
    } catch (err) {
      console.error('Error accessing camera:', err)
      onScanError('Unable to access camera. Please check your browser permissions or upload an image.')
      setIsCameraActive(false)
    }
  }

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    setIsCameraActive(false)
  }

  const capturePhoto = () => {
    try {
      if (!videoRef.current || !canvasRef.current) {
        onScanError('Camera elements not fully loaded. Please wait a second.')
        return
      }
      
      const video = videoRef.current
      const canvas = canvasRef.current
      const context = canvas.getContext('2d')
      
      if (!context) {
        onScanError('Could not initialize image capture.')
        return
      }

      // Fallback for mobile browsers where videoWidth might initially be 0
      let width = video.videoWidth || video.clientWidth || 800
      let height = video.videoHeight || video.clientHeight || 800
      
      const maxDim = 800 // Compressed max dimension
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = (height / width) * maxDim
          width = maxDim
        } else {
          width = (width / height) * maxDim
          height = maxDim
        }
      }
      
      if (width === 0 || height === 0) {
        onScanError('Camera feed not ready. Please wait.')
        return
      }

      canvas.width = width
      canvas.height = height
      context.drawImage(video, 0, 0, width, height)
      
      const dataUrl = canvas.toDataURL('image/jpeg', 0.4) // Aggressive compression for speed
      if (!dataUrl || dataUrl === 'data:,') {
        onScanError('Failed to capture image data.')
        return
      }

      setImagePreview(dataUrl)
      setActiveOpKey(generateClientOpKey('scan'))
      stopCamera()
      setSelectionRequired(false)
    } catch (err: any) {
      console.error('Camera capture error:', err)
      onScanError('Error taking photo: ' + (err.message || 'Unknown error'))
    }
  }

  // Submit scan to backend API
  async function handleScanSubmit(
    overrideImage?: string,
    isDemoScan?: boolean,
    overrideFilename?: string,
    overrideProductName?: string,
    overrideBarcode?: string
  ) {
    const targetImage = overrideImage || imagePreview
    const targetFilename = overrideFilename || fileName
    const targetProductName = overrideProductName !== undefined ? overrideProductName : productNameInput
    const targetBarcode = overrideBarcode || (activeSubTab === 'barcode' ? barcodeInput : '')

    if (!targetImage && !isDemoScan && !targetBarcode) {
      reportError('Please upload or capture an ingredients label image first.')
      return
    }

    if (loading || verifyingSession) return

    setInlineError(null)
    setVerifyingSession(true)

    // Pre-flight session check: try fast local getSession first, then bounded ensurePersistentSession
    let activeSession = null
    try {
      const fastRes = await Promise.race([
        supabase.auth.getSession(),
        new Promise<{ data: { session: null } }>((resolve) =>
          setTimeout(() => resolve({ data: { session: null } }), 1500)
        )
      ])
      activeSession = fastRes.data?.session || null

      if (!activeSession?.access_token) {
        activeSession = await Promise.race([
          ensurePersistentSession(),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
        ])
      }
    } catch {
      activeSession = null
    } finally {
      setVerifyingSession(false)
    }

    // If the parent page already verified the user (cookie session), allow the request through
    // with credentials: 'include' so server cookie auth handles it instead of falsely blocking client-side.
    if (!isDemoScan && !activeSession?.user && !isSignedIn) {
      reportError('Please sign in to scan food products. You can also try Sample Cereal without signing in.')
      return
    }

    setLoading(true)
    onScanStart()
    setSelectionRequired(false)

    try {
      const idempotencyKey = activeOpKey || generateClientOpKey('scan')
      
      const authHeader: Record<string, string> = {}
      if (activeSession?.access_token) {
        authHeader['Authorization'] = `Bearer ${activeSession.access_token}`
      }

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 55000)

      try {
        const response = await fetch('/api/analyze', {
          method: 'POST',
          credentials: 'include',
          headers: { 
            'Content-Type': 'application/json',
            'X-Idempotency-Key': idempotencyKey,
            ...authHeader
          },
          body: JSON.stringify({
            barcode: targetBarcode || null,
            image: isDemoScan || targetBarcode ? null : targetImage,
            preferences: selectedPrefs,
            isDemo: isDemoScan || false,
            filename: targetFilename,
            productName: targetProductName,
            idempotencyKey
          }),
          signal: controller.signal
        })

        clearTimeout(timeoutId)

        const rawText = await response.text()
        let data: any = null
        try {
          data = rawText ? JSON.parse(rawText) : {}
        } catch {
          throw new Error(`Server returned status ${response.status}. Please try again.`)
        }

        if (!response.ok) {
          if (data.error === 'LIMIT_EXCEEDED') {
            throw new Error('LIMIT_EXCEEDED:' + data.message)
          }
          const errorText = data.message || data.error || `Failed to analyze product (HTTP ${response.status}). Please try again.`
          throw new Error(errorText)
        }

        if (data.success === false && data.errorType === 'PRODUCT_SELECTION_REQUIRED') {
          setSelectionRequired(true)
          return
        }

        if (data.success === false && data.errorType === 'BARCODE_NOT_FOUND') {
          throw new Error(data.message)
        }

        // Refresh op key for subsequent scans
        setActiveOpKey(generateClientOpKey('scan'))
        onScanSuccess(data.analysis, data.scanId, targetImage || data.analysis?.image_url || undefined)
      } finally {
        clearTimeout(timeoutId)
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        reportError('Analysis timed out. The server took too long to respond. Please try again.')
      } else {
        reportError(err.message || 'An unexpected error occurred.')
      }
    } finally {
      setLoading(false)
    }
  }

  const clearSelection = () => {
    setImagePreview(null)
    setInlineError(null)
    setBarcodeInput('')
    setProductNameInput('')
    setFileName('')
    setBatchQueue([])
    setActiveOpKey(generateClientOpKey('scan'))
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (batchInputRef.current) batchInputRef.current.value = ''
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="w-full rounded-3xl p-[1px] bg-gradient-to-b from-emerald-500/35 via-zinc-800/70 to-zinc-900/90 shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
    >
      <div className="relative w-full rounded-[23px] bg-[#0B0D10]/95 p-5 sm:p-8 backdrop-blur-2xl overflow-hidden">
        {/* Subtle top radial ambiance */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-44 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.09),transparent_65%)]" />

        {selectionRequired ? (
          /* Manual Fallback Selection view */
          <div className="relative z-10 flex flex-col gap-6 text-center py-4">
            <div className="flex flex-col items-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400 border border-amber-500/25 shadow-[0_0_24px_rgba(245,158,11,0.12)]">
                <ShieldAlert className="w-6 h-6 animate-pulse" />
              </div>
              <h3 className="text-xl font-bold text-white mb-2">AI Vision Quota Exhausted</h3>
              <p className="text-zinc-400 text-xs max-w-md leading-relaxed">
                We couldn&apos;t automatically read your ingredient label because our AI Vision credits are temporarily depleted. 
                Please select which product you scanned to load the matching safety analysis:
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-2 max-h-[350px] overflow-y-auto pr-1">
              {MOCK_PRESETS.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => handleScanSubmit(undefined, false, undefined, product.name)}
                  className="flex items-center gap-3.5 rounded-2xl border border-zinc-800/80 bg-zinc-950/60 p-3.5 text-left hover:border-emerald-500/40 hover:bg-zinc-900/60 transition group cursor-pointer"
                >
                  <div className="text-2xl bg-zinc-900/90 p-2 rounded-xl border border-zinc-800 group-hover:scale-110 transition duration-200">
                    {product.emoji}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white group-hover:text-emerald-400 transition">
                      {product.name}
                    </h4>
                    <p className="text-[10px] text-zinc-500 mt-0.5">{product.brand}</p>
                  </div>
                </button>
              ))}
            </div>

            <div className="border-t border-zinc-800/80 pt-5 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setSelectionRequired(false)}
                className="text-[11px] font-bold text-zinc-400 hover:text-white transition cursor-pointer"
              >
                Back to Uploader
              </button>
              <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider">
                ScanSafe Fallback Database
              </span>
            </div>
          </div>
        ) : loading ? (
          /* Loading State */
          <div className="relative z-10 flex flex-col items-center justify-center py-16 text-center">
            <div className="relative mb-8 h-24 w-24">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 2.2, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-0 rounded-full border-2 border-emerald-500/20 border-t-emerald-400"
              />
              <motion.div
                animate={{ rotate: -360 }}
                transition={{ duration: 3.4, repeat: Infinity, ease: 'linear' }}
                className="absolute inset-2 rounded-full border border-cyan-500/20 border-b-cyan-400/70"
              />
              <div className="absolute inset-4 flex items-center justify-center rounded-full bg-zinc-950 border border-emerald-500/30 shadow-[0_0_25px_rgba(16,185,129,0.2)]">
                <ScanLine className="h-6 w-6 text-emerald-400 animate-pulse" />
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-emerald-300 mb-3">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-ping" />
              Live Toxicology Pipeline
            </span>
            <h3 className="text-xl font-black text-white mb-2 tracking-tight">Analyzing Product Label</h3>
            <p className="text-zinc-400 max-w-sm text-sm min-h-[40px] leading-relaxed">
              {loadingSteps[loadingStep]}
            </p>
            <div className="mt-6 flex gap-1.5 justify-center w-44 h-1.5 bg-zinc-900 rounded-full overflow-hidden p-[1px] border border-zinc-800">
              {loadingSteps.map((_, i) => (
                <div
                  key={i}
                  className={`h-full flex-1 rounded-full transition-all duration-500 ${
                    i <= loadingStep
                      ? 'bg-gradient-to-r from-emerald-400 to-teal-300 shadow-[0_0_10px_rgba(16,185,129,0.6)]'
                      : 'bg-zinc-800/60'
                  }`}
                />
              ))}
            </div>
          </div>
        ) : (
          /* Standard Scanner View */
          <div className="relative z-10 flex flex-col gap-6">
            {/* Header */}
            <div className="text-center">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300 mb-3">
                <ScanLine className="w-3.5 h-3.5 text-emerald-400" />
                Optical Label Intelligence
              </div>
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center justify-center gap-2.5">
                <Sparkles className="w-6 h-6 text-emerald-400" />
                <span>SCAN PRODUCT LABEL</span>
              </h2>
              <p className="text-zinc-400 text-xs sm:text-sm mt-2 max-w-md mx-auto leading-relaxed">
                Upload or snap a crisp photo of the ingredients panel, or{' '}
                <button
                  type="button"
                  onClick={() => handleScanSubmit(undefined, true)}
                  className="text-emerald-400 hover:text-emerald-300 underline decoration-emerald-500/40 underline-offset-4 font-semibold cursor-pointer transition"
                >
                  try with a Sample Cereal
                </button>{' '}
                instantly.
              </p>
            </div>

            {/* Drag and drop / Camera / Preview viewport */}
            <div className="relative">
              {isCameraActive ? (
                <div className="relative overflow-hidden rounded-2xl border border-emerald-500/60 bg-black aspect-[4/3] max-h-[380px] flex items-center justify-center shadow-[0_0_40px_rgba(16,185,129,0.18)]">
                  <video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                  <div className="absolute inset-6 border border-dashed border-emerald-400/50 pointer-events-none rounded-xl flex items-center justify-center">
                    <span className="text-[11px] font-bold text-emerald-300 uppercase tracking-widest bg-black/75 border border-emerald-500/30 px-4 py-1.5 rounded-full backdrop-blur-md">
                      Align ingredients label inside frame
                    </span>
                  </div>
                  {/* Laser scan beam */}
                  <motion.div
                    aria-hidden="true"
                    animate={{ top: ['10%', '88%', '10%'] }}
                    transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute left-6 right-6 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_16px_rgba(16,185,129,0.9)]"
                  />
                  <div className="absolute bottom-5 left-0 right-0 flex justify-center gap-6 px-4">
                    <button
                      type="button"
                      onClick={stopCamera}
                      className="flex h-13 w-13 items-center justify-center rounded-full bg-zinc-900/90 border border-zinc-700 text-zinc-300 hover:bg-zinc-800 hover:text-white transition cursor-pointer"
                    >
                      <X className="w-6 h-6" />
                    </button>
                    <button
                      type="button"
                      onClick={capturePhoto}
                      className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-emerald-500 text-black hover:scale-105 active:scale-95 shadow-[0_0_24px_rgba(16,185,129,0.5)] transition cursor-pointer"
                    >
                      <Camera className="w-7 h-7" />
                    </button>
                  </div>
                </div>
              ) : imagePreview ? (
                <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#050608] aspect-[4/3] max-h-[380px] flex items-center justify-center shadow-inner">
                  {/* Corner viewfinder brackets */}
                  <span className="pointer-events-none absolute top-3 left-3 h-5 w-5 border-t-2 border-l-2 border-emerald-400/70 rounded-tl-md z-10" />
                  <span className="pointer-events-none absolute top-3 right-3 h-5 w-5 border-t-2 border-r-2 border-emerald-400/70 rounded-tr-md z-10" />
                  <span className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 border-b-2 border-l-2 border-emerald-400/70 rounded-bl-md z-10" />
                  <span className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 border-b-2 border-r-2 border-emerald-400/70 rounded-br-md z-10" />

                  {/* Active laser sweep over preview */}
                  <motion.div
                    aria-hidden="true"
                    animate={{ top: ['6%', '92%', '6%'] }}
                    transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-x-4 h-[2px] bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent shadow-[0_0_16px_rgba(16,185,129,0.75)] z-10"
                  />

                  <img src={imagePreview} alt="Preview" className="w-full h-full object-contain p-3" />

                  <div className="absolute top-3.5 left-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-black/80 border border-emerald-500/30 px-3 py-1 text-[10px] font-bold text-emerald-300 backdrop-blur-md">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Ready for Analysis
                  </div>

                  <div className="absolute top-3.5 right-3.5 flex gap-2 z-20">
                    <button 
                      type="button"
                      onClick={clearSelection} 
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-black/85 text-zinc-300 hover:text-white hover:bg-zinc-900 border border-zinc-700/80 backdrop-blur-md transition cursor-pointer"
                      title="Remove image"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`group relative overflow-hidden flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-11 sm:py-12 text-center cursor-pointer transition-all duration-300 ${
                    dragActive
                      ? 'border-emerald-400 bg-emerald-950/25 shadow-[0_0_35px_rgba(16,185,129,0.18)]'
                      : 'border-emerald-500/30 bg-[#06080A]/90 hover:border-emerald-400/60 hover:bg-[#090D10]'
                  }`}
                >
                  <input ref={fileInputRef} type="file" onChange={handleFileChange} accept="image/*" className="hidden" />

                  {/* AR Viewfinder Corners */}
                  <span className="pointer-events-none absolute top-3.5 left-3.5 h-5 w-5 border-t-2 border-l-2 border-emerald-400/60 rounded-tl-md transition-colors group-hover:border-emerald-400" />
                  <span className="pointer-events-none absolute top-3.5 right-3.5 h-5 w-5 border-t-2 border-r-2 border-emerald-400/60 rounded-tr-md transition-colors group-hover:border-emerald-400" />
                  <span className="pointer-events-none absolute bottom-3.5 left-3.5 h-5 w-5 border-b-2 border-l-2 border-emerald-400/60 rounded-bl-md transition-colors group-hover:border-emerald-400" />
                  <span className="pointer-events-none absolute bottom-3.5 right-3.5 h-5 w-5 border-b-2 border-r-2 border-emerald-400/60 rounded-br-md transition-colors group-hover:border-emerald-400" />

                  {/* Ambient laser scan line */}
                  <motion.div
                    aria-hidden="true"
                    animate={{ top: ['8%', '90%', '8%'] }}
                    transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
                    className="pointer-events-none absolute inset-x-8 h-[1px] bg-gradient-to-r from-transparent via-emerald-400/60 to-transparent shadow-[0_0_12px_rgba(16,185,129,0.5)]"
                  />

                  <div className="relative mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-b from-emerald-500/20 to-emerald-500/5 border border-emerald-500/30 text-emerald-400 shadow-[0_0_25px_rgba(16,185,129,0.15)] group-hover:scale-105 group-hover:shadow-[0_0_32px_rgba(16,185,129,0.28)] transition duration-300">
                    <Upload className="w-7 h-7" />
                  </div>
                  <h3 className="text-white font-bold text-lg tracking-tight mb-1">Upload Label Photo</h3>
                  <p className="text-zinc-400 text-xs sm:text-sm mb-6">
                    Drag &amp; drop a food label image, or click anywhere to browse
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <motion.button
                      whileHover={{ scale: 1.03 }}
                      whileTap={{ scale: 0.97 }}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        startCamera()
                      }}
                      className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 px-6 py-3 text-sm font-black text-black hover:brightness-110 transition shadow-[0_0_24px_rgba(16,185,129,0.28)] cursor-pointer"
                    >
                      <Camera className="w-4 h-4 stroke-[2.5]" /> Take Photo
                    </motion.button>
                  </div>
                </div>
              )}
            </div>

            {/* Diet Preferences Selection */}
            <div className="border-t border-zinc-800/80 pt-6 mt-1">
              <div className="flex items-center justify-between gap-2 mb-3.5">
                <div>
                  <h3 className="text-sm font-bold text-white tracking-tight">
                    Dietary &amp; Health Profile <span className="text-zinc-500 font-medium">(Optional)</span>
                  </h3>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Tailor clinical flags &amp; allergen scoring to your restrictions
                  </p>
                </div>
                {selectedPrefs.length > 0 && (
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                    {selectedPrefs.length} active
                  </span>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {DIETARY_PREFERENCES.map((pref) => {
                  const selected = selectedPrefs.includes(pref.id)
                  return (
                    <motion.button
                      whileTap={{ scale: 0.98 }}
                      key={pref.id}
                      type="button"
                      onClick={() => togglePreference(pref.id)}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        selected
                          ? 'border-emerald-500/55 bg-emerald-500/12 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.12)]'
                          : 'border-zinc-800/90 bg-zinc-900/45 text-zinc-400 hover:border-zinc-700 hover:bg-zinc-900/80 hover:text-zinc-200'
                      }`}
                    >
                      <div
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-md border text-black transition ${
                          selected
                            ? 'border-emerald-400 bg-emerald-400 shadow-[0_0_8px_rgba(16,185,129,0.5)]'
                            : 'border-zinc-700 bg-zinc-950/60'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <span className="text-xs font-semibold leading-none truncate">{pref.label}</span>
                    </motion.button>
                  )
                })}
              </div>
            </div>

            {/* Inline Error Alert near Action Button */}
            {inlineError && (
              <div className="mt-2 rounded-xl border border-rose-500/40 bg-rose-950/35 px-4 py-3 text-xs sm:text-sm text-rose-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{inlineError.replace(/^LIMIT_EXCEEDED:/, '')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setInlineError(null)}
                  className="text-rose-400 hover:text-rose-200 p-1 rounded cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Action Trigger Button */}
            {imagePreview && (
              <motion.button
                whileHover={{ scale: verifyingSession || loading ? 1 : 1.01 }}
                whileTap={{ scale: verifyingSession || loading ? 1 : 0.99 }}
                type="button"
                data-testid="analyze-btn"
                disabled={verifyingSession || loading}
                onClick={() => handleScanSubmit()}
                className="mt-2 w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-emerald-400 via-emerald-500 to-teal-400 py-4 text-base font-black tracking-wide text-black hover:brightness-110 transition duration-200 shadow-[0_0_30px_rgba(16,185,129,0.35)] cursor-pointer disabled:opacity-70 disabled:cursor-wait"
              >
                <Sparkles className={`w-5 h-5 ${verifyingSession ? 'animate-spin' : ''}`} />
                {verifyingSession ? 'STARTING ANALYSIS...' : 'ANALYZE INGREDIENTS'}
              </motion.button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  )
}
