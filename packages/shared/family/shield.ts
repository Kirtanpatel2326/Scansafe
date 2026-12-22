import type { CanonicalAnalysisRecord, CanonicalDietaryStatus } from '../analysis/canonical';
import {
  SHARED_ALLERGEN_ALIASES,
  matchesIngredientToken,
  type CanonicalAllergenClass,
} from '../ingredients/allergens';

export interface SharedReligiousRules {
  excludeRootVeg?: boolean;
  excludeAsafoetida?: boolean;
  excludeHoney?: boolean;
  excludeDairy?: boolean;
  excludeFermented?: boolean;
}

export interface SharedFamilyMemberProfile {
  id: string;
  name: string;
  relationship?: string;
  avatarEmoji?: string;
  allergies: string[];
  dietaryPreferences: string[];
  customAvoid: string[];
  nutritionalPreferences?: {
    maxSugarPer100g?: number | null;
    maxSodiumMgPer100g?: number | null;
    minProteinPer100g?: number | null;
  };
  religiousRules?: SharedReligiousRules;
  updatedAt?: string;
}

export interface SharedFamilyMemberAssessment {
  memberId: string;
  memberName: string;
  status: CanonicalDietaryStatus;
  summary: string;
  reasons: string[];
  evidenceIngredients: string[];
}

