import fs from 'fs'
import { execFileSync } from 'child_process'
import { EngineStatus } from './types'
import { STATUS_PATH, ensureDirectories } from './state-manager'

export function writeStatusFile(status: EngineStatus) {
  ensureDirectories()
  fs.writeFileSync(STATUS_PATH, JSON.stringify(status, null, 2), 'utf-8')
}

export function sendDesktopAlert(title: string, message: string) {
  try {
    if (process.platform === 'darwin') {
      const safeTitle = title.replace(/["\\]/g, '')
      const safeMsg = message.replace(/["\\]/g, '').slice(0, 200)
      execFileSync('osascript', [
        '-e',
        `display notification "${safeMsg}" with title "${safeTitle}" sound name "Basso"`,
      ])
    }
  } catch {
    // Non-fatal in headless sessions
  }
}

export async function triggerEngineAlert(params: {
  health: EngineStatus['health']
  title: string
  message: string
  runId?: string
  mode?: 'live' | 'dry_run'
  actionRequired?: string[]
  tokenStatus?: EngineStatus['tokenStatus']
}) {
  const status: EngineStatus = {
    lastUpdated: new Date().toISOString(),
    health: params.health,
    lastRunId: params.runId,
    lastRunMode: params.mode,
    message: params.message,
    actionRequired: params.actionRequired,
    tokenStatus: params.tokenStatus,
  }
  writeStatusFile(status)

  if (params.health !== 'OK') {
    console.error(`\n🚨 [ALERT: ${params.health}] ${params.title}: ${params.message}`)
    sendDesktopAlert(params.title, params.message)
  } else {
    console.log(`✅ [STATUS: OK] ${params.message}`)
  }

  // Optional Telegram / Discord alert if configured
  const tgToken = process.env.TELEGRAM_BOT_TOKEN
  const tgChat = process.env.TELEGRAM_CHAT_ID
  if (tgToken && tgChat && params.health !== 'OK') {
    await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: tgChat,
        text: `🚨 *ScanSafe Reel Engine Alert (${params.health})*\n${params.title}\n${params.message}`,
        parse_mode: 'Markdown',
      }),
    }).catch(() => {})
  }
}
