/**
 * ScanSafe Vision 2.0 — Multi-Stage Label Capture, Quality Assessment & Pipeline
 * Performs client-side pre-flight image quality checks (resolution, blur variance,
 * glare highlights, low-light brightness), duplicate hashing, orientation/crop preparation,
 * and tracks the transparent 9-stage analysis pipeline.
 */

export interface ImageQualityReport {
  ok: boolean
  score: number // 0-100 quality heuristic
  width: number
  height: number
  isBlurry: boolean
  hasGlare: boolean
  isLowLight: boolean
  isLowResolution: boolean
  guidance: string[]
  perceptualHash: string
}

export const VISION_PIPELINE_STAGES = [
  { id: 1, key: 'quality', label: 'Image Quality Verification' },
  { id: 2, key: 'ocr', label: 'OCR & Evidence Extraction' },
  { id: 3, key: 'validation', label: 'Structured Data Validation' },
  { id: 4, key: 'normalization', label: 'Nutrition Normalization' },
  { id: 5, key: 'classification', label: 'Ingredient Classification' },
  { id: 6, key: 'allergens', label: 'Allergen Verification' },
  { id: 7, key: 'preferences', label: 'Personalized Matching' },
  { id: 8, key: 'score', label: 'Transparent Score Calculation' },
  { id: 9, key: 'explanation', label: 'Human-Readable Explanation' },
] as const

export async function assessLabelImageQuality(dataUrl: string): Promise<ImageQualityReport> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      ok: true,
      score: 100,
      width: 0,
      height: 0,
      isBlurry: false,
      hasGlare: false,
      isLowLight: false,
      isLowResolution: false,
      guidance: ['Image loaded cleanly.'],
      perceptualHash: simpleStringHash(dataUrl.slice(-256)),
    }
  }

  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 0
        const h = img.naturalHeight || img.height || 0
        const isLowResolution = w < 360 || h < 260

        const sampleW = 128
        const sampleH = 128
        const canvas = document.createElement('canvas')
        canvas.width = sampleW
        canvas.height = sampleH
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve({
            ok: !isLowResolution,
            score: isLowResolution ? 45 : 80,
            width: w,
            height: h,
            isBlurry: false,
            hasGlare: false,
            isLowLight: false,
            isLowResolution,
            guidance: isLowResolution ? ['Photo resolution is low; move closer to the label text.'] : ['Ready for OCR extraction.'],
            perceptualHash: simpleStringHash(dataUrl.slice(0, 128) + dataUrl.slice(-128)),
          })
          return
        }

        ctx.drawImage(img, 0, 0, sampleW, sampleH)
        const pixels = ctx.getImageData(0, 0, sampleW, sampleH).data
        const gray = new Float32Array(sampleW * sampleH)

        let totalLuma = 0
        let blownPixels = 0

        for (let i = 0; i < sampleW * sampleH; i++) {
          const r = pixels[i * 4]
          const g = pixels[i * 4 + 1]
          const b = pixels[i * 4 + 2]
          const luma = 0.299 * r + 0.587 * g + 0.114 * b
          gray[i] = luma
          totalLuma += luma
          if (r > 250 && g > 250 && b > 250) blownPixels++
        }

        const avgLuma = totalLuma / (sampleW * sampleH)
        const glareRatio = blownPixels / (sampleW * sampleH)

        // Approximate discrete Laplacian edge sharpness energy across interior grid
        let lapSum = 0
        let lapSqSum = 0
        let count = 0
        for (let y = 1; y < sampleH - 1; y++) {
          for (let x = 1; x < sampleW - 1; x++) {
            const idx = y * sampleW + x
            const lap =
              gray[idx - sampleW] +
              gray[idx + sampleW] +
              gray[idx - 1] +
              gray[idx + 1] -
              4 * gray[idx]
            lapSum += lap
            lapSqSum += lap * lap
            count++
          }
        }
        const meanLap = lapSum / Math.max(1, count)
        const edgeVariance = lapSqSum / Math.max(1, count) - meanLap * meanLap

        // Low-res edge variance threshold for blurry phone shots
        const isBlurry = edgeVariance < 140
        const hasGlare = glareRatio > 0.28
        const isLowLight = avgLuma < 42

        const guidance: string[] = []
        if (isLowResolution) guidance.push('Resolution is low — hold camera closer so small ingredient letters are legible.')
        if (isLowLight) guidance.push('Low light detected — move into brighter lighting or turn on camera torch.')
        if (hasGlare) guidance.push('Strong glare reflection detected — tilt packaging slightly to reduce foil shine.')
        if (isBlurry) guidance.push('Label appears soft/blurry — tap to focus and hold steady before capturing.')
        if (guidance.length === 0) guidance.push('Crisp label clarity, good lighting, and balanced contrast.')

        let score = 100
        if (isLowResolution) score -= 25
        if (isBlurry) score -= 30
        if (hasGlare) score -= 20
        if (isLowLight) score -= 20
        score = Math.max(10, Math.min(100, score))

        // 16x16 difference hash for duplicate detection across retries/multiple captures
        const dHashBits: number[] = []
        const step = Math.floor(sampleW / 16)
        for (let y = 0; y < 16; y++) {
          for (let x = 0; x < 15; x++) {
            const left = gray[y * step * sampleW + x * step]
            const right = gray[y * step * sampleW + (x + 1) * step]
            dHashBits.push(left > right ? 1 : 0)
          }
        }

        resolve({
          ok: !isBlurry && !isLowLight && !isLowResolution,
          score,
          width: w,
          height: h,
          isBlurry,
          hasGlare,
          isLowLight,
          isLowResolution,
          guidance,
          perceptualHash: dHashBits.join(''),
        })
      } catch {
        resolve({
          ok: true,
          score: 75,
          width: 0,
          height: 0,
          isBlurry: false,
          hasGlare: false,
          isLowLight: false,
          isLowResolution: false,
          guidance: ['Ready to extract label evidence.'],
          perceptualHash: simpleStringHash(dataUrl.slice(0, 200)),
        })
      }
    }
    img.onerror = () => {
      resolve({
        ok: false,
        score: 20,
        width: 0,
        height: 0,
        isBlurry: false,
        hasGlare: false,
        isLowLight: false,
        isLowResolution: true,
        guidance: ['Could not decode selected image file. Please retake a JPEG or PNG photo.'],
        perceptualHash: simpleStringHash(dataUrl.slice(0, 64)),
      })
    }
    img.src = dataUrl
  })
}

