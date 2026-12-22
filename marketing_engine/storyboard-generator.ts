import fs from 'fs'
import path from 'path'
import { BrandConfig, ProductCatalogItem, StoryboardDocument, StoryboardScene } from './types'
import { STORYBOARDS_DIR } from './state-manager'

function getEnvVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name]
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return undefined
  const content = fs.readFileSync(envPath, 'utf-8')
  const match = content.match(new RegExp(`^${name}=(.+)$`, 'm'))
  return match?.[1]?.trim().replace(/^["']|["']$/g, '')
}

function stripEmojis(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}]/gu, '')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function cleanMultilineText(text: string): string {
  return text
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE00}-\u{FEFF}]/gu, '')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
}

function buildChallengeStoryboard(
  runId: string,
  product: ProductCatalogItem,
  brand: BrandConfig
): StoryboardDocument {
  const ranked = product.rankedItems || []
  const top = ranked[0] || { shortName: 'Real Juice', score: 70 }
  const mid = ranked[2] || { shortName: 'Dairy Milk', score: 48 }
  const low = ranked[ranked.length - 1] || { shortName: 'Sting Energy', score: 24 }

  const scenes: StoryboardScene[] = [
    {
      sceneNumber: 1,
      phase: 'HOOK',
      speaker: 'male',
      durationSeconds: 3.5,
      startTime: 0,
      endTime: 3.5,
      voiceoverText: `We have got just 200 rupees today. Only groceries we actually buy!`,
      visualPrompt: `Bright supermarket aisle with two young Indian creators pushing an emerald green ScanSafe cart.`,
      onScreenCaption: `Rs. 200 Grocery Challenge`,
      transitionStyle: 'cut',
      overlayMode: 'challenge_intro',
    },
    {
      sceneNumber: 2,
      phase: 'PROBLEM',
      speaker: 'female',
      durationSeconds: 4.5,
      startTime: 3.5,
      endTime: 8.0,
      voiceoverText: `No health section, just everyday snacks. Which one will score highest?`,
      visualPrompt: `Two young Indian creators in supermarket snack aisle holding up 5 everyday snacks and drinks.`,
      onScreenCaption: `Which One Will Score Highest?`,
      transitionStyle: 'cut',
      overlayMode: 'challenge_lineup',
    },
    {
      sceneNumber: 3,
      phase: 'DEMO_SOLUTION',
      speaker: 'male',
      durationSeconds: 7.5,
      startTime: 8.0,
      endTime: 15.5,
      voiceoverText: `First scan! ${low.shortName} scores ${low.score}. ${top.shortName} hits ${top.score}. And ${mid.shortName} gets ${mid.score}.`,
      visualPrompt: `3-panel vertical stacked montage scanning everyday products on ScanSafe mobile app.`,
      onScreenCaption: `Live ScanSafe Scores`,
      transitionStyle: 'zoom_in',
      overlayMode: 'split_scan_montage',
    },
    {
      sceneNumber: 4,
      phase: 'TRUST_BENEFIT',
      speaker: 'female',
      durationSeconds: 5.5,
      startTime: 15.5,
      endTime: 21.0,
      voiceoverText: `Wait, some really surprised us! Here is the final ScanSafe ranking.`,
      visualPrompt: `Two creators peeking excitedly on left and right of a centered dark-mode Final Ranking leaderboard phone.`,
      onScreenCaption: `Final Ranking`,
      transitionStyle: 'slide_left',
      overlayMode: 'final_ranking',
    },
    {
      sceneNumber: 5,
      phase: 'CTA',
      speaker: 'male',
      durationSeconds: 4.0,
      startTime: 21.0,
      endTime: 25.0,
      voiceoverText: `Scan your groceries free at scansafe dot co dot in. Comment what to scan next!`,
      visualPrompt: `Clean dark slate endcard with ScanSafe green hexagon logo, scansafe.co.in, and episode prompt.`,
      onScreenCaption: `scansafe.co.in`,
      transitionStyle: 'crossfade',
      overlayMode: 'brand_endcard',
    },
  ]

  return {
    runId,
    createdAt: new Date().toISOString(),
    productId: product.id,
    productName: product.name,
    targetDurationSeconds: 25.0,
    scenes,
    fullVoiceoverText: scenes.map(s => s.voiceoverText).join(' '),
    youtubeMetadata: {
      title: `Rs.200 Grocery Challenge! #shorts`,
      description: `We spent Rs.200 on 5 everyday Indian groceries and scanned them live with ScanSafe (${brand.websiteUrl})!\n\nFinal Ranking:\n${ranked.map((r, idx) => `#${idx + 1} ${r.name}: ${r.score}/100 (${r.tag})`).join('\n')}\n\nScan any food pack in 2 seconds without barcodes at ${brand.websiteUrl}\n\n#shorts #ScanSafe #GroceryChallenge #FoodTruth #CleanEatingIndia`,
      tags: ['ScanSafe', 'GroceryChallenge', 'FoodScanner', 'CleanEatingIndia', 'Shorts', 'LabelCheck'],
      pinnedComment: `Which 5 supermarket items should we test in the next Rs.200 Challenge? Comment below and scan yours free at ${brand.websiteUrl}!`,
    },
    instagramMetadata: {
      caption: `Rs.200 Supermarket Challenge -- 5 everyday groceries, zero health-aisle picks. Which one scored highest on ScanSafe?\n\n${ranked.map((r, idx) => `#${idx + 1} ${r.shortName} - ${r.score}/100`).join('\n')}\n\nScan your groceries in 2 seconds (no barcode needed) at ${brand.websiteUrl} -- link in bio.`,
      hashtags: ['#ScanSafe', '#GroceryChallenge', '#FoodTruth', '#ReadTheLabel', '#CleanEatingIndia', '#HealthySwaps', '#FoodScanner'],
      pinnedComment: `Comment your favorite snacks for Episode 2! Try ScanSafe free at ${brand.websiteUrl}`,
    },
  }
}

