import fs from 'fs'
import path from 'path'
import { BrandConfig, DailyState, HistoryRecord, HybridClipEntry, ProductCatalogItem } from './types'

const ENGINE_ROOT = path.join(process.cwd(), 'marketing_engine')
export const BRAND_PATH = path.join(ENGINE_ROOT, 'brand.json')
export const PRODUCTS_PATH = path.join(ENGINE_ROOT, 'products.json')
export const CLIPS_CATALOG_PATH = path.join(ENGINE_ROOT, 'clips_catalog.json')
export const STATE_DIR = path.join(ENGINE_ROOT, 'state')
export const DAILY_STATE_PATH = path.join(STATE_DIR, 'daily_state.json')
export const HISTORY_PATH = path.join(STATE_DIR, 'history.json')
export const STATUS_PATH = path.join(STATE_DIR, 'status.json')
export const STORYBOARDS_DIR = path.join(ENGINE_ROOT, 'logs', 'storyboards')
export const OUTPUT_DIR = path.join(ENGINE_ROOT, 'output')
export const TEMP_DIR = path.join(ENGINE_ROOT, 'temp')

export function ensureDirectories() {
  for (const dir of [STATE_DIR, STORYBOARDS_DIR, OUTPUT_DIR, TEMP_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
  }
}

export function loadBrandConfig(): BrandConfig {
  return JSON.parse(fs.readFileSync(BRAND_PATH, 'utf-8')) as BrandConfig
}

export function loadProductCatalog(): ProductCatalogItem[] {
  return JSON.parse(fs.readFileSync(PRODUCTS_PATH, 'utf-8')) as ProductCatalogItem[]
}

export function loadClipsCatalog(): HybridClipEntry[] {
  return JSON.parse(fs.readFileSync(CLIPS_CATALOG_PATH, 'utf-8')) as HybridClipEntry[]
}

export function selectNextHybridClip(forcedClipId?: string): {
  clip: HybridClipEntry
  state: DailyState
} {
  const catalog = loadClipsCatalog()
  if (catalog.length === 0) {
    throw new Error('clips_catalog.json is empty.')
  }
  const state = loadDailyState()

  if (forcedClipId) {
    const match = catalog.find(c => c.id === forcedClipId || c.filename === forcedClipId)
    if (!match) {
      throw new Error(`Forced clip ID "${forcedClipId}" not found in clips_catalog.json`)
    }
    return { clip: match, state }
  }

  const usedSet = new Set(state.usedProductIdsInCurrentCycle)
  let remaining = catalog.filter(c => !usedSet.has(c.id))
  if (remaining.length === 0) {
    state.cycleNumber += 1
    state.usedProductIdsInCurrentCycle = []
    remaining = catalog.filter(c => c.id !== state.lastProductId)
    if (remaining.length === 0) remaining = catalog
  }
  return { clip: remaining[0], state }
}

export function loadDailyState(): DailyState {
  ensureDirectories()
  if (fs.existsSync(DAILY_STATE_PATH)) {
    return JSON.parse(fs.readFileSync(DAILY_STATE_PATH, 'utf-8')) as DailyState
  }
  const initial: DailyState = {
    cycleNumber: 1,
    usedProductIdsInCurrentCycle: [],
    lastRunDate: null,
    lastProductId: null,
    totalPublished: 0,
    totalDryRuns: 0,
  }
  fs.writeFileSync(DAILY_STATE_PATH, JSON.stringify(initial, null, 2), 'utf-8')
  return initial
}

export function saveDailyState(state: DailyState) {
  ensureDirectories()
  fs.writeFileSync(DAILY_STATE_PATH, JSON.stringify(state, null, 2), 'utf-8')
}

export function loadHistory(): HistoryRecord[] {
  ensureDirectories()
  if (!fs.existsSync(HISTORY_PATH)) {
    fs.writeFileSync(HISTORY_PATH, '[]', 'utf-8')
    return []
  }
  return JSON.parse(fs.readFileSync(HISTORY_PATH, 'utf-8')) as HistoryRecord[]
}

export function appendHistory(record: HistoryRecord) {
  const history = loadHistory()
  history.push(record)
  fs.writeFileSync(HISTORY_PATH, JSON.stringify(history, null, 2), 'utf-8')
}

/**
 * Selects exactly ONE unfeatured ScanSafe product/feature for today's run.
 * Never repeats a product until the entire catalog has been cycled through.
 */
export function selectNextProduct(forcedProductId?: string): {
  product: ProductCatalogItem
  state: DailyState
} {
  const catalog = loadProductCatalog()
  if (catalog.length === 0) {
    throw new Error('products.json is empty — add at least one ScanSafe product or feature.')
  }

  const state = loadDailyState()

  if (forcedProductId) {
    const match = catalog.find(p => p.id === forcedProductId)
    if (!match) {
      throw new Error(`Forced product ID "${forcedProductId}" not found in products.json`)
    }
    return { product: match, state }
  }

  const usedSet = new Set(state.usedProductIdsInCurrentCycle)
  let remaining = catalog.filter(p => !usedSet.has(p.id))

  if (remaining.length === 0) {
    // Entire catalog cycled through — start fresh cycle without immediately repeating yesterday's item
    state.cycleNumber += 1
    state.usedProductIdsInCurrentCycle = []
    remaining = catalog.filter(p => p.id !== state.lastProductId)
    if (remaining.length === 0) remaining = catalog
  }

  const chosen = remaining[0]
  return { product: chosen, state }
}

export function markProductFeatured(
  state: DailyState,
  productId: string,
  mode: 'live' | 'dry_run'
) {
  const today = new Date().toISOString().slice(0, 10)
  if (!state.usedProductIdsInCurrentCycle.includes(productId)) {
    state.usedProductIdsInCurrentCycle.push(productId)
  }
  state.lastRunDate = today
  state.lastProductId = productId
  if (mode === 'live') {
    state.totalPublished += 1
  } else {
    state.totalDryRuns += 1
  }
  saveDailyState(state)
}
