import fs from 'fs'
import http from 'http'
import path from 'path'
import { execFileSync } from 'child_process'
import { loadYouTubeClientSecret } from '../publishers/youtube'

const SECRETS_DIR = path.join(process.cwd(), '.secrets')
const TOKEN_PATH = path.join(SECRETS_DIR, 'youtube_token.json')

async function main() {
  const { clientId, clientSecret } = loadYouTubeClientSecret()
  const redirectUri = 'http://127.0.0.1:8765/oauth2callback'
  const scopes = [
    'https://www.googleapis.com/auth/youtube.upload',
    'https://www.googleapis.com/auth/youtube.force-ssl',
  ].join(' ')

  const authUrl =
    `https://accounts.google.com/o/oauth2/v2/auth?` +
    new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: scopes,
      access_type: 'offline',
      prompt: 'consent',
    }).toString()

  console.log('\n🔐 Opening Google OAuth consent screen in your browser...')
  console.log('If it does not open automatically, visit:\n', authUrl, '\n')
  try {
    if (process.platform === 'darwin') execFileSync('open', [authUrl])
  } catch {}

  const code = await new Promise<string>((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', redirectUri)
      if (url.pathname === '/oauth2callback') {
        const authCode = url.searchParams.get('code')
        const err = url.searchParams.get('error')
        if (err || !authCode) {
          res.writeHead(400, { 'Content-Type': 'text/plain' })
          res.end(`Authorization failed: ${err || 'No code'}`)
          server.close()
          reject(new Error(err || 'No code'))
          return
        }
        res.writeHead(200, { 'Content-Type': 'text/html' })
        res.end('<h2>ScanSafe YouTube Authorization Complete!</h2><p>You can close this tab and return to your terminal.</p>')
        server.close()
        resolve(authCode)
      }
    })
    server.listen(8765, '127.0.0.1')
  })

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }).toString(),
  })

  const tokenData = await tokenRes.json()
  if (!tokenRes.ok || !tokenData.refresh_token) {
    throw new Error(`Failed to exchange YouTube OAuth code: ${JSON.stringify(tokenData)}`)
  }

  if (!fs.existsSync(SECRETS_DIR)) fs.mkdirSync(SECRETS_DIR, { recursive: true })
  fs.writeFileSync(
    TOKEN_PATH,
    JSON.stringify(
      {
        access_token: tokenData.access_token,
        refresh_token: tokenData.refresh_token,
        expiry_date: Date.now() + Number(tokenData.expires_in || 3600) * 1000,
        scope: tokenData.scope,
        token_type: tokenData.token_type,
      },
      null,
      2
    ),
    'utf-8'
  )
  console.log(`✅ YouTube refresh_token saved securely to ${TOKEN_PATH}`)
}

main().catch(err => {
  console.error('❌ YouTube auth setup failed:', err.message)
  process.exit(1)
})
