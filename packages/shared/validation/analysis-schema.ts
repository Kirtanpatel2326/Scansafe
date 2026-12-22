import { z } from 'zod';

export const NutritionBucketInputSchema = z.object({
  calories: z.union([z.number(), z.string()]).nullable().optional(),
  fat_g: z.union([z.number(), z.string()]).nullable().optional(),
  fat: z.union([z.number(), z.string()]).nullable().optional(),
  saturated_fat_g: z.union([z.number(), z.string()]).nullable().optional(),
  saturated_fat: z.union([z.number(), z.string()]).nullable().optional(),
  trans_fat_g: z.union([z.number(), z.string()]).nullable().optional(),
  trans_fat: z.union([z.number(), z.string()]).nullable().optional(),
  cholesterol_mg: z.union([z.number(), z.string()]).nullable().optional(),
  cholesterol: z.union([z.number(), z.string()]).nullable().optional(),
  sodium_mg: z.union([z.number(), z.string()]).nullable().optional(),
  sodium: z.union([z.number(), z.string()]).nullable().optional(),
  carbs_g: z.union([z.number(), z.string()]).nullable().optional(),
  carbs: z.union([z.number(), z.string()]).nullable().optional(),
  carbohydrates_g: z.union([z.number(), z.string()]).nullable().optional(),
  fiber_g: z.union([z.number(), z.string()]).nullable().optional(),
  fibre_g: z.union([z.number(), z.string()]).nullable().optional(),
  fiber: z.union([z.number(), z.string()]).nullable().optional(),
  sugar_g: z.union([z.number(), z.string()]).nullable().optional(),
  sugars_g: z.union([z.number(), z.string()]).nullable().optional(),
  sugar: z.union([z.number(), z.string()]).nullable().optional(),
  added_sugar_g: z.union([z.number(), z.string()]).nullable().optional(),
  protein_g: z.union([z.number(), z.string()]).nullable().optional(),
  protein: z.union([z.number(), z.string()]).nullable().optional(),
}).passthrough();

export const FlexibleBackendAnalysisSchema = z.object({
  id: z.string().optional(),
  scan_id: z.string().optional(),
  analysis_version: z.string().optional(),
  product_name: z.string().optional(),
  name: z.string().optional(),
  brand: z.string().nullable().optional(),
  barcode: z.string().nullable().optional(),
  pack_size: z.string().nullable().optional(),
  variant: z.string().nullable().optional(),
  serving_size: z.string().nullable().optional(),
  image_url: z.string().nullable().optional(),
  evidence_images: z.array(z.string()).nullable().optional(),
  health_score: z.union([z.number(), z.string()]).nullable().optional(),
  score: z.union([z.number(), z.string()]).nullable().optional(),
  health_score_reason: z.string().nullable().optional(),
  safety_level: z.string().nullable().optional(),
  safety_status: z.string().nullable().optional(),
  panel_status: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  ingredients: z.array(z.any()).nullable().optional(),
  ingredients_breakdown: z.array(z.any()).nullable().optional(),
  ingredients_text: z.string().nullable().optional(),
  ingredientsRaw: z.string().nullable().optional(),
  additives: z.array(z.any()).nullable().optional(),
  allergens_declared: z.array(z.string()).nullable().optional(),
  allergens: z.array(z.string()).nullable().optional(),
  allergens_detected: z.array(z.string()).nullable().optional(),
  may_contain: z.array(z.string()).nullable().optional(),
  front_claims: z.array(z.string()).nullable().optional(),
  marketing_claims: z.array(z.string()).nullable().optional(),
  nutrition_facts: z.object({
    panel_status: z.string().nullable().optional(),
    basis: z.string().nullable().optional(),
    serving_size: z.string().nullable().optional(),
    serving_size_g: z.union([z.number(), z.string()]).nullable().optional(),
    serving_size_ml: z.union([z.number(), z.string()]).nullable().optional(),
    per_100g: NutritionBucketInputSchema.nullable().optional(),
    per_100ml: NutritionBucketInputSchema.nullable().optional(),
    per_serving: NutritionBucketInputSchema.nullable().optional(),
    per_package: NutritionBucketInputSchema.nullable().optional(),
  }).passthrough().nullable().optional(),
  nutrition_per_100g: NutritionBucketInputSchema.nullable().optional(),
  nutrition_basis: z.string().nullable().optional(),
  upf_score: z.union([z.number(), z.string()]).nullable().optional(),
  upf_reason: z.string().nullable().optional(),
  glycemic_index_estimate: z.string().nullable().optional(),
  glycemic_reason: z.string().nullable().optional(),
  dietary_alerts: z.array(z.any()).nullable().optional(),
  dietary_compatibility: z.any().nullable().optional(),
  chemical_synergies: z.array(z.any()).nullable().optional(),
  greenwashing_flags: z.array(z.any()).nullable().optional(),
  smart_swaps: z.array(z.any()).nullable().optional(),
  alternatives_detailed: z.array(z.any()).nullable().optional(),
  recommendations: z.array(z.string()).nullable().optional(),
  is_sample: z.boolean().nullable().optional(),
  data_source: z.string().nullable().optional(),
}).passthrough();

const REPORTED_MISMATCH_KEYS = new Set<string>();

/**
 * Reports structural schema mismatches during development without crashing production
 * or silently dropping unmapped backend fields.
 */
export function reportSchemaMismatches(
  raw: Record<string, unknown>,
  contextLabel = 'canonical_mapper'
): string[] {
  const warnings: string[] = [];
  const parsed = FlexibleBackendAnalysisSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const msg = `${contextLabel}: ${issue.path.join('.')} -> ${issue.message}`;
      warnings.push(msg);
      if (!REPORTED_MISMATCH_KEYS.has(msg)) {
        REPORTED_MISMATCH_KEYS.add(msg);
        if (typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production') {
          console.warn(`[ScanSafe Schema Audit] ${msg}`);
        }
      }
    }
  }
  return warnings;
}
