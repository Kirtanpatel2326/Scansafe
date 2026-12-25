/**
 * ScanSafe Guardian AI 2.3.5 — Real Chrome CDP Browser Regression Suite
 *
 * Drives real Google Chrome over native WebSocket CDP (zero mock DOM, zero external installs!)
 * to execute ALL 8 mandatory rapid-click Undo browser test cases against a real rendered
 * /championship page (either local Next.js server or production https://scansafe.co.in).
 *
 * Usage:
 *   BASE_URL=http://127.0.0.1:3099 node scripts/test-v235-undo-browser-cdp.mjs
 *   BASE_URL=https://scansafe.co.in node scripts/test-v235-undo-browser-cdp.mjs
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3099').replace(/\/$/, '')
const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUG_PORT = Number(process.env.CDP_PORT || 9334)

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

function makeTwoSwapSession({ maxBudget = 30, constraints = [], secondProdMilk = false } = {}) {
  const now = new Date().toISOString()
  return {
    version: '2.3.11',
    sessionId: `cdp_test_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    revision: 4,
    mode: 'LIVE_MODE',
    activeProfileName: 'Primary Shopper',
    region: 'UAE (Dubai)',
    missionGoal: '',
    currency: 'AED',
    maxBudget,
    itemBudgetCap: null,
    constraints,
    activeScannedProduct: {
      id: 'orig_21',
      name: 'Original Biscuit',
      ingredients: 'wheat flour, cocoa, sugar',
      allergenStatement: 'Contains: Wheat.',
      labelComplete: true,
      evidenceSource: 'CDP Test',
      sourceType: 'USER_UPLOADED_LABEL',
      verificationStatus: 'MANUALLY_PROVIDED',
      evidenceLimitations: [],
      price: 21,
      currency: 'AED',
    },
    basket: [
      {
        id: 'bk_safe_10',
        productId: 'safe_10',
        name: 'Safe Oat Biscuit',
        ingredients: 'oat flour, cocoa, cane sugar',
        allergenStatement: 'Contains: Oats.',
        labelComplete: true,
        quantity: 1,
        unitPrice: 10,
        currency: 'AED',
        priceStatus: 'USER_CONFIRMED',
        priceSource: 'CDP Test',
        priceObservedAt: now,
        evidenceSource: 'CDP Test',
        mode: 'LIVE_MODE',
        rootOriginalProductId: 'orig_21',
        rootOriginalName: 'Original Biscuit',
        rootOriginalUnitPrice: 21,
        rootOriginalCurrency: 'AED',
        originalBaselineQty: 1,
        replacedFromName: secondProdMilk ? 'Milk Chocolate Biscuit' : 'Swap 1 Biscuit',
        replacedFromPrice: 15,
        addedAt: now,
      },
    ],
    replacementHistory: [
      {
        opId: 'swap_2',
        timestamp: now,
        sessionRevision: 3,
        originalProductId: secondProdMilk ? 'milk_15' : 'swap_1_item',
        originalName: secondProdMilk ? 'Milk Chocolate Biscuit' : 'Swap 1 Biscuit',
        originalPrice: 15,
        replacementProductId: 'safe_10',
        replacementName: 'Safe Oat Biscuit',
        replacementPrice: 10,
        currency: 'AED',
        savingsAmount: 11,
        approvalId: 'APV-2',
        previousEntrySnapshot: {
          id: secondProdMilk ? 'bk_milk_15' : 'bk_swap_1',
          productId: secondProdMilk ? 'milk_15' : 'swap_1_item',
          name: secondProdMilk ? 'Milk Chocolate Biscuit' : 'Swap 1 Biscuit',
          ingredients: secondProdMilk ? 'wheat flour, sugar, whole milk powder' : 'oat flour, cocoa, sugar',
          allergenStatement: secondProdMilk ? 'Contains: Wheat, Milk.' : 'Contains: Oats.',
          labelComplete: true,
          quantity: 1,
          unitPrice: 15,
          currency: 'AED',
          priceStatus: 'USER_CONFIRMED',
          priceSource: 'CDP Test',
          priceObservedAt: now,
          evidenceSource: 'CDP Test',
          mode: 'LIVE_MODE',
          rootOriginalProductId: 'orig_21',
          rootOriginalName: 'Original Biscuit',
          rootOriginalUnitPrice: 21,
          rootOriginalCurrency: 'AED',
          originalBaselineQty: 1,
          addedAt: now,
        },
      },
      {
        opId: 'swap_1',
        timestamp: now,
        sessionRevision: 2,
        originalProductId: 'orig_21',
        originalName: 'Original Biscuit',
        originalPrice: 21,
        replacementProductId: secondProdMilk ? 'milk_15' : 'swap_1_item',
        replacementName: secondProdMilk ? 'Milk Chocolate Biscuit' : 'Swap 1 Biscuit',
        replacementPrice: 15,
        currency: 'AED',
        savingsAmount: 6,
        approvalId: 'APV-1',
        previousEntrySnapshot: null,
      },
    ],
    processedOpIds: ['swap_1', 'swap_2'],
    agentEvents: [],
    updatedAt: now,
  }
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.id = 1
    this.pending = new Map()
    this.consoleErrors = []
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(evt.data)
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(msg.error.message))
        else resolve(msg.result)
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(msg.params?.exceptionDetails?.text || 'Runtime exception')
      }
    })
  }
  send(method, params = {}) {
    const id = this.id++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
    if (res.exceptionDetails) throw new Error(`Eval error: ${res.exceptionDetails.text}`)
    return res.result?.value
  }
  async close() {
    this.ws.close()
  }
}

async function waitForSelector(cdp, selector, timeoutMs = 15000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.eval(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)
    if (ok) return true
    await sleep(100)
  }
  throw new Error(`Timeout waiting for selector: ${selector}`)
}

async function getCenter(cdp, selector) {
  return cdp.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, disabled: Boolean(el.disabled) };
  })()`)
}

async function realClick(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
}

async function realTap(cdp, x, y) {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function openScenarioG(cdp) {
  const start = Date.now()
  while (Date.now() - start < 15000) {
    const present = await cdp.eval(`Boolean(document.querySelector('[data-testid="basket-revision"]'))`)
    if (present) return true
    await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const g = btns.find(b => b.innerText.includes('G —') || b.innerText.includes('Family Mission'));
      if (g) g.click();
    })()`)
    await sleep(300)
  }
  throw new Error('Timeout waiting for Scenario G ([data-testid="basket-revision"])')
}

async function openScenarioF(cdp) {
  await cdp.eval(`(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const f = btns.find(b => b.innerText.includes('F —') || b.innerText.includes('Smart Swap'));
    if (f) f.click();
  })()`)
  await waitForSelector(cdp, '[data-testid="undo-swap-panel-btn"]')
}

async function seedAndLoad(cdp, sessionObj, mobile = false) {
  if (mobile) {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true })
  } else {
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  }
  await cdp.send('Page.navigate', { url: `${BASE_URL}/championship` })
  await sleep(1200)
  await cdp.eval(`(() => {
    localStorage.clear();
    localStorage.setItem('scansafe_shopping_session_v2311_anon', ${JSON.stringify(JSON.stringify(sessionObj))});
  })()`)
  await cdp.send('Page.reload', { ignoreCache: true })
  await waitForSelector(cdp, 'header')
  await sleep(800)
  await openScenarioG(cdp)
}

async function getStoredSession(cdp) {
  return cdp.eval(`JSON.parse(localStorage.getItem('scansafe_shopping_session_v2311_anon') || 'null')`)
}

async function main() {
  if (!fs.existsSync(CHROME_PATH)) {
    throw new Error(`Google Chrome binary not found at ${CHROME_PATH}`)
  }
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scansafe-cdp-235-'))
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-proxy-server',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: 'pipe' })
  let chromeErr = ''
  chrome.stderr?.on('data', (d) => { chromeErr += d.toString().slice(0, 500) })

  let cdp
  try {
    // Wait for DevTools HTTP endpoint
    let targetWs = null
    let lastErr = ''
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
        const list = await res.json()
        const page = list.find((t) => t.type === 'page')
        if (page?.webSocketDebuggerUrl) {
          targetWs = page.webSocketDebuggerUrl
          break
        }
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e)
      }
      await sleep(250)
    }
    assert.ok(targetWs, `Failed to connect to headless Chrome DevTools endpoint (lastErr=${lastErr}, stderr=${chromeErr.slice(0, 300)})`)

    cdp = new CDPClient(targetWs)
    await cdp.open()
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')

    console.log(`\nRunning Real Chrome CDP Browser Regression Suite against ${BASE_URL}/championship...\n`)

    // TEST 01 — Double-click Undo with 50ms interval
    await seedAndLoad(cdp, makeTwoSwapSession(), false)
    await waitForSelector(cdp, '[data-testid="undo-last-swap-btn"]')
    let pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    assert.ok(pos && !pos.disabled)
    await realClick(cdp, pos.x, pos.y)
    await sleep(50)
    await realClick(cdp, pos.x, pos.y)
    await sleep(250)
    let s = await getStoredSession(cdp)
    assert.equal(s.revision, 5, `TEST 01 expected rev 5, got ${s.revision}`)
    assert.equal(s.replacementHistory.length, 1, `TEST 01 expected history 1, got ${s.replacementHistory.length}`)
    assert.equal(s.basket[0].productId, 'swap_1_item')
    console.log('  ✅ TEST 01. Double-click Undo (50ms) -> 1 undo executed, rev +1, 1 history record left')

    // TEST 02 — Triple-click Undo rapidly
    await seedAndLoad(cdp, makeTwoSwapSession(), false)
    pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await realClick(cdp, pos.x, pos.y)
    await sleep(40)
    await realClick(cdp, pos.x, pos.y)
    await sleep(40)
    await realClick(cdp, pos.x, pos.y)
    await sleep(250)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 5)
    assert.equal(s.replacementHistory.length, 1)
    console.log('  ✅ TEST 02. Triple-click Undo rapidly -> 1 undo executed')

    // TEST 03 — Rapidly tap Undo on mobile 390x844
    await seedAndLoad(cdp, makeTwoSwapSession(), true)
    pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await realTap(cdp, pos.x, pos.y)
    await sleep(50)
    await realTap(cdp, pos.x, pos.y)
    await sleep(250)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 5)
    assert.equal(s.replacementHistory.length, 1)
    const overflowX = await cdp.eval(`document.documentElement.scrollWidth - window.innerWidth`)
    assert.ok(overflowX <= 1, `Mobile overflow detected: ${overflowX}px`)
    console.log(`  ✅ TEST 03. Mobile 390×844 rapid double-tap Undo -> 1 undo executed, overflowX=${overflowX}px`)

    // TEST 04 — Trigger Undo from two different connected controls rapidly (G -> F)
    await seedAndLoad(cdp, makeTwoSwapSession(), false)
    pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await realClick(cdp, pos.x, pos.y)
    // Immediately switch to Scenario F and click Undo Swap button inside the 650ms window!
    await openScenarioF(cdp)
    const panelBtnDisabled = await cdp.eval(`Boolean(document.querySelector('[data-testid="undo-swap-panel-btn"]').disabled)`)
    const pPos = await getCenter(cdp, '[data-testid="undo-swap-panel-btn"]')
    await realClick(cdp, pPos.x, pPos.y)
    await sleep(200)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 5, `TEST 04 cross-control executed twice! rev=${s.revision}`)
    assert.equal(s.replacementHistory.length, 1)
    console.log(`  ✅ TEST 04. Cross-control rapid Undo (Scenario G → F) -> 1 undo executed (panelDisabled=${panelBtnDisabled})`)

    // TEST 05 — Wait until protection window expires -> deliberate second Undo WORKS!
    await sleep(800)
    const afterWaitBtnEnabled = await cdp.eval(`!document.querySelector('[data-testid="undo-swap-panel-btn"]').disabled`)
    assert.equal(afterWaitBtnEnabled, true, 'Undo button should re-enable after protection window')
    const pPos2 = await getCenter(cdp, '[data-testid="undo-swap-panel-btn"]')
    await realClick(cdp, pPos2.x, pPos2.y)
    await sleep(250)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 6, `TEST 05 deliberate 2nd Undo should bump rev to 6, got ${s.revision}`)
    assert.equal(s.replacementHistory.length, 0)
    assert.equal(s.basket.length, 0)
    console.log('  ✅ TEST 05. Deliberate 2nd Undo after 650ms window expires -> SUCCEEDED (rev 5 → 6, history 0)')

    // TEST 06 — Milk + AED 15 blocked under milk restriction & AED 12 budget
    await seedAndLoad(cdp, makeTwoSwapSession({ maxBudget: 12, constraints: ['milk'], secondProdMilk: true }), false)
    pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await realClick(cdp, pos.x, pos.y)
    await sleep(200)
    s = await getStoredSession(cdp)
    const alertText = await cdp.eval(`document.querySelector('[data-testid="basket-mutation-error"]')?.innerText || ''`)
    assert.equal(s.basket[0].productId, 'safe_10')
    assert.equal(s.basket[0].unitPrice, 10)
    assert.equal(s.replacementHistory.length, 2)
    assert.ok(alertText.toLowerCase().includes('milk'), `Missing milk in alert: ${alertText}`)
    assert.ok(alertText.includes('AED 3'), `Missing AED 3 in alert: ${alertText}`)
    console.log(`  ✅ TEST 06. Blocked Undo (milk + AED 15 under AED 12): "${alertText}"`)

    // TEST 07 — Refresh browser after valid Undo -> persisted contents, totals, history
    await seedAndLoad(cdp, makeTwoSwapSession(), false)
    pos = await getCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await realClick(cdp, pos.x, pos.y)
    await sleep(250)
    await cdp.send('Page.reload', { ignoreCache: true })
    await waitForSelector(cdp, 'header')
    await sleep(700)
    await openScenarioG(cdp)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 5)
    assert.equal(s.replacementHistory.length, 1)
    assert.equal(s.basket[0].productId, 'swap_1_item')
    assert.equal(s.basket[0].unitPrice, 15)
    console.log('  ✅ TEST 07. Refresh after Undo preserves exact basket, rev #5, and history (1)')

    // TEST 08 — Repeated keyboard activation (Enter hold / repeat + Space repeat)
    await seedAndLoad(cdp, makeTwoSwapSession(), false)
    await cdp.eval(`document.querySelector('[data-testid="undo-last-swap-btn"]').focus()`)
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'char', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await sleep(40)
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', autoRepeat: true, windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'char', key: 'Enter', code: 'Enter', text: '\r', unmodifiedText: '\r', autoRepeat: true, windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await sleep(40)
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: ' ', code: 'Space', text: ' ', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 })
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, nativeVirtualKeyCode: 32 })
    await sleep(250)
    s = await getStoredSession(cdp)
    assert.equal(s.revision, 5)
    assert.equal(s.replacementHistory.length, 1)
    console.log('  ✅ TEST 08. Repeated keyboard Enter/Space activation -> 1 undo executed')

    assert.equal(cdp.consoleErrors.length, 0, `Runtime JS exceptions: ${cdp.consoleErrors.join('; ')}`)
    console.log(`\n✅ ALL 8/8 Real Chrome CDP Browser Tests Passed on ${BASE_URL} (0 console/JS exceptions).`)
  } finally {
    if (cdp) await cdp.close().catch(() => {})
    chrome.kill('SIGTERM')
    await new Promise((r) => {
      const t = setTimeout(r, 1000)
      chrome.once('exit', () => { clearTimeout(t); r() })
    })
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true })
    } catch {
      // Ignore transient Chromium temp lockfile cleanup on macOS
    }
  }
}

main().catch((err) => {
  console.error('❌ CDP Browser Regression Suite Failed:', err)
  process.exit(1)
})
