export const SCANSAFE_VERSION = '2.1.0';
export const SCANSAFE_PLATFORM_NAME = 'ScanSafe 2.1 — Guardian Intelligence';
export const SCANSAFE_WEBSITE_URL = 'https://scansafe.co.in';

export function formatNutrientDisplay(
  value: number | null | undefined,
  unit: string
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable';
  }
  return `${value}${unit ? ` ${unit}` : ''}`.trim();
}

export function formatScoreDisplay(score: number | null | undefined): string {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return 'Unable to calculate';
  }
  return `${Math.round(score)}/100`;
}

export const MEDICAL_DISCLAIMER =
  'ScanSafe provides educational ingredient & nutrition analysis based on available label information. It does not constitute medical advice or diagnosis. Please check the physical package before consuming.';
