import { ProductEvidence } from './types'
import { createClient } from '@/lib/supabase-server'
import { stripDietaryQueryModifiers } from './planner'
import { barcodesMatchIdentity, normalizeBarcodeVariants } from '../barcode'
import { assessLabelEvidenceCompleteness } from '../multilingual-allergens'

export { barcodesMatchIdentity, normalizeBarcodeVariants }

/** Lightweight per-provider circuit breaker state (resets on cold start or cooldown expiry). */
interface CircuitState {
  consecutiveFailures: number
  openUntilMs: number
  lastError?: string
}

const CIRCUIT_BREAKER_THRESHOLD = 3
const CIRCUIT_BREAKER_COOLDOWN_MS = 45_000
const circuitBreakers = new Map<string, CircuitState>()

function isCircuitOpen(provider: string): boolean {
  const st = circuitBreakers.get(provider)
  if (!st) return false
  if (Date.now() < st.openUntilMs) return true
  if (st.openUntilMs > 0) {
    // Half-open after cooldown
    circuitBreakers.set(provider, { consecutiveFailures: Math.max(0, CIRCUIT_BREAKER_THRESHOLD - 1), openUntilMs: 0 })
  }
  return false
}

function recordProviderSuccess(provider: string): void {
  circuitBreakers.set(provider, { consecutiveFailures: 0, openUntilMs: 0 })
}

function recordProviderFailure(provider: string, errMsg: string): void {
  const prev = circuitBreakers.get(provider) || { consecutiveFailures: 0, openUntilMs: 0 }
  const nextCount = prev.consecutiveFailures + 1
  circuitBreakers.set(provider, {
    consecutiveFailures: nextCount,
    openUntilMs: nextCount >= CIRCUIT_BREAKER_THRESHOLD ? Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS : 0,
    lastError: errMsg,
  })
}

export function getProviderCircuitStatus(): Record<string, { open: boolean; consecutiveFailures: number; lastError?: string }> {
  const out: Record<string, { open: boolean; consecutiveFailures: number; lastError?: string }> = {}
  const now = Date.now()
  for (const [k, v] of circuitBreakers.entries()) {
    out[k] = {
      open: now < v.openUntilMs,
      consecutiveFailures: v.consecutiveFailures,
      lastError: v.lastError,
    }
  }
  return out
}

/** Bounded public catalog LRU cache (raw immutable public records ONLY — never user profiles/budgets!). */
interface CacheEntry<T> {
  expiresAt: number
  value: T
}

const SEARCH_CACHE_TTL_MS = 120_000
const BARCODE_CACHE_TTL_MS = 300_000
const MAX_CACHE_ENTRIES = 80
const publicSearchCache = new Map<string, CacheEntry<Array<ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string }>>>()
const publicBarcodeCache = new Map<string, CacheEntry<(ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string; canonicalBarcode?: string }) | null>>()
const inflightSearches = new Map<string, Promise<PublicSearchResultDetailed>>()

function setBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value
    if (oldestKey !== undefined) map.delete(oldestKey)
  }
  map.set(key, { expiresAt: Date.now() + ttlMs, value })
}

function getBoundedCache<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = map.get(key)
  if (!entry) return undefined
  if (Date.now() > entry.expiresAt) {
    map.delete(key)
    return undefined
  }
  return entry.value
}

export interface PublicSearchResultDetailed {
  items: Array<ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string }>
  provider: string
  fromCache: boolean
  timedOut: boolean
  failed: boolean
  circuitOpen: boolean
  error?: string
  durationMs: number
}

