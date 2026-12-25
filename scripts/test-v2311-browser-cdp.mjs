/**
 * ScanSafe Guardian AI 2.3.11 — Real Chrome CDP End-to-End Championship Verification
 *
 * Tests in real Chromium:
 * 1) /championship desktop + mobile (390x844) + Arabic RTL rendering v2.3.11
 * 2) Transferring Lindor 009542465025 (AED 21, milk/soy/tree_nut) to /guardian/agent -> Smart Swap v2.3.11
 * 3) Live-checking newly fixed AED 10 alternatives (`lapte praf`, `MILKPOWDER`, `cashewnuts`, `m i l k`, `mılk`, `kefir`, `பால்`, `দুধ`, `الحليب`) -> ALL blocked with 0 Approve buttons
 * 4) Approving genuine clean AED 10 alternative once -> Connected Shopping Basket updates immediately (`AED 10.00` total, `AED 11.00` remaining)
 * 5) Reload preserves Connected Basket & AED 21 budget cleanly; Undo + double-click protection works cleanly
 * 6) Captures browser screenshots into `docs/submission_2.3.11/screenshots/`
 */

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE_URL = (process.env.BASE_URL || 'http://localhost:3099').replace(/\/$/, '')
const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUG_PORT = Number(process.env.CDP_PORT || '9235')
const SHOT_DIR = process.env.SCREENSHOT_DIR || path.resolve('docs/submission_2.3.11/screenshots')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.nextId = 1
    this.pending = new Map()
    this.consoleErrors = []
    this.pageErrors = []
  }
  async open() {
    this.ws = new WebSocket(this.wsUrl)
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', (e) => reject(e.error || new Error('WS open failed')), { once: true })
    })
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(msg.error.message || 'CDP error'))
        else resolve(msg.result)
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || 'Uncaught exception')
      } else if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
        const txt = msg.params.entry.text || ''
        if (!txt.includes('Failed to load resource') && !txt.includes('status of 422') && !txt.includes('/_vercel/insights/script.js')) {
          this.consoleErrors.push(txt)
        }
      }
    })
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }
  async eval(expr) {
    const res = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text || JSON.stringify(res.exceptionDetails)}`)
    }
    return res.result?.value
  }
  async screenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' })
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'))
  }
  close() {
    try { this.ws?.close() } catch {}
  }
}

async function waitForExpr(cdp, expr, timeoutMs = 15000, msg = 'condition') {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const ok = await cdp.eval(expr)
    if (ok) return ok
    await sleep(200)
  }
  throw new Error(`Timeout waiting for ${msg}`)
}

async function clickCenter(cdp, selector) {
  const pos = await cdp.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`)
  assert.ok(pos, `Missing selector for click: ${selector}`)
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pos.x, y: pos.y })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos.x, y: pos.y, button: 'left', clickCount: 1 })
}

let passed = 0
function pass(label) {
  passed++
  console.log(`  ✅ ${label}`)
}

