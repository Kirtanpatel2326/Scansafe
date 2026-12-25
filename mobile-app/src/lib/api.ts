import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as Crypto from 'expo-crypto';
import {
  extractMobileGuardianConstraints,
  mapApiResponseToMobileProduct,
  formatMobileNutrient,
  runLocalMobileGuardianFallback,
  type MobileFamilyMember,
  type MobileProductRecord,
} from './contracts';
import { mobileSupabase } from './supabase';

const API_BASE =
  process.env.EXPO_PUBLIC_API_BASE_URL || 'https://scansafe.co.in';

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (mobileSupabase) {
    const { data } = await mobileSupabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function ensureProfileAndCredits(signal?: AbortSignal): Promise<{
  ok: boolean;
  profile?: {
    id: string;
    email: string;
    full_name: string | null;
    plan: string;
    plan_type: string | null;
    scan_credits: number | null;
    dietary_profile: {
      allergies?: string[];
      conditions?: string[];
      preferred_language?: 'en' | 'hi' | 'gu';
      monitoring_enabled?: boolean;
    } | null;
  };
}> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { ok: false };
  try {
    const res = await fetch(`${API_BASE}/api/profile/ensure`, {
      method: 'POST',
      headers,
      signal,
    });
    if (!res.ok) return { ok: false };
    const json = await res.json();
    return { ok: true, profile: json.profile };
  } catch {
    return { ok: false };
  }
}

export async function fetchCloudSavedProducts(signal?: AbortSignal): Promise<MobileProductRecord[] | null> {
  const headers = await authHeaders();
  if (!headers.Authorization) return null;
  try {
    const res = await fetch(`${API_BASE}/api/saved`, { headers, signal });
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json.items) ? json.items : [];
    return rows.map((row: Record<string, unknown>) =>
      mapApiResponseToMobileProduct(row, {
        savedRecordId: row.id ? String(row.id) : undefined,
        barcode: row.barcode ? String(row.barcode) : undefined,
      })
    );
  } catch {
    return null;
  }
}

export async function fetchCloudScanHistory(signal?: AbortSignal): Promise<MobileProductRecord[] | null> {
  const headers = await authHeaders();
  if (!headers.Authorization) return null;
  try {
    const res = await fetch(`${API_BASE}/api/history`, { headers, signal });
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json.scans) ? json.scans : [];
    return rows.map((row: Record<string, unknown>) =>
      mapApiResponseToMobileProduct(row, {
        scanId: row.id ? String(row.id) : undefined,
        barcode: row.barcode ? String(row.barcode) : undefined,
      })
    );
  } catch {
    return null;
  }
}

export async function fetchCloudFamilyMembers(signal?: AbortSignal): Promise<MobileFamilyMember[] | null> {
  const headers = await authHeaders();
  if (!headers.Authorization) return null;
  try {
    const res = await fetch(`${API_BASE}/api/family`, { headers, signal });
    if (!res.ok) return null;
    const json = await res.json();
    const rows = Array.isArray(json.members) ? json.members : [];
    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name || 'Household Member'),
      relation: String(r.relationship || 'Household'),
      relationship: String(r.relationship || 'Household'),
      allergies: Array.isArray(r.allergies) ? r.allergies.map(String) : [],
      dietaryPreferences: Array.isArray(r.dietary_preferences) ? r.dietary_preferences.map(String) : [],
      customAvoid: Array.isArray(r.custom_avoid) ? r.custom_avoid.map(String) : [],
      strictReligiousRules:
        r.strict_rules && typeof r.strict_rules === 'object'
          ? (r.strict_rules as MobileFamilyMember['strictReligiousRules'])
          : {},
      religiousRules:
        r.strict_rules && typeof r.strict_rules === 'object'
          ? (r.strict_rules as MobileFamilyMember['religiousRules'])
          : {},
      updatedAt: r.updated_at ? String(r.updated_at) : undefined,
    }));
  } catch {
    return null;
  }
}

