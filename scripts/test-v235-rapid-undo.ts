/**
 * ScanSafe Guardian AI 2.3.11 — Rapid Double-Click Undo & Binding Regression Suite
 */
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { APP_VERSION } from '../packages/shared/contracts/version'
import { GET as getVersion } from '../app/api/version/route'
import { UndoInteractionGuard, UNDO_LOCK_WINDOW_MS } from '../packages/shared/analysis/undo-guard'
import {
  applyApprovedSwapToBasket,
  computeBasketTotals,
  createInitialShoppingSession,
  migrateLegacySession,
  undoLastReplacementWithValidation,
  updateSessionBudget,
  updateSessionConstraints,
} from '../packages/shared/analysis/shopping-session'
import type { SwapProductInput } from '../lib/guardian-agent/smart-swap-engine'

let passed = 0
function ok(name: string, fn: () => void) {
  fn()
  passed++
  console.log(`  ✅ ${name}`)
}
async function okAsync(name: string, fn: () => Promise<void>) {
  await fn()
  passed++
  console.log(`  ✅ ${name}`)
}

const makeProd = (id: string, name: string, price: number, extra?: Partial<SwapProductInput>): SwapProductInput => ({
  id,
  name,
  ingredients: 'oat flour, cocoa, cane sugar',
  allergenStatement: 'Contains: Oats.',
  labelComplete: true,
  evidenceSource: 'Open Food Facts',
  sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
  verificationStatus: 'CROWDSOURCED_COMMUNITY',
  evidenceLimitations: [],
  price,
  currency: 'AED',
  ...extra,
})

function buildTwoSwapSession() {
  let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 30, [])
  const p0 = makeProd('p0', 'Original Biscuit', 21)
  const p1 = makeProd('p1', 'Swap 1 Compatible Biscuit', 15)
  const p2 = makeProd('p2', 'Swap 2 Compatible Biscuit', 10)
  sess = applyApprovedSwapToBasket(sess, {
    opId: 'swap_1', approvalId: 'APV-1', original: p0, replacement: p1,
    replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
  }).session
  sess = applyApprovedSwapToBasket(sess, {
    opId: 'swap_2', approvalId: 'APV-2', original: p1, replacement: p2,
    replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
  }).session
  return sess
}

