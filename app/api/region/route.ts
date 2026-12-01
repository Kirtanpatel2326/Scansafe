import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const vercelCountry = request.headers.get('x-vercel-ip-country')
  const cfCountry = request.headers.get('cf-ipcountry')
  const country = (vercelCountry || cfCountry || '').toUpperCase()

  return NextResponse.json({
    country: country || null,
    isIndia: country ? country === 'IN' : null
  })
}
