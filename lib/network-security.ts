import dns from 'node:dns/promises'
import net from 'node:net'

export const MAX_REMOTE_MEDIA_BYTES = 64 * 1024 * 1024 // 64 MB hard cap

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true
  }
  const [a, b] = parts
  if (a === 0) return true // "this network"
  if (a === 10) return true // RFC 1918
  if (a === 100 && b >= 64 && b <= 127) return true // CGNAT 100.64.0.0/10
  if (a === 127) return true // Loopback
  if (a === 169 && b === 254) return true // Link-local / Cloud metadata (169.254.169.254)
  if (a === 172 && b >= 16 && b <= 31) return true // RFC 1918
  if (a === 192 && b === 0 && parts[2] === 0) return true // IETF protocol assignments
  if (a === 192 && b === 0 && parts[2] === 2) return true // TEST-NET-1
  if (a === 192 && b === 168) return true // RFC 1918
  if (a === 198 && (b === 18 || b === 19)) return true // Benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true // TEST-NET-3
  if (a >= 224) return true // Multicast & Reserved
  return false
}

function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.trim().toLowerCase()
  if (cleaned.startsWith('::ffff:')) {
    return isPrivateOrReservedIpv4(cleaned.slice(7))
  }
  if (net.isIPv4(cleaned)) {
    return isPrivateOrReservedIpv4(cleaned)
  }
  if (net.isIPv6(cleaned)) {
    if (cleaned === '::1' || cleaned === '::') return true
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true // ULA fc00::/7
    if (cleaned.startsWith('fe8') || cleaned.startsWith('fe9') || cleaned.startsWith('fea') || cleaned.startsWith('feb')) {
      return true // Link-local fe80::/10
    }
    if (cleaned.startsWith('ff')) return true // Multicast
    return false
  }
  return true
}

/**
 * Validates that an external URL uses HTTPS and resolves exclusively to public, non-reserved IPs.
 * Prevents SSRF against localhost, RFC1918 ranges, CGNAT, and cloud metadata endpoints.
 */
export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new Error('Invalid external URL format.')
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only HTTPS external URLs are permitted.')
  }

  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in URLs are not permitted.')
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    throw new Error(`Blocked restricted internal hostname: ${host}`)
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(`Blocked private or metadata IP address: ${host}`)
    }
    return parsed
  }

  const resolved = await dns.lookup(host, { all: true, verbatim: true }).catch(() => [])
  if (!resolved.length) {
    throw new Error(`Unable to resolve external host safely: ${host}`)
  }
  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error(`Host resolved to restricted non-public IP address: ${host}`)
    }
  }

  return parsed
}

/**
 * Streams a validated external binary/media response with a hard byte cap to prevent unbounded memory buffering.
 */
export async function fetchBoundedRemoteBuffer(
  rawUrl: string,
  maxBytes: number = MAX_REMOTE_MEDIA_BYTES,
  timeoutMs = 25000
): Promise<{ buffer: Buffer; contentType: string }> {
  const safeUrl = await validateSafeExternalUrl(rawUrl)
  const res = await fetch(safeUrl.toString(), {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  })

  if (!res.ok) {
    throw new Error(`Remote media fetch failed with HTTP ${res.status}`)
  }

  const contentLengthHeader = res.headers.get('content-length')
  if (contentLengthHeader) {
    const declaredSize = Number(contentLengthHeader)
    if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
      throw new Error(`Remote media exceeds maximum allowed size (${Math.round(maxBytes / (1024 * 1024))} MB).`)
    }
  }

  if (!res.body) {
    throw new Error('Remote media response returned no readable body.')
  }

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error(`Remote media stream exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit.`)
      }
      chunks.push(value)
    }
  }

  return {
    buffer: Buffer.concat(chunks, totalBytes),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  }
}

export function sanitizeInternalRedirectPath(
  rawNext: string | null | undefined,
  requestOrigin: string
): string {
  const candidate = (rawNext || '/').trim()
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.startsWith('/\\') ||
    candidate.includes('\\')
  ) {
    return '/'
  }
  try {
    const resolved = new URL(candidate, requestOrigin)
    if (resolved.origin !== requestOrigin) {
      return '/'
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`
  } catch {
    return '/'
  }
}
