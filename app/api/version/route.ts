import { NextResponse } from 'next/server';
import { APP_VERSION, RELEASE_NAME, RELEASE_DATE } from '@/packages/shared/contracts/version';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    {
      app: 'ScanSafe Guardian AI',
      version: APP_VERSION,
      releaseName: RELEASE_NAME,
      releaseDate: RELEASE_DATE,
      status: 'ok',
      routes: {
        championship: '/championship',
        guardian: '/guardian',
        guardianAgent: '/guardian/agent',
      },
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    }
  );
}
