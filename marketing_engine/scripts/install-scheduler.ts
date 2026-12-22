import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFileSync } from 'child_process'

const LABEL = 'com.scansafe.daily-reel'

function main() {
  const args = process.argv.slice(2)
  const hourArg = args.find(a => a.startsWith('--hour='))?.split('=')[1] || '19'
  const minuteArg = args.find(a => a.startsWith('--minute='))?.split('=')[1] || '0'
  const install = args.includes('--install')

  const hour = Math.min(23, Math.max(0, parseInt(hourArg, 10) || 19))
  const minute = Math.min(59, Math.max(0, parseInt(minuteArg, 10) || 0))
  const repoDir = process.cwd()
  const nodePath = process.execPath
  const npxPath = path.join(path.dirname(nodePath), 'npx')
  const logDir = path.join(repoDir, 'marketing_engine', 'logs')
  if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true })

  const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>WorkingDirectory</key>
  <string>${repoDir}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${npxPath}</string>
    <string>tsx</string>
    <string>marketing_engine/run-daily.ts</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:${path.dirname(nodePath)}</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict>
    <key>Hour</key>
    <integer>${hour}</integer>
    <key>Minute</key>
    <integer>${minute}</integer>
  </dict>
  <key>StandardOutPath</key>
  <string>${path.join(logDir, 'cron_stdout.log')}</string>
  <key>StandardErrorPath</key>
  <string>${path.join(logDir, 'cron_stderr.log')}</string>
  <key>RunAtLoad</key>
  <false/>
</dict>
</plist>
`

  const templatePath = path.join(repoDir, 'marketing_engine', `${LABEL}.plist`)
  fs.writeFileSync(templatePath, plist, 'utf-8')
  console.log(`📄 Generated LaunchAgent plist at ${templatePath} (Daily at ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')})`)

  if (install && process.platform === 'darwin') {
    const launchAgentsDir = path.join(os.homedir(), 'Library', 'LaunchAgents')
    if (!fs.existsSync(launchAgentsDir)) fs.mkdirSync(launchAgentsDir, { recursive: true })
    const dest = path.join(launchAgentsDir, `${LABEL}.plist`)
    fs.copyFileSync(templatePath, dest)
    try { execFileSync('launchctl', ['unload', dest], { stdio: 'ignore' }) } catch {}
    execFileSync('launchctl', ['load', dest])
    console.log(`✅ Installed & loaded daily 24/7 LaunchAgent: ${dest}`)
  } else {
    console.log(`ℹ️ To activate 24/7 daily autopilot once credentials are ready, run:\n   npx tsx marketing_engine/scripts/install-scheduler.ts --hour=${hour} --minute=${minute} --install`)
  }
}

main()