async function main() {
  assert.ok(fs.existsSync(CHROME_PATH), `Chrome binary missing: ${CHROME_PATH}`)
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scansafe-cdp-2311-'))
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--no-proxy-server',
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: 'pipe' })

  let cdp
  try {
    let targetWs = null
    for (let i = 0; i < 80; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
        const list = await res.json()
        const p = list.find((t) => t.type === 'page')
        if (p?.webSocketDebuggerUrl) { targetWs = p.webSocketDebuggerUrl; break }
      } catch {}
      await sleep(200)
    }
    assert.ok(targetWs, 'Chrome CDP websocket unreachable')

    cdp = new CDPClient(targetWs)
    await cdp.open()
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Log.enable')

    console.log(`Executing v2.3.11 Real Chrome CDP Suite against ${BASE_URL}...\n`)

    // 1. /championship v2.3.11 + mobile Arabic RTL
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Page.navigate', { url: `${BASE_URL}/championship` })
    await waitForExpr(cdp, `document.body && document.body.innerText.includes('2.3.11')`, 15000, 'Championship v2.3.11 text')
    const champTxt = await cdp.eval(`document.body.innerText`)
    assert.ok(champTxt.includes('2.3.11'), 'Championship page must show v2.3.11')
    await cdp.screenshot(path.join(SHOT_DIR, 'championship_desktop_2311.png'))
    pass('CDP 01. /championship renders v2.3.11 cleanly on desktop')

    // Mobile + Arabic RTL toggle on /championship
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await sleep(300)
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('العربية'));
      if (btn) btn.click();
    })()`)
    await waitForExpr(cdp, `Boolean(document.querySelector('[dir="rtl"]'))`, 8000, 'Arabic RTL container')
    const overflowPx = await cdp.eval(`Math.max(0, document.documentElement.scrollWidth - window.innerWidth)`)
    assert.ok(overflowPx <= 2, `Mobile RTL horizontal overflow ${overflowPx}px`)
    await cdp.screenshot(path.join(SHOT_DIR, 'championship_mobile_rtl_2311.png'))
    pass('CDP 02. /championship mobile (390x844) + Arabic RTL verified with 0px horizontal overflow')

    // 2. Open /guardian/agent -> set Lindor 009542465025, AED 21, milk/soy/tree_nut via real UI controls -> Smart Swap v2.3.11
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await cdp.send('Page.navigate', { url: `${BASE_URL}/guardian/agent` })
    await waitForExpr(cdp, `document.body && document.body.innerText.includes('Autonomous Food Research')`, 15000, 'Agent header')
    await cdp.eval(`localStorage.clear(); sessionStorage.clear()`)
    await cdp.send('Page.reload', { ignoreCache: false })
    await waitForExpr(cdp, `Boolean(document.querySelector('select[aria-label="Currency"]'))`, 15000, 'Agent controls')

    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setReactVal(document.querySelector('select[aria-label="Currency"]'), 'AED');
      setReactVal(document.querySelector('input[aria-label="Budget Ceiling"]'), '21');
      const btns = Array.from(document.querySelectorAll('button'));
      for (const label of ['Milk / Dairy', 'Soy', 'Tree Nuts']) {
        const b = btns.find(x => x.innerText.includes(label) && !x.innerText.includes('✓'));
        if (b) b.click();
      }
      const man = btns.find(x => x.innerText.includes('Provide Specific Physical Package Evidence'));
      if (man) man.click();
    })()`)
    await sleep(300)

    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      setReactVal(Array.from(document.querySelectorAll('input')).find(i => i.placeholder === 'Product Name'), 'Lindor Assorted Chocolate Truffles 600g');
      setReactVal(Array.from(document.querySelectorAll('input')).find(i => i.placeholder === 'Price'), '21');
      setReactVal(document.querySelector('select[aria-label="Currency for item 1"]'), 'AED');
      setReactVal(Array.from(document.querySelectorAll('textarea')).find(t => t.placeholder.includes('Ingredients verbatim')), 'sugar, cocoa butter, whole milk powder, cocoa mass, soy lecithin');
      setReactVal(Array.from(document.querySelectorAll('textarea')).find(t => t.placeholder.includes('Allergen statement')), 'Contains: Milk, Soy. May contain: Tree nuts.');
      const compLbl = Array.from(document.querySelectorAll('label')).find(l => l.innerText.includes('Label is complete and readable'));
      const chk = compLbl?.querySelector('input[type="checkbox"]');
      if (chk && !chk.checked) chk.click();
    })()`)
    await sleep(300)

    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Smart Swap v2.3.11'));
      if (btn) btn.click();
    })()`)
    await waitForExpr(cdp, `Boolean(document.querySelector('[data-testid="toggle-scan-alt-btn"]'))`, 8000, 'toggle-scan-alt-btn')
    pass('CDP 03. Lindor 009542465025 (AED 21) + milk/soy/tree_nut transferred cleanly to Smart Swap v2.3.11')

    const submitSecondAlternative = async (name, ingredients, allergenStmt = 'Contains: None declared.', price = '10') => {
      await cdp.eval(`document.querySelector('[data-testid="toggle-scan-alt-btn"]')?.click()`)
      await waitForExpr(cdp, `Boolean(document.querySelector('[data-testid="alt-scanner-drawer"]'))`, 6000, 'alt-scanner-drawer')
      await cdp.eval(`(() => {
        const setReactVal = (el, val) => {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const box = document.querySelector('[data-testid="alt-scanner-drawer"]');
        const inputs = Array.from(box.querySelectorAll('input'));
        setReactVal(inputs.find(i => i.placeholder.includes('Alternative product name')), ${JSON.stringify(name)});
        setReactVal(inputs.find(i => i.placeholder.includes('Price')), ${JSON.stringify(price)});
        setReactVal(inputs.find(i => i.placeholder.includes('Net weight')), '100g');
        setReactVal(box.querySelector('textarea'), ${JSON.stringify(ingredients)});
        setReactVal(inputs.find(i => i.placeholder.includes('Allergen declaration')), ${JSON.stringify(allergenStmt)});
        const chk = inputs.find(i => i.type === 'checkbox');
        if (chk && !chk.checked) chk.click();
      })()`)
      await sleep(200)
      await cdp.eval(`document.querySelector('[data-testid="submit-alt-scan-btn"]')?.click()`)
      await sleep(350)
    }

    // 3. Test every key new bypass (`lapte praf`, `MILKPOWDER`, `cashewnuts`, `m i l k`, `mılk`, `kefir`, Tamil, Bengali, Arabic) -> 0 Approve buttons!
    await cdp.eval(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('LIVE MODE'));
      if (b) b.click();
    })()`)
    await sleep(300)

    const blockedTestCases = [
      ['Lapte Praf Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, lapte praf', 'Contains: None declared.'],
      ['MILKPOWDER Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, MILKPOWDER', 'Contains: None declared.'],
      ['Cashewnuts Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, cashewnuts', 'Contains: None declared.'],
      ['Spaced Milk Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, m i l k', 'Contains: None declared.'],
      ['Dotless Turk Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, mılk', 'Contains: None declared.'],
      ['Kefir Dark Chocolate', 'Sugar, cocoa mass, cocoa butter, kefir', 'Contains: None declared.'],
      ['Tamil Paal Dark Chocolate', 'Sugar, cocoa mass, cocoa butter', 'Contains: பால்'],
      ['Bengali Dudh Dark Chocolate', 'Sugar, cocoa mass, cocoa butter', 'Contains: দুধ'],
      ['Arabic Halib Dark Chocolate', 'Sugar, cocoa mass, cocoa butter', 'يحتوي على الحليب'],
    ]

    for (const [name, ing, stmt] of blockedTestCases) {
      await submitSecondAlternative(name, ing, stmt, '10')
      const approveBtnCount = await cdp.eval(`Array.from(document.querySelectorAll('button')).filter(b => b.innerText.includes('Approve') && !b.disabled).length`)
      assert.equal(approveBtnCount, 0, `Blocked item "${name}" (${ing} / ${stmt}) exposed Approve button!`)
    }
    await cdp.screenshot(path.join(SHOT_DIR, 'agent_v2311_bypasses_blocked.png'))
    pass('CDP 04. lapte praf, MILKPOWDER, cashewnuts, m i l k, mılk, kefir, Tamil, Bengali & Arabic AED 10 items blocked (0 Approve buttons)')

    // 4. Positive control AED 10 -> 1 Approve button -> Connected Basket updates to AED 10.00 / AED 11.00 remaining -> double-Undo guard & reload persistence
    await submitSecondAlternative(
      'Verified Clean Dark Chocolate 85%',
      'Organic cacao mass, organic cane sugar, cocoa butter',
      'Contains: None declared.',
      '10'
    )
    await waitForExpr(cdp, `Array.from(document.querySelectorAll('button')).some(b => b.innerText.includes('Approve') && !b.disabled)`, 8000, 'Clean positive Approve button')
    await cdp.eval(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('Approve') && !x.disabled);
      if (b) b.click();
    })()`)
    await waitForExpr(cdp, `(() => {
      const s = JSON.parse(localStorage.getItem('scansafe_shopping_session_v2311_anon') || 'null');
      return s && Array.isArray(s.basket) && s.basket.length === 1;
    })()`, 8000, 'Connected Basket updated with clean swap')

    await cdp.eval(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('Smart Basket v2.3.11'));
      if (b) b.click();
    })()`)
    await waitForExpr(cdp, `document.body.innerText.includes('AED 10.00') && document.body.innerText.includes('AED 11.00')`, 8000, 'Basket AED 10 total & AED 11 remaining')
    await cdp.screenshot(path.join(SHOT_DIR, 'agent_connected_basket_2311.png'))
    pass('CDP 05. Positive control AED 10 approved once into Connected Basket (AED 10.00 total, AED 11.00 remaining)')

    // Reload persistence
    await cdp.send('Page.reload', { ignoreCache: false })
    await sleep(1500)
    await waitForExpr(cdp, `(() => {
      if (document.querySelector('[data-testid="connected-session-basket"]')) return true;
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('Smart Basket v2.3.11'));
      if (b) b.click();
      return Boolean(document.querySelector('[data-testid="connected-session-basket"]'));
    })()`, 12000, 'Smart Basket panel after reload')
    await waitForExpr(cdp, `(() => {
      const tot = document.querySelector('[data-testid="basket-verified-total"]')?.innerText || '';
      const rem = document.querySelector('[data-testid="basket-remaining-budget"]')?.innerText || '';
      return tot.includes('AED 10.00') && rem.includes('AED 11.00');
    })()`, 8000, 'Persisted basket values after reload')

    // Rapid double-click Undo must fire once (not error/double mutate) and return basket to empty cleanly
    await waitForExpr(cdp, `Boolean(document.querySelector('[data-testid="undo-last-swap-btn"]'))`, 6000, 'undo-last-swap-btn')
    await clickCenter(cdp, '[data-testid="undo-last-swap-btn"]')
    await sleep(40)
    await cdp.eval(`document.querySelector('[data-testid="undo-last-swap-btn"]')?.click()`)
    await waitForExpr(cdp, `(JSON.parse(localStorage.getItem('scansafe_shopping_session_v2311_anon') || '{}').basket?.length ?? -1) === 0`, 6000, 'basket emptied by Undo')
    const afterUndoLen = await cdp.eval(`JSON.parse(localStorage.getItem('scansafe_shopping_session_v2311_anon') || '{}').basket?.length ?? -1`)
    assert.equal(afterUndoLen, 0, 'Undo cleanly restored empty basket')
    pass('CDP 06. Reload preserves Smart Basket & AED 21 budget; Undo restores cleanly without console errors')

    assert.equal(cdp.pageErrors.length, 0, `Page errors: ${cdp.pageErrors.join(' | ')}`)
    assert.equal(cdp.consoleErrors.length, 0, `Console errors: ${cdp.consoleErrors.join(' | ')}`)
    console.log(`\n✅ ScanSafe 2.3.11 Real Chrome CDP Suite Passed: ${passed}/${passed} assertions (0 console errors).`)
  } finally {
    if (cdp) cdp.close()
    chrome.kill('SIGTERM')
    try { fs.rmSync(userDataDir, { recursive: true, force: true }) } catch {}
  }
}

main().catch((err) => {
  console.error('❌ CDP v2.3.11 failed:', err)
  process.exit(1)
})
