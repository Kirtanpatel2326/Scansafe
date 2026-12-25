/**
 * ScanSafe Guardian AI 2.3.0 — Dubai Championship Acceptance Suite (Cases A–O)
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { parseMoneyBudgetQuery } from '../packages/shared/money/currency'
import {
  applyScanFailure,
  applyScanResult,
  beginNewScanSession,
  createEmptyScanState,
} from '../packages/shared/analysis/scan-session'
import {
  createApprovalRecord,
  isApprovalValidForSnapshot,
  validateApprovalForPersistence,
} from '../lib/guardian-agent/approval'
import { evaluateDeterministicSafety } from '../lib/guardian-agent/orchestrator/verifier'
import { optimizeSmartBasket } from '../lib/guardian-agent/basket-optimizer'
import {
  runGuardianSmartSwap,
  deduplicateSwapProducts,
  computeUnitPricePer100g,
} from '../lib/guardian-agent/smart-swap-engine'
import {
  SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
  SYNTHETIC_SWAP_PASS1,
  SYNTHETIC_SWAP_PASS2,
} from '../data/dubai-smart-swap-fixtures'
import { SYNTHETIC_FAMILY_BASKET_FIXTURES, DEFAULT_SYNTHETIC_FAMILY } from '../data/family-basket-fixtures'
import { GET as getVersion } from '../app/api/version/route'

let passed = 0
function ok(name: string, fn: () => void) {
  fn()
  passed++
}
async function okAsync(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
}

async function main() {
  const root = path.resolve(__dirname, '..')

  ok('Version 2.3.10 consistent across root, locks, mobile, Expo, Android, iOS & shared contract', () => {
    assert.equal(APP_VERSION, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.10')
    const rlock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
    assert.equal(rlock.version, '2.3.10')
    assert.equal(rlock.packages[''].version, '2.3.10')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.10')
    const mlock = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8'))
    assert.equal(mlock.version, '2.3.10')
    assert.equal(mlock.packages[''].version, '2.3.10')
    const appJson = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(appJson.expo.version, '2.3.10')
    assert.equal(appJson.expo.android.versionCode, 2310)
    assert.equal(appJson.expo.ios.buildNumber, '2310')
  })

  await okAsync('/api/version returns 2.3.10 status ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.app, 'ScanSafe Guardian AI')
    assert.equal(body.version, '2.3.10')
    assert.equal(body.status, 'ok')
  })

  // Case A: Unknown product returns honest uncertainty
  ok('A. Unknown product returns needs_review / UNKNOWN', () => {
    const ev = evaluateDeterministicSafety(
      { id: 'u1', name: 'Mystery Pack', ingredients: '', allergenStatement: '', labelComplete: false, evidenceSource: 'Incomplete photo', sourceType: 'USER_UPLOADED_LABEL', verificationStatus: 'MANUALLY_PROVIDED', evidenceLimitations: [] },
      ['egg'],
      25,
      'AED',
      'lte'
    )
    assert.equal(ev.status, 'needs_review')
    assert.equal(ev.allergenStatus, 'UNKNOWN')
  })

  // Case B: Missing price never becomes within-budget
  ok('B. Missing price never becomes WITHIN_BUDGET', () => {
    const ev = evaluateDeterministicSafety(
      { id: 'mp1', name: 'Clean Bar', ingredients: 'cocoa, sugar', allergenStatement: 'No declared allergens', labelComplete: true, evidenceSource: 'Pack', sourceType: 'USER_UPLOADED_LABEL', verificationStatus: 'MANUALLY_PROVIDED', evidenceLimitations: [], price: undefined, currency: 'AED' },
      ['egg'],
      25,
      'AED',
      'lte'
    )
    assert.equal(ev.budgetStatus, 'PRICE_MISSING')
    assert.notEqual(ev.status, 'candidate')
  })

  // Case C: Allergen conflict cannot be overridden by a favorable price
  ok('C. Cheap peanut biscuit (AED 12 <= 25) is EXCLUDED', () => {
    const res = runGuardianSmartSwap({
      runId: 'case-c',
      mode: 'GUIDED_DEMO',
      originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
      pass1Candidates: SYNTHETIC_SWAP_PASS1,
      pass2Candidates: SYNTHETIC_SWAP_PASS2,
      constraints: ['egg', 'peanut'],
      currency: 'AED',
      maxBudget: 25,
    })
    assert.ok(res.excluded.some((e) => e.product.id === 'swap_p1_peanut_biscuit'))
    assert.ok(!res.recommended.some((e) => e.product.id === 'swap_p1_peanut_biscuit'))
  })

  // Case D & E & G: Replanning never relaxes rules, deduplication removes dup barcode, 4 eligible -> 3 recommended + 1 alternative
  ok('D/E/G. Smart Swap deduplicates, replans Pass 1->2, keeps 3 recommended + 1 separate alternative', () => {
    const dedup = deduplicateSwapProducts(SYNTHETIC_SWAP_PASS1)
    assert.equal(dedup.duplicatesRemoved, 1)

    const res = runGuardianSmartSwap({
      runId: 'case-deg',
      mode: 'GUIDED_DEMO',
      originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
      pass1Candidates: SYNTHETIC_SWAP_PASS1,
      pass2Candidates: SYNTHETIC_SWAP_PASS2,
      constraints: ['egg', 'peanut'],
      currency: 'AED',
      maxBudget: 25,
      targetCount: 3,
      enableReplanning: true,
    })
    assert.equal(res.hasConflict, true)
    assert.equal(res.replanningTriggered, true)
    assert.ok(res.duplicatesRemoved >= 1)
    assert.equal(res.recommended.length, 3)
    assert.equal(res.additionalAlternatives.length, 1)
    assert.ok(res.researchLeads.some((r) => r.product.id === 'swap_p1_missing_price_lead'))
    assert.ok(res.researchLeads.some((r) => r.product.id === 'swap_p1_inr_mismatch'))
    // Savings computed ONLY when comparable & verified (AED 14 vs AED 18 => saves AED 4)
    assert.equal(res.recommended[0].savingsAmount, 4)
    assert.equal(computeUnitPricePer100g(14, 200), 7)
  })

  // Case F: Provider failure (empty live pool) never invents alternatives
  ok('F. Empty live pool returns 0 recommendations (zero fabricated alternatives)', () => {
    const res = runGuardianSmartSwap({
      runId: 'case-f',
      mode: 'LIVE_PRODUCT',
      originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
      pass1Candidates: [],
      pass2Candidates: [],
      constraints: ['egg', 'peanut'],
      currency: 'AED',
      maxBudget: 25,
    })
    assert.equal(res.recommended.length, 0)
    assert.equal(res.additionalAlternatives.length, 0)
    assert.equal(res.replanningTriggered, false)
  })

  // Case H: Changing approved evidence permanently invalidates approval
  ok('H. Changed evidenceVersions invalidates approval', () => {
    const snap = {
      userId: 'u1',
      runId: 'r1',
      productIds: ['A'],
      evidenceVersions: ['v2.3.0-a'],
      constraints: ['egg'],
      budget: 25,
      currency: 'AED',
      shortlist: ['A'],
    }
    const apv = createApprovalRecord(snap)
    assert.equal(isApprovalValidForSnapshot(apv, snap), true)
    assert.equal(validateApprovalForPersistence(apv, { ...snap, evidenceVersions: ['v2.3.0-b'] }).ok, false)
  })

  // Case I & J: Family basket AED 150 -> 108, AED 60 -> 56, never exceeds total budget
  ok('I/J. Smart Basket regression preserved (AED 150 -> 108, AED 60 -> 56) & never exceeds budget', () => {
    const r150 = optimizeSmartBasket({ products: SYNTHETIC_FAMILY_BASKET_FIXTURES, members: DEFAULT_SYNTHETIC_FAMILY, totalBudget: 150, currency: 'AED', targetItemCount: 5, preferLowSugar: true })
    assert.equal(r150.totalSpent, 108)
    assert.equal(r150.selected.length, 5)
    const r60 = optimizeSmartBasket({ products: SYNTHETIC_FAMILY_BASKET_FIXTURES, members: DEFAULT_SYNTHETIC_FAMILY, totalBudget: 60, currency: 'AED', targetItemCount: 5, preferLowSugar: true })
    assert.equal(r60.totalSpent, 56)
    assert.equal(r60.selected.length, 3)
  })

  // Case K: Arabic decimal currency parsing
  ok('K. Arabic decimal currency "Under AED ١٢٫٥٠" parses accurately', () => {
    const p = parseMoneyBudgetQuery('Under AED ١٢٫٥٠')
    assert.equal(p.amount, 12.5)
    assert.equal(p.currency, 'AED')
    assert.equal(p.operator, 'lt')
  })

  // Case L: Synthetic provenance strictly tagged
  ok('L. Synthetic products tagged SYNTHETIC_DEMONSTRATION_PRODUCT', () => {
    const res = runGuardianSmartSwap({
      runId: 'case-l',
      mode: 'GUIDED_DEMO',
      originalProduct: SYNTHETIC_SWAP_ORIGINAL_BISCUIT,
      pass1Candidates: SYNTHETIC_SWAP_PASS1,
      pass2Candidates: SYNTHETIC_SWAP_PASS2,
      constraints: ['egg'],
      currency: 'AED',
      maxBudget: 25,
    })
    assert.ok(res.recommended[0].provenanceTags.includes('SYNTHETIC_DEMONSTRATION_PRODUCT'))
  })

  // Case M/N/O: Price carryover, no auto-cert/complete, concurrent scan race protection
  ok('M/N/O. Price isolation, labelComplete=false on OCR, and late response rejected', () => {
    const a = applyScanResult('rA', 'rA', { name: 'A', ingredients: 'cocoa', price: 21, priceCurrency: 'AED' }, beginNewScanSession('rA')).state
    assert.equal(a.price, 21)
    assert.equal(a.labelComplete, false)
    const bStart = beginNewScanSession('rB')
    assert.equal(bStart.price, null)
    assert.equal(bStart.priceCurrency, null)
    const b = applyScanResult('rB', 'rB', { name: 'B', ingredients: 'oats' }, bStart).state
    assert.equal(b.price, null)
    const late = applyScanResult('rB', 'rA', { name: 'A', price: 21, priceCurrency: 'AED' }, b)
    assert.equal(late.accepted, false)
    assert.equal(late.state.name, 'B')
    const fail = applyScanFailure('rC', 'rC', 'Network error', createEmptyScanState('rC'))
    assert.equal(fail.state.price, null)
  })

  console.log(`\n✅ ScanSafe 2.3.0 Dubai Championship Acceptance Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.0 suite failed:', err)
  process.exit(1)
})
