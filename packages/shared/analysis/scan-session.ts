/**
 * ScanSafe Guardian AI 2.2.2 — Isolated Product Scan State & Race-Condition Guard
 *
 * Prevents product-price carryover, stale field leakage, automatic labelComplete=true
 * after OCR, and out-of-order async response overwrites across Web, Championship,
 * and Mobile workflows.
 */

import { isSupportedCurrency, type SupportedCurrency } from '../money/currency';

export interface IsolatedProductScanState {
  requestId: string;
  name: string;
  brand: string;
  ingredients: string;
  allergenStatement: string;
  barcode: string | null;
  quantityText: string | null;
  price: number | null;
  priceCurrency: SupportedCurrency | null;
  labelComplete: boolean;
  ocrConfidence: number | null;
  nutritionSummary: string | null;
  certificationEvidence: string | null;
  imagePreviewUrl: string | null;
  verificationStatus: 'idle' | 'pending' | 'extracted' | 'manual' | 'error';
  evidenceSource: string;
  errorMessage: string | null;
  statusMessage: string | null;
}

export interface IncomingScanPayload {
  name?: string | null;
  brand?: string | null;
  ingredients?: string | null;
  allergenStatement?: string | null;
  barcode?: string | null;
  quantityText?: string | null;
  price?: unknown;
  priceCurrency?: unknown;
  ocrConfidence?: unknown;
  nutritionSummary?: string | null;
  certificationEvidence?: string | null;
  imagePreviewUrl?: string | null;
  evidenceSource?: string | null;
  userConfirmedComplete?: boolean;
  statusMessage?: string | null;
}

let seqCounter = 0;

export function createScanRequestId(prefix: string = 'scan'): string {
  seqCounter += 1;
  const rand =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${seqCounter}_${rand}`;
}

export function createEmptyScanState(
  requestId: string = createScanRequestId('idle'),
  verificationStatus: IsolatedProductScanState['verificationStatus'] = 'idle'
): IsolatedProductScanState {
  return {
    requestId,
    name: '',
    brand: '',
    ingredients: '',
    allergenStatement: '',
    barcode: null,
    quantityText: null,
    price: null,
    priceCurrency: null,
    labelComplete: false,
    ocrConfidence: null,
    nutritionSummary: null,
    certificationEvidence: null,
    imagePreviewUrl: null,
    verificationStatus,
    evidenceSource: '',
    errorMessage: null,
    statusMessage: null,
  };
}

function sanitizeVerifiedPrice(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function sanitizeVerifiedCurrency(raw: unknown): SupportedCurrency | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  return isSupportedCurrency(upper) ? upper : null;
}

/**
 * Starts a brand-new isolated scan session — clears every previous product-specific
 * field immediately so prior prices, currencies, brands, ingredients, allergens,
 * certifications, previews, and errors can NEVER carry over.
 */
export function beginNewScanSession(
  requestId: string = createScanRequestId('upload'),
  imagePreviewUrl: string | null = null,
  statusMessage: string | null = null
): IsolatedProductScanState {
  return {
    ...createEmptyScanState(requestId, 'pending'),
    imagePreviewUrl,
    statusMessage,
  };
}

/**
 * Applies an OCR / analysis response ONLY if its requestId matches the active requestId.
 * Always builds a fresh object from payload alone (zero spread of prior product fields).
 * NEVER marks labelComplete=true unless explicitly confirmed by user.
 */
export function applyScanResult(
  activeRequestId: string,
  responseRequestId: string,
  payload: IncomingScanPayload,
  currentState: IsolatedProductScanState
): { accepted: boolean; state: IsolatedProductScanState } {
  if (responseRequestId !== activeRequestId) {
    return { accepted: false, state: currentState };
  }
  const price = sanitizeVerifiedPrice(payload.price);
  const priceCurrency = sanitizeVerifiedCurrency(payload.priceCurrency);
  const confidenceRaw = payload.ocrConfidence;
  const ocrConfidence =
    typeof confidenceRaw === 'number' && Number.isFinite(confidenceRaw)
      ? Math.max(0, Math.min(1, confidenceRaw))
      : null;

  return {
    accepted: true,
    state: {
      requestId: responseRequestId,
      name: typeof payload.name === 'string' ? payload.name.trim() : '',
      brand: typeof payload.brand === 'string' ? payload.brand.trim() : '',
      ingredients: typeof payload.ingredients === 'string' ? payload.ingredients.trim() : '',
      allergenStatement: typeof payload.allergenStatement === 'string' ? payload.allergenStatement.trim() : '',
      barcode: typeof payload.barcode === 'string' && payload.barcode.trim() ? payload.barcode.trim() : null,
      quantityText: typeof payload.quantityText === 'string' && payload.quantityText.trim() ? payload.quantityText.trim() : null,
      price,
      priceCurrency,
      // P0 safety invariant: OCR HTTP 200 alone NEVER marks a label complete.
      labelComplete: payload.userConfirmedComplete === true,
      ocrConfidence,
      nutritionSummary: typeof payload.nutritionSummary === 'string' && payload.nutritionSummary.trim() ? payload.nutritionSummary.trim() : null,
      certificationEvidence: typeof payload.certificationEvidence === 'string' && payload.certificationEvidence.trim() ? payload.certificationEvidence.trim() : null,
      imagePreviewUrl: typeof payload.imagePreviewUrl === 'string' ? payload.imagePreviewUrl : null,
      verificationStatus: 'extracted',
      evidenceSource: typeof payload.evidenceSource === 'string' ? payload.evidenceSource : 'OCR Extracted Label',
      errorMessage: null,
      statusMessage: typeof payload.statusMessage === 'string' ? payload.statusMessage : null,
    },
  };
}

/**
 * Applies a scan failure ONLY if its requestId matches activeRequestId.
 * Clears all product evidence so no previous product's price or verdict can remain visible.
 */
export function applyScanFailure(
  activeRequestId: string,
  responseRequestId: string,
  errorMessage: string,
  currentState: IsolatedProductScanState
): { accepted: boolean; state: IsolatedProductScanState } {
  if (responseRequestId !== activeRequestId) {
    return { accepted: false, state: currentState };
  }
  return {
    accepted: true,
    state: {
      ...createEmptyScanState(responseRequestId, 'error'),
      errorMessage,
    },
  };
}