async function main() {
  const root = path.resolve(__dirname, '..')
  console.log('Running ScanSafe Guardian AI 2.3.11 Rapid Undo Hotfix Suite...\n')

  ok('Version 2.3.11 consistent across root, lockfiles, mobile, Expo, Android, and iOS', () => {
    assert.equal(APP_VERSION, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '2.3.11')
    const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
    assert.equal(lock.version, '2.3.11')
    assert.equal(lock.packages[''].version, '2.3.11')
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package.json'), 'utf8')).version, '2.3.11')
    const mlock = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/package-lock.json'), 'utf8'))
    assert.equal(mlock.version, '2.3.11')
    assert.equal(mlock.packages[''].version, '2.3.11')
    const aj = JSON.parse(fs.readFileSync(path.join(root, 'mobile-app/app.json'), 'utf8'))
    assert.equal(aj.expo.version, '2.3.11')
    assert.equal(aj.expo.android.versionCode, 2311)
    assert.equal(aj.expo.ios.buildNumber, '2311')
  })

  await okAsync('/api/version returns 2.3.11 ok', async () => {
    const res = await getVersion()
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.version, '2.3.11')
    assert.equal(body.status, 'ok')
  })

  ok('01. UNDO_LOCK_WINDOW_MS is inside required 500–700ms range', () => {
    assert.ok(UNDO_LOCK_WINDOW_MS >= 500 && UNDO_LOCK_WINDOW_MS <= 700)
  })

  await okAsync('02. Shared UndoInteractionGuard blocks 50ms double-click and triple-click', async () => {
    let unlockCalls = 0
    const guard = new UndoInteractionGuard(600, () => { unlockCalls++ })
    let sess = buildTwoSwapSession()
    const startRev = sess.revision
    let executions = 0

    const trigger = () => {
      if (sess.replacementHistory.length === 0) return
      const target = sess.replacementHistory[0]
      const acq = guard.tryAcquire({
        sessionId: sess.sessionId,
        revision: sess.revision,
        targetReplacementOpId: target.opId,
        opId: `undo_${target.opId}`,
      })
      if (!acq.allowed || !acq.opId) return
      const res = undoLastReplacementWithValidation(sess, {
        opId: acq.opId,
        expectedSessionId: sess.sessionId,
        expectedReplacementOpId: target.opId,
        expectedSessionRevision: sess.revision,
      })
      if (res.applied) {
        sess = res.session
        executions++
      }
    }

    // Rapid triple click at 0ms, 50ms, 100ms
    trigger()
    await new Promise((r) => setTimeout(r, 50))
    trigger()
    await new Promise((r) => setTimeout(r, 50))
    trigger()

    assert.equal(executions, 1)
    assert.equal(sess.revision, startRev + 1)
    assert.equal(sess.replacementHistory.length, 1)
    assert.equal(sess.basket[0].productId, 'p1')

    // Wait past protection window -> deliberate second Undo MUST succeed!
    await new Promise((r) => setTimeout(r, 560))
    assert.equal(unlockCalls, 1)
    trigger()
    assert.equal(executions, 2)
    assert.equal(sess.revision, startRev + 2)
    assert.equal(sess.replacementHistory.length, 0)
    assert.equal(sess.basket.length, 0)
    guard.dispose()
  })

  ok('03. Mutation layer rejects wrong expectedSessionId and wrong expectedReplacementOpId', () => {
    const sess = buildTwoSwapSession()
    const wrongSess = undoLastReplacementWithValidation(sess, {
      expectedSessionId: 'wrong_sess_id',
      expectedReplacementOpId: sess.replacementHistory[0].opId,
      expectedSessionRevision: sess.revision,
    })
    assert.equal(wrongSess.applied, false)
    assert.ok(wrongSess.rejectionCodes.includes('SESSION_REVISION_CHANGED'))
    assert.equal(wrongSess.session, sess)

    const wrongOp = undoLastReplacementWithValidation(sess, {
      expectedSessionId: sess.sessionId,
      expectedReplacementOpId: 'swap_1', // NOT the top record (swap_2)!
      expectedSessionRevision: sess.revision,
    })
    assert.equal(wrongOp.applied, false)
    assert.ok(wrongOp.rejectionCodes.includes('SESSION_REVISION_CHANGED'))
    assert.equal(wrongOp.session, sess)
  })

  ok('04. Retry of same logical replacement undo reuses deterministic opId and is rejected as DUPLICATE_ACTION', () => {
    const sess = buildTwoSwapSession()
    const targetOp = sess.replacementHistory[0].opId
    const first = undoLastReplacementWithValidation(sess, {
      expectedSessionId: sess.sessionId,
      expectedReplacementOpId: targetOp,
      expectedSessionRevision: sess.revision,
    })
    assert.equal(first.applied, true)
    assert.ok(first.session.processedOpIds.includes(`undo_${targetOp}`))

    const retry = undoLastReplacementWithValidation(first.session, {
      expectedSessionId: first.session.sessionId,
      expectedReplacementOpId: targetOp,
      expectedSessionRevision: first.session.revision,
    })
    assert.equal(retry.applied, false)
    assert.ok(retry.rejectionCodes.includes('DUPLICATE_ACTION'))
    assert.equal(retry.session.replacementHistory.length, 1)
  })

  ok('05. Guard dispose() cancels timer cleanly without throwing', () => {
    let unlocked = false
    const guard = new UndoInteractionGuard(600, () => { unlocked = true })
    assert.equal(guard.tryAcquire({ sessionId: 's', revision: 1, targetReplacementOpId: 'r1', opId: 'undo_r1' }).allowed, true)
    guard.dispose()
    assert.equal(guard.isLocked(), false)
    assert.equal(unlocked, false)
  })

  ok('06. Safety & budget validation remain strictly enforced (milk AED 15 under milk + AED 12)', () => {
    let sess = createInitialShoppingSession('LIVE_MODE', 'AED', 25, [])
    const base = makeProd('b', 'Base Biscuit', 20)
    const milk = makeProd('m', 'Milk Biscuit', 15, {
      ingredients: 'wheat, whole milk powder',
      allergenStatement: 'Contains: Wheat, Milk.',
    })
    const safe = makeProd('s', 'Safe Oat Biscuit', 10)
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'a1', approvalId: 'A1', original: base, replacement: milk,
      replacementPrice: 15, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    sess = applyApprovedSwapToBasket(sess, {
      opId: 'a2', approvalId: 'A2', original: milk, replacement: safe,
      replacementPrice: 10, replacementCurrency: 'AED', priceStatus: 'USER_CONFIRMED', priceSource: 'User',
    }).session
    sess = updateSessionConstraints(sess, ['milk'])
    sess = updateSessionBudget(sess, { maxBudget: 12 })
    const res = undoLastReplacementWithValidation(sess, {
      expectedSessionId: sess.sessionId,
      expectedReplacementOpId: sess.replacementHistory[0].opId,
      expectedSessionRevision: sess.revision,
    })
    assert.equal(res.applied, false)
    assert.ok(res.rejectionCodes.includes('ALLERGEN_CONFLICT'))
    assert.ok(res.rejectionCodes.includes('OVER_BASKET_BUDGET'))
    assert.equal(computeBasketTotals(res.session).remainingBudget, 2)
  })

  ok('07. Legacy v2.3.4 session migrates cleanly into v2.3.7', () => {
    const mig = migrateLegacySession({
      version: '2.3.4',
      sessionId: 'mig_234',
      revision: 4,
      mode: 'LIVE_MODE',
      currency: 'AED',
      maxBudget: 12,
      constraints: ['milk'],
      basket: [],
      replacementHistory: [],
    })
    assert.ok(mig)
    assert.equal(mig!.version, '2.3.11')
  })

  console.log(`\n✅ ScanSafe 2.3.11 Rapid Undo Hotfix Suite Passed: ${passed}/${passed} assertions (0 failed).`)
}

main().catch((err) => {
  console.error('❌ v2.3.7 suite failed:', err)
  process.exit(1)
})
