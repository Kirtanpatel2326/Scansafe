import { NextResponse } from 'next/server'
import { getCurrencyConfigForCountry } from '@/lib/plans'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const vercelCountry = request.headers.get('x-vercel-ip-country')
  const cfCountry = request.headers.get('cf-ipcountry')
  const country = (vercelCountry || cfCountry || '').toUpperCase().trim()

  const isIndia = country ? country === 'IN' : null
  const currencyConfig =
    isIndia === true
      ? { code: 'INR', symbol: '₹', rateFromUsd: 1, countryName: 'India' }
      : getCurrencyConfigForCountry(country || 'US')

  return NextResponse.json({
    country: country || null,
    isIndia,
    currency: currencyConfig.code,
    symbol: currencyConfig.symbol,
    rateFromUsd: currencyConfig.rateFromUsd,
    zeroDecimal: Boolean(currencyConfig.zeroDecimal),
    roundTo: currencyConfig.roundTo ?? null,
    countryName: currencyConfig.countryName || (country || 'Global')
  })
}