function mapOffProductToEvidence(
  p: any,
  currency: 'INR' | 'AED' | 'USD' | 'GBP',
  fallbackCode?: string
): ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string } {
  const code = String(p.code || fallbackCode || '').replace(/\D/g, '')
  const toText = (v: unknown): string =>
    Array.isArray(v) ? v.map((x) => String(x ?? '').trim()).filter(Boolean).join(', ') : typeof v === 'string' ? v.trim() : v != null ? String(v).trim() : ''
  const name = toText(p.product_name) || toText(p.product_name_en) || (code ? `Product ${code}` : 'Packaged Product')
  const brand = toText(p.brands) || toText(p.brand_owner) || 'Unknown Brand'
  const ingredients = toText(p.ingredients_text) || toText(p.ingredients_text_en) || toText(p.ingredients_text_ar) || ''
  const allergensList = Array.isArray(p.allergens_tags)
    ? p.allergens_tags.map((t: string) => t.replace(/^[a-z]+:/i, '').replace(/-/g, ' ')).filter(Boolean)
    : []
  const tracesList = Array.isArray(p.traces_tags)
    ? p.traces_tags.map((t: string) => t.replace(/^[a-z]+:/i, '').replace(/-/g, ' ')).filter(Boolean)
    : []
  const statementParts: string[] = []
  if (allergensList.length > 0) statementParts.push(`Contains: ${allergensList.join(', ')}.`)
  else if (typeof p.allergens === 'string' && p.allergens.trim()) statementParts.push(`Contains: ${p.allergens.trim()}.`)
  if (tracesList.length > 0) statementParts.push(`May contain: ${tracesList.join(', ')}.`)
  else if (typeof p.traces === 'string' && p.traces.trim()) statementParts.push(`May contain: ${p.traces.trim()}.`)
  const allergenStatement = statementParts.join(' ') || 'No explicit allergen tags in public record.'

  const sourceUrl = p.url || (code ? `https://world.openfoodfacts.org/product/${code}` : undefined)
  const imageUrl = p.image_front_small_url || p.image_front_url || p.image_url || undefined
  const quantityText =
    typeof p.quantity === 'string' && p.quantity.trim()
      ? p.quantity.trim()
      : typeof p.product_quantity === 'number' && p.product_quantity > 0
      ? `${p.product_quantity}${p.product_quantity_unit || 'g'}`
      : undefined

  const categoriesTags = Array.isArray(p.categories_tags)
    ? p.categories_tags.map((t: string) => t.replace(/^[a-z]+:/i, '').replace(/-/g, ' '))
    : []
  const labelsTags = Array.isArray(p.labels_tags)
    ? p.labels_tags.map((t: string) => t.replace(/^[a-z]+:/i, '').replace(/-/g, ' '))
    : []

  const sugarsPer100g =
    typeof p.nutriments?.sugars_100g === 'number'
      ? p.nutriments.sugars_100g
      : typeof p.nutriments?.sugars === 'number'
      ? p.nutriments.sugars
      : undefined

  const isOrganicDeclared =
    labelsTags.some((l: string) => /organic|biologique|bio/i.test(l)) ||
    /organic/i.test(p.labels || '') ||
    /organic/i.test(name)

  // Strict label completeness check (NO length>=8 shortcut; rejects placeholder allergen tags & truncated text!)
  const completeness = assessLabelEvidenceCompleteness(ingredients, allergenStatement, true)
  const limitations = [
    'Crowdsourced public database entry; community volunteers may upload unverified or outdated ingredient formulations.',
    'Does NOT constitute authoritative manufacturer confirmation.',
  ]
  if (!completeness.complete) {
    limitations.push(...completeness.reasons)
  }

  return {
    id: `off_${code || Math.random().toString(36).slice(2)}`,
    name,
    brand,
    barcode: code || undefined,
    imageUrl,
    quantityText,
    ingredients: ingredients || 'Ingredient list unpopulated in public database record.',
    allergenStatement,
    labelComplete: completeness.complete,
    evidenceSource: `Open Food Facts Public Knowledgebase (Crowdsourced Volunteer Data, Code: ${code || 'N/A'})`,
    sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
    verificationStatus: 'CROWDSOURCED_COMMUNITY',
    evidenceLimitations: limitations,
    sourceUrl,
    price: undefined,
    currency,
    gtin: code || undefined,
    retrievedAt:
      typeof p.last_modified_t === 'number' && Number.isFinite(p.last_modified_t)
        ? new Date(p.last_modified_t * 1000).toISOString()
        : typeof p.last_modified_datetime === 'string' && p.last_modified_datetime
        ? p.last_modified_datetime
        : new Date().toISOString(),
    sugarsPer100g,
    isOrganicDeclared,
    certificationsDeclared: labelsTags,
    categoriesDeclared: categoriesTags,
  }
}

