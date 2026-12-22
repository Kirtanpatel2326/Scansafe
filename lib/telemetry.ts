/**
 * ScanSafe 2.0 — Structured Telemetry, Latency & AI Cost Observability
 * Strictly excludes PII, raw label photos, and private dietary profiles.
 */

export interface AiInvocationMetric {
  endpoint: string
  model: string
  latencyMs: number
  status: 'ok' | 'error' | 'timeout' | 'cached'
  estimatedCostUsd: number
}

const MODEL_ESTIMATED_COST_USD: Record<string, number> = {
  'gemini-3.5-flash-lite': 0.00035,
  'gemini-2.5-flash': 0.00075,
  'gemini-2.5-flash-preview-tts': 0.0005,
  'deterministic-verifier': 0,
  'open-food-facts-lookup': 0,
}

export function estimateAiCallCostUsd(model: string, cached = false): number {
  if (cached) return 0
  return MODEL_ESTIMATED_COST_USD[model] ?? 0.0005
}

export function logStructuredEvent(
  event: string,
  meta: Record<string, string | number | boolean | null | undefined>
): void {
  const payload = {
    ts: new Date().toISOString(),
    service: 'scansafe-2.0',
    event,
    ...meta,
  }
  if (meta.status === 'error' || meta.level === 'error') {
    console.error(JSON.stringify(payload))
  } else {
    console.info(JSON.stringify(payload))
  }
}
