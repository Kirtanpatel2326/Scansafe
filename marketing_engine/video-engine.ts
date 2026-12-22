import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import sharp from 'sharp'
import { BrandConfig, DietaryStatus, ProductCatalogItem, StoryboardDocument, StoryboardScene } from './types'
import { AudioMasterResult } from './audio-engine'

const WIDTH = 1080
const HEIGHT = 1920
const FPS = 60

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function stripEmojis(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}]/gu, '')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function wrapLines(text: string, maxChars: number, maxLines = 4): string[] {
  const words = stripEmojis(text).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxChars) {
      current = (current + ' ' + w).trim()
    } else {
      if (current) lines.push(current)
      current = w
      if (lines.length >= maxLines) break
    }
  }
  if (current && lines.length < maxLines) lines.push(current)
  return lines
}

function buildScoreArcPath(cx: number, cy: number, r: number, percent: number): string {
  const clamped = Math.max(2, Math.min(99.5, percent))
  const startAngle = -Math.PI / 2
  const endAngle = startAngle + (2 * Math.PI * clamped) / 100
  const x1 = cx + r * Math.cos(startAngle)
  const y1 = cy + r * Math.sin(startAngle)
  const x2 = cx + r * Math.cos(endAngle)
  const y2 = cy + r * Math.sin(endAngle)
  const largeArc = clamped > 50 ? 1 : 0
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

function statusColors(status: 'SAFE' | 'CAUTION' | 'AVOID') {
  if (status === 'SAFE') {
    return { stroke: '#10B981', bg: '#06281B', pillBg: '#10B981', pillText: '#030507', text: '#34D399' }
  }
  if (status === 'CAUTION') {
    return { stroke: '#F59E0B', bg: '#2B1D06', pillBg: '#F59E0B', pillText: '#030507', text: '#FBBF24' }
  }
  return { stroke: '#EF4444', bg: '#2E0B0E', pillBg: '#EF4444', pillText: '#FFFFFF', text: '#F87171' }
}

/**
 * Generates an oversized 1280x2240 procedural HUD cyber-grid backdrop so FFmpeg can pan/zoom smoothly at 60FPS.
 */
async function buildProceduralHudBackdrop(
  scene: StoryboardScene,
  product: ProductCatalogItem,
  brand: BrandConfig,
  outPath: string
) {
  const isEndcard = scene.overlayMode === 'brand_endcard'
  const isSwap = scene.overlayMode === 'faceless_smart_swap' || scene.overlayMode === 'smart_swap'
  const accent = isSwap
    ? brand.colors.primary
    : product.healthScore < 50
    ? brand.colors.danger
    : brand.colors.primary

  const w = isEndcard ? WIDTH : 1260
  const h = isEndcard ? HEIGHT : 2240

  const svg = `
  <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <radialGradient id="topGlow" cx="50%" cy="22%" r="62%">
        <stop offset="0%" stop-color="${isEndcard ? '#10B981' : accent}" stop-opacity="${isEndcard ? '0.26' : '0.30'}"/>
        <stop offset="52%" stop-color="#063322" stop-opacity="0.14"/>
        <stop offset="100%" stop-color="#030507" stop-opacity="1"/>
      </radialGradient>
      <radialGradient id="botGlow" cx="50%" cy="85%" r="50%">
        <stop offset="0%" stop-color="#10B981" stop-opacity="0.16"/>
        <stop offset="100%" stop-color="#030507" stop-opacity="0"/>
      </radialGradient>
      <pattern id="hudGrid" width="72" height="72" patternUnits="userSpaceOnUse">
        <path d="M 72 0 L 0 0 0 72" fill="none" stroke="#10B981" stroke-opacity="0.09" stroke-width="1.2"/>
        <circle cx="0" cy="0" r="2" fill="#34D399" fill-opacity="0.18"/>
      </pattern>
    </defs>
    <rect width="${w}" height="${h}" fill="#030507"/>
    <rect width="${w}" height="${h}" fill="url(#topGlow)"/>
    <rect width="${w}" height="${h}" fill="url(#botGlow)"/>
    ${isEndcard ? '' : `<rect width="${w}" height="${h}" fill="url(#hudGrid)"/>`}
  </svg>`

  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

/**
 * Renders the animated foreground layer for each faceless motion-graphics scene.
 */
async function buildFacelessForegroundPng(
  scene: StoryboardScene,
  product: ProductCatalogItem,
  brand: BrandConfig,
  outPath: string
): Promise<boolean> {
  const mode = scene.overlayMode

  if (mode === 'faceless_hook' || mode === 'ugc_hook') {
    const hookLines = wrapLines(product.hookAngle, 27, 4)
    const claim = escapeXml(stripEmojis(product.frontClaims[0] || 'Clean Label Claim'))
    const cat = escapeXml(stripEmojis(product.category).toUpperCase())
    const title = escapeXml(stripEmojis(product.shortTitle))

    const hookTextSvg = hookLines
      .map(
        (line, i) =>
          `<text x="450" y="${238 + i * 62}" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="900" fill="#FFFFFF" text-anchor="middle">${escapeXml(line)}</text>`
      )
      .join('\n')

    const svg = `
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <!-- Top ScanSafe 2.0 Pill -->
      <g transform="translate(245, 118)">
        <rect width="590" height="58" rx="29" fill="#071912" fill-opacity="0.94" stroke="#10B981" stroke-width="2.5"/>
        <circle cx="38" cy="29" r="7" fill="#10B981"/>
        <text x="64" y="36" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="900" fill="#34D399" letter-spacing="2">SCANSAFE 2.0  •  AI AUDIT</text>
      </g>

      <!-- Main Kinetic Hook Card -->
      <g transform="translate(90, 290)">
        <rect width="900" height="1040" rx="46" fill="#080E14" fill-opacity="0.94" stroke="#1E293B" stroke-width="3"/>
        <rect x="44" y="44" width="290" height="46" rx="23" fill="#EF4444" fill-opacity="0.16" stroke="#EF4444" stroke-width="2"/>
        <text x="189" y="74" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="900" fill="#F87171" text-anchor="middle" letter-spacing="1.5">INGREDIENT ALERT</text>

        <text x="856" y="74" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="800" fill="#64748B" text-anchor="end" letter-spacing="1.5">${cat}</text>

        <text x="450" y="158" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="800" fill="#34D399" text-anchor="middle">${title}</text>

        ${hookTextSvg}

        <!-- Stylized Vector Food Pack Mockup with Red Warning -->
        <g transform="translate(150, 520)">
          <rect width="600" height="390" rx="30" fill="#0F172A" stroke="#334155" stroke-width="2.5"/>
          <rect x="34" y="34" width="532" height="72" rx="16" fill="#052E1E" stroke="#10B981" stroke-width="2"/>
          <text x="300" y="78" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="800" fill="#34D399" text-anchor="middle">FRONT CLAIM: "${claim}"</text>

          <!-- Crossed-out deceptive bar -->
          <line x1="65" y1="70" x2="535" y2="70" stroke="#EF4444" stroke-width="5" stroke-opacity="0.8"/>

          <text x="300" y="168" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#94A3B8" text-anchor="middle" letter-spacing="2">VS. BACK LABEL REALITY</text>
          <rect x="54" y="200" width="492" height="140" rx="20" fill="#2A0B0E" stroke="#EF4444" stroke-width="2"/>
          <text x="300" y="258" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#F87171" text-anchor="middle">SCORE: ${product.healthScore} / 100</text>
          <text x="300" y="308" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="700" fill="#FECACA" text-anchor="middle">Scanning additives &amp; Jain / Vegan flags...</text>
        </g>

        <text x="450" y="982" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#94A3B8" text-anchor="middle" letter-spacing="1.5">POWERED BY SCANSAFE 2.0 VISION</text>
      </g>
    </svg>`
    await sharp(Buffer.from(svg)).png().toFile(outPath)
    return true
  }

  if (mode === 'faceless_ocr_scan' || mode === 'label_scan') {
    const rawIng =
      product.ocrIngredientsLine ||
      product.flaggedIngredients.map(f => f.name).join(', ')
    const ingLines = wrapLines(rawIng, 34, 5)
    const ingSvg = ingLines
      .map(
        (line, idx) =>
          `<text x="58" y="${302 + idx * 44}" font-family="Courier New, monospace" font-size="25" font-weight="700" fill="#E2E8F0">${escapeXml(line)}</text>`
      )
      .join('\n')

    const chips = product.flaggedIngredients.slice(0, 3)
    const chipsSvg = chips
      .map((chip, idx) => {
        const y = 590 + idx * 102
        const c = statusColors(chip.status)
        return `
        <g transform="translate(52, ${y})">
          <rect width="756" height="84" rx="18" fill="${c.bg}" stroke="${c.stroke}" stroke-width="2"/>
          <text x="26" y="38" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="800" fill="#FFFFFF">${escapeXml(stripEmojis(chip.name).slice(0, 34))}</text>
          <text x="26" y="66" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="600" fill="#94A3B8">${escapeXml(stripEmojis(chip.detail).slice(0, 48))}</text>
          <rect x="606" y="21" width="124" height="42" rx="12" fill="${c.pillBg}"/>
          <text x="668" y="49" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="900" fill="${c.pillText}" text-anchor="middle">${chip.status}</text>
        </g>`
      })
      .join('\n')

    const svg = `
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <!-- Top OCR Status -->
      <g transform="translate(215, 118)">
        <rect width="650" height="58" rx="29" fill="#071912" fill-opacity="0.94" stroke="#10B981" stroke-width="2.5"/>
        <circle cx="38" cy="29" r="7" fill="#34D399"/>
        <text x="64" y="36" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="900" fill="#34D399" letter-spacing="1.6">SCANSAFE 2.0 OCR • BARCODE-FREE</text>
      </g>

      <!-- Faceless Label Scanner Card -->
      <g transform="translate(110, 260)">
        <rect width="860" height="960" rx="34" fill="#0A1017" fill-opacity="0.96" stroke="#1E293B" stroke-width="3"/>

        <!-- Viewfinder Brackets -->
        <g stroke="#10B981" stroke-width="6" fill="none" stroke-linecap="round">
          <path d="M 32 82 L 32 32 L 82 32"/>
          <path d="M 828 82 L 828 32 L 778 32"/>
          <path d="M 32 500 L 32 550 L 82 550"/>
          <path d="M 828 500 L 828 550 L 778 550"/>
        </g>

        <text x="58" y="96" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#FFFFFF">${escapeXml(stripEmojis(product.shortTitle).toUpperCase())}</text>
        <text x="58" y="132" font-family="Courier New, monospace" font-size="18" font-weight="700" fill="#34D399">READING PRINTED INGREDIENTS VIA CAMERA OCR...</text>

        <!-- Printed Label Box -->
        <rect x="44" y="168" width="772" height="365" rx="20" fill="#111827" stroke="#334155" stroke-width="2"/>
        <text x="58" y="212" font-family="Arial, Helvetica, sans-serif" font-size="19" font-weight="900" fill="#94A3B8" letter-spacing="2">INGREDIENTS EXTRACTED:</text>
        <line x1="58" y1="232" x2="788" y2="232" stroke="#1E293B" stroke-width="2"/>
        ${ingSvg}

        <!-- Detected Trigger Pills -->
        <text x="54" y="572" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="900" fill="#94A3B8" letter-spacing="2">OCR FLAGGED TRIGGERS</text>
        ${chipsSvg}
      </g>
    </svg>`
    await sharp(Buffer.from(svg)).png().toFile(outPath)
    return true
  }

  if (mode === 'scansafe2_dietary_report' || mode === 'scansafe_report') {
    const score = product.healthScore
    const isHighRisk = score < 50
    const scoreColor = isHighRisk ? '#EF4444' : score < 80 ? '#F59E0B' : '#10B981'
    const scoreLabel = isHighRisk ? 'High Risk' : score < 80 ? 'Moderate Risk' : 'Clean Verified'
    const arcPath = buildScoreArcPath(136, 200, 68, score)

    const dietary = product.dietaryAlerts || {
      jain: { status: 'CAUTION', label: 'CHECK SPICES', reason: 'Verify root & spice extracts' },
      eggless: { status: 'SAFE', label: 'EGGLESS', reason: 'No egg derivatives found' },
      vegan: { status: 'CAUTION', label: 'CHECK E-CODES', reason: 'Verify additive origin' },
    }

    const dietaryCards: Array<{ title: string; data: DietaryStatus; x: number }> = [
      { title: 'JAIN', data: dietary.jain, x: 34 },
      { title: 'EGGLESS', data: dietary.eggless, x: 258 },
      { title: 'VEGAN', data: dietary.vegan, x: 482 },
    ]

    const dietarySvg = dietaryCards
      .map(card => {
        const c = statusColors(card.data.status)
        const rLines = wrapLines(card.data.reason, 21, 2)
        return `
        <g transform="translate(${card.x}, 322)">
          <rect width="204" height="176" rx="22" fill="${c.bg}" stroke="${c.stroke}" stroke-width="2.5"/>
          <text x="102" y="38" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="900" fill="#94A3B8" text-anchor="middle" letter-spacing="2">${card.title}</text>
          <rect x="22" y="54" width="160" height="42" rx="12" fill="${c.pillBg}"/>
          <text x="102" y="82" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="${c.pillText}" text-anchor="middle">${escapeXml(card.data.label.slice(0, 14))}</text>
          <text x="102" y="130" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="${c.text}" text-anchor="middle">${escapeXml(rLines[0] || '')}</text>
          <text x="102" y="152" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="${c.text}" text-anchor="middle">${escapeXml(rLines[1] || '')}</text>
        </g>`
      })
      .join('\n')

    const rows = product.flaggedIngredients.slice(0, 3)
    const rowsSvg = rows
      .map((item, idx) => {
        const y = 552 + idx * 116
        const c = statusColors(item.status)
        return `
        <g transform="translate(34, ${y})">
          <rect width="652" height="98" rx="18" fill="#0F172A" stroke="${c.stroke}" stroke-width="2"/>
          <text x="24" y="42" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">${escapeXml(stripEmojis(item.name).slice(0, 32))}</text>
          <text x="24" y="74" font-family="Arial, Helvetica, sans-serif" font-size="15.5" font-weight="600" fill="#94A3B8">${escapeXml(stripEmojis(item.detail).slice(0, 48))}</text>
          <rect x="520" y="29" width="108" height="38" rx="10" fill="${c.pillBg}"/>
          <text x="574" y="54" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="900" fill="${c.pillText}" text-anchor="middle">${item.status}</text>
        </g>`
      })
      .join('\n')

    const svg = `
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <!-- Top Header Pill -->
      <g transform="translate(215, 108)">
        <rect width="650" height="56" rx="28" fill="#071912" fill-opacity="0.94" stroke="#10B981" stroke-width="2.5"/>
        <circle cx="36" cy="28" r="7" fill="${scoreColor}"/>
        <text x="60" y="35" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="900" fill="#FFFFFF" letter-spacing="1.5">SCANSAFE 2.0 • DIETARY MATRIX</text>
      </g>

      <!-- Dark-Mode Faceless ScanSafe 2.0 Phone Card -->
      <g transform="translate(180, 210)">
        <rect x="-12" y="-12" width="744" height="1064" rx="58" fill="#18181B" stroke="#52525B" stroke-width="4"/>
        <rect width="720" height="1040" rx="48" fill="#080D14"/>
        <!-- Dynamic Island -->
        <rect x="275" y="18" width="170" height="32" rx="16" fill="#000000"/>

        <!-- Top Product & Score Row -->
        <circle cx="136" cy="200" r="68" fill="none" stroke="#1E293B" stroke-width="14"/>
        <path d="${arcPath}" fill="none" stroke="${scoreColor}" stroke-width="14" stroke-linecap="round"/>
        <text x="136" y="214" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="900" fill="#FFFFFF" text-anchor="middle">${score}</text>
        <text x="136" y="242" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="800" fill="${scoreColor}" text-anchor="middle">/100</text>

        <text x="238" y="156" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#34D399" letter-spacing="1.5">SCANSAFE 2.0 REPORT</text>
        <text x="238" y="200" font-family="Arial, Helvetica, sans-serif" font-size="30" font-weight="900" fill="#FFFFFF">${escapeXml(stripEmojis(product.shortTitle).slice(0, 24))}</text>
        <text x="238" y="240" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="800" fill="${scoreColor}">${scoreLabel} • ${escapeXml(product.category)}</text>

        <!-- JAIN / EGGLESS / VEGAN ALERT CARDS -->
        <text x="34" y="302" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="#94A3B8" letter-spacing="2">DIETARY &amp; CULTURAL SAFETY CHECKS</text>
        ${dietarySvg}

        <!-- Flagged Chemical Additives -->
        <text x="34" y="534" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="#94A3B8" letter-spacing="2">EXTRACTED ADDITIVE ALERTS</text>
        ${rowsSvg}

        <!-- Bottom Action Pill -->
        <rect x="34" y="922" width="652" height="72" rx="20" fill="#10B981"/>
        <text x="360" y="967" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="900" fill="#030507" text-anchor="middle">View Clean Swap (${product.smartSwap.score}/100)</text>
      </g>
    </svg>`
    await sharp(Buffer.from(svg)).png().toFile(outPath)
    return true
  }

  if (mode === 'faceless_smart_swap' || mode === 'smart_swap') {
    const swapName = escapeXml(stripEmojis(product.smartSwap.name).slice(0, 32))
    const swapWhy = escapeXml(stripEmojis(product.smartSwap.whyBetter).slice(0, 56))
    const trustLines = wrapLines(product.trustPoint, 42, 2)

    const svg = `
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <!-- Top Smart Swap Badge -->
      <g transform="translate(230, 118)">
        <rect width="620" height="58" rx="29" fill="#071912" fill-opacity="0.94" stroke="#10B981" stroke-width="2.5"/>
        <circle cx="38" cy="29" r="7" fill="#34D399"/>
        <text x="64" y="36" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="900" fill="#34D399" letter-spacing="2">SCANSAFE 2.0 • SMART SWAP</text>
      </g>

      <g transform="translate(100, 275)">
        <rect width="880" height="960" rx="44" fill="#081611" fill-opacity="0.96" stroke="#10B981" stroke-width="3"/>

        <!-- Score Jump Pill -->
        <g transform="translate(95, 70)">
          <rect width="260" height="150" rx="26" fill="#2A0B0E" stroke="#EF4444" stroke-width="2"/>
          <text x="130" y="54" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="800" fill="#F87171" text-anchor="middle">OLD PACK</text>
          <text x="130" y="116" font-family="Arial, Helvetica, sans-serif" font-size="58" font-weight="900" fill="#EF4444" text-anchor="middle">${product.healthScore}</text>

          <text x="345" y="96" font-family="Arial, Helvetica, sans-serif" font-size="54" font-weight="900" fill="#34D399" text-anchor="middle">-&gt;</text>

          <rect x="430" width="260" height="150" rx="26" fill="#06281B" stroke="#10B981" stroke-width="3"/>
          <text x="560" y="54" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="800" fill="#34D399" text-anchor="middle">SMART SWAP</text>
          <text x="560" y="116" font-family="Arial, Helvetica, sans-serif" font-size="58" font-weight="900" fill="#10B981" text-anchor="middle">${product.smartSwap.score}</text>
        </g>

        <text x="440" y="302" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="900" fill="#34D399" text-anchor="middle" letter-spacing="2">VERIFIED CLEAN ALTERNATIVE</text>
        <text x="440" y="378" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#FFFFFF" text-anchor="middle">${swapName}</text>
        <text x="440" y="434" font-family="Arial, Helvetica, sans-serif" font-size="24" font-weight="600" fill="#CBD5E1" text-anchor="middle">${swapWhy}</text>

        <!-- 3 Verified Dietary Pills -->
        <g transform="translate(85, 505)">
          <rect width="215" height="72" rx="18" fill="#06281B" stroke="#10B981" stroke-width="2"/>
          <text x="107" y="44" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#34D399" text-anchor="middle">JAIN FRIENDLY</text>

          <rect x="247" width="215" height="72" rx="18" fill="#06281B" stroke="#10B981" stroke-width="2"/>
          <text x="354" y="44" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#34D399" text-anchor="middle">100% EGGLESS</text>

          <rect x="494" width="215" height="72" rx="18" fill="#06281B" stroke="#10B981" stroke-width="2"/>
          <text x="601" y="44" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#34D399" text-anchor="middle">VEGAN READY</text>
        </g>

        <!-- Clinical Benchmark Card -->
        <rect x="70" y="640" width="740" height="230" rx="28" fill="#0D221A" stroke="#10B981" stroke-opacity="0.55" stroke-width="2"/>
        <text x="440" y="704" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="900" fill="#34D399" text-anchor="middle" letter-spacing="1.5">255/255 CLINICAL SAFETY BENCHMARKS</text>
        <text x="440" y="762" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#E2E8F0" text-anchor="middle">${escapeXml(trustLines[0] || '')}</text>
        <text x="440" y="802" font-family="Arial, Helvetica, sans-serif" font-size="25" font-weight="700" fill="#E2E8F0" text-anchor="middle">${escapeXml(trustLines[1] || '')}</text>
      </g>
    </svg>`
    await sharp(Buffer.from(svg)).png().toFile(outPath)
    return true
  }

  if (mode === 'brand_endcard') {
    const svg = `
    <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="endGlow" cx="50%" cy="38%" r="55%">
          <stop offset="0%" stop-color="#10B981" stop-opacity="0.28"/>
          <stop offset="60%" stop-color="#063322" stop-opacity="0.12"/>
          <stop offset="100%" stop-color="#030507" stop-opacity="1"/>
        </radialGradient>
      </defs>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="#030507"/>
      <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#endGlow)"/>

      <!-- Emerald Hexagon S Badge -->
      <g transform="translate(432, 480)">
        <polygon points="108,8 198,58 198,162 108,212 18,162 18,58" fill="#0B1F17" stroke="#10B981" stroke-width="18" stroke-linejoin="round"/>
        <text x="108" y="142" font-family="Arial, Helvetica, sans-serif" font-size="108" font-weight="900" fill="#10B981" text-anchor="middle">S</text>
      </g>

      <text x="${WIDTH / 2}" y="810" font-family="Arial, Helvetica, sans-serif" font-size="98" font-weight="900" text-anchor="middle"><tspan fill="#FFFFFF">Scan</tspan><tspan fill="#10B981">Safe 2.0</tspan></text>
      <text x="${WIDTH / 2}" y="890" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="800" fill="#34D399" text-anchor="middle">scansafe.co.in</text>
      <text x="${WIDTH / 2}" y="966" font-family="Arial, Helvetica, sans-serif" font-size="31" font-weight="600" fill="#CBD5E1" text-anchor="middle">${escapeXml(brand.tagline)}</text>

      <!-- Dietary Feature Badges -->
      <g transform="translate(170, 1038)">
        <rect width="740" height="58" rx="29" fill="#081611" stroke="#10B981" stroke-opacity="0.5" stroke-width="1.5"/>
        <text x="370" y="37" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="800" fill="#94A3B8" text-anchor="middle" letter-spacing="1.5">BARCODE-FREE OCR  •  JAIN  •  EGGLESS  •  VEGAN</text>
      </g>

      <!-- CTA Pill -->
      <g transform="translate(220, 1140)">
        <rect width="640" height="88" rx="44" fill="#10B981"/>
        <text x="320" y="56" font-family="Arial, Helvetica, sans-serif" font-size="29" font-weight="900" fill="#030507" text-anchor="middle">LINK IN BIO — SCAN SMARTER</text>
      </g>
    </svg>`
    await sharp(Buffer.from(svg)).png().toFile(outPath)
    return true
  }

  return false
}

interface CaptionChunk {
  text: string
  startTime: number
  endTime: number
  pngPath: string
}

/**
 * Splits spoken voiceover into bold 3-4 word phrases inside dark frosted pills (zero emojis)
 */
async function generateCaptionLayers(
  storyboard: StoryboardDocument,
  audioMaster: AudioMasterResult,
  workDir: string
): Promise<CaptionChunk[]> {
  const chunks: CaptionChunk[] = []
  let idx = 0

  for (let i = 0; i < storyboard.scenes.length; i++) {
    const scene = storyboard.scenes[i]
    const timing = audioMaster.sceneTimings[i]
    const words = stripEmojis(scene.voiceoverText)
      .replace(/scansafe dot co dot in/gi, 'scansafe.co.in')
      .split(/\s+/)
      .filter(Boolean)

    if (words.length === 0) continue

    const groups: string[][] = []
    for (let w = 0; w < words.length; w += 4) {
      groups.push(words.slice(w, w + 4))
    }

    const totalChars = groups.reduce((acc, g) => acc + g.join(' ').length, 0) || 1
    let cursor = timing.startTime
    const usableSpeechDur = Math.max(0.8, timing.speechDurationSeconds)

    for (const group of groups) {
      const phrase = group.join(' ')
      const dur = (phrase.length / totalChars) * usableSpeechDur
      const start = Number(cursor.toFixed(3))
      const end = Number(Math.min(timing.endTime, cursor + dur).toFixed(3))
      cursor = end

      if (end - start < 0.15) continue
      idx += 1
      const pngPath = path.join(workDir, `caption_${idx}.png`)

      const highlightedTspans = group
        .map(word => {
          const clean = escapeXml(word)
          const lower = word.toLowerCase().replace(/[^a-z0-9./-]/g, '')
          let fill = '#FFFFFF'
          if (['scansafe', '2.0', 'scansafe.co.in', 'clean', 'smart', 'smarter', 'free', 'eggless', 'vegan', 'jain', '92', '94', '96', '2'].includes(lower)) {
            fill = '#34D399'
          } else if (['29', '28', '24', '22', '19', '18', 'e631', 'e319', 'e471', 'e1105', 'tbhq', 'maida', 'risk', 'avoid', 'hidden', 'never', 'not'].includes(lower)) {
            fill = '#F87171'
          }
          return `<tspan fill="${fill}">${clean}</tspan>`
        })
        .join('<tspan fill="#FFFFFF">&#160;</tspan>')

      const estWidth = Math.min(960, Math.max(380, phrase.length * 30 + 130))
      const pillX = (WIDTH - estWidth) / 2
      const pillY = 1495
      const pillH = 112

      const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="shadow" x="-10%" y="-20%" width="120%" height="150%">
            <feDropShadow dx="0" dy="10" stdDeviation="14" flood-color="#000000" flood-opacity="0.72"/>
          </filter>
        </defs>
        <g filter="url(#shadow)">
          <rect x="${pillX}" y="${pillY}" width="${estWidth}" height="${pillH}" rx="28" fill="#080D14" fill-opacity="0.90" stroke="#10B981" stroke-opacity="0.50" stroke-width="2.5"/>
          <text x="${WIDTH / 2}" y="${pillY + 72}" xml:space="preserve" font-family="Arial, Helvetica, sans-serif" font-size="44" font-weight="900" text-anchor="middle" letter-spacing="0.3">${highlightedTspans}</text>
        </g>
      </svg>`

      await sharp(Buffer.from(svg)).png().toFile(pngPath)
      chunks.push({ text: phrase, startTime: start, endTime: end, pngPath })
    }
  }

  return chunks
}

/**
 * Generates an animated 60FPS laser sweep PNG for OCR scan scenes
 */
async function buildLaserBarPng(outPath: string) {
  const svg = `
  <svg width="780" height="48" viewBox="0 0 780 48" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="laserGlow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10B981" stop-opacity="0"/>
        <stop offset="50%" stop-color="#34D399" stop-opacity="0.95"/>
        <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="0" y="0" width="780" height="48" fill="url(#laserGlow)"/>
    <rect x="0" y="21" width="780" height="6" rx="3" fill="#A7F3D0"/>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

export interface VideoRenderResult {
  videoPath: string
  durationSeconds: number
  fileSizeBytes: number
}

/**
 * Renders 1080x1920 @ 60FPS, CRF 14, -movflags +faststart, -14 LUFS faceless live-motion Reel/Short
 */
export async function renderMasterVideo(
  storyboard: StoryboardDocument,
  product: ProductCatalogItem,
  brand: BrandConfig,
  audioMaster: AudioMasterResult,
  workDir: string,
  outVideoPath: string
): Promise<VideoRenderResult> {
  const sceneVideoPaths: string[] = []
  const laserPng = path.join(workDir, 'laser_bar.png')
  await buildLaserBarPng(laserPng)

  // 1. Render each faceless motion-graphics scene at 1080x1920 @ 60FPS
  for (let i = 0; i < storyboard.scenes.length; i++) {
    const scene = storyboard.scenes[i]
    const timing = audioMaster.sceneTimings[i]
    const dur = timing.durationSeconds
    const frameCount = Math.max(1, Math.round(dur * FPS))
    const exactDur = (frameCount / FPS).toFixed(3)

    const bgPath = path.join(workDir, `bg_scene_${scene.sceneNumber}.png`)
    await buildProceduralHudBackdrop(scene, product, brand, bgPath)

    const overlayPath = path.join(workDir, `overlay_scene_${scene.sceneNumber}.png`)
    const hasOverlay = await buildFacelessForegroundPng(scene, product, brand, overlayPath)
    const sceneMp4 = path.join(workDir, `scene_${scene.sceneNumber}.mp4`)

    const isEndcard = scene.overlayMode === 'brand_endcard'
    const args: string[] = ['-y']
    let filter = ''
    let currentLabel = '[bg]'

    if (isEndcard && hasOverlay) {
      // Smooth 60FPS zoom-in reveal directly on full-frame endcard (avoids alpha loss)
      args.push('-i', overlayPath)
      filter = `[0:v]scale=2160:3840:flags=lanczos,zoompan=z='1.08-0.08*min(1,on/24)':d=${frameCount}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${WIDTH}x${HEIGHT}:fps=${FPS}[ov]`
      currentLabel = '[ov]'
    } else {
      // Continuous smooth 60FPS HUD grid pan + animated overlay entrance
      args.push('-loop', '1', '-t', exactDur, '-i', bgPath)
      const panX = i % 2 === 0 ? `90*(t/${exactDur})` : `90-90*(t/${exactDur})`
      const panY = `160*(t/${exactDur})`
      filter = `[0:v]fps=${FPS},crop=${WIDTH}:${HEIGHT}:'${panX}':'${panY}'[bg]`

      if (hasOverlay) {
        args.push('-loop', '1', '-t', exactDur, '-i', overlayPath)
        const slideExpr = `if(lt(t,0.42), 180*pow(1-t/0.42,3), 4*sin(2*PI*t/3.2))`
        filter += `;[bg][1:v]overlay=x=0:y='${slideExpr}':shortest=1[ov]`
        currentLabel = '[ov]'
      }
    }

    if (scene.overlayMode === 'faceless_ocr_scan' || scene.overlayMode === 'label_scan') {
      const laserIdx = hasOverlay ? 2 : 1
      args.push('-loop', '1', '-t', exactDur, '-i', laserPng)
      // Smooth 60FPS sinusoidal laser sweep across the extracted ingredients panel
      filter += `;${currentLabel}[${laserIdx}:v]overlay=x=150:y='600+155*sin(2*PI*t/1.8)':shortest=1[lasered]`
      currentLabel = '[lasered]'
    }

    args.push(
      '-filter_complex',
      `${filter};${currentLabel}format=yuv420p[vout]`,
      '-map',
      '[vout]',
      '-t',
      exactDur,
      '-r',
      String(FPS),
      '-c:v',
      'libx264',
      '-crf',
      '14',
      '-preset',
      'fast',
      sceneMp4
    )

    try {
      execFileSync('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    } catch (e: any) {
      const stderr = e.stderr ? e.stderr.toString().slice(-600) : e.message
      throw new Error(`FFmpeg scene ${scene.sceneNumber} failed: ${stderr}`)
    }
    sceneVideoPaths.push(sceneMp4)
  }

  // 2. Concatenate 60FPS motion-graphics scenes
  const concatTxt = path.join(workDir, 'scenes_concat.txt')
  fs.writeFileSync(
    concatTxt,
    sceneVideoPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
    'utf-8'
  )
  const baseConcatMp4 = path.join(workDir, 'base_concat.mp4')
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatTxt, '-c', 'copy', baseConcatMp4],
    { stdio: 'ignore' }
  )

  // 3. Burn in dark frosted-pill captions & mux -14 LUFS master audio
  const captionChunks = await generateCaptionLayers(storyboard, audioMaster, workDir)

  const finalArgs: string[] = ['-y', '-i', baseConcatMp4, '-i', audioMaster.masterAudioPath]
  let capFilter = ''
  let prev = '0:v'

  captionChunks.forEach((chunk, idx) => {
    const inputIdx = idx + 2
    finalArgs.push('-i', chunk.pngPath)
    const nextLabel = idx === captionChunks.length - 1 ? 'vcap' : `v${idx}`
    const expr = `[${inputIdx}:v]overlay=0:0:eof_action=repeat:enable='between(t,${chunk.startTime.toFixed(3)},${chunk.endTime.toFixed(3)})'[${nextLabel}]`
    capFilter = idx === 0 ? `[0:v]${expr}` : `${capFilter};[${prev}]${expr}`
    prev = nextLabel
  })

  if (captionChunks.length > 0) {
    finalArgs.push('-filter_complex', `${capFilter};[${prev}]format=yuv420p[vfinal]`, '-map', '[vfinal]')
  } else {
    finalArgs.push('-map', '0:v')
  }

  finalArgs.push(
    '-map',
    '1:a',
    '-r',
    String(FPS),
    '-c:v',
    'libx264',
    '-crf',
    '14',
    '-preset',
    'medium',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-movflags',
    '+faststart',
    '-shortest',
    outVideoPath
  )

  try {
    execFileSync('ffmpeg', finalArgs, { stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (e: any) {
    const stderr = e.stderr ? e.stderr.toString().slice(-800) : e.message
    throw new Error(`FFmpeg master encode failed: ${stderr}`)
  }

  const stat = fs.statSync(outVideoPath)
  return {
    videoPath: outVideoPath,
    durationSeconds: audioMaster.totalDurationSeconds,
    fileSizeBytes: stat.size,
  }
}
