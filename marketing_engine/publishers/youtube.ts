import fs from 'fs'
import path from 'path'

const SECRETS_DIR = path.join(process.cwd(), '.secrets')
const CLIENT_SECRET_PATH = path.join(SECRETS_DIR, 'client_secret.json')
const TOKEN_PATH = path.join(SECRETS_DIR, 'youtube_token.json')

interface StoredYouTubeToken {
  access_token: string
  refresh_token: string
  expiry_date: number
  scope?: string
  token_type?: string
}

export function loadYouTubeClientSecret(): {
  clientId: string
  clientSecret: string
  redirectUri: string
} {
  if (!fs.existsSync(CLIENT_SECRET_PATH)) {
    throw new Error(`YouTube client_secret.json not found at ${CLIENT_SECRET_PATH}`)
  }
  const raw = JSON.parse(fs.readFileSync(CLIENT_SECRET_PATH, 'utf-8'))
  const creds = raw.installed || raw.web
  if (!creds?.client_id || !creds?.client_secret) {
    throw new Error('Invalid client_secret.json format (expected installed or web OAuth client)')
  }
  return {
    clientId: creds.client_id,
    clientSecret: creds.client_secret,
    redirectUri: creds.redirect_uris?.[0] || 'http://localhost:8765/oauth2callback',
  }
}

export async function getValidYouTubeAccessToken(): Promise<{
  token: string
  status: 'VALID' | 'MISSING' | 'EXPIRED' | 'ERROR'
}> {
  if (!fs.existsSync(CLIENT_SECRET_PATH) || !fs.existsSync(TOKEN_PATH)) {
    return { token: '', status: 'MISSING' }
  }

  const { clientId, clientSecret } = loadYouTubeClientSecret()
  const saved = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf-8')) as StoredYouTubeToken

  if (saved.access_token && saved.expiry_date && Date.now() < saved.expiry_date - 120_000) {
    return { token: saved.access_token, status: 'VALID' }
  }

  if (!saved.refresh_token) {
    return { token: '', status: 'EXPIRED' }
  }

  // Refresh OAuth2 access token using persistent refresh_token
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: saved.refresh_token,
    grant_type: 'refresh_token',
  })

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })

  const data = await res.json()
  if (!res.ok || !data.access_token) {
    const isRevoked = data.error === 'invalid_grant'
    return { token: '', status: isRevoked ? 'EXPIRED' : 'ERROR' }
  }

  const updated: StoredYouTubeToken = {
    ...saved,
    access_token: data.access_token,
    expiry_date: Date.now() + (Number(data.expires_in || 3600) * 1000),
  }
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(updated, null, 2), 'utf-8')
  return { token: updated.access_token, status: 'VALID' }
}

export async function uploadYouTubeShort(params: {
  videoPath: string
  title: string
  description: string
  tags: string[]
  pinnedComment?: string
}): Promise<{
  success: boolean
  videoId?: string
  url?: string
  authError?: boolean
  error?: string
}> {
  try {
    const auth = await getValidYouTubeAccessToken()
    if (auth.status !== 'VALID') {
      return {
        success: false,
        authError: true,
        error: `YouTube OAuth token status: ${auth.status}. Run: npx tsx marketing_engine/scripts/auth-youtube.ts`,
      }
    }

    const shortsTitle = params.title.toLowerCase().includes('#shorts')
      ? params.title.slice(0, 95)
      : `${params.title.slice(0, 86)} #shorts`

    const metadata = {
      snippet: {
        title: shortsTitle,
        description: params.description,
        tags: Array.from(new Set([...params.tags, 'Shorts', 'ScanSafe'])),
        categoryId: '28',
      },
      status: {
        privacyStatus: 'public',
        selfDeclaredMadeForKids: false,
      },
    }

    const fileBuffer = fs.readFileSync(params.videoPath)

    const initRes = await fetch(
      'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Length': String(fileBuffer.byteLength),
          'X-Upload-Content-Type': 'video/mp4',
        },
        body: JSON.stringify(metadata),
      }
    )

    if (initRes.status === 401 || initRes.status === 403) {
      return { success: false, authError: true, error: `YouTube API auth rejected (${initRes.status})` }
    }

    const uploadUrl = initRes.headers.get('Location')
    if (!initRes.ok || !uploadUrl) {
      const errJson = await initRes.json().catch(() => ({}))
      throw new Error(errJson.error?.message || `YouTube upload init failed (${initRes.status})`)
    }

    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'video/mp4',
        'Content-Length': String(fileBuffer.byteLength),
      },
      body: fileBuffer,
    })

    const putData = await putRes.json()
    if (!putRes.ok || !putData.id) {
      throw new Error(putData.error?.message || 'YouTube MP4 upload failed')
    }

    const videoId = putData.id as string

    // Post top-level engagement comment if youtube.force-ssl scope was granted
    if (params.pinnedComment) {
      await fetch('https://www.googleapis.com/youtube/v3/commentThreads?part=snippet', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          snippet: {
            videoId,
            topLevelComment: {
              snippet: { textOriginal: params.pinnedComment },
            },
          },
        }),
      }).catch(() => {})
    }

    return {
      success: true,
      videoId,
      url: `https://www.youtube.com/shorts/${videoId}`,
    }
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Unknown YouTube upload error',
    }
  }
}
