import fs from 'fs'
import path from 'path'
import { execFileSync } from 'child_process'
import sharp from 'sharp'
import {
  BrandConfig,
  DietaryStatus,
  HybridClipEntry,
  StoryboardDocument,
  StoryboardScene,
} from './types'
import { AudioMasterResult, buildMasterAudio } from './audio-engine'
import { STORYBOARDS_DIR } from './state-manager'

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

function wrapLines(text: string, maxChars: number, maxLines = 2): string[] {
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
 * Generates a crisp, snappy 5-beat storyboard matching Initial_Scene_-_2026-06-25_202606251709.mp4
 * pacing (~18-23s total, 4 clear steps + ScanSafe 2.0 endcard).
 */
export function buildHybridStoryboard(
  runId: string,
  clip: HybridClipEntry,
  brand: BrandConfig
): { storyboard: StoryboardDocument; storyboardPath: string } {
  const topFlag = clip.flaggedIngredients[0]
  const jainLabel = clip.dietaryAlerts.jain.label
  const veganLabel = clip.dietaryAlerts.vegan.label

  const scenes: StoryboardScene[] = [
    {
      sceneNumber: 1,
      phase: 'HOOK',
      speaker: 'female',
      durationSeconds: 3.8,
      startTime: 0,
      endTime: 3.8,
      voiceoverText: clip.hookAngle,
      visualPrompt: `Presenter hook from ${clip.filename}`,
      onScreenCaption: clip.stepCaptions[0],
      transitionStyle: 'cut',
      overlayMode: 'ugc_hook',
    },
    {
      sceneNumber: 2,
      phase: 'PROBLEM',
      speaker: 'female',
      durationSeconds: 3.8,
      startTime: 3.8,
      endTime: 7.6,
      voiceoverText: `No barcode needed. Just snap the back label on ScanSafe.`,
      visualPrompt: `POV label scan from ${clip.filename} with emerald laser sweep`,
      onScreenCaption: clip.stepCaptions[1],
      transitionStyle: 'cut',
      overlayMode: 'label_scan',
    },
    {
      sceneNumber: 3,
      phase: 'DEMO_SOLUTION',
      speaker: 'female',
      durationSeconds: 4.8,
      startTime: 7.6,
      endTime: 12.4,
      voiceoverText: `Score ${clip.healthScore} out of 100. Instant ${jainLabel} and ${veganLabel} alerts catch ${topFlag?.name || 'hidden additives'}.`,
      visualPrompt: `POV hand holding phone with real ScanSafe 2.0 UI overlay`,
      onScreenCaption: clip.stepCaptions[2],
      transitionStyle: 'cut',
      overlayMode: 'scansafe2_dietary_report',
    },
    {
      sceneNumber: 4,
      phase: 'TRUST_BENEFIT',
      speaker: 'female',
      durationSeconds: 3.2,
      startTime: 12.4,
      endTime: 15.6,
      voiceoverText: `Switch to ${clip.smartSwap.name} at ${clip.smartSwap.score}.`,
      visualPrompt: `Presenter smart swap action from ${clip.filename}`,
      onScreenCaption: clip.stepCaptions[3],
      transitionStyle: 'cut',
      overlayMode: 'smart_swap',
    },
    {
      sceneNumber: 5,
      phase: 'CTA',
      speaker: 'female',
      durationSeconds: 2.8,
      startTime: 15.6,
      endTime: 18.4,
      voiceoverText: `Don't guess. Scan free at scansafe dot co dot in.`,
      visualPrompt: `ScanSafe 2.0 obsidian & emerald hexagon endcard`,
      onScreenCaption: `scansafe.co.in`,
      transitionStyle: 'crossfade',
      overlayMode: 'brand_endcard',
    },
  ]

  const storyboard: StoryboardDocument = {
    runId,
    createdAt: new Date().toISOString(),
    productId: clip.id,
    productName: clip.productName,
    targetDurationSeconds: 18.4,
    scenes,
    fullVoiceoverText: scenes.map(s => s.voiceoverText).join(' '),
    youtubeMetadata: {
      title: `${clip.shortTitle}: ${clip.healthScore}/100 Alert! #shorts`.slice(0, 95),
      description: `${clip.hookAngle}\n\nScanSafe 2.0 Audit: ${clip.productName} scored ${clip.healthScore}/100.\nDietary Alerts: Jain (${clip.dietaryAlerts.jain.label}) | Eggless (${clip.dietaryAlerts.eggless.label}) | Vegan (${clip.dietaryAlerts.vegan.label}).\nFlagged: ${clip.flaggedIngredients.map(i => `${i.name} (${i.status})`).join(', ')}.\nClean Smart Swap: ${clip.smartSwap.name} (${clip.smartSwap.score}/100).\n\nScan any label free at ${brand.websiteUrl} (no App Store download required).\n\n#shorts #ScanSafe #FoodLabels #JainFood #VeganIndia #CleanEating`,
      tags: ['ScanSafe', 'ScanSafe2', 'FoodLabelReader', 'JainFood', 'VeganIndia', 'Shorts', clip.category],
      pinnedComment: `Which packaged snack should we scan next? Comment below and test yours free at ${brand.websiteUrl}!`,
    },
    instagramMetadata: {
      caption: `${clip.hookAngle}\n\nScanSafe 2.0 scored ${clip.productName} ${clip.healthScore}/100 and checked Jain (${clip.dietaryAlerts.jain.label}), Eggless (${clip.dietaryAlerts.eggless.label}), and Vegan (${clip.dietaryAlerts.vegan.label}) in 2 seconds.\n\nClean Swap: ${clip.smartSwap.name} (${clip.smartSwap.score}/100).\n\nTry it free at ${brand.websiteUrl} -- link in bio.`,
      hashtags: ['#ScanSafe', '#FoodLabels', '#JainFood', '#VeganIndia', '#CleanEatingIndia', '#ReadTheLabel', '#HealthySwaps'],
      pinnedComment: `Drop a snack name below for tomorrow's ScanSafe 2.0 audit!`,
    },
  }

  if (!fs.existsSync(STORYBOARDS_DIR)) fs.mkdirSync(STORYBOARDS_DIR, { recursive: true })
  const storyboardPath = path.join(STORYBOARDS_DIR, `${runId}_storyboard.json`)
  fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf-8')
  return { storyboard, storyboardPath }
}

/**
 * Renders the clean top step caption matching Initial_Scene_-_2026-06-25_202606251709.mp4
 * ("Step 1: Open Safari. Go to scansafe.co.in" style: bold white + emerald accent, crisp outline)
 */
async function buildStepCaptionPng(stepText: string, outPath: string) {
  const clean = stripEmojis(stepText)
  const colonIdx = clean.indexOf(':')
  const stepPrefix = colonIdx !== -1 ? clean.slice(0, colonIdx + 1) : ''
  const rest = colonIdx !== -1 ? clean.slice(colonIdx + 1).trim() : clean
  const restLines = wrapLines(rest, 24, 2)

  const svg = `
  <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <filter id="txtShadow" x="-15%" y="-20%" width="130%" height="150%">
        <feDropShadow dx="0" dy="5" stdDeviation="8" flood-color="#000000" flood-opacity="0.92"/>
      </filter>
    </defs>
    <g filter="url(#txtShadow)">
      ${
        stepPrefix
          ? `<text x="72" y="168" font-family="Arial, Helvetica, sans-serif" font-size="46" font-weight="900" fill="#34D399" stroke="#030507" stroke-width="9" paint-order="stroke">${escapeXml(stepPrefix)}</text>`
          : ''
      }
      <text x="72" y="${stepPrefix ? 228 : 180}" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="900" fill="#FFFFFF" stroke="#030507" stroke-width="9" paint-order="stroke">${escapeXml(restLines[0] || '')}</text>
      ${
        restLines[1]
          ? `<text x="72" y="${stepPrefix ? 286 : 238}" font-family="Arial, Helvetica, sans-serif" font-size="48" font-weight="900" fill="#FFFFFF" stroke="#030507" stroke-width="9" paint-order="stroke">${escapeXml(restLines[1])}</text>`
          : ''
      }
    </g>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

/**
 * Generates pixel-sharp ScanSafe 2.0 UI phone screen PNG rotated to match the POV handheld phone angle.
 */
async function buildScanSafePhoneScreenPng(clip: HybridClipEntry, outPath: string) {
  const w = 680
  const h = 1320
  const score = clip.healthScore
  const scoreColor = score < 50 ? '#EF4444' : score < 80 ? '#F59E0B' : '#10B981'
  const scoreLabel = score < 50 ? 'High Risk' : score < 80 ? 'Moderate Risk' : 'Clean Verified'
  const arcPath = buildScoreArcPath(132, 232, 64, score)

  const dietaryCards: Array<{ title: string; data: DietaryStatus; x: number }> = [
    { title: 'JAIN', data: clip.dietaryAlerts.jain, x: 30 },
    { title: 'EGGLESS', data: clip.dietaryAlerts.eggless, x: 240 },
    { title: 'VEGAN', data: clip.dietaryAlerts.vegan, x: 450 },
  ]

  const dietarySvg = dietaryCards
    .map(card => {
      const c = statusColors(card.data.status)
      const rLines = wrapLines(card.data.reason, 20, 2)
      return `
      <g transform="translate(${card.x}, 368)">
        <rect width="198" height="178" rx="22" fill="${c.bg}" stroke="${c.stroke}" stroke-width="2.5"/>
        <text x="99" y="38" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="900" fill="#94A3B8" text-anchor="middle" letter-spacing="1.5">${card.title}</text>
        <rect x="18" y="54" width="162" height="40" rx="12" fill="${c.pillBg}"/>
        <text x="99" y="81" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="${c.pillText}" text-anchor="middle">${escapeXml(card.data.label.slice(0, 14))}</text>
        <text x="99" y="130" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="${c.text}" text-anchor="middle">${escapeXml(rLines[0] || '')}</text>
        <text x="99" y="152" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="700" fill="${c.text}" text-anchor="middle">${escapeXml(rLines[1] || '')}</text>
      </g>`
    })
    .join('\n')

  const rowsSvg = clip.flaggedIngredients
    .slice(0, 3)
    .map((item, idx) => {
      const y = 602 + idx * 124
      const c = statusColors(item.status)
      return `
      <g transform="translate(30, ${y})">
        <rect width="620" height="106" rx="20" fill="#0F172A" stroke="${c.stroke}" stroke-width="2"/>
        <text x="22" y="44" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">${escapeXml(stripEmojis(item.name).slice(0, 29))}</text>
        <text x="22" y="78" font-family="Arial, Helvetica, sans-serif" font-size="15.5" font-weight="600" fill="#94A3B8">${escapeXml(stripEmojis(item.detail).slice(0, 44))}</text>
        <rect x="490" y="33" width="108" height="38" rx="10" fill="${c.pillBg}"/>
        <text x="544" y="58" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="900" fill="${c.pillText}" text-anchor="middle">${item.status}</text>
      </g>`
    })
    .join('\n')

  const screenSvg = `
  <svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">
    <!-- Sleek Dark iPhone Screen + Thin Titanium Bezel -->
    <rect x="4" y="4" width="${w - 8}" height="${h - 8}" rx="68" fill="#080D14" stroke="#3F3F46" stroke-width="8"/>
    <!-- Dynamic Island & Status -->
    <rect x="${(w - 176) / 2}" y="28" width="176" height="38" rx="19" fill="#000000"/>
    <text x="56" y="56" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#FFFFFF">9:41</text>

    <!-- Brand Top Bar -->
    <text x="38" y="118" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900"><tspan fill="#FFFFFF">Scan</tspan><tspan fill="#10B981">Safe 2.0</tspan></text>
    <rect x="478" y="88" width="170" height="38" rx="19" fill="#06281B" stroke="#10B981" stroke-width="1.5"/>
    <text x="563" y="113" font-family="Arial, Helvetica, sans-serif" font-size="15" font-weight="900" fill="#34D399" text-anchor="middle">OCR VERIFIED</text>

    <!-- Score & Product Header -->
    <circle cx="132" cy="232" r="64" fill="none" stroke="#1E293B" stroke-width="14"/>
    <path d="${arcPath}" fill="none" stroke="${scoreColor}" stroke-width="14" stroke-linecap="round"/>
    <text x="132" y="244" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" fill="#FFFFFF" text-anchor="middle">${score}</text>
    <text x="132" y="272" font-family="Arial, Helvetica, sans-serif" font-size="16" font-weight="800" fill="${scoreColor}" text-anchor="middle">/100</text>

    <text x="228" y="192" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#94A3B8" letter-spacing="1">PRODUCT AUDIT</text>
    <text x="228" y="238" font-family="Arial, Helvetica, sans-serif" font-size="31" font-weight="900" fill="#FFFFFF">${escapeXml(clip.shortTitle.slice(0, 22))}</text>
    <text x="228" y="278" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="${scoreColor}">${scoreLabel}</text>

    <!-- Jain / Eggless / Vegan Matrix -->
    <text x="34" y="346" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="#94A3B8" letter-spacing="1.8">DIETARY SAFETY MATRIX</text>
    ${dietarySvg}

    <!-- Extracted Additives -->
    <text x="34" y="582" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="900" fill="#94A3B8" letter-spacing="1.8">FLAGGED INGREDIENTS</text>
    ${rowsSvg}

    <!-- Clean Swap CTA -->
    <rect x="30" y="998" width="620" height="80" rx="22" fill="#10B981"/>
    <text x="340" y="1047" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#030507" text-anchor="middle">Smart Swap (${clip.smartSwap.score}/100): ${escapeXml(clip.smartSwap.name.slice(0, 28))}</text>

    <!-- App Nav Bar -->
    <rect x="12" y="1140" width="${w - 24}" height="168" rx="56" fill="#05080D"/>
    <circle cx="340" cy="1195" r="36" fill="#10B981"/>
    <text x="340" y="1206" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="900" fill="#030507" text-anchor="middle">S</text>
    <text x="140" y="1210" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#94A3B8" text-anchor="middle">Home</text>
    <text x="540" y="1210" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" fill="#94A3B8" text-anchor="middle">Swaps</text>
  </svg>`

  // Resize to exact phoneBox size & apply phone tilt angle with transparent background
  const resized = await sharp(Buffer.from(screenSvg))
    .resize(clip.phoneBox.w, clip.phoneBox.h, { fit: 'fill' })
    .rotate(clip.phoneBox.angleDeg, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()

  const meta = await sharp(resized).metadata()
  const rw = meta.width || clip.phoneBox.w
  const rh = meta.height || clip.phoneBox.h

  // Composite onto a full 1080x1920 transparent frame at phoneBox center
  const centerX = clip.phoneBox.x + Math.round(clip.phoneBox.w / 2)
  const centerY = clip.phoneBox.y + Math.round(clip.phoneBox.h / 2)
  const left = Math.max(0, Math.min(WIDTH - rw, centerX - Math.round(rw / 2)))
  const top = Math.max(0, Math.min(HEIGHT - rh, centerY - Math.round(rh / 2)))

  await sharp({
    create: { width: WIDTH, height: HEIGHT, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([{ input: resized, left, top }])
    .png()
    .toFile(outPath)
}

async function buildSmartSwapBadgePng(clip: HybridClipEntry, outPath: string) {
  const svg = `
  <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <filter id="cardShadow" x="-10%" y="-15%" width="120%" height="140%">
        <feDropShadow dx="0" dy="14" stdDeviation="18" flood-color="#000000" flood-opacity="0.78"/>
      </filter>
    </defs>
    <g transform="translate(80, 1280)" filter="url(#cardShadow)">
      <rect width="920" height="220" rx="34" fill="#071610" fill-opacity="0.94" stroke="#10B981" stroke-width="3"/>
      <rect x="34" y="34" width="175" height="152" rx="24" fill="#06281B" stroke="#10B981" stroke-width="2.5"/>
      <text x="121" y="108" font-family="Arial, Helvetica, sans-serif" font-size="64" font-weight="900" fill="#10B981" text-anchor="middle">${clip.smartSwap.score}</text>
      <text x="121" y="146" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="800" fill="#34D399" text-anchor="middle">SMART SWAP</text>

      <text x="242" y="76" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="900" fill="#34D399" letter-spacing="1.5">CLEANER ALTERNATIVE</text>
      <text x="242" y="124" font-family="Arial, Helvetica, sans-serif" font-size="34" font-weight="900" fill="#FFFFFF">${escapeXml(clip.smartSwap.name.slice(0, 28))}</text>
      <text x="242" y="168" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="600" fill="#CBD5E1">${escapeXml(clip.smartSwap.whyBetter.slice(0, 46))}</text>
    </g>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

async function buildScanReticleAndLaserPng(outReticle: string, outLaser: string) {
  const reticleSvg = `
  <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
    <g stroke="#10B981" stroke-width="7" fill="none" stroke-linecap="round">
      <path d="M 150 540 L 150 450 L 240 450"/>
      <path d="M 930 540 L 930 450 L 840 450"/>
      <path d="M 150 1280 L 150 1370 L 240 1370"/>
      <path d="M 930 1280 L 930 1370 L 840 1370"/>
    </g>
  </svg>`
  const laserSvg = `
  <svg width="760" height="44" viewBox="0 0 760 44" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="lg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#10B981" stop-opacity="0"/>
        <stop offset="50%" stop-color="#34D399" stop-opacity="0.95"/>
        <stop offset="100%" stop-color="#10B981" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect width="760" height="44" fill="url(#lg)"/>
    <rect y="19" width="760" height="6" rx="3" fill="#A7F3D0"/>
  </svg>`
  await sharp(Buffer.from(reticleSvg)).png().toFile(outReticle)
  await sharp(Buffer.from(laserSvg)).png().toFile(outLaser)
}

async function buildBrandEndcardPng(brand: BrandConfig, outPath: string) {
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
    <g transform="translate(432, 480)">
      <polygon points="108,8 198,58 198,162 108,212 18,162 18,58" fill="#0B1F17" stroke="#10B981" stroke-width="18" stroke-linejoin="round"/>
      <text x="108" y="142" font-family="Arial, Helvetica, sans-serif" font-size="108" font-weight="900" fill="#10B981" text-anchor="middle">S</text>
    </g>
    <text x="${WIDTH / 2}" y="810" font-family="Arial, Helvetica, sans-serif" font-size="98" font-weight="900" text-anchor="middle"><tspan fill="#FFFFFF">Scan</tspan><tspan fill="#10B981">Safe 2.0</tspan></text>
    <text x="${WIDTH / 2}" y="890" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="800" fill="#34D399" text-anchor="middle">scansafe.co.in</text>
    <text x="${WIDTH / 2}" y="966" font-family="Arial, Helvetica, sans-serif" font-size="31" font-weight="600" fill="#CBD5E1" text-anchor="middle">${escapeXml(brand.tagline)}</text>
    <g transform="translate(170, 1038)">
      <rect width="740" height="58" rx="29" fill="#081611" stroke="#10B981" stroke-opacity="0.5" stroke-width="1.5"/>
      <text x="370" y="37" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="800" fill="#94A3B8" text-anchor="middle" letter-spacing="1.5">BARCODE-FREE OCR  •  JAIN  •  EGGLESS  •  VEGAN</text>
    </g>
    <g transform="translate(220, 1140)">
      <rect width="640" height="88" rx="44" fill="#10B981"/>
      <text x="320" y="56" font-family="Arial, Helvetica, sans-serif" font-size="29" font-weight="900" fill="#030507" text-anchor="middle">LINK IN BIO — SCAN SMARTER</text>
    </g>
  </svg>`
  await sharp(Buffer.from(svg)).png().toFile(outPath)
}

async function buildBottomCaptions(
  storyboard: StoryboardDocument,
  audioMaster: AudioMasterResult,
  workDir: string
): Promise<Array<{ pngPath: string; start: number; end: number }>> {
  const chunks: Array<{ pngPath: string; start: number; end: number }> = []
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
    for (let w = 0; w < words.length; w += 4) groups.push(words.slice(w, w + 4))
    const totalChars = groups.reduce((acc, g) => acc + g.join(' ').length, 0) || 1
    let cursor = timing.startTime
    const usableSpeech = Math.max(0.7, timing.speechDurationSeconds)

    for (const group of groups) {
      const phrase = group.join(' ')
      const dur = (phrase.length / totalChars) * usableSpeech
      const start = Number(cursor.toFixed(3))
      const end = Number(Math.min(timing.endTime, cursor + dur).toFixed(3))
      cursor = end
      if (end - start < 0.15) continue
      idx += 1
      const pngPath = path.join(workDir, `hcap_${idx}.png`)

      const tspans = group
        .map(word => {
          const clean = escapeXml(word)
          const lower = word.toLowerCase().replace(/[^a-z0-9./-]/g, '')
          let fill = '#FFFFFF'
          if (['scansafe', '2.0', 'scansafe.co.in', 'eggless', 'vegan', 'jain', '92', '94', '96', '98'].includes(lower)) {
            fill = '#34D399'
          } else if (['24', '25', '28', '29', '30', '31', '34', '35', '36', '42', '44', '45', '46', 'e631', 'e319', 'not'].includes(lower)) {
            fill = '#F87171'
          }
          return `<tspan fill="${fill}">${clean}</tspan>`
        })
        .join('<tspan fill="#FFFFFF">&#160;</tspan>')

      const estWidth = Math.min(960, Math.max(360, phrase.length * 29 + 120))
      const pillX = (WIDTH - estWidth) / 2
      const pillY = 1555

      const svg = `
      <svg width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id="sh" x="-10%" y="-20%" width="120%" height="150%">
            <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000000" flood-opacity="0.78"/>
          </filter>
        </defs>
        <g filter="url(#sh)">
          <rect x="${pillX}" y="${pillY}" width="${estWidth}" height="104" rx="26" fill="#080D14" fill-opacity="0.88" stroke="#10B981" stroke-opacity="0.5" stroke-width="2"/>
          <text x="${WIDTH / 2}" y="${pillY + 67}" xml:space="preserve" font-family="Arial, Helvetica, sans-serif" font-size="42" font-weight="900" text-anchor="middle">${tspans}</text>
        </g>
      </svg>`
      await sharp(Buffer.from(svg)).png().toFile(pngPath)
      chunks.push({ pngPath, start, end })
    }
  }
  return chunks
}

/**
 * Renders 1080x1920 @ 60FPS hybrid Reel combining Desktop/ads live Veo video clips
 * with pixel-sharp ScanSafe 2.0 UI overlays, clean Step captions, and -14 LUFS AI audio.
 */
export async function renderHybridClipReel(params: {
  runId: string
  clip: HybridClipEntry
  brand: BrandConfig
  workDir: string
  outVideoPath: string
}): Promise<{
  storyboard: StoryboardDocument
  storyboardPath: string
  durationSeconds: number
  fileSizeBytes: number
}> {
  const { runId, clip, brand, workDir, outVideoPath } = params

  // 1. Generate storyboard & master -14 LUFS voiceover + ducked music
  const { storyboard, storyboardPath } = buildHybridStoryboard(runId, clip, brand)
  const audioMaster = await buildMasterAudio(storyboard, brand, workDir)

  storyboard.targetDurationSeconds = audioMaster.totalDurationSeconds
  storyboard.scenes = storyboard.scenes.map((scene, i) => ({
    ...scene,
    startTime: audioMaster.sceneTimings[i].startTime,
    endTime: audioMaster.sceneTimings[i].endTime,
    durationSeconds: audioMaster.sceneTimings[i].durationSeconds,
  }))
  fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf-8')

  // 2. Build crisp overlay assets
  const reticlePng = path.join(workDir, 'reticle.png')
  const laserPng = path.join(workDir, 'laser.png')
  await buildScanReticleAndLaserPng(reticlePng, laserPng)

  const phoneOverlayPng = path.join(workDir, 'phone_ui.png')
  await buildScanSafePhoneScreenPng(clip, phoneOverlayPng)

  const swapBadgePng = path.join(workDir, 'swap_badge.png')
  await buildSmartSwapBadgePng(clip, swapBadgePng)

  const endcardPng = path.join(workDir, 'endcard.png')
  await buildBrandEndcardPng(brand, endcardPng)

  // 3. Render each of the 5 beats at 1080x1920 @ 60FPS
  const windows = [clip.presenterHook, clip.povScan, clip.povPhone, clip.swapAction]
  const sceneVideoPaths: string[] = []

  for (let i = 0; i < 5; i++) {
    const dur = audioMaster.sceneTimings[i].durationSeconds
    const frameCount = Math.max(1, Math.round(dur * FPS))
    const exactDur = (frameCount / FPS).toFixed(3)
    const sceneMp4 = path.join(workDir, `hybrid_scene_${i + 1}.mp4`)

    if (i === 4) {
      // Scene 5: ScanSafe 2.0 Hexagon Endcard with smooth 60FPS zoom-in
      const args = [
        '-y',
        '-i',
        endcardPng,
        '-filter_complex',
        `[0:v]scale=2160:3840:flags=lanczos,zoompan=z='1.08-0.08*min(1,on/24)':d=${frameCount}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=${WIDTH}x${HEIGHT}:fps=${FPS},format=yuv420p[vout]`,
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
        sceneMp4,
      ]
      execFileSync('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
      sceneVideoPaths.push(sceneMp4)
      continue
    }

    const win = windows[i]
    const clipLen = Math.max(0.5, win.end - win.start)
    // Match video segment playback speed cleanly to spoken beat length (no awkward freezes)
    const ptsFactor = Number((dur / clipLen).toFixed(4))

    const stepPng = path.join(workDir, `step_${i + 1}.png`)
    await buildStepCaptionPng(clip.stepCaptions[i], stepPng)

    const args: string[] = ['-y', '-ss', win.start.toFixed(2), '-t', clipLen.toFixed(2), '-i', win.clipPath]
    // Top-left 86% crop (offset 2%) completely removes the Veo bottom-right star watermark, then upscales to 1080x1920 @ 60FPS
    let filter = `[0:v]setpts=${ptsFactor}*PTS,fps=${FPS},crop=iw*0.86:ih*0.86:iw*0.02:ih*0.02,scale=${WIDTH}:${HEIGHT}:flags=lanczos[base]`
    let current = '[base]'

    if (i === 1) {
      // POV Label Scan: add viewfinder reticle + animated emerald laser sweep
      args.push('-i', reticlePng, '-loop', '1', '-t', exactDur, '-i', laserPng)
      filter += `;${current}[1:v]overlay=0:0:eof_action=repeat[ret];[ret][2:v]overlay=x=160:y='900+360*sin(2*PI*t/1.8)':shortest=1[lasered]`
      current = '[lasered]'
    } else if (i === 2) {
      // POV Phone Screen: composite crisp rotated ScanSafe 2.0 UI over garbled AI screen + subtle hand drift
      args.push('-i', phoneOverlayPng)
      const dx = clip.phoneBox.driftX || 0
      const dy = clip.phoneBox.driftY || 0
      const driftXExpr = dx !== 0 ? `${dx}*(t/${exactDur})` : '0'
      const driftYExpr = dy !== 0 ? `${dy}*(t/${exactDur})` : '0'
      filter += `;${current}[1:v]overlay=x='${driftXExpr}':y='${driftYExpr}':eof_action=repeat[phone]`
      current = '[phone]'
    } else if (i === 3) {
      // Smart Swap Action: slide-up clean Smart Swap pill card
      args.push('-i', swapBadgePng)
      filter += `;${current}[1:v]overlay=x=0:y='if(lt(t,0.35),180*pow(1-t/0.35,3),0)':eof_action=repeat[swapped]`
      current = '[swapped]'
    }

    // Add clean Step caption (last input)
    const stepInputIdx = i === 1 ? 3 : i === 2 || i === 3 ? 2 : 1
    args.push('-i', stepPng)
    filter += `;${current}[${stepInputIdx}:v]overlay=0:0:eof_action=repeat,format=yuv420p[vout]`

    args.push(
      '-filter_complex',
      filter,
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
      throw new Error(`FFmpeg hybrid beat ${i + 1} failed: ${stderr}`)
    }
    sceneVideoPaths.push(sceneMp4)
  }

  // 4. Concatenate all 5 60FPS beats
  const concatTxt = path.join(workDir, 'hybrid_concat.txt')
  fs.writeFileSync(
    concatTxt,
    sceneVideoPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
    'utf-8'
  )
  const baseConcat = path.join(workDir, 'hybrid_base.mp4')
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'concat', '-safe', '0', '-i', concatTxt, '-c', 'copy', baseConcat],
    { stdio: 'ignore' }
  )

  // 5. Burn bottom frosted-pill captions & mux -14 LUFS audio
  const captionChunks = await buildBottomCaptions(storyboard, audioMaster, workDir)
  const finalArgs: string[] = ['-y', '-i', baseConcat, '-i', audioMaster.masterAudioPath]
  let capFilter = ''
  let prev = '0:v'

  captionChunks.forEach((chunk, idx) => {
    const inputIdx = idx + 2
    finalArgs.push('-i', chunk.pngPath)
    const nextLabel = idx === captionChunks.length - 1 ? 'vcap' : `v${idx}`
    const expr = `[${inputIdx}:v]overlay=0:0:eof_action=repeat:enable='between(t,${chunk.start.toFixed(3)},${chunk.end.toFixed(3)})'[${nextLabel}]`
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
    throw new Error(`FFmpeg hybrid master encode failed: ${stderr}`)
  }

  const stat = fs.statSync(outVideoPath)
  return {
    storyboard,
    storyboardPath,
    durationSeconds: audioMaster.totalDurationSeconds,
    fileSizeBytes: stat.size,
  }
}
