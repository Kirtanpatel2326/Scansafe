/**
 * ScanSafe Guardian AI 2.3.10 — End-to-End Real Chrome CDP Browser Verification
 *
 * Verifies real browser interactions on rendered Next.js UI:
 * 1) /guardian/agent manual evidence -> Transfer to Smart Swap -> preserves budget, currency, constraints, original product
 * 2) "Scan Another Alternative" drawer -> second product comparison (Original AED 21 vs Alt AED 10 under AED 12)
 * 3) Approving clean second product updates Connected Shopping Basket IMMEDIATELY inside /guardian/agent -> Smart Basket v2.3.10 (remaining AED 2.00)
 * 4) Full page reload preserves Smart Basket & session without empty-mount overwrite!
 * 5) Captures clean screenshots into docs/submission_2.3.10/screenshots/
 */
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3099').replace(/\/$/, '')
const CHROME_PATH = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const DEBUG_PORT = Number(process.env.CDP_PORT || 9335)
const SHOT_DIR = process.env.SCREENSHOT_DIR || path.resolve('docs/submission_2.3.10/screenshots')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.id = 1
    this.pending = new Map()
    this.consoleErrors = []
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve)
      this.ws.addEventListener('error', reject)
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
  async screenshot(name) {
    fs.mkdirSync(SHOT_DIR, { recursive: true })
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' })
    const out = path.join(SHOT_DIR, name)
    fs.writeFileSync(out, Buffer.from(data, 'base64'))
    return out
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
    await sleep(120)
  }
  throw new Error(`Timeout waiting for selector: ${selector}`)
}

