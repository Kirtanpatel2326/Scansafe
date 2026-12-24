/**
 * ScanSafe Guardian AI 2.3.6 — Pure Client/Server-Safe Barcode Identity Helpers
 *
 * Preserves leading zeros on UPC/EAN strings while generating equivalent
 * lookup representations (UPC-A 12-digit <-> EAN-13 leading-zero 13-digit).
 */

export function normalizeBarcodeVariants(raw: string): string[] {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length < 8) return digits ? [digits] : []
  const variants = new Set<string>([digits])
  if (digits.length === 12) variants.add(`0${digits}`) // UPC-A -> EAN-13
  if (digits.length === 13 && digits.startsWith('0')) variants.add(digits.slice(1)) // EAN-13 -> UPC-A
  if (digits.length === 14 && digits.startsWith('00')) {
    variants.add(digits.slice(1))
    variants.add(digits.slice(2))
  }
  return Array.from(variants)
}

export function barcodesMatchIdentity(a?: string | null, b?: string | null): boolean {
  const da = String(a || '').replace(/\D/g, '')
  const db = String(b || '').replace(/\D/g, '')
  if (da.length < 6 || db.length < 6) return false
  return da.replace(/^0+/, '') === db.replace(/^0+/, '')
}
