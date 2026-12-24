import { ProductEvidence } from './types'
import { createClient } from '@/lib/supabase-server'
import { stripDietaryQueryModifiers } from './planner'
import { barcodesMatchIdentity, normalizeBarcodeVariants } from '../barcode'

export { barcodesMatchIdentity, normalizeBarcodeVariants }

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

  return {
    id: `off_${code || Math.random().toString(36).slice(2)}`,
    name,
    brand,
    barcode: code || undefined,
    imageUrl,
    quantityText,
    ingredients: ingredients || 'Ingredient list unpopulated in public database record.',
    allergenStatement,
    labelComplete: Boolean(ingredients && ingredients.trim().length >= 8),
    evidenceSource: `Open Food Facts Public Knowledgebase (Crowdsourced Volunteer Data, Code: ${code || 'N/A'})`,
    sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
    verificationStatus: 'CROWDSOURCED_COMMUNITY',
    evidenceLimitations: [
      'Crowdsourced public database entry; community volunteers may upload unverified or outdated ingredient formulations.',
      'Does NOT constitute authoritative manufacturer confirmation.',
    ],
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

/**
 * Real research tool adapters for permitted information sources.
 * Strictly captures provenance, retrieval date, verification status, source URLs, and limitations.
 * Never misrepresents unverified cached or crowdsourced entries as manufacturer-verified.
 */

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

    // If multi-word phrase returned 0 rows, match any significant individual keyword token cleanly
    if (!error && (!data || data.length === 0) && primaryTerm) {
      const tokens = primaryTerm
        .split(/\s+/)
        .map(t => t.replace(/[^a-zA-Z0-9-]/g, ''))
        .filter(t => t.length >= 3)
        .slice(0, 4)

      if (tokens.length > 0) {
        const filters = tokens.flatMap(tok => [
          `product_name.ilike.%${tok}%`,
          `brand.ilike.%${tok}%`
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

    // For broad food/snack discovery queries, return latest cached products if specific keywords matched 0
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
        ? raw.ingredients.map((i: any) => typeof i === 'string' ? i : i.name).join(', ')
        : (item.ingredients || '')
      const allergens = Array.isArray(raw.allergens_declared)
        ? raw.allergens_declared.join(', ')
        : (item.allergens_declared || '')

      const isExplicitlyVerified = Boolean(item.is_verified || raw.dietitian_verified)
      const sourceType = isExplicitlyVerified ? 'INTERNAL_VERIFIED_CATALOG' : 'INTERNAL_CACHE_OCR'
      const verificationStatus = isExplicitlyVerified
        ? 'MANUFACTURER_AUTHORIZED'
        : 'UNVERIFIED_COMMUNITY_OCR'

      const storedCurrency = String(raw.currency || item.currency || 'INR').toUpperCase()
      const rawPrice = typeof item.price === 'number'
        ? item.price
        : (typeof raw.price === 'number' ? raw.price : undefined)
      // Preserve actual stored price + currency so verifier explicitly flags CURRENCY_MISMATCH instead of silently masking or converting
      const verifiedPrice = rawPrice !== undefined && Number.isFinite(rawPrice) ? rawPrice : undefined

      const limitations = isExplicitlyVerified
        ? ['Dietitian/curator reviewed internal entry. Check packaging batch for formulation revisions.']
        : [
            'Derived from community OCR mobile scans; characters may contain scan transcription artifacts.',
            'Unverified by manufacturer; physical product label must be inspected before consumption.'
          ]

      return {
        id: item.barcode || item.id || `internal_${Date.now()}`,
        name: item.product_name,
        brand: item.brand,
        ingredients: ingredients || 'Ingredients not recorded in internal cache entry.',
        allergenStatement: allergens ? `Allergens: ${allergens}` : 'No explicit allergen declaration recorded.',
        labelComplete: Boolean(ingredients),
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
        // Use actual record timestamp so the 180-day staleness guard fires honestly
        retrievedAt: item.updated_at || item.created_at || raw.retrieved_at || new Date().toISOString(),
        sugarsPer100g: typeof raw.sugars_100g === 'number' ? raw.sugars_100g : (typeof raw.sugars === 'number' ? raw.sugars : undefined),
        isOrganicDeclared: Boolean(raw.is_organic || raw.organic || (/organic/i.test(item.product_name || '') || /organic/i.test(String(raw.certifications || '')))),
        certificationsDeclared: Array.isArray(raw.certifications) ? raw.certifications : (raw.certifications ? [String(raw.certifications)] : []),
        categoriesDeclared: Array.isArray(raw.categories) ? raw.categories : (item.category ? [String(item.category)] : [])
      }
    })
  } catch (err) {
    console.warn('Internal reviewed catalog lookup failed:', err)
    return []
  }
}

export async function searchPublicOpenFoodFacts(
  query: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'INR',
  signal?: AbortSignal,
  options?: { pageSize?: number; page?: number; categoriesTag?: string }
): Promise<ProductEvidence[]> {
  if (signal?.aborted) return []
  const controller = new AbortController()
  let timer: NodeJS.Timeout | undefined
  const pageSize = Math.max(5, Math.min(40, options?.pageSize ?? 20))
  const page = Math.max(1, Math.min(5, options?.page ?? 1))
  const fields = 'code,product_name,product_name_en,brands,brand_owner,ingredients_text,ingredients_text_en,ingredients_text_ar,allergens,allergens_tags,traces,traces_tags,url,image_front_small_url,image_front_url,image_url,quantity,product_quantity,product_quantity_unit,categories_tags,labels_tags,labels,nutriments,last_modified_t,last_modified_datetime'

  if (signal) {
    signal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  try {
    timer = setTimeout(() => controller.abort(), 9000)

    const fetchCategoryV2 = async (catTag: string) => {
      try {
        const endpoint = `https://world.openfoodfacts.org/api/v2/search?categories_tags=${encodeURIComponent(catTag)}&page_size=${pageSize}&page=${page}&fields=${encodeURIComponent(fields)}`
        const res = await fetch(endpoint, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'ScanSafe-Guardian/2.3.6 (audit@scansafe.co.in)',
            Accept: 'application/json',
          },
        })
        if (!res.ok) return []
        const text = await res.text()
        if (!text.trim().startsWith('{')) return []
        const json = JSON.parse(text)
        return Array.isArray(json.products) ? json.products : []
      } catch {
        return []
      }
    }

    const fetchSearchALicious = async (q: string) => {
      try {
        const endpoint = `https://search.openfoodfacts.org/search?q=${encodeURIComponent(q)}&page_size=${pageSize}&page=${page}&fields=${encodeURIComponent(fields)}`
        const res = await fetch(endpoint, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'ScanSafe-Guardian/2.3.6 (audit@scansafe.co.in)',
            Accept: 'application/json',
          },
        })
        if (!res.ok) return []
        const text = await res.text()
        if (!text.trim().startsWith('{')) return []
        const json = JSON.parse(text)
        return Array.isArray(json.hits) ? json.hits : []
      } catch {
        return []
      }
    }

    const fetchOffLegacy = async (q: string) => {
      const hosts = ['world.openfoodfacts.net', 'world.openfoodfacts.org', 'us.openfoodfacts.org']
      for (const host of hosts) {
        if (controller.signal.aborted) break
        try {
          const endpoint = `https://${host}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=${pageSize}&page=${page}&fields=${encodeURIComponent(fields)}`
          const res = await fetch(endpoint, {
            signal: controller.signal,
            headers: {
              'User-Agent': 'ScanSafe-Guardian/2.3.6 (audit@scansafe.co.in)',
              Accept: 'application/json',
            },
          })
          if (!res.ok) continue
          const text = await res.text()
          if (!text.trim().startsWith('{')) continue
          const json = JSON.parse(text)
          if (Array.isArray(json.products) && json.products.length > 0) {
            return json.products
          }
        } catch {
          // Try next host
        }
      }
      return []
    }

    let products: any[] = []
    if (options?.categoriesTag) {
      products = await fetchCategoryV2(options.categoriesTag)
    } else {
      // Primary: fast JSON Search-a-licious engine; fallback: cgi/search.pl hosts
      products = await fetchSearchALicious(query)
      if (products.length === 0) {
        products = await fetchOffLegacy(query)
      }
      if (products.length === 0) {
        const stripped = stripDietaryQueryModifiers(query)
        if (stripped && stripped.toLowerCase() !== query.toLowerCase()) {
          products = await fetchSearchALicious(stripped)
          if (products.length === 0) products = await fetchOffLegacy(stripped)
        }
        if (products.length === 0) {
          const baseTerm = stripped || query
          const words = baseTerm.trim().split(/\s+/)
          if (words.length > 2 && !/seed\s+butter/i.test(baseTerm)) {
            const fallbackQuery = words.slice(-2).join(' ')
            products = await fetchSearchALicious(fallbackQuery)
            if (products.length === 0) products = await fetchOffLegacy(fallbackQuery)
          } else if (/seed\s+butter/i.test(baseTerm)) {
            products = await fetchSearchALicious('seed butter')
          }
        }
      }
    }

    return products.slice(0, pageSize).map((p: any) => mapOffProductToEvidence(p, currency))
  } catch (err) {
    console.warn('Open Food Facts public query failed or timed out:', err)
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function lookupOpenFoodFactsByBarcode(
  barcode: string,
  currency: 'INR' | 'AED' | 'USD' | 'GBP' = 'AED',
  signal?: AbortSignal
): Promise<(ProductEvidence & { barcode?: string; imageUrl?: string; quantityText?: string; canonicalBarcode?: string }) | null> {
  const originalInput = String(barcode || '').replace(/\D/g, '')
  if (originalInput.length < 8 || signal?.aborted) return null
  const variants = normalizeBarcodeVariants(originalInput)
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 8000)
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true })
  try {
    for (const candidateCode of variants) {
      if (controller.signal.aborted) break
      try {
        const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(candidateCode)}.json`, {
          signal: controller.signal,
          headers: {
            'User-Agent': 'ScanSafe-Guardian/2.3.6 (audit@scansafe.co.in)',
            Accept: 'application/json',
          },
        })
        if (!res.ok) continue
        const json = await res.json()
        if (json?.status !== 1 || !json?.product) continue
        const mapped = mapOffProductToEvidence(json.product, currency, candidateCode)
        // Preserve original leading zeros in user's barcode while keeping canonical EAN-13 reference!
        return {
          ...mapped,
          id: `off_${originalInput}`,
          barcode: originalInput,
          gtin: originalInput,
          canonicalBarcode: String(json.product.code || candidateCode),
          evidenceSource: `Open Food Facts Public Knowledgebase (Barcode: ${originalInput}${
            json.product.code && String(json.product.code) !== originalInput ? ` / EAN-13: ${json.product.code}` : ''
          })`,
        }
      } catch {
        // Try next barcode variant (UPC-A <-> EAN-13)
      }
    }
    return null
  } finally {
    clearTimeout(timer)
  }
}
