import fs from 'fs'
import path from 'path'
import { stageVideoForMetaIngest } from './supabase-staging'

function getEnvVar(name: string): string | undefined {
  if (process.env[name]) return process.env[name]
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) return undefined
  const content = fs.readFileSync(envPath, 'utf-8')
  const match = content.match(new RegExp(`^${name}=(.+)$`, 'm'))
  return match?.[1]?.trim().replace(/^["']|["']$/g, '')
}

export async function checkInstagramTokenHealth(): Promise<{
  status: 'VALID' | 'MISSING' | 'EXPIRING_SOON' | 'EXPIRED' | 'ERROR'
  daysRemaining?: number
  message: string
}> {
  const token = getEnvVar('INSTAGRAM_ACCESS_TOKEN')
  const igUserId = getEnvVar('INSTAGRAM_USER_ID')
  if (!token || !igUserId) {
    return { status: 'MISSING', message: 'INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_USER_ID missing in .env.local' }
  }

  const appId = getEnvVar('META_APP_ID')
  const appSecret = getEnvVar('META_APP_SECRET')

  if (appId && appSecret) {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(`${appId}|${appSecret}`)}`
    )
    const json = await res.json()
    const info = json?.data
    if (!info?.is_valid) {
      return { status: 'EXPIRED', message: info?.error?.message || 'Instagram access token is invalid/expired' }
    }
    if (info.expires_at && info.expires_at > 0) {
      const daysLeft = Math.floor((info.expires_at * 1000 - Date.now()) / (1000 * 60 * 60 * 24))
      if (daysLeft <= 7) {
        return {
          status: 'EXPIRING_SOON',
          daysRemaining: daysLeft,
          message: `Instagram token expires in ${daysLeft} day(s) — refresh soon.`,
        }
      }
      return { status: 'VALID', daysRemaining: daysLeft, message: `Valid (${daysLeft} days left)` }
    }
  }

  // Fallback check via /me
  const meRes = await fetch(
    `https://graph.facebook.com/v21.0/${igUserId}?fields=id,username&access_token=${encodeURIComponent(token)}`
  )
  if (!meRes.ok) {
    const err = await meRes.json().catch(() => ({}))
    const code = err?.error?.code
    return {
      status: code === 190 ? 'EXPIRED' : 'ERROR',
      message: err?.error?.message || `Instagram token check failed (${meRes.status})`,
    }
  }
  return { status: 'VALID', message: 'Instagram token valid' }
}

export async function publishInstagramReel(params: {
  localVideoPath: string
  caption: string
  hashtags: string[]
  pinnedComment?: string
}): Promise<{
  success: boolean
  mediaId?: string
  url?: string
  authError?: boolean
  error?: string
}> {
  const token = getEnvVar('INSTAGRAM_ACCESS_TOKEN')
  const igUserId = getEnvVar('INSTAGRAM_USER_ID')
  if (!token || !igUserId) {
    return {
      success: false,
      authError: true,
      error: 'Missing INSTAGRAM_ACCESS_TOKEN or INSTAGRAM_USER_ID in .env.local',
    }
  }

  let cleanupRemote: (() => Promise<void>) | null = null

  try {
    const health = await checkInstagramTokenHealth()
    if (health.status === 'EXPIRED' || health.status === 'MISSING') {
      return { success: false, authError: true, error: health.message }
    }

    // 1. Stage local MP4 to Supabase public bucket temporarily so Meta Graph API can fetch video_url
    const staged = await stageVideoForMetaIngest(params.localVideoPath)
    cleanupRemote = staged.cleanupRemote

    const fullCaption = `${params.caption}\n\n${params.hashtags.join(' ')}`.trim()

    // 2. Create REELS media container
    const createRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        media_type: 'REELS',
        video_url: staged.publicUrl,
        caption: fullCaption,
        share_to_feed: true,
        access_token: token,
      }),
    })

    const createData = await createRes.json()
    if (!createRes.ok || !createData.id) {
      const isOAuth = createData?.error?.code === 190
      return {
        success: false,
        authError: isOAuth,
        error: createData?.error?.message || 'Failed to create Meta REELS container',
      }
    }

    const containerId = createData.id as string

    // 3. Poll container status until FINISHED
    let ready = false
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise(r => setTimeout(r, 4000))
      const statusRes = await fetch(
        `https://graph.facebook.com/v21.0/${containerId}?fields=status_code,status&access_token=${encodeURIComponent(token)}`
      )
      const statusData = await statusRes.json()
      if (statusData.status_code === 'FINISHED') {
        ready = true
        break
      }
      if (statusData.status_code === 'ERROR') {
        throw new Error(`Meta container processing error: ${statusData.status || 'ERROR'}`)
      }
    }

    if (!ready) {
      throw new Error('Timed out waiting for Meta Graph API to process Reel video')
    }

    // 4. Publish container
    const pubRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creation_id: containerId,
        access_token: token,
      }),
    })
    const pubData = await pubRes.json()
    if (!pubRes.ok || !pubData.id) {
      throw new Error(pubData?.error?.message || 'Failed to publish Instagram Reel')
    }

    const mediaId = pubData.id as string

    // 5. Post engagement comment if permitted
    if (params.pinnedComment) {
      await fetch(`https://graph.facebook.com/v21.0/${mediaId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: params.pinnedComment,
          access_token: token,
        }),
      }).catch(() => {})
    }

    // Fetch permalink if available
    const linkRes = await fetch(
      `https://graph.facebook.com/v21.0/${mediaId}?fields=permalink&access_token=${encodeURIComponent(token)}`
    ).catch(() => null)
    const linkData = linkRes?.ok ? await linkRes.json().catch(() => ({})) : {}

    return {
      success: true,
      mediaId,
      url: linkData?.permalink || `https://www.instagram.com/reel/${mediaId}/`,
    }
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Unknown Instagram publish error',
    }
  } finally {
    if (cleanupRemote) {
      await cleanupRemote()
    }
  }
}
