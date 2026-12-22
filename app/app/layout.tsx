import type { Metadata } from 'next'
import { Outfit, Playfair_Display } from 'next/font/google'

const playfair = Playfair_Display({
  subsets: ['latin'],
  weight: ['600'],
  style: ['italic'],
  variable: '--font-playfair',
  display: 'swap',
})

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-outfit',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'ScanSafe App — Native Mobile Preview',
  description: 'Interactive Website-to-Mobile App UI/UX preview of ScanSafe Food Intelligence.',
}

export default function ScanSafeAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${playfair.variable} ${outfit.variable}`}>
      {children}
    </div>
  )
}