export async function searchInternalReviewedCatalog(
  query: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'INR',
  signal?: AbortSignal
): Promise<ProductEvidence[]> {
  if (signal?.aborted) return []
  try {
    let supabase: any
    try {
      supabase = await createClient()
    } catch {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (!url || !key) return []
      const { createClient: createBaseClient } = await import('@supabase/supabase-js')
      supabase = createBaseClient(url, key)
    }

    const sanitizedQuery = stripDietaryQueryModifiers(query).replace(/[(),%*_]/g, ' ').replace(/\s+/g, ' ').trim()
    const rawSanitized = query.replace(/[(),%*_]/g, ' ').replace(/\s+/g, ' ').trim()
    const primaryTerm = sanitizedQuery || rawSanitized

    let data: any[] | null = null
    let error: any = null

    if (primaryTerm) {
      const res = await supabase
        .from('products_cache')
        .select('*')
        .or(`product_name.ilike.%${primaryTerm}%,brand.ilike.%${primaryTerm}%`)
        .limit(10)
      data = res.data
      error = res.error
    }

    if (!error && (!data || data.length === 0) && primaryTerm) {
      const tokens = primaryTerm
        .split(/\s+/)
        .map((t) => t.replace(/[^a-zA-Z0-9-]/g, ''))
        .filter((t) => t.length >= 3)
        .slice(0, 4)

      if (tokens.length > 0) {
        const filters = tokens.flatMap((tok) => [
          `product_name.ilike.%${tok}%`,
          `brand.ilike.%${tok}%`,
        ])
        const tokenRes = await supabase
          .from('products_cache')
          .select('*')
          .or(filters.join(','))
          .limit(10)
        if (!tokenRes.error && tokenRes.data && tokenRes.data.length > 0) {
          data = tokenRes.data
        }
      }
    }

    if (!error && (!data || data.length === 0) && /^(?:food|snack|snacks|packaged food|general)$/i.test(primaryTerm)) {
      const baseQuery = supabase.from('products_cache').select('*')
      if (typeof baseQuery.limit === 'function') {
        const fallbackRes = await baseQuery.limit(10)
        if (!fallbackRes.error && fallbackRes.data) {
          data = fallbackRes.data
        }
      }
    }

    if (error || !data || data.length === 0) return []

    return data.map((item: any) => {
      const raw = item.raw_data || {}
      const ingredients = Array.isArray(raw.ingredients)
        ? raw.ingredients.map((i: any) => (typeof i === 'string' ? i : i.name)).join(', ')
        : item.ingredients || ''
      const allergens = Array.isArray(raw.allergens_declared)
        ? raw.allergens_declared.join(', ')
        : item.allergens_declared || ''

      const isExplicitlyVerified = Boolean(item.is_verified || raw.dietitian_verified)
      const sourceType = isExplicitlyVerified ? 'INTERNAL_VERIFIED_CATALOG' : 'INTERNAL_CACHE_OCR'
      const verificationStatus = isExplicitlyVerified
        ? 'MANUFACTURER_AUTHORIZED'
        : 'UNVERIFIED_COMMUNITY_OCR'

      const storedCurrency = String(raw.currency || item.currency || 'INR').toUpperCase()
      const rawPrice =
        typeof item.price === 'number'
          ? item.price
          : typeof raw.price === 'number'
          ? raw.price
          : undefined
      const verifiedPrice = rawPrice !== undefined && Number.isFinite(rawPrice) ? rawPrice : undefined

      const allergenStatement = allergens ? `Allergens: ${allergens}` : 'No explicit allergen declaration recorded.'
      const completeness = assessLabelEvidenceCompleteness(ingredients, allergenStatement, true)

      const limitations = isExplicitlyVerified
        ? ['Dietitian/curator reviewed internal entry. Check packaging batch for formulation revisions.']
        : [
            'Derived from community OCR mobile scans; characters may contain scan transcription artifacts.',
            'Unverified by manufacturer; physical product label must be inspected before consumption.',
          ]
      if (!completeness.complete) limitations.push(...completeness.reasons)

      return {
        id: item.barcode || item.id || `internal_${Date.now()}`,
        name: item.product_name,
        brand: item.brand,
        ingredients: ingredients || 'Ingredients not recorded in internal cache entry.',
        allergenStatement,
        labelComplete: completeness.complete,
        evidenceSource: isExplicitlyVerified
          ? `ScanSafe Curated Database (Verified Entry, Barcode: ${item.barcode || 'N/A'})`
          : `ScanSafe Community OCR Cache (Unverified Mobile Scan, Barcode: ${item.barcode || 'N/A'})`,
        sourceType,
        verificationStatus,
        evidenceLimitations: limitations,
        sourceUrl: item.barcode ? `https://scansafe.co.in/scan?barcode=${item.barcode}` : undefined,
        price: verifiedPrice,
        currency: (storedCurrency as 'INR' | 'AED' | 'USD' | 'GBP') || currency,
        gtin: item.barcode,
        retrievedAt: item.updated_at || item.created_at || raw.retrieved_at || new Date().toISOString(),
        sugarsPer100g:
          typeof raw.sugars_100g === 'number' ? raw.sugars_100g : typeof raw.sugars === 'number' ? raw.sugars : undefined,
        isOrganicDeclared: Boolean(
          raw.is_organic ||
            raw.organic ||
            /organic/i.test(item.product_name || '') ||
            /organic/i.test(String(raw.certifications || ''))
        ),
        certificationsDeclared: Array.isArray(raw.certifications)
          ? raw.certifications
          : raw.certifications
          ? [String(raw.certifications)]
          : [],
        categoriesDeclared: Array.isArray(raw.categories)
          ? raw.categories
          : item.category
          ? [String(item.category)]
          : [],
      }
    })
  } catch (err) {
    console.warn('Internal reviewed catalog lookup failed:', err)
    return []
  }
}

