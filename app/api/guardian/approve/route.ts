import crypto from 'node:crypto'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import {
  validateFinalApprovalGate,
  type ApprovalGateInput,
} from '@/lib/guardian-agent/approval-gate'
import { ProductEvidenceSchema } from '@/lib/guardian-agent/orchestrator/types'
import { checkGuardianRateLimitShared } from '@/lib/guardian-security'
import type { Constraint, Currency } from '@/lib/guardian-agent/orchestrator/types'
import type { PriceEvidenceStatus } from '@/lib/guardian-agent/price-evidence'

export const runtime = 'nodejs'

const ApproveRequestSchema = z.object({
  opId: z.string().trim().min(1).max(120),
  processedOpIds: z.array(z.string()).max(200).default([]),
  expectedSessionRevision: z.number().int().positive().optional(),
  currentSessionRevision: z.number().int().positive().default(1),
  originalProductId: z.string().trim().min(1).max(120),
  originalProduct: ProductEvidenceSchema.optional(),
  allowAdjacentFormats: z.boolean().default(false),
  replacement: ProductEvidenceSchema,
  replacementPrice: z.number().finite().nonnegative().nullable(),
  replacementCurrency: z.enum(['INR', 'AED', 'USD', 'GBP']).nullable(),
  priceStatus: z.string().min(1).max(60),
  quantity: z.number().int().min(1).max(20).default(1),
  activeConstraints: z.array(z.string()).max(20).default([]),
  shoppingCurrency: z.enum(['INR', 'AED', 'USD', 'GBP']).default('AED'),
  itemBudgetCap: z.number().finite().nonnegative().nullable().optional(),
  basketBudget: z.number().finite().nonnegative().nullable().optional(),
  existingBasketOtherMinor: z.number().int().nonnegative().default(0),
  approvalExpiresAt: z.string().nullable().optional(),
  priceObservedAt: z.string().nullable().optional(),
})

/**
 * ScanSafe Guardian AI 2.3.11 — Server-Side Final Approval Safety Gate
 *
 * Independently revalidates any replacement approval against the canonical
 * deterministic multilingual engine, category relevance, price provenance,
 * minor-unit budgets, and session revision before issuing a signed audit token.
 */
export async function POST(request: Request) {
  const rl = await checkGuardianRateLimitShared(request, undefined, {
    routeLabel: 'guardian-final-approve',
    maxRequests: 40,
  })
  if (rl) return rl

  const raw = await request.json().catch(() => null)
  const parsed = ApproveRequestSchema.safeParse(raw)
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'INVALID_APPROVAL_PAYLOAD', details: parsed.error.flatten() },
      { status: 400 }
    )
  }

  const d = parsed.data
  const gateInput: ApprovalGateInput = {
    opId: d.opId,
    processedOpIds: d.processedOpIds,
    expectedSessionRevision: d.expectedSessionRevision,
    currentSessionRevision: d.currentSessionRevision,
    originalProductId: d.originalProductId,
    originalProduct: d.originalProduct,
    allowAdjacentFormats: d.allowAdjacentFormats,
    replacement: d.replacement,
    replacementPrice: d.replacementPrice,
    replacementCurrency: d.replacementCurrency as Currency | null,
    priceStatus: d.priceStatus as PriceEvidenceStatus,
    quantity: d.quantity,
    activeConstraints: d.activeConstraints as Constraint[],
    shoppingCurrency: d.shoppingCurrency,
    itemBudgetCap: d.itemBudgetCap ?? null,
    basketBudget: d.basketBudget ?? null,
    existingBasketOtherMinor: d.existingBasketOtherMinor,
    approvalExpiresAt: d.approvalExpiresAt ?? null,
    priceObservedAt: d.priceObservedAt ?? null,
  }

  const gate = validateFinalApprovalGate(gateInput)
  if (!gate.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: 'SAFETY_GATE_BLOCKED',
        codes: gate.codes,
        messages: gate.messages,
        lineTotalMinor: gate.lineTotalMinor,
        projectedBasketTotalMinor: gate.projectedBasketTotalMinor,
        remainingBasketMinor: gate.remainingBasketMinor,
      },
      { status: 422, headers: { 'Cache-Control': 'no-store' } }
    )
  }

  const payloadCanonical = JSON.stringify({
    opId: d.opId,
    productId: d.replacement.id,
    rev: d.currentSessionRevision,
    totalMinor: gate.projectedBasketTotalMinor,
    constraints: [...d.activeConstraints].sort(),
  })
  const secret = process.env.GUARDIAN_ATTESTATION_SECRET || 'ephemeral_runtime_digest_only'
  const signature = crypto
    .createHmac('sha256', secret)
    .update(payloadCanonical)
    .digest('hex')
    .slice(0, 32)

  return NextResponse.json(
    {
      ok: true,
      codes: [],
      messages: ['Server final approval gate verified all restrictions, label completeness, currency, and budget.'],
      lineTotalMinor: gate.lineTotalMinor,
      projectedBasketTotalMinor: gate.projectedBasketTotalMinor,
      remainingBasketMinor: gate.remainingBasketMinor,
      serverGateDigest: signature,
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  )
}