export function evaluateCanonicalForFamilyMember(
  product: CanonicalAnalysisRecord,
  member: SharedFamilyMemberProfile
): SharedFamilyMemberAssessment {
  const ingText = (product.ingredientsRaw || '').trim();
  const allergenText = product.allergensDeclared.join('. ');
  const combined = `${ingText} ${allergenText}`.toLowerCase();

  const reasons: string[] = [];
  const evidenceIngredients: string[] = [];
  let hasConflict = false;
  let hasReview = false;

  if (!ingText && product.labelCompleteness !== 'complete') {
    // Still check explicit declared allergens before marking incomplete
    for (const allergy of member.allergies) {
      const key = allergy.toLowerCase().trim() as CanonicalAllergenClass;
      const aliases = SHARED_ALLERGEN_ALIASES[key] || [key];
      for (const alias of aliases) {
        if (matchesIngredientToken(allergenText, alias)) {
          hasConflict = true;
          evidenceIngredients.push(alias);
          reasons.push(`Contains or declares "${alias}" matching ${allergy} restriction.`);
        }
      }
    }
    if (hasConflict) {
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'conflict_detected',
        summary: `Potential conflict — ${reasons[0]}`,
        reasons,
        evidenceIngredients: Array.from(new Set(evidenceIngredients)),
      };
    }
    return {
      memberId: member.id,
      memberName: member.name,
      status: 'insufficient_evidence',
      summary: 'Unable to verify because the label is incomplete.',
      reasons: ['Ingredient list unavailable; absence of text never proves safety.'],
      evidenceIngredients: [],
    };
  }

  // 1. Allergies
  for (const allergy of member.allergies) {
    const key = allergy.toLowerCase().trim() as keyof typeof SHARED_ALLERGEN_ALIASES;
    const aliases = SHARED_ALLERGEN_ALIASES[key] || [allergy.toLowerCase().trim()];
    for (const alias of aliases) {
      if (matchesIngredientToken(ingText, alias)) {
        hasConflict = true;
        evidenceIngredients.push(alias);
        reasons.push(`Contains "${alias}" matching ${allergy} allergy.`);
      }
    }
    for (const prec of product.precautionaryWarnings) {
      const matchedPrec = aliases.find((a) => matchesIngredientToken(prec, a));
      if (matchedPrec) {
        hasReview = true;
        evidenceIngredients.push(matchedPrec);
        reasons.push(`Potential cross-contact warning: ${prec}`);
      }
    }
  }

  // 2. Dietary Preferences
  for (const pref of member.dietaryPreferences) {
    const pLower = pref.toLowerCase().trim();
    const mappedKey =
      pLower.includes('jain')
        ? 'jain'
        : pLower.includes('swaminarayan')
        ? 'swaminarayan'
        : pLower.includes('halal')
        ? 'halal'
        : pLower.includes('vegan')
        ? 'vegan'
        : pLower.includes('egg')
        ? 'eggless'
        : pLower.includes('vegetarian')
        ? 'vegetarian'
        : pLower.includes('dairy') || pLower.includes('milk')
        ? 'milk'
        : pLower.includes('gluten')
        ? 'gluten'
        : pLower.includes('peanut')
        ? 'peanut'
        : pLower.includes('nut')
        ? 'tree_nut'
        : null;

    if (mappedKey) {
      const aliases = SHARED_ALLERGEN_ALIASES[mappedKey] || [];
      for (const alias of aliases) {
        if (matchesIngredientToken(ingText, alias)) {
          hasConflict = true;
          evidenceIngredients.push(alias);
          reasons.push(`Contains "${alias}" conflicting with ${pref}.`);
        }
      }
    }
  }

  // 3. Configurable Religious Rules
  const rr = member.religiousRules;
  if (rr) {
    if (rr.excludeRootVeg && /\b(onion|garlic|potato|carrot|radish|ginger|beetroot|sweet potato)\b/.test(combined)) {
      hasConflict = true;
      reasons.push('Contains root vegetable excluded by custom religious rule.');
    }
    if (rr.excludeAsafoetida && /\b(hing|asafoetida|asafetida)\b/.test(combined)) {
      hasConflict = true;
      reasons.push('Contains asafoetida (hing) excluded by religious rule.');
    }
    if (rr.excludeHoney && /\bhoney\b/.test(combined)) {
      hasConflict = true;
      reasons.push('Contains honey excluded by religious rule.');
    }
    if (rr.excludeDairy && SHARED_ALLERGEN_ALIASES.milk.some((a) => matchesIngredientToken(ingText, a))) {
      hasConflict = true;
      reasons.push('Contains dairy excluded by custom religious rule.');
    }
    if (rr.excludeFermented && /\b(yeast|vinegar|alcohol|fermented)\b/.test(combined)) {
      hasConflict = true;
      reasons.push('Contains fermented ingredient excluded by religious rule.');
    }
  }

  // 4. Custom Avoided Ingredients
  for (const avoid of member.customAvoid) {
    const clean = avoid.trim();
    if (clean && matchesIngredientToken(combined, clean.toLowerCase())) {
      hasConflict = true;
      evidenceIngredients.push(clean);
      reasons.push(`Contains custom avoided ingredient: "${clean}".`);
    }
  }

  // 5. Nutritional threshold preferences (educational)
  const np = member.nutritionalPreferences;
  if (np) {
    const sugar = product.nutrition.per100g.sugar_g;
    const sodium = product.nutrition.per100g.sodium_mg;
    if (np.maxSugarPer100g != null && sugar !== null && sugar > np.maxSugarPer100g) {
      hasReview = true;
      reasons.push(`Sugar (${sugar}g/100g) exceeds personal threshold (${np.maxSugarPer100g}g).`);
    }
    if (np.maxSodiumMgPer100g != null && sodium !== null && sodium > np.maxSodiumMgPer100g) {
      hasReview = true;
      reasons.push(`Sodium (${sodium}mg/100g) exceeds personal threshold (${np.maxSodiumMgPer100g}mg).`);
    }
  }

  const deduped = Array.from(new Set(reasons));
  if (hasConflict) {
    return {
      memberId: member.id,
      memberName: member.name,
      status: 'conflict_detected',
      summary: `Potential conflict — ${deduped[0]}`,
      reasons: deduped,
      evidenceIngredients: Array.from(new Set(evidenceIngredients)),
    };
  }
  if (hasReview || product.labelCompleteness !== 'complete') {
    return {
      memberId: member.id,
      memberName: member.name,
      status: 'needs_review',
      summary: deduped[0] || 'Needs review — incomplete ingredient information.',
      reasons: deduped.length > 0 ? deduped : ['Please verify physical label wording before consuming.'],
      evidenceIngredients: Array.from(new Set(evidenceIngredients)),
    };
  }
  return {
    memberId: member.id,
    memberName: member.name,
    status: 'no_conflict_detected',
    summary: 'No conflict found in the available label information.',
    reasons: ['Checked all declared ingredients and allergen disclosures against active profile rules.'],
    evidenceIngredients: [],
  };
}