async function fetchJsonWithTimeoutAndRetry(
  url: string,
  providerKey: string,
  timeoutMs: number,
  signal?: AbortSignal
): Promise<{ ok: boolean; status: number; json: any | null; timedOut: boolean; error?: string }> {
  const maxAttempts = timeoutMs > 3000 ? 2 : 1
  let lastStatus = 0
  let lastError: string | undefined
  let didTimeout = false

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    if (signal?.aborted) {
      return { ok: false, status: 499, json: null, timedOut: true, error: 'Aborted by deadline/caller' }
    }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), Math.max(800, timeoutMs))
    const onParentAbort = () => ctrl.abort()
    signal?.addEventListener('abort', onParentAbort, { once: true })

    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'ScanSafe-Guardian/2.3.10 (audit@scansafe.co.in)',
          Accept: 'application/json',
        },
      })
      lastStatus = res.status
      if (res.status === 429 || res.status >= 500) {
        lastError = `HTTP ${res.status}`
        if (attempt < maxAttempts && !signal?.aborted) {
          const jitter = Math.pow(2, attempt - 1) * 150 + Math.floor(Math.random() * 140)
          await new Promise((r) => setTimeout(r, jitter))
          continue
        }
        recordProviderFailure(providerKey, lastError)
        return { ok: false, status: res.status, json: null, timedOut: false, error: lastError }
      }
      if (!res.ok) {
        return { ok: false, status: res.status, json: null, timedOut: false, error: `HTTP ${res.status}` }
      }
      const text = await res.text()
      if (!text.trim().startsWith('{')) {
        return { ok: false, status: res.status, json: null, timedOut: false, error: 'Non-JSON response' }
      }
      const json = JSON.parse(text)
      recordProviderSuccess(providerKey)
      return { ok: true, status: res.status, json, timedOut: false }
    } catch (err: any) {
      const aborted = err?.name === 'AbortError' || ctrl.signal.aborted
      didTimeout = aborted
      lastError = aborted ? `Timeout after ${timeoutMs}ms` : err?.message || 'Network error'
      if (attempt < maxAttempts && !aborted && !signal?.aborted) {
        await new Promise((r) => setTimeout(r, 150))
        continue
      }
      recordProviderFailure(providerKey, lastError!)
      return { ok: false, status: aborted ? 504 : 502, json: null, timedOut: aborted, error: lastError }
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onParentAbort)
    }
  }

  return { ok: false, status: lastStatus || 502, json: null, timedOut: didTimeout, error: lastError }
}

/**
 * Deadline-aware, cached, circuit-broken Open Food Facts search returning structured telemetry.
 */
