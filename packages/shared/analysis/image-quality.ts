/**
 * ScanSafe Guardian AI 2.3.1 — Client-side Packaging Image Quality Assessment
 *
 * Detects low resolution, extreme darkness/underexposure, heavy glare/overexposure,
 * and low sharpness (variance of Laplacian approximation) before OCR upload.
 * Always advisory: never fabricates OCR text or marks a label complete.
 */

export interface ImageQualityMetrics {
  width: number;
  height: number;
  meanLuminance: number; // 0..255
  glareRatio: number; // 0..1 fraction of clipped bright pixels (>= 248)
  darkRatio: number; // 0..1 fraction of crushed dark pixels (<= 18)
  sharpnessScore: number; // normalized edge variance (higher = sharper)
}

export interface ImageQualityResult {
  status: 'good' | 'warn' | 'retake';
  issues: string[];
  guidance: string;
  metrics: ImageQualityMetrics;
}

export function evaluateImageQualityFromMetrics(metrics: ImageQualityMetrics): ImageQualityResult {
  const issues: string[] = [];
  let severity = 'good' as 'good' | 'warn' | 'retake';

  const raise = (level: 'warn' | 'retake', msg: string) => {
    issues.push(msg);
    if (level === 'retake') severity = 'retake';
    else if (severity === 'good') severity = 'warn';
  };

  if (metrics.width < 320 || metrics.height < 240) {
    raise('retake', `Image resolution too low (${metrics.width}×${metrics.height}px) for reliable ingredient text OCR.`);
  } else if (metrics.width < 640 || metrics.height < 480) {
    raise('warn', `Moderate resolution (${metrics.width}×${metrics.height}px). Move closer to the ingredient panel if text looks soft.`);
  }

  if (metrics.glareRatio > 0.25) {
    raise('retake', `Heavy glare detected (${Math.round(metrics.glareRatio * 100)}% washed-out pixels). Tilt the pack away from direct light.`);
  } else if (metrics.glareRatio > 0.12) {
    raise('warn', `Mild glare detected (${Math.round(metrics.glareRatio * 100)}% bright pixels). Verify glossy ingredient lines after OCR.`);
  }

  if (metrics.darkRatio > 0.45 || metrics.meanLuminance < 45) {
    raise('retake', 'Photo is too dark to read fine packaging text reliably. Use better lighting or flash.');
  } else if (metrics.meanLuminance < 75) {
    raise('warn', 'Photo is slightly underexposed; small allergen warnings may be harder to extract.');
  }

  if (metrics.sharpnessScore < 12) {
    raise('retake', 'Image appears blurry or out of focus. Hold steady and tap to focus on the ingredient table.');
  } else if (metrics.sharpnessScore < 28) {
    raise('warn', 'Edge sharpness is moderate. Double-check extracted ingredient spellings carefully.');
  }

  const guidance =
    severity === 'retake'
      ? 'Please retake a clearer, well-lit, glare-free photo filling the frame with the ingredients and allergen panel.'
      : severity === 'warn'
      ? 'Photo is usable, though some text may be uncertain. Review every extracted field before approving.'
      : 'Image framing, exposure, and sharpness look good for label extraction.';

  return { status: severity, issues, guidance, metrics };
}

/**
 * Computes approximate sharpness/exposure/glare metrics from an HTML Image/File in browser.
 * Safe no-op fallback if canvas is unavailable (e.g., SSR or unit tests).
 */
export async function assessPackagingImageFile(file: File): Promise<ImageQualityResult | null> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const origW = bitmap.width;
    const origH = bitmap.height;
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(origW, origH, 1));
    const w = Math.max(16, Math.round(origW * scale));
    const h = Math.max(16, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return null;
    }
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();

    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = new Float32Array(w * h);
    let sumLum = 0;
    let bright = 0;
    let dark = 0;

    for (let i = 0; i < w * h; i++) {
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      gray[i] = lum;
      sumLum += lum;
      if (lum >= 248) bright++;
      if (lum <= 18) dark++;
    }

    // Approximate Laplacian variance for focus/blur detection
    let lapSum = 0;
    let lapSq = 0;
    let count = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const c = gray[y * w + x];
        const lap =
          gray[(y - 1) * w + x] +
          gray[(y + 1) * w + x] +
          gray[y * w + (x - 1)] +
          gray[y * w + (x + 1)] -
          4 * c;
        lapSum += lap;
        lapSq += lap * lap;
        count++;
      }
    }
    const meanLap = count > 0 ? lapSum / count : 0;
    const variance = count > 0 ? Math.max(0, lapSq / count - meanLap * meanLap) : 0;

    return evaluateImageQualityFromMetrics({
      width: origW,
      height: origH,
      meanLuminance: sumLum / Math.max(1, w * h),
      glareRatio: bright / Math.max(1, w * h),
      darkRatio: dark / Math.max(1, w * h),
      sharpnessScore: Math.sqrt(variance),
    });
  } catch {
    return null;
  }
}