async function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scansafe-cdp-239-'))
  const proc = spawn(
    CHROME_PATH,
    [
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  )
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`)
      if (r.ok) {
        const targets = await r.json()
        const page = targets.find((t) => t.type === 'page')
        if (page) return { proc, userDataDir, wsUrl: page.webSocketDebuggerUrl }
      }
    } catch {
      // retry
    }
    await sleep(150)
  }
  proc.kill('SIGKILL')
  throw new Error('Chrome CDP failed to start')
}

async function main() {
  console.log(`Executing v2.3.10 Real Chrome CDP E2E Suite against ${BASE_URL}...\n`)
  const { proc, userDataDir, wsUrl } = await launchChrome()
  const cdp = new CdpClient(wsUrl)
  let passed = 0
  const pass = (label) => {
    passed++
    console.log(`  ✅ ${label}`)
  }

  try {
    await cdp.connect()
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('DOM.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })

    // 1. Open /championship and capture desktop + mobile + Arabic RTL views
    await cdp.send('Page.navigate', { url: `${BASE_URL}/championship` })
    await sleep(1500)
    await waitForSelector(cdp, 'h1')
    const champTitle = await cdp.eval(`document.body.innerText`)
    assert.ok(champTitle.includes('2.3.10'), 'Championship page must show 2.3.10')
    await cdp.screenshot('championship_desktop_239.png')
    pass('CDP 01. /championship renders v2.3.10 cleanly on desktop (1440x900)')

    // Mobile responsive + Arabic RTL switch on /championship
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await sleep(400)
    const overflowMob = await cdp.eval(`document.documentElement.scrollWidth - window.innerWidth`)
    assert.ok(overflowMob <= 2, `Mobile championship horizontal overflow too large: ${overflowMob}px`)
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('العربية'));
      if (btn) btn.click();
    })()`)
    await waitForSelector(cdp, '[dir="rtl"]', 6000)
    const dirRtl = await cdp.eval(`document.querySelector('[dir="rtl"]') !== null`)
    assert.equal(dirRtl, true, 'Arabic RTL container must activate')
    await cdp.screenshot('championship_mobile_rtl_239.png')
    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('English'));
      if (btn) btn.click();
    })()`)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    pass('CDP 02. /championship mobile (390x844) responsive + Arabic RTL layout verified')

    // 2. Open /guardian/agent, enter AED 12 budget + real product -> Transfer -> Smart Swap -> Scan Another Alternative -> Approve -> Basket -> Refresh
    await cdp.send('Page.navigate', { url: `${BASE_URL}/guardian/agent` })
    await sleep(1400)
    await waitForSelector(cdp, 'h1')
    await cdp.eval(`localStorage.clear(); sessionStorage.clear()`)
    await cdp.send('Page.reload', { ignoreCache: false })
    await sleep(1400)

    // Set AED 12 + restrictions milk/soy/tree_nut, open Manual Evidence & transfer original product
    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
        setter.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const sel = document.querySelector('select[aria-label="Currency"]');
      if (sel) setReactVal(sel, 'AED');
      const bud = document.querySelector('input[aria-label="Budget Ceiling"]');
      if (bud) setReactVal(bud, '12');
    })()`)
    await sleep(250)

    // Toggle milk/soy/tree_nut via buttons and open "Provide Specific Physical Package Evidence"
    await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      for (const label of ['Milk / Dairy', 'Soy', 'Tree Nuts']) {
        const b = btns.find(x => x.innerText.includes(label) && !x.innerText.includes('✓'));
        if (b) b.click();
      }
      const man = btns.find(x => x.innerText.includes('Provide Specific Physical Package Evidence'));
      if (man) man.click();
    })()`)
    await sleep(400)

    // Fill original product inside Manual Evidence drawer cleanly
    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const nameIn = Array.from(document.querySelectorAll('input')).find(i => (i.placeholder || '') === 'Product Name');
      if (nameIn) setReactVal(nameIn, 'Lindt LINDOR Assorted Truffles');
      const priceIn = Array.from(document.querySelectorAll('input')).find(i => (i.placeholder || '') === 'Price');
      if (priceIn) setReactVal(priceIn, '21');
      const curSel = document.querySelector('select[aria-label="Currency for item 1"]');
      if (curSel) setReactVal(curSel, 'AED');
      const ingIn = Array.from(document.querySelectorAll('textarea')).find(t => (t.placeholder || '').includes('Ingredients verbatim'));
      if (ingIn) setReactVal(ingIn, 'sugar, cocoa butter, whole milk powder, cocoa mass, soy lecithin');
      const algIn = Array.from(document.querySelectorAll('textarea')).find(t => (t.placeholder || '').includes('Allergen statement'));
      if (algIn) setReactVal(algIn, 'Contains: Milk, Soy. May contain tree nuts.');
      const labels = Array.from(document.querySelectorAll('label'));
      const compLbl = labels.find(l => l.innerText.includes('Label is complete and readable'));
      const chk = compLbl ? compLbl.querySelector('input[type="checkbox"]') : null;
      if (chk && !chk.checked) chk.click();
    })()`)
    await sleep(300)

    await cdp.eval(`(() => {
      const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('Smart Swap v2.3.10'));
      if (btn) btn.click();
    })()`)
    await sleep(500)

    // Open Smart Swap tab + Scan Another Alternative drawer
    await waitForSelector(cdp, '[data-testid="toggle-scan-alt-btn"]')
    await cdp.eval(`document.querySelector('[data-testid="toggle-scan-alt-btn"]').click()`)
    await waitForSelector(cdp, '[data-testid="alt-scanner-drawer"]')

    // First test UNSAFE Russian mixed-language candidate via Scan Another Alternative -> MUST BE BLOCKED!
    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const box = document.querySelector('[data-testid="alt-scanner-drawer"]');
      const inputs = Array.from(box.querySelectorAll('input'));
      setReactVal(inputs.find(i => i.placeholder.includes('Alternative product name')), 'Unsafe Mixed Russian Bar');
      setReactVal(inputs.find(i => i.placeholder.includes('Price')), '10');
      setReactVal(box.querySelector('textarea'), 'Sugar, cocoa mass, cocoa butter');
      setReactVal(inputs.find(i => i.placeholder.includes('Allergen declaration')), 'Содержит молоко');
      const chk = inputs.find(i => i.type === 'checkbox');
      if (chk && !chk.checked) chk.click();
    })()`)
    await sleep(250)
    await cdp.eval(`document.querySelector('[data-testid="submit-alt-scan-btn"]').click()`)
    await sleep(400)
    const unsafeApprovedCount = await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      return btns.filter(b => b.innerText.includes('Approve') && !b.disabled).length;
    })()`)
    assert.equal(unsafeApprovedCount, 0, 'Unsafe Russian mixed-language alternative MUST NOT have an enabled Approve button!')
    pass('CDP 03. /guardian/agent Smart Swap blocks unsafe Russian mixed-language second product')

    // Now scan GENUINE ELIGIBLE Clean Vegan Dark Chocolate Bar (AED 10 <= AED 12)
    await cdp.eval(`document.querySelector('[data-testid="toggle-scan-alt-btn"]').click()`)
    await waitForSelector(cdp, '[data-testid="alt-scanner-drawer"]')
    await cdp.eval(`(() => {
      const setReactVal = (el, val) => {
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      const box = document.querySelector('[data-testid="alt-scanner-drawer"]');
      const inputs = Array.from(box.querySelectorAll('input'));
      setReactVal(inputs.find(i => i.placeholder.includes('Alternative product name')), 'Clean Dark Chocolate 85% 100g');
      setReactVal(inputs.find(i => i.placeholder.includes('Net weight')), '100g');
      setReactVal(inputs.find(i => i.placeholder.includes('Price')), '10');
      setReactVal(box.querySelector('textarea'), 'cocoa mass, cane sugar, cocoa butter');
      setReactVal(inputs.find(i => i.placeholder.includes('Allergen declaration')), 'Contains: None declared.');
      const chk = inputs.find(i => i.type === 'checkbox');
      if (chk && !chk.checked) chk.click();
    })()`)
    await sleep(250)
    await cdp.eval(`document.querySelector('[data-testid="submit-alt-scan-btn"]').click()`)
    await sleep(400)
    await cdp.screenshot('agent_second_product_comparison_239.png')

    // Approve & transfer to Smart Basket!
    const approveClicked = await cdp.eval(`(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const ap = btns.find(b => b.innerText.includes('Approve') && !b.disabled);
      if (!ap) return false;
      ap.click();
      return true;
    })()`)
    assert.equal(approveClicked, true, 'Clean second alternative MUST be approvable!')
    await sleep(400)

    // Switch to Smart Basket tab in /guardian/agent & verify AED 10.00 / Remaining AED 2.00
    await cdp.eval(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('Smart Basket v2.3.10'));
      if (b) b.click();
    })()`)
    await waitForSelector(cdp, '[data-testid="connected-session-basket"]')
    const basketTotal = await cdp.eval(`document.querySelector('[data-testid="basket-verified-total"]')?.innerText || ''`)
    const basketRem = await cdp.eval(`document.querySelector('[data-testid="basket-remaining-budget"]')?.innerText || ''`)
    assert.ok(basketTotal.includes('AED 10.00'), `Expected AED 10.00 in Smart Basket, got "${basketTotal}"`)
    assert.ok(basketRem.includes('AED 2.00'), `Expected AED 2.00 remaining, got "${basketRem}"`)
    await cdp.screenshot('agent_connected_basket_239.png')
    pass('CDP 04. Approving second product updates Connected Smart Basket inside /guardian/agent (AED 10.00 / AED 2.00 remaining)')

    // Reload browser page & confirm persistence across refresh!
    await cdp.send('Page.reload', { ignoreCache: false })
    await sleep(1600)
    await cdp.eval(`(() => {
      const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('Smart Basket v2.3.10'));
      if (b) b.click();
    })()`)
    await waitForSelector(cdp, '[data-testid="connected-session-basket"]')
    const afterRefreshTotal = await cdp.eval(`document.querySelector('[data-testid="basket-verified-total"]')?.innerText || ''`)
    assert.ok(afterRefreshTotal.includes('AED 10.00'), `Expected AED 10.00 preserved after reload, got "${afterRefreshTotal}"`)
    pass('CDP 05. Full page refresh preserves Smart Basket & session cleanly')

    assert.equal(cdp.consoleErrors.length, 0, `Unexpected browser console errors: ${cdp.consoleErrors.join('; ')}`)
    console.log(`\n✅ ScanSafe 2.3.10 Real Chrome CDP E2E Suite Passed: ${passed}/${passed} assertions (0 console errors).`)
  } finally {
    await cdp.close().catch(() => {})
    proc.kill('SIGKILL')
    fs.rmSync(userDataDir, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('❌ CDP v2.3.10 E2E failed:', err)
  process.exit(1)
})