export async function searchPublicOpenFoodFactsDetailed(
  query: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'INR',
  signal?: AbortSignal,
  options?: { pageSize?: number; page?: number; categoriesTag?: string; timeoutMs?: number }
): Promise<PublicSearchResultDetailed> {
  const startedAt = Date.now()
  if (signal?.aborted) {
    return {
      items: [],
      provider: options?.categoriesTag ? 'open_food_facts_v2' : 'open_food_facts_search',
      fromCache: false,
      timedOut: true,
      failed: true,
      circuitOpen: false,
      error: 'Cancelled or deadline reached before dispatch',
      durationMs: 0,
    }
  }

  const pageSize = Math.max(5, Math.min(40, options?.pageSize ?? 20))
  const page = Math.max(1, Math.min(5, options?.page ?? 1))
  const cacheKey = `${options?.categoriesTag || ''}::${query.toLowerCase().trim()}::${pageSize}::${page}::${currency}`

  const cached = getBoundedCache(publicSearchCache, cacheKey)
  if (cached) {
    return {
      items: cached,
      provider: options?.categoriesTag ? 'open_food_facts_v2' : 'open_food_facts_search',
      fromCache: true,
      timedOut: false,
      failed: false,
      circuitOpen: false,
      durationMs: Date.now() - startedAt,
    }
  }

  // Deduplicate concurrent identical external queries
  const inflight = inflightSearches.get(cacheKey)
  if (inflight) {
    return inflight
  }

  const run = (async (): Promise<PublicSearchResultDetailed> => {
    const fields =
      'code,product_name,product_name_en,brands,brand_owner,ingredients_text,ingredients_text_en,ingredients_text_ar,allergens,allergens_tags,traces,traces_tags,url,image_front_small_url,image_front_url,image_url,quantity,product_quantity,product_quantity_unit,categories_tags,labels_tags,labels,nutriments,last_modified_t,last_modified_datetime'
    const timeoutBudget = Math.max(1200, Math.min(6000, options?.timeoutMs ?? 4200))

    if (options?.categoriesTag) {
      if (isCircuitOpen('open_food_facts_v2')) {
        return {
          items: [],
          provider: 'open_food_facts_v2',
          fromCache: false,
          timedOut: false,
          failed: true,
          circuitOpen: true,
          error: 'Circuit breaker open for Open Food Facts Category API (recent 5xx/timeouts).',
          durationMs: Date.now() - startedAt,
        }
      }
      const endpoint = `https://world.openfoodfacts.org/api/v2/search?categories_tags=${encodeURIComponent(options.categoriesTag)}&page_size=${pageSize}&page=${page}&fields=${encodeURIComponent(fields)}`
      const res = await fetchJsonWithTimeoutAndRetry(endpoint, 'open_food_facts_v2', timeoutBudget, signal)
      const list = res.ok && Array.isArray(res.json?.products) ? res.json.products : []
      const mapped = list.slice(0, pageSize).map((p: any) => mapOffProductToEvidence(p, currency))
      if (mapped.length > 0) setBoundedCache(publicSearchCache, cacheKey, mapped, SEARCH_CACHE_TTL_MS)
      return {
        items: mapped,
        provider: 'open_food_facts_v2',
        fromCache: false,
        timedOut: res.timedOut,
        failed: !res.ok,
        circuitOpen: false,
        error: res.error,
        durationMs: Date.now() - startedAt,
      }
    }

    // Search-a-licious (fast primary engine) with single bounded legacy fallback ONLY if primary returned empty/failed AND time permits
    let primaryOk = false
    let primaryTimedOut = false
    let primaryErr: string | undefined
    let rawProducts: any[] = []

    if (!isCircuitOpen('open_food_facts_search')) {
      const endpoint = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(query)}&page_size=${pageSize}&page=${page}&fields=${encodeURIComponent(fields)}`
      const res = await fetchJsonWithTimeoutAndRetry(endpoint, 'open_food_facts_search', Math.min(3500, timeoutBudget), signal)
      primaryOk = res.ok
      primaryTimedOut = res.timedOut
      primaryErr = res.error
      if (res.ok && Array.isArray(res.json?.hits)) {
        rawProducts = res.json.hits
      }
    } else {
      primaryErr = 'Search-a-licious circuit breaker open'
    }

    // If Search-a-licious failed and remaining budget >= 2000ms, try a stripped fallback OR single cgi host once
    if (rawProducts.length === 0 && !signal?.aborted) {
      const elapsed = Date.now() - startedAt
      const remaining = timeoutBudget - elapsed
      if (remaining >= 1800 && !isCircuitOpen('open_food_facts_legacy')) {
        const stripped = stripDietaryQueryModifiers(query)
        const fallbackTerm = stripped && stripped.toLowerCase() !== query.toLowerCase() ? stripped : query
        const legacyEndpoint = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(fallbackTerm)}&search_simple=1&action=process&json=1&page_size=${Math.min(pageSize, 15)}&page=${page}&fields=${encodeURIComponent(fields)}`
        const legRes = await fetchJsonWithTimeoutAndRetry(legacyEndpoint, 'open_food_facts_legacy', Math.min(3000, remaining), signal)
        if (legRes.ok && Array.isArray(legRes.json?.products)) {
          rawProducts = legRes.json.products
          primaryOk = true
          primaryErr = undefined
        } else if (!primaryOk) {
          primaryTimedOut = primaryTimedOut || legRes.timedOut
          primaryErr = primaryErr || legRes.error
        }
      }
    }

    const mapped = rawProducts.slice(0, pageSize).map((p: any) => mapOffProductToEvidence(p, currency))
    if (mapped.length > 0) {
      setBoundedCache(publicSearchCache, cacheKey, mapped, SEARCH_CACHE_TTL_MS)
    }

    return {
      items: mapped,
      provider: 'open_food_facts_search',
      fromCache: false,
      timedOut: primaryTimedOut,
      failed: !primaryOk && mapped.length === 0,
      circuitOpen: isCircuitOpen('open_food_facts_search') && mapped.length === 0,
      error: primaryErr,
      durationMs: Date.now() - startedAt,
    }
  })()

  inflightSearches.set(cacheKey, run)
  try {
    return await run
  } finally {
    inflightSearches.delete(cacheKey)
  }
}