/**
 * Crops the central label region or full normalized image to strip cluttered background,
 * lowering payload size and focusing OCR on ingredient & nutrition text.
 */
export async function cropAndNormalizeLabelImage(
  dataUrl: string,
  cropRect: { xPct: number; yPct: number; wPct: number; hPct: number } = {
    xPct: 0.04,
    yPct: 0.04,
    wPct: 0.92,
    hPct: 0.92,
  }
): Promise<string> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return dataUrl
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      try {
        const iw = img.naturalWidth || img.width
        const ih = img.naturalHeight || img.height
        if (!iw || !ih) {
          resolve(dataUrl)
          return
        }
        const sx = Math.max(0, Math.round(iw * cropRect.xPct))
        const sy = Math.max(0, Math.round(ih * cropRect.yPct))
        const sw = Math.max(10, Math.min(iw - sx, Math.round(iw * cropRect.wPct)))
        const sh = Math.max(10, Math.min(ih - sy, Math.round(ih * cropRect.hPct)))

        const maxDim = 1280
        const scale = Math.min(1, maxDim / Math.max(sw, sh))
        const dw = Math.round(sw * scale)
        const dh = Math.round(sh * scale)

        const canvas = document.createElement('canvas')
        canvas.width = dw
        canvas.height = dh
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          resolve(dataUrl)
          return
        }
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      } catch {
        resolve(dataUrl)
      }
    }
    img.onerror = () => resolve(dataUrl)
    img.src = dataUrl
  })
}

export function simpleStringHash(str: string): string {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0).toString(16)
}
