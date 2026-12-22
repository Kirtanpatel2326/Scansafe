/**
 * ScanSafe Guardian AI 2.2.2 — Immutable Approval Snapshot Binding & Expiry
 *
 * Prevents approval transfer across changed goals, budgets, budget operators,
 * budget scopes, currencies, restrictions, family profiles, product quantities,
 * evidence versions, or shortlist/basket contents.
 * Empty shortlists and expired approvals can never be accepted.
 */

export const DEFAULT_APPROVAL_TTL_MS = 30 * 60 * 1000; // 30 minutes

export interface ApprovalSnapshotInput {
  userId?: string | null;
  runId: string;
  goal?: string;
  productIds: string[];
  evidenceVersions?: string[];
  constraints: string[];
  familyProfileVersion?: string;
  budget: number | null;
  budgetOperator?: 'lt' | 'lte';
  budgetScope?: 'per_item' | 'total_basket';
  currency: string;
  quantities?: Record<string, number>;
  shortlist: string[];
  basketItemIds?: string[];
  totalMinor?: number | null;
}

export type PersistenceLifecycleState =
  | 'unapproved'
  | 'locally_staged'
  | 'approved'
  | 'saved_to_account'
  | 'save_failed';

export interface ApprovalRecord {
  approvalId: string;
  snapshotHash: string;
  approvedAt: string;
  expiresAt: string;
  snapshot: ApprovalSnapshotInput;
}

function stableQuantities(q?: Record<string, number>): Array<[string, number]> {
  if (!q) return [];
  return Object.entries(q).sort(([a], [b]) => a.localeCompare(b));
}

function stableStringify(input: ApprovalSnapshotInput): string {
  return JSON.stringify({
    userId: input.userId ?? 'guest',
    runId: input.runId,
    goal: (input.goal || '').trim(),
    productIds: [...input.productIds].sort(),
    evidenceVersions: [...(input.evidenceVersions || [])].sort(),
    constraints: [...input.constraints].sort(),
    familyProfileVersion: input.familyProfileVersion || 'v1',
    budget: input.budget,
    budgetOperator: input.budgetOperator || 'lte',
    budgetScope: input.budgetScope || 'per_item',
    currency: input.currency.toUpperCase(),
    quantities: stableQuantities(input.quantities),
    shortlist: [...input.shortlist].sort(),
    basketItemIds: [...(input.basketItemIds || [])].sort(),
    totalMinor: input.totalMinor ?? null,
  });
}

/**
 * Pure deterministic FNV-1a + mixing hash (runs identically in browser, Node, and React Native).
 */
export function computeApprovalSnapshotHash(input: ApprovalSnapshotInput): string {
  const s = stableStringify(input);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `snap_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function canApproveShortlist(shortlist: string[]): { ok: boolean; reason?: string } {
  if (!Array.isArray(shortlist) || shortlist.length === 0) {
    return { ok: false, reason: 'Cannot approve an empty shortlist. No eligible candidates qualified.' };
  }
  if (shortlist.some((id) => typeof id !== 'string' || !id.trim())) {
    return { ok: false, reason: 'Shortlist contains an invalid product identifier.' };
  }
  return { ok: true };
}

export function createApprovalRecord(
  input: ApprovalSnapshotInput,
  options?: { nowMs?: number; ttlMs?: number }
): ApprovalRecord {
  const check = canApproveShortlist(input.shortlist);
  if (!check.ok) {
    throw new Error(check.reason || 'Shortlist cannot be approved.');
  }
  const nowMs = options?.nowMs ?? Date.now();
  const ttlMs = options?.ttlMs ?? DEFAULT_APPROVAL_TTL_MS;
  const snapshotHash = computeApprovalSnapshotHash(input);
  return {
    approvalId: `APV-${snapshotHash.slice(5, 13).toUpperCase()}`,
    snapshotHash,
    approvedAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + ttlMs).toISOString(),
    snapshot: {
      ...input,
      productIds: [...input.productIds],
      constraints: [...input.constraints],
      shortlist: [...input.shortlist],
      ...(input.evidenceVersions ? { evidenceVersions: [...input.evidenceVersions] } : {}),
      ...(input.basketItemIds ? { basketItemIds: [...input.basketItemIds] } : {}),
      ...(input.quantities ? { quantities: { ...input.quantities } } : {}),
    },
  };
}

export function isApprovalExpired(
  approval: ApprovalRecord | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!approval?.expiresAt) return false;
  const exp = Date.parse(approval.expiresAt);
  if (!Number.isFinite(exp)) return true;
  return nowMs > exp;
}

export function isApprovalValidForSnapshot(
  approval: ApprovalRecord | null | undefined,
  current: ApprovalSnapshotInput,
  nowMs: number = Date.now()
): boolean {
  if (!approval) return false;
  if (isApprovalExpired(approval, nowMs)) return false;
  if (!canApproveShortlist(current.shortlist).ok) return false;
  return approval.snapshotHash === computeApprovalSnapshotHash(current);
}

export function validateApprovalForPersistence(
  approval: ApprovalRecord | null | undefined,
  current: ApprovalSnapshotInput,
  nowMs: number = Date.now()
): { ok: boolean; reason?: string } {
  if (!approval) return { ok: false, reason: 'No active approval record provided.' };
  const slCheck = canApproveShortlist(current.shortlist);
  if (!slCheck.ok) return slCheck;
  if (isApprovalExpired(approval, nowMs)) {
    return { ok: false, reason: `Approval ${approval.approvalId} has expired. Fresh approval required.` };
  }
  const expectedHash = computeApprovalSnapshotHash(current);
  if (approval.snapshotHash !== expectedHash) {
    return {
      ok: false,
      reason: `Approval ${approval.approvalId} does not match the current result snapshot. Fresh approval required.`,
    };
  }
  return { ok: true };
}
