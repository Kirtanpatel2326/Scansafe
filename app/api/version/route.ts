import { NextResponse } from 'next/server'
import { APP_VERSION, RELEASE_NAME, RELEASE_DATE } from '@/packages/shared/contracts/version'

export const dynamic = 'force-dynamic'

export async function GET() {
  const commitSha = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_GIT_COMMIT_SHA || null
  return NextResponse.json(
    {
      app: 'ScanSafe Guardian AI',
      version: APP_VERSION,
      releaseName: RELEASE_NAME,
      releaseDate: RELEASE_DATE,
      commit: commitSha ? commitSha.slice(0, 40) : null,
      status: 'ok',
      routes: {
        championship: '/championship',
        guardian: '/guardian',
        guardianAgent: '/guardian/agent',
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
