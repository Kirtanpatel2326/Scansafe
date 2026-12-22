import fs from 'fs'
import path from 'path'
import {
  OUTPUT_DIR,
  TEMP_DIR,
  appendHistory,
  ensureDirectories,
  loadBrandConfig,
  markProductFeatured,
  selectNextHybridClip,
  selectNextProduct,
} from './state-manager'
import { generateStoryboard } from './storyboard-generator'
import { buildMasterAudio } from './audio-engine'
import { renderMasterVideo } from './video-engine'
import { renderHybridClipReel } from './hybrid-engine'
import { getValidYouTubeAccessToken, uploadYouTubeShort } from './publishers/youtube'
import { checkInstagramTokenHealth, publishInstagramReel } from './publishers/instagram'
import { triggerEngineAlert } from './alerts'
import { DailyState, HistoryRecord, StoryboardDocument } from './types'

export async function runDailyEngine(options: {
  dryRun?: boolean
  keepVideo?: boolean
  forcedProductId?: string
  forcedClipId?: string
  engineMode?: 'hybrid_clips' | 'faceless'
} = {}) {
  ensureDirectories()
  const brand = loadBrandConfig()
  const runId = `scansafe_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`
  const workDir = path.join(TEMP_DIR, runId)
  fs.mkdirSync(workDir, { recursive: true })

  const outVideoPath = path.join(OUTPUT_DIR, `${runId}.mp4`)
  const mode = options.engineMode || (options.forcedProductId ? 'faceless' : 'hybrid_clips')

  console.log('\n======================================================================')
  console.log(`🎬 SCANSAFE 24/7 SHORT-FORM VIDEO ENGINE (${options.dryRun ? 'DRY RUN' : 'LIVE'} | ${mode.toUpperCase()})`)
  console.log(`🆔 Run ID: ${runId}`)
  console.log('======================================================================\n')

  try {
    let itemId = ''
    let itemName = ''
    let itemShortTitle = ''
    let state: DailyState
    let storyboard: StoryboardDocument
    let storyboardPath = ''
    let videoRes: { videoPath: string; durationSeconds: number; fileSizeBytes: number }

    if (mode === 'hybrid_clips') {
      const selected = selectNextHybridClip(options.forcedClipId)
      const clip = selected.clip
      state = selected.state
      itemId = clip.id
      itemName = clip.productName
      itemShortTitle = clip.shortTitle

      console.log(`📦 [1/4] Selected Clip (Cycle #${state.cycleNumber}): ${clip.productName} [${clip.filename}]`)
      const hybridOut = await renderHybridClipReel({
        runId,
        clip,
        brand,
        workDir,
        outVideoPath,
      })
      storyboard = hybridOut.storyboard
      storyboardPath = hybridOut.storyboardPath
      videoRes = {
        videoPath: outVideoPath,
        durationSeconds: hybridOut.durationSeconds,
        fileSizeBytes: hybridOut.fileSizeBytes,
      }
      console.log(`📝 [2/4] Storyboard saved: ${storyboardPath}`)
      console.log(
        `🎞️ [3/4] Hybrid 1080x1920 @ 60FPS MP4 ready: ${videoRes.videoPath} (${videoRes.durationSeconds.toFixed(2)}s, ${(videoRes.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`
      )
    } else {
      // 1. Select unfeatured product (zero repetition until full catalog cycles)
      const selected = selectNextProduct(options.forcedProductId)
      const product = selected.product
      state = selected.state
      itemId = product.id
      itemName = product.name
      itemShortTitle = product.shortTitle
      console.log(`📦 [1/5] Selected Product (Cycle #${state.cycleNumber}): ${product.name} [${product.id}]`)

      // 2. Generate AI Script + Scene-by-Scene Storyboard (<= 30s)
      const sb = await generateStoryboard(runId, product, brand)
      storyboard = sb.storyboard
      storyboardPath = sb.storyboardPath
      console.log(`📝 [2/5] Storyboard saved: ${storyboardPath} (target ${storyboard.targetDurationSeconds}s)`)

      // 3. Build Master Audio (TTS + Ducked Music + -14 LUFS)
      const audioMaster = await buildMasterAudio(storyboard, brand, workDir)
      console.log(`🎙️ [3/5] Master Audio ready (${audioMaster.totalDurationSeconds.toFixed(2)}s, -14 LUFS)`)

      // Sync storyboard scene timings to exact spoken audio durations & update storyboard.json
      storyboard.targetDurationSeconds = audioMaster.totalDurationSeconds
      storyboard.scenes = storyboard.scenes.map((scene, i) => ({
        ...scene,
        startTime: audioMaster.sceneTimings[i].startTime,
        endTime: audioMaster.sceneTimings[i].endTime,
        durationSeconds: audioMaster.sceneTimings[i].durationSeconds,
      }))
      fs.writeFileSync(storyboardPath, JSON.stringify(storyboard, null, 2), 'utf-8')

      // 4. Render 1080x1920 @ 60FPS CRF 14 Master Video
      videoRes = await renderMasterVideo(storyboard, product, brand, audioMaster, workDir, outVideoPath)
      console.log(
        `🎞️ [4/5] Rendered 1080x1920 @ 60FPS MP4: ${videoRes.videoPath} (${videoRes.durationSeconds.toFixed(2)}s, ${(videoRes.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB)`
      )
    }

    if (videoRes.durationSeconds > 30.0) {
      throw new Error(`Rendered duration ${videoRes.durationSeconds}s exceeded 30s hard limit!`)
    }

    // 5. Publish (unless --dry-run)
    let ytResult: HistoryRecord['youtube']
    let igResult: HistoryRecord['instagram']
    let bothSucceeded = false

    if (options.dryRun) {
      console.log('🧪 [5/5] Dry-run enabled — skipping Instagram & YouTube uploads for visual verification.')
    } else {
      console.log('🚀 [5/5] Publishing to YouTube Shorts & Instagram Reels...')
      const [yt, ig] = await Promise.all([
        uploadYouTubeShort({
          videoPath: videoRes.videoPath,
          title: storyboard.youtubeMetadata.title,
          description: storyboard.youtubeMetadata.description,
          tags: storyboard.youtubeMetadata.tags,
          pinnedComment: storyboard.youtubeMetadata.pinnedComment,
        }),
        publishInstagramReel({
          localVideoPath: videoRes.videoPath,
          caption: storyboard.instagramMetadata.caption,
          hashtags: storyboard.instagramMetadata.hashtags,
          pinnedComment: storyboard.instagramMetadata.pinnedComment,
        }),
      ])

      ytResult = yt
      igResult = ig
      bothSucceeded = Boolean(yt.success && ig.success)

      if (!bothSucceeded) {
        const ytAuth = await getValidYouTubeAccessToken()
        const igAuth = await checkInstagramTokenHealth()
        const actions: string[] = []
        if (!yt.success) actions.push(`YouTube: ${yt.error}`)
        if (!ig.success) actions.push(`Instagram: ${ig.error}`)

        await triggerEngineAlert({
          health: yt.authError || ig.authError ? 'AUTH_REQUIRED' : 'ERROR',
          title: 'ScanSafe Publishing Alert',
          message: actions.join(' | '),
          runId,
          mode: 'live',
          actionRequired: actions,
          tokenStatus: {
            youtube: ytAuth.status,
            instagram: igAuth.status,
          },
        })
      }
    }

    // Cleanup temporary scene workDir immediately
    fs.rmSync(workDir, { recursive: true, force: true })

    // Auto-delete large output MP4 only when both live uploads succeeded (or if not keepVideo in live mode)
    let cleanupCompleted = false
    if (!options.dryRun && bothSucceeded && !options.keepVideo) {
      if (fs.existsSync(outVideoPath)) {
        fs.unlinkSync(outVideoPath)
      }
      cleanupCompleted = true
      console.log('🧹 Auto-deleted output MP4 and temp scenes after dual-platform upload success.')
    }

    // Persist rotation & history
    if (!options.dryRun && bothSucceeded) {
      markProductFeatured(state, itemId, 'live')
    } else if (options.dryRun) {
      state.totalDryRuns += 1
      fs.writeFileSync(
        path.join(process.cwd(), 'marketing_engine', 'state', 'daily_state.json'),
        JSON.stringify(state, null, 2),
        'utf-8'
      )
    }

    const record: HistoryRecord = {
      runId,
      date: new Date().toISOString().slice(0, 10),
      timestamp: new Date().toISOString(),
      mode: options.dryRun ? 'dry_run' : 'live',
      engineMode: mode === 'hybrid_clips' ? 'hybrid_clips' : 'faceless',
      cycleNumber: state.cycleNumber,
      productId: itemId,
      productName: itemName,
      durationSeconds: videoRes.durationSeconds,
      storyboardPath,
      videoPath: cleanupCompleted ? undefined : outVideoPath,
      youtube: ytResult,
      instagram: igResult,
      cleanupCompleted,
    }
    appendHistory(record)

    if (options.dryRun || bothSucceeded) {
      await triggerEngineAlert({
        health: 'OK',
        title: 'ScanSafe Reel Ready',
        message: options.dryRun
          ? `Demo rendered (${videoRes.durationSeconds.toFixed(2)}s) for ${itemShortTitle} at ${outVideoPath}`
          : `Published ${itemShortTitle} to YouTube Shorts & Instagram Reels.`,
        runId,
        mode: options.dryRun ? 'dry_run' : 'live',
      })
    }

    return record
  } catch (err: any) {
    fs.rmSync(workDir, { recursive: true, force: true })
    await triggerEngineAlert({
      health: 'ERROR',
      title: 'ScanSafe Engine Failure',
      message: err.message || 'Unknown pipeline error',
      runId,
      mode: options.dryRun ? 'dry_run' : 'live',
      actionRequired: [err.message || 'Inspect logs'],
    })
    throw err
  }
}

if (require.main === module) {
  const args = process.argv.slice(2)
  const dryRun = args.includes('--dry-run')
  const keepVideo = args.includes('--keep-video') || dryRun
  const pIdx = args.indexOf('--product')
  const forcedProductId = pIdx !== -1 ? args[pIdx + 1] : undefined
  const cIdx = args.indexOf('--clip')
  const forcedClipId = cIdx !== -1 ? args[cIdx + 1] : undefined
  const mArg = args.find(a => a.startsWith('--mode='))?.split('=')[1]
  const engineMode =
    mArg === 'faceless'
      ? 'faceless'
      : mArg === 'hybrid' || mArg === 'hybrid_clips'
      ? 'hybrid_clips'
      : undefined

  runDailyEngine({ dryRun, keepVideo, forcedProductId, forcedClipId, engineMode }).catch(err => {
    console.error('❌ Run failed:', err)
    process.exit(1)
  })
}
