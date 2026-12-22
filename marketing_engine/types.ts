export interface BrandConfig {
  brandName: string
  websiteUrl: string
  handle: string
  tagline: string
  ctaShort: string
  ctaBio: string
  targetAudience: string
  colors: {
    primary: string
    primaryGlow: string
    background: string
    surface: string
    danger: string
    caution: string
    textPrimary: string
    textMuted: string
  }
  logoAssets: {
    symbolSvg: string
    logoDark: string
    logoLight: string
  }
  voiceStyle: {
    geminiVoice: string
    edgeFallbackVoice: string
    tone: string
  }
}

export interface FlaggedIngredient {
  name: string
  status: 'SAFE' | 'CAUTION' | 'AVOID'
  detail: string
}

export interface RankedChallengeItem {
  name: string
  shortName: string
  score: number
  tag: string
  badgeColor: string
}

export interface DietaryStatus {
  status: 'SAFE' | 'CAUTION' | 'AVOID'
  label: string
  reason: string
}

export interface DietaryAlerts {
  jain: DietaryStatus
  eggless: DietaryStatus
  vegan: DietaryStatus
}

export interface ProductCatalogItem {
  id: string
  name: string
  shortTitle: string
  category: string
  type: 'use_case' | 'feature' | 'challenge'
  hookAngle: string
  frontClaims: string[]
  ocrIngredientsLine?: string
  dietaryAlerts?: DietaryAlerts
  flaggedIngredients: FlaggedIngredient[]
  healthScore: number
  comparisonScore?: number
  rankedItems?: RankedChallengeItem[]
  smartSwap: {
    name: string
    score: number
    whyBetter: string
  }
  scanSafeFeatureHighlighted: string
  trustPoint: string
  demoScenes?: string[]
}

export type StoryboardPhase = 'HOOK' | 'PROBLEM' | 'DEMO_SOLUTION' | 'TRUST_BENEFIT' | 'CTA'
export type OverlayMode =
  | 'faceless_hook'
  | 'faceless_ocr_scan'
  | 'scansafe2_dietary_report'
  | 'faceless_smart_swap'
  | 'brand_endcard'
  | 'ugc_hook'
  | 'label_scan'
  | 'scansafe_report'
  | 'smart_swap'
  | 'challenge_intro'
  | 'challenge_lineup'
  | 'split_scan_montage'
  | 'final_ranking'
export type TransitionStyle = 'cut' | 'crossfade' | 'zoom_in' | 'slide_left'

export interface StoryboardScene {
  sceneNumber: number
  phase: StoryboardPhase
  speaker?: 'male' | 'female'
  durationSeconds: number
  startTime: number
  endTime: number
  voiceoverText: string
  visualPrompt: string
  onScreenCaption: string
  transitionStyle: TransitionStyle
  overlayMode: OverlayMode
}

export interface StoryboardDocument {
  runId: string
  createdAt: string
  productId: string
  productName: string
  targetDurationSeconds: number
  scenes: StoryboardScene[]
  fullVoiceoverText: string
  youtubeMetadata: {
    title: string
    description: string
    tags: string[]
    pinnedComment: string
  }
  instagramMetadata: {
    caption: string
    hashtags: string[]
    pinnedComment: string
  }
}

export interface DailyState {
  cycleNumber: number
  usedProductIdsInCurrentCycle: string[]
  lastRunDate: string | null
  lastProductId: string | null
  totalPublished: number
  totalDryRuns: number
}

export interface ClipSegmentWindow {
  clipPath: string
  start: number
  end: number
}

export interface PhoneOverlayRect {
  x: number
  y: number
  w: number
  h: number
  angleDeg: number
  driftX?: number
  driftY?: number
}

export interface HybridClipEntry {
  id: string
  filename: string
  clipPath: string
  productName: string
  shortTitle: string
  category: string
  healthScore: number
  hookAngle: string
  dietaryAlerts: DietaryAlerts
  flaggedIngredients: FlaggedIngredient[]
  smartSwap: {
    name: string
    score: number
    whyBetter: string
  }
  presenterHook: ClipSegmentWindow
  povScan: ClipSegmentWindow
  povPhone: ClipSegmentWindow
  swapAction: ClipSegmentWindow
  phoneBox: PhoneOverlayRect
  stepCaptions: [string, string, string, string]
}

export interface HistoryRecord {
  runId: string
  date: string
  timestamp: string
  mode: 'live' | 'dry_run'
  engineMode?: 'faceless' | 'hybrid_clips'
  cycleNumber: number
  productId: string
  productName: string
  durationSeconds: number
  storyboardPath: string
  videoPath?: string
  youtube?: {
    success: boolean
    videoId?: string
    url?: string
    error?: string
  }
  instagram?: {
    success: boolean
    mediaId?: string
    url?: string
    error?: string
  }
  cleanupCompleted: boolean
}

export interface EngineStatus {
  lastUpdated: string
  health: 'OK' | 'WARNING' | 'AUTH_REQUIRED' | 'ERROR'
  lastRunId?: string
  lastRunMode?: 'live' | 'dry_run'
  message: string
  actionRequired?: string[]
  tokenStatus?: {
    youtube: 'VALID' | 'MISSING' | 'EXPIRED' | 'ERROR'
    instagram: 'VALID' | 'MISSING' | 'EXPIRING_SOON' | 'EXPIRED' | 'ERROR'
  }
}