export async function upsertCloudFamilyMember(member: MobileFamilyMember): Promise<{
  ok: boolean;
  member?: MobileFamilyMember;
  error?: string;
}> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { ok: false, error: 'Not signed in' };
  try {
    const res = await fetch(`${API_BASE}/api/family`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: member.id,
        name: member.name,
        relationship: member.relationship || member.relation,
        allergies: member.allergies,
        dietary_preferences: member.dietaryPreferences,
        custom_avoid: member.customAvoid,
        strict_rules: member.religiousRules ?? member.strictReligiousRules ?? {},
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.member) {
      return { ok: false, error: json.message || json.error || `Save failed (${res.status})` };
    }
    const r = json.member;
    return {
      ok: true,
      member: {
        ...member,
        id: String(r.id),
        updatedAt: r.updated_at ? String(r.updated_at) : new Date().toISOString(),
      },
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function deleteCloudFamilyMember(id: string): Promise<{ ok: boolean; error?: string }> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { ok: false, error: 'Not signed in' };
  try {
    const res = await fetch(`${API_BASE}/api/family?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (!res.ok && res.status !== 404) return { ok: false, error: `Delete failed (${res.status})` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function updateCloudPreferences(prefs: {
  full_name?: string;
  allergies?: string[];
  conditions?: string[];
  preferred_language?: 'en' | 'hi' | 'gu';
  monitoring_enabled?: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { ok: false, error: 'Not signed in' };
  try {
    const res = await fetch(`${API_BASE}/api/preferences`, {
      method: 'PUT',
      headers,
      body: JSON.stringify(prefs),
    });
    if (!res.ok) return { ok: false, error: `Update failed (${res.status})` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function fetchBarcodeProduct(
  barcode: string,
  signal?: AbortSignal
): Promise<{ found: boolean; product?: MobileProductRecord; error?: string }> {
  try {
    const res = await fetch(
      `${API_BASE}/api/products/lookup?barcode=${encodeURIComponent(barcode)}`,
      { headers: await authHeaders(), signal }
    );
    const json = await res.json();
    if (!res.ok || !json.found || !json.product) {
      return { found: false, error: json.error || 'No verified barcode record found.' };
    }
    return {
      found: true,
      product: mapApiResponseToMobileProduct(json.product, { barcode }),
    };
  } catch (err) {
    return {
      found: false,
      error: err instanceof Error ? err.message : 'Network error looking up barcode.',
    };
  }
}

export async function analyzeLabelWithBackend(params: {
  imageBase64?: string;
  barcode?: string;
  productName?: string;
  preferences?: string[];
  lang?: string;
  operationId?: string;
  signal?: AbortSignal;
}): Promise<{
  success: boolean;
  operationId: string;
  product?: MobileProductRecord;
  remainingCredits?: number;
  error?: string;
}> {
  const operationId = params.operationId || Crypto.randomUUID();
  try {
    const res = await fetch(`${API_BASE}/api/analyze`, {
      method: 'POST',
      headers: await authHeaders(),
      signal: params.signal,
      body: JSON.stringify({
        image: params.imageBase64,
        barcode: params.barcode,
        productName: params.productName,
        preferences: params.preferences || [],
        lang: params.lang || 'en',
        idempotencyKey: operationId,
      }),
    });
    const json = await res.json();
    if (!res.ok || json.error) {
      return {
        success: false,
        operationId,
        error: json.message || json.error || `HTTP ${res.status}`,
      };
    }
    return {
      success: true,
      operationId,
      remainingCredits: typeof json.remainingCredits === 'number' ? json.remainingCredits : undefined,
      product: mapApiResponseToMobileProduct(json.analysis ?? json.result ?? json, {
        scanId: json.scanId ? String(json.scanId) : undefined,
        barcode: params.barcode,
      }),
    };
  } catch (err) {
    return {
      success: false,
      operationId,
      error: err instanceof Error ? err.message : 'Scan request interrupted.',
    };
  }
}

export async function runGuardianQuery(params: {
  goal: string;
  constraints: string[];
  budget?: number | null;
  currency?: 'AED' | 'USD' | 'GBP' | 'INR';
  budgetOperator?: 'lt' | 'lte';
}): Promise<{
  success: boolean;
  summary: string;
  plan: string[];
  screenedCount: number;
  safeCount: number;
  blockedCount: number;
  reviewCount: number;
  sourceMode: string;
  products: MobileProductRecord[];
  error?: string;
}> {
  const safeConstraints = extractMobileGuardianConstraints(params.goal, params.constraints);
  const safeGoal = params.goal.trim().length >= 5 ? params.goal.trim() : `${params.goal.trim()} food check`;

  const detectedFromGoal: 'AED' | 'USD' | 'GBP' | 'INR' | undefined =
    /\baed\b|\bdirhams?\b|د\.إ|درهم/i.test(safeGoal)
      ? 'AED'
      : /\bgbp\b|\bpounds?\b|£/i.test(safeGoal)
      ? 'GBP'
      : /\busd\b|\bdollars?\b|\$/i.test(safeGoal)
      ? 'USD'
      : /\binr\b|\brs\.?\b|\brupees?\b|₹/i.test(safeGoal)
      ? 'INR'
      : undefined;
  const resolvedCurrency: 'AED' | 'USD' | 'GBP' | 'INR' | undefined = params.currency || detectedFromGoal;
  const activeCurrency: 'AED' | 'USD' | 'GBP' | 'INR' = resolvedCurrency || 'INR';

  try {
    const res = await fetch(`${API_BASE}/api/guardian/agent`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({
        goal: safeGoal,
        constraints: safeConstraints,
        budget: params.budget ?? undefined,
        budgetOperator: params.budgetOperator ?? 'lte',
        currency: activeCurrency,
        allowCatalogSearch: true,
        allowInternalCatalog: true,
        allowPublicOffCatalog: true,
        maxResults: 6,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(json.products)) {
      const mapped: MobileProductRecord[] = json.products.map((item: Record<string, unknown>) =>
        mapApiResponseToMobileProduct({
          id: String(item.id || `g-${Date.now()}`),
          product_name: String(item.name || 'Evaluated Product'),
          brand: String(item.brand || 'Catalog Evidence'),
          health_score: null,
          safety_level:
            item.status === 'excluded'
              ? 'danger'
              : item.status === 'needs_review'
              ? 'insufficient_evidence'
              : 'safe',
          panel_status: item.status === 'candidate' ? 'extracted' : 'missing',
          ingredients: item.status === 'candidate' ? [{ name: 'Verified ingredient statement', status: 'safe', reason: '' }] : [],
          allergens_declared: Array.isArray(item.allergenHits) ? item.allergenHits.map(String) : [],
          price_inr: item.currency === 'INR' && typeof item.price === 'number' ? item.price : null,
          price: typeof item.price === 'number' ? item.price : null,
          currency: typeof item.currency === 'string' && item.currency ? item.currency : null,
          data_source: String(item.evidenceSource || 'Guardian Agent Cloud'),
        })
      );
      const safeCount = mapped.filter((m) => m.safetyState === 'no_conflict_detected').length;
      const blockedCount = mapped.filter((m) => m.safetyState === 'conflict_detected').length;
      const reviewCount = mapped.length - safeCount - blockedCount;
      return {
        success: true,
        summary: `Guardian Agent screened ${mapped.length} item(s): ${safeCount} safe, ${blockedCount} blocked, ${reviewCount} need review.`,
        plan: Array.isArray(json.plan) ? json.plan.map(String) : [],
        screenedCount: mapped.length,
        safeCount,
        blockedCount,
        reviewCount,
        sourceMode: String(json.sourceMode || 'GUARDIAN_CLOUD_AGENT'),
        products: mapped,
      };
    }
  } catch {
    // Fall through cleanly to deterministic Open Food Facts evaluation
  }

  const fallback = await runLocalMobileGuardianFallback({
    goal: safeGoal,
    constraints: safeConstraints,
    budget: params.budget,
    currency: resolvedCurrency,
    budgetOperator: params.budgetOperator ?? 'lte',
  });
  return {
    success: true,
    summary: fallback.summary,
    plan: fallback.plan,
    screenedCount: fallback.screenedCount,
    safeCount: fallback.safeCount,
    blockedCount: fallback.blockedCount,
    reviewCount: fallback.reviewCount,
    sourceMode: 'LOCAL_DETERMINISTIC_VERIFIER',
    products: fallback.products,
  };
}

/**
 * Authoritative Saved Product persistence: sends canonical `result_json` matching /api/saved
 * and preserves the returned Supabase `savedItem.id` (`savedRecordId`).
 */
export async function syncSavedProductToServer(
  product: MobileProductRecord,
  action: 'save' | 'delete'
): Promise<{ ok: boolean; savedRecordId?: string; error?: string }> {
  if (!mobileSupabase) return { ok: false, error: 'Supabase not configured' };
  try {
    const headers = await authHeaders();
    if (!headers.Authorization) {
      return { ok: false, error: 'Sign in required for cross-device sync.' };
    }
    if (action === 'save') {
      const res = await fetch(`${API_BASE}/api/saved`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          product_name: product.name,
          barcode: product.barcode || null,
          brand: product.brand,
          pack_size: product.packageSize || null,
          result_json: product.rawAnalysis || {
            product_name: product.name,
            brand: product.brand,
            health_score: product.score,
            health_score_reason: product.healthScoreReason,
            safety_level: product.rawSafetyLevel,
            ingredients: product.ingredients,
            additives: product.additives,
            allergens_declared: product.allergensDeclared,
            nutrition_facts: {
              serving_size: product.servingSize,
              per_serving: product.nutrition.perServing,
              per_100g: product.nutrition.per100g,
            },
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: json.message || json.error || `Save failed (${res.status})` };
      }
      return {
        ok: true,
        savedRecordId: json.savedItem?.id ? String(json.savedItem.id) : undefined,
      };
    }

    const deleteId = product.savedRecordId || product.id;
    const qs =
      deleteId && !deleteId.startsWith('scan-') && !deleteId.startsWith('demo-')
        ? `id=${encodeURIComponent(deleteId)}`
        : product.barcode
        ? `barcode=${encodeURIComponent(product.barcode)}`
        : `id=${encodeURIComponent(product.id)}`;

    const res = await fetch(`${API_BASE}/api/saved?${qs}`, {
      method: 'DELETE',
      headers,
    });
    if (!res.ok && res.status !== 404) {
      return { ok: false, error: `Delete failed (${res.status})` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Sync failed',
    };
  }
}

export async function reportProductCorrection(params: {
  barcode?: string;
  productName: string;
  issueDescription: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const headers = await authHeaders();
    const res = await fetch(`${API_BASE}/api/corrections`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        barcode: params.barcode || null,
        product_name: params.productName,
        notes: params.issueDescription,
      }),
    });
    if (!res.ok) return { ok: false, error: `Report failed (${res.status})` };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function deleteAccountOnServer(): Promise<{ ok: boolean; error?: string }> {
  const headers = await authHeaders();
  if (!headers.Authorization) return { ok: false, error: 'Sign in required' };
  try {
    const res = await fetch(`${API_BASE}/api/account/delete`, {
      method: 'DELETE',
      headers,
      body: JSON.stringify({ confirm: 'DELETE_MY_ACCOUNT' }),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return { ok: false, error: json.message || `Delete failed (${res.status})` };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

export async function shareProductPdfReport(product: MobileProductRecord): Promise<void> {
  const scoreDisplay =
    product.score === null ? 'Unable to calculate a reliable score' : `${product.score}/100`;
  const per100 = product.nutrition.per100g;
  const perServ = product.nutrition.perServing;
  const html = `
    <html>
      <body style="font-family: -apple-system, Helvetica, sans-serif; padding: 28px; color: #04150E;">
        <div style="background: #040B08; color: #FFFFFF; padding: 20px; border-radius: 14px; border: 1px solid #059669;">
          <h1 style="margin: 0; font-size: 20px;">ScanSafe 2.3.10 — Product Evidence Report</h1>
          <p style="margin: 4px 0 0; color: #D1FAE5; font-size: 13px;">https://scansafe.co.in | Founder: Kirtan Patel</p>
        </div>
        <h2 style="margin-top: 20px;">${product.name}</h2>
        <p style="color: #355245;">Brand: ${product.brand} | Status: ${product.safetyState} | Score: ${scoreDisplay}</p>
        ${product.scoreUnavailableReason ? `<p style="color: #D97706;">${product.scoreUnavailableReason}</p>` : ''}
        <h3>Serving (${product.servingSize || 'Unavailable'}) &amp; Per 100g/100ml</h3>
        <ul>
          <li>Energy: ${formatMobileNutrient(perServ.calories, 'kcal')} per serving (${formatMobileNutrient(per100.calories, 'kcal')} / ${product.nutrition.per100Unit})</li>
          <li>Protein: ${formatMobileNutrient(perServ.protein_g, 'g')} per serving (${formatMobileNutrient(per100.protein_g, 'g')} / ${product.nutrition.per100Unit})</li>
          <li>Sugars: ${formatMobileNutrient(perServ.sugar_g, 'g')} per serving (${formatMobileNutrient(per100.sugar_g, 'g')} / ${product.nutrition.per100Unit})</li>
          <li>Sodium: ${formatMobileNutrient(perServ.sodium_mg, 'mg')} per serving (${formatMobileNutrient(per100.sodium_mg, 'mg')} / ${product.nutrition.per100Unit})</li>
        </ul>
        <h3>Ingredients (${product.ingredients.length})</h3>
        <p>${product.ingredientsRaw || 'Not extracted — retake ingredient panel photo.'}</p>
        <h3>Allergens &amp; Precautions</h3>
        <p>${product.allergensDeclared.join(', ') || 'None extracted — inspect physical package.'}</p>
        <p style="margin-top: 24px; font-size: 11px; color: #5C776A;">
          Please check the physical package before consuming. ScanSafe does not provide medical advice.
        </p>
      </body>
    </html>
  `;
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `${product.name} — ScanSafe 2.3.10 Evidence`,
    });
  }
}