function buildFallbackStoryboard(
  runId: string,
  product: ProductCatalogItem,
  brand: BrandConfig
): StoryboardDocument {
  const topFlag = product.flaggedIngredients[0]
  const jainLabel = product.dietaryAlerts?.jain.label || 'JAIN CHECK'
  const veganLabel = product.dietaryAlerts?.vegan.label || 'VEGAN CHECK'
  const scenes: StoryboardScene[] = [
    {
      sceneNumber: 1,
      phase: 'HOOK',
      durationSeconds: 3.5,
      startTime: 0,
      endTime: 3.5,
      voiceoverText: product.hookAngle,
      visualPrompt: `Faceless 9:16 dark obsidian motion-graphics hook card for ${product.shortTitle} with animated warning badge.`,
      onScreenCaption: stripEmojis(product.shortTitle),
      transitionStyle: 'cut',
      overlayMode: 'faceless_hook',
    },
    {
      sceneNumber: 2,
      phase: 'PROBLEM',
      durationSeconds: 6.5,
      startTime: 3.5,
      endTime: 10.0,
      voiceoverText: `ScanSafe 2.0 OCR reads the fine print and spots ${topFlag?.name || 'hidden additives'}.`,
      visualPrompt: `Faceless 9:16 live OCR scanner sweeping emerald laser across printed ingredient list for ${product.shortTitle}.`,
      onScreenCaption: `OCR Flag: ${topFlag?.name || 'Additives'}`,
      transitionStyle: 'crossfade',
      overlayMode: 'faceless_ocr_scan',
    },
    {
      sceneNumber: 3,
      phase: 'DEMO_SOLUTION',
      durationSeconds: 10.0,
      startTime: 10.0,
      endTime: 20.0,
      voiceoverText: `Score: ${product.healthScore} out of 100. Instant dietary cards flag ${jainLabel} and ${veganLabel}.`,
      visualPrompt: `Faceless 9:16 ScanSafe 2.0 animated mobile UI showing ${product.healthScore}/100 score ring and Jain, Eggless, and Vegan alert cards.`,
      onScreenCaption: `Jain, Eggless & Vegan Alerts`,
      transitionStyle: 'zoom_in',
      overlayMode: 'scansafe2_dietary_report',
    },
    {
      sceneNumber: 4,
      phase: 'TRUST_BENEFIT',
      durationSeconds: 4.5,
      startTime: 20.0,
      endTime: 24.5,
      voiceoverText: `Switch to ${product.smartSwap.name} at ${product.smartSwap.score}. Zero barcodes needed.`,
      visualPrompt: `Faceless 9:16 animated Smart Swap comparison card jumping from ${product.healthScore} to ${product.smartSwap.score}.`,
      onScreenCaption: `Smart Swap: ${product.smartSwap.score}/100`,
      transitionStyle: 'slide_left',
      overlayMode: 'faceless_smart_swap',
    },
    {
      sceneNumber: 5,
      phase: 'CTA',
      durationSeconds: 4.0,
      startTime: 24.5,
      endTime: 28.5,
      voiceoverText: `Check link in bio or visit scansafe dot co dot in. Scan smarter today.`,
      visualPrompt: `Minimal obsidian #030507 ScanSafe 2.0 animated hexagon endcard with scansafe.co.in CTA.`,
      onScreenCaption: `scansafe.co.in`,
      transitionStyle: 'crossfade',
      overlayMode: 'brand_endcard',
    },
  ]

  const cleanProductTitle = stripEmojis(product.shortTitle)
  const ytTitleHook =
    product.healthScore < 50
      ? `${cleanProductTitle}: ${product.healthScore}/100 Alert! #shorts`
      : `${cleanProductTitle} in 2 Secs! #shorts`

  return {
    runId,
    createdAt: new Date().toISOString(),
    productId: product.id,
    productName: product.name,
    targetDurationSeconds: 28.5,
    scenes,
    fullVoiceoverText: scenes.map(s => s.voiceoverText).join(' '),
    youtubeMetadata: {
      title: ytTitleHook.slice(0, 95),
      description: `${product.hookAngle}\n\nScanSafe analyzed ${product.name} (${product.healthScore}/100) using ${product.scanSafeFeatureHighlighted}.\n\nFlagged: ${product.flaggedIngredients.map(i => `${i.name} (${i.status})`).join(', ')}.\nClean Smart Swap: ${product.smartSwap.name} (${product.smartSwap.score}/100).\n\nScan any food label in 2 seconds without barcodes at ${brand.websiteUrl}\n\n#shorts #ScanSafe #FoodLabels #CleanEating #IngredientCheck`,
      tags: ['ScanSafe', 'FoodScanner', 'IngredientCheck', 'CleanEating', 'FoodTruth', 'Shorts', product.category],
      pinnedComment: `Which packaged food in your kitchen should ScanSafe audit next? Drop the name below and scan any pack free at ${brand.websiteUrl}`,
    },
    instagramMetadata: {
      caption: `Stop guessing what is on the back of your ${cleanProductTitle}.\n\nScanSafe scored it ${product.healthScore}/100 using ${product.scanSafeFeatureHighlighted} — flagging ${product.flaggedIngredients.map(f => f.name).join(', ')}.\n\nTry a cleaner swap: ${product.smartSwap.name} (${product.smartSwap.score}/100).\n\nScan any food pack in 2 seconds (no barcode needed) at ${brand.websiteUrl} — link in bio.`,
      hashtags: ['#ScanSafe', '#FoodTruth', '#ReadTheLabel', '#CleanEatingIndia', '#UltraProcessedFood', '#HealthySwaps', '#IngredientAlert', '#FoodScanner'],
      pinnedComment: `What snack is sitting in your kitchen right now? Comment the brand name and test it at ${brand.websiteUrl}!`,
    },
  }
}