export async function searchPublicOpenFoodFacts(
  query: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'INR',
  signal?: AbortSignal,
  options?: { pageSize?: number; page?: number; categoriesTag?: string; timeoutMs?: number }
): Promise<ProductEvidence[]> {
  const res = await searchPublicOpenFoodFactsDetailed(query, currency, signal, options)
  return res.items
}

export async function lookupOpenFoodFactsByBarcode(
  barcode: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'AED',
  signal?: AbortSignal
): Promise<(ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string; canonicalBarcode?: string }) | null> {
  const originalInput = String(barcode || '').replace(/\D/g, '')
  if (originalInput.length < 8 || signal?.aborted) return null

  const cacheKey = `${originalInput}::${currency}`
  const cached = getBoundedCache(publicBarcodeCache, cacheKey)
  if (cached !== undefined) return cached

  const variants = normalizeBarcodeVariants(originalInput)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  const onParentAbort = () => controller.abort()
  signal?.addEventListener('abort', onParentAbort, { once: true })

  try {
    for (const candidateCode of variants) {
      if (controller.signal.aborted) break
      try {
        const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(candidateCode)}.json`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'ScanSafe-Guardian/2.3.10 (audit@scansafe.co.in)',
            Accept: 'application/json',
          },
        })
        if (!res.ok) continue
        const json = await res.json()
        if (json?.status !== 1 || !json?.product) continue
        const mapped = mapOffProductToEvidence(json.product, currency, candidateCode)
        const out = {
          ...mapped,
          id: `off_${originalInput}`,
          barcode: originalInput,
          gtin: originalInput,
          canonicalBarcode: String(json.product.code || candidateCode),
          evidenceSource: `Open Food Facts Public Knowledgebase (Barcode: ${originalInput}${
            json.product.code && String(json.product.code) !== originalInput ? ` / EAN-13: ${json.product.code}` : ''
          })`,
        }
        setBoundedCache(publicBarcodeCache, cacheKey, out, BARCODE_CACHE_TTL_MS)
        return out
      } catch {
        // Try next barcode variant
      }
    }
    return null
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onParentAbort)
  }
}