export async function generateStoryboard(
  runId: string,
  product: ProductCatalogItem,
  brand: BrandConfig
): Promise<{ storyboard: StoryboardDocument; storyboardPath: string }> {
  const apiKey = getEnvVar('GEMINI_API_KEY')
  let storyboard: StoryboardDocument | null = null

  if (product.type === 'challenge') {
    storyboard = buildChallengeStoryboard(runId, product, brand)
    if (!fs.existsSync(STORYBOARDS_DIR)) fs.mkdirSync(STORYBOARDS_DIR, { recursive: true })
    const storyboardPath = path.join(STORYBOARDS_DIR, `${runId}_storyboard.json`)
    fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf-8')
    return { storyboard, storyboardPath }
  }

  if (apiKey) {
    try {
      const prompt = `You are a senior short-form video growth strategist for ${brand.brandName} (${brand.websiteUrl}).
Target Audience: ${brand.targetAudience}
Brand Tagline: ${brand.tagline}
Brand Colors: primary emerald ${brand.colors.primary}, obsidian ${brand.colors.background}, alert red ${brand.colors.danger}.

Product / Use-Case Today:
${JSON.stringify(product, null, 2)}

Write a punchy 25-28 second 100% faceless motion-graphics vertical Reel/Short storyboard (MAXIMUM 30 seconds total!) for ScanSafe 2.0.
STRICT RULES:
1. Exactly 5 scenes matching these phases in order (100% faceless motion graphics — NO people/faces):
   - Scene 1: "HOOK" (3-4s, 0-3.5s): Scroll-stop pain-point or bold question for mobile preview. overlayMode: "faceless_hook"
   - Scene 2: "PROBLEM" (5-7s): Real-world risk hidden in tiny back-of-pack ingredients caught by ScanSafe 2.0 OCR. overlayMode: "faceless_ocr_scan"
   - Scene 3: "DEMO_SOLUTION" (9-11s): ScanSafe 2.0 score (${product.healthScore}/100) + Jain, Eggless & Vegan dietary alert cards + flagged additives. overlayMode: "scansafe2_dietary_report"
   - Scene 4: "TRUST_BENEFIT" (4-5s): Clean Smart Swap (${product.smartSwap.name}, ${product.smartSwap.score}/100) + credibility highlight (${product.trustPoint}). overlayMode: "faceless_smart_swap"
   - Scene 5: "CTA" (3.5-4.5s): Clear CTA ("Check link in bio / Visit scansafe dot co dot in — Scan smarter today"). overlayMode: "brand_endcard"
2. Total sum of durationSeconds MUST be between 24 and 28 seconds (never exceed 29).
3. Keep voiceoverText super tight and punchy: MAXIMUM 52 WORDS TOTAL across all 5 scenes combined (around 8-12 words per scene) so spoken audio naturally finishes in 24-28 seconds! Write "scansafe dot co dot in" in voiceoverText so TTS pronounces the domain cleanly. Do NOT put emojis in voiceoverText or onScreenCaption.
4. For YouTube Shorts title: Put the scroll-stop hook in the FIRST 30 characters and include #shorts (max 90 chars total).
5. Include engaging pinnedComment questions for both YouTube and Instagram.

Return ONLY valid JSON with this exact structure:
{
  "scenes": [
    {
      "sceneNumber": 1,
      "phase": "HOOK",
      "durationSeconds": 3.5,
      "voiceoverText": "...",
      "visualPrompt": "...",
      "onScreenCaption": "...",
      "transitionStyle": "cut",
      "overlayMode": "ugc_hook"
    }
  ],
  "youtubeMetadata": {
    "title": "...",
    "description": "...",
    "tags": ["..."],
    "pinnedComment": "..."
  },
  "instagramMetadata": {
    "caption": "...",
    "hashtags": ["#ScanSafe"],
    "pinnedComment": "..."
  }
}`

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.7,
              responseMimeType: 'application/json',
            },
          }),
        }
      )

      if (res.ok) {
        const data = await res.json()
        const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text
        if (rawText) {
          const parsed = JSON.parse(rawText)
          if (Array.isArray(parsed.scenes) && parsed.scenes.length === 5) {
            let cursor = 0
            let total = parsed.scenes.reduce((acc: number, s: any) => acc + Number(s.durationSeconds || 5), 0)
            const scale = total > 29.0 ? 28.5 / total : total < 24.0 ? 26.5 / total : 1

            const facelessModes = [
              'faceless_hook',
              'faceless_ocr_scan',
              'scansafe2_dietary_report',
              'faceless_smart_swap',
              'brand_endcard',
            ] as const

            const scenes: StoryboardScene[] = parsed.scenes.map((s: any, idx: number) => {
              const dur = Number((Number(s.durationSeconds || 5) * scale).toFixed(2))
              const start = Number(cursor.toFixed(2))
              cursor += dur
              return {
                sceneNumber: idx + 1,
                phase: s.phase || (['HOOK', 'PROBLEM', 'DEMO_SOLUTION', 'TRUST_BENEFIT', 'CTA'][idx] as any),
                durationSeconds: dur,
                startTime: start,
                endTime: Number(cursor.toFixed(2)),
                voiceoverText: stripEmojis(String(s.voiceoverText || '')).replace(/scansafe\.co\.in/gi, 'scansafe dot co dot in'),
                visualPrompt: String(s.visualPrompt || ''),
                onScreenCaption: stripEmojis(String(s.onScreenCaption || '')),
                transitionStyle: s.transitionStyle || 'crossfade',
                overlayMode: facelessModes[idx],
              }
            })

            const rawTitle = stripEmojis(String(parsed.youtubeMetadata?.title || `${product.shortTitle} Score Alert! #shorts`))
            const ytTitle = rawTitle.toLowerCase().includes('#shorts')
              ? rawTitle.slice(0, 95)
              : `${rawTitle.slice(0, 86)} #shorts`

            storyboard = {
              runId,
              createdAt: new Date().toISOString(),
              productId: product.id,
              productName: product.name,
              targetDurationSeconds: Number(cursor.toFixed(2)),
              scenes,
              fullVoiceoverText: scenes.map(s => s.voiceoverText).join(' '),
              youtubeMetadata: {
                title: ytTitle,
                description: cleanMultilineText(String(parsed.youtubeMetadata?.description || '')),
                tags: Array.isArray(parsed.youtubeMetadata?.tags) ? parsed.youtubeMetadata.tags : ['ScanSafe', 'Shorts'],
                pinnedComment: stripEmojis(String(parsed.youtubeMetadata?.pinnedComment || '')),
              },
              instagramMetadata: {
                caption: cleanMultilineText(String(parsed.instagramMetadata?.caption || '')),
                hashtags: Array.isArray(parsed.instagramMetadata?.hashtags) ? parsed.instagramMetadata.hashtags : ['#ScanSafe'],
                pinnedComment: stripEmojis(String(parsed.instagramMetadata?.pinnedComment || '')),
              },
            }
          }
        }
      }
    } catch (err: any) {
      console.warn(`⚠️ Gemini storyboard generation fallback triggered: ${err.message}`)
    }
  }

  if (!storyboard) {
    storyboard = buildFallbackStoryboard(runId, product, brand)
  }

  if (!fs.existsSync(STORYBOARDS_DIR)) fs.mkdirSync(STORYBOARDS_DIR, { recursive: true })
  const storyboardPath = path.join(STORYBOARDS_DIR, `${runId}_storyboard.json`)
  fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf-8')
  return { storyboard, storyboardPath }
}
