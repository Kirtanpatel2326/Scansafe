/**
 * ScanSafe 2.0 — Unified Family Shield Engine
 * Multi-restriction household profiling + deterministic Guardian verification.
 * Never collapses unknown restrictions into milk and never marks incomplete labels as Cleared.
 */

import { evaluateDeterministicSafety } from '@/lib/guardian-agent/orchestrator/verifier'
import type { Constraint, ProductEvidence } from '@/lib/guardian-agent/orchestrator/types'
import { applyPreferences, type IngredientAnalysis } from '@/lib/claude'
import { supabase } from '@/lib/supabase'

export type FamilyRestrictionVerdict =
  | 'conflict_detected'
  | 'needs_review'
  | 'insufficient_evidence'
  | 'no_conflict_detected'

export interface FamilyMemberProfile {
  id: string
  name: string
  relationship?: string
  allergies: string[]
  dietaryPreferences: string[]
  conditions: string[]
  customAvoid: string[]
  strictReligiousRules?: {
    excludeRootVeg?: boolean
    excludeAsafoetida?: boolean
    excludeHoney?: boolean
    excludeDairy?: boolean
    excludeFermented?: boolean
  }
  updatedAt?: string
}

export interface MemberEvaluationFinding {
  ingredientOrSource: string
  reason: string
  severity: 'danger' | 'review' | 'missing_evidence'
}

export interface FamilyMemberEvaluation {
  memberId: string
  memberName: string
  status: FamilyRestrictionVerdict
  findings: MemberEvaluationFinding[]
  summary: string
}

export const SUPPORTED_ALLERGY_OPTIONS: Array<{ id: Constraint; label: string }> = [
  { id: 'milk', label: 'Milk / Dairy' },
  { id: 'peanut', label: 'Peanuts' },
  { id: 'tree_nut', label: 'Tree Nuts' },
  { id: 'egg', label: 'Eggs' },
  { id: 'soy', label: 'Soy' },
  { id: 'wheat', label: 'Wheat' },
  { id: 'gluten', label: 'Gluten' },
  { id: 'sesame', label: 'Sesame' },
  { id: 'crustacean', label: 'Shellfish / Crustaceans' },
  { id: 'fish', label: 'Fish' },
  { id: 'mustard', label: 'Mustard' },
  { id: 'celery', label: 'Celery' },
  { id: 'lupin', label: 'Lupin' },
  { id: 'mollusc', label: 'Molluscs' },
  { id: 'sulphite', label: 'Sulphites' },
]

export const SUPPORTED_DIET_PREF_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'vegetarian', label: 'Vegetarian' },
  { id: 'vegan', label: 'Vegan' },
  { id: 'eggless', label: 'Eggless' },
  { id: 'halal', label: 'Halal' },
  { id: 'jain', label: 'Jain Diet' },
  { id: 'swaminarayan', label: 'Swaminarayan' },
  { id: 'dairy-free', label: 'Dairy-Free' },
  { id: 'gluten-free', label: 'Gluten-Free' },
  { id: 'diabetic', label: 'Low Sugar / Diabetic' },
  { id: 'hypertension', label: 'Low Sodium / Hypertension' },
  { id: 'pregnancy', label: 'Pregnancy-Safe' },
  { id: 'pcod-pcos', label: 'PCOD / PCOS Care' },
  { id: 'kids-safe', label: 'Kids Clean Screen' },
  { id: 'renal-kidney', label: 'Renal / Kidney Care' },
  { id: 'cardiovascular', label: 'Heart-Conscious' },
]

const GUARDIAN_CONSTRAINT_SET = new Set<string>([
  'peanut',
  'tree_nut',
  'milk',
  'egg',
  'soy',
  'wheat',
  'gluten',
  'sesame',
  'crustacean',
  'fish',
  'mustard',
  'celery',
  'lupin',
  'mollusc',
  'sulphite',
  'jain',
  'swaminarayan',
  'halal',
])

const ALLERGY_SYNONYMS_TO_CONSTRAINT: Record<string, Constraint> = {
  milk: 'milk',
  dairy: 'milk',
  'allergy-milk': 'milk',
  'dairy-free': 'milk',
  lactose: 'milk',
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  'allergy-peanut': 'peanut',
  nut: 'tree_nut',
  nuts: 'tree_nut',
  'tree-nut': 'tree_nut',
  tree_nut: 'tree_nut',
  'tree nuts': 'tree_nut',
  almond: 'tree_nut',
  cashew: 'tree_nut',
  walnut: 'tree_nut',
  'nut-free': 'tree_nut',
  egg: 'egg',
  eggs: 'egg',
  eggless: 'egg',
  'allergy-egg': 'egg',
  soy: 'soy',
  soya: 'soy',
  'soy-free': 'soy',
  wheat: 'wheat',
  gluten: 'gluten',
  'gluten-free': 'gluten',
  celiac: 'gluten',
  sesame: 'sesame',
  shellfish: 'crustacean',
  crustacean: 'crustacean',
  crustaceans: 'crustacean',
  fish: 'fish',
  mustard: 'mustard',
  celery: 'celery',
  lupin: 'lupin',
  mollusc: 'mollusc',
  molluscs: 'mollusc',
  sulphite: 'sulphite',
  sulfite: 'sulphite',
  sulphites: 'sulphite',
  jain: 'jain',
  swaminarayan: 'swaminarayan',
  halal: 'halal',
}

function getStorageKey(userId?: string | null): string {
  return `scansafe_family_profiles_v2_${userId || 'guest'}`
}

export function normalizeRestrictionTokens(rawTokens: unknown): string[] {
  if (!Array.isArray(rawTokens)) return []
  return Array.from(
    new Set(
      rawTokens
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    )
  )
}

/**
 * Decodes stored Supabase family_members rows preserving ALL allergies,
 * dietary preferences, conditions, and custom avoid ingredients verbatim.
 * Never defaults unsupported allergies to "milk".
 */
export function hydrateFamilyMemberRow(row: Record<string, any>): FamilyMemberProfile {
  const rawAllergies = normalizeRestrictionTokens(row.allergies)
  const rawConditions = normalizeRestrictionTokens(row.conditions)
  const rawDietPrefs = normalizeRestrictionTokens(row.dietary_preferences)
  const rawCustomAvoid = normalizeRestrictionTokens(row.custom_avoid)

  // Support backward-compatible encoded tags stored inside conditions column (e.g. "__avoid:ajinomoto", "__diet:jain")
  const conditions: string[] = []
  const extractedDiet: string[] = [...rawDietPrefs]
  const extractedAvoid: string[] = [...rawCustomAvoid]

  for (const token of rawConditions) {
    if (token.startsWith('__avoid:')) {
      const val = token.slice('__avoid:'.length).trim()
      if (val) extractedAvoid.push(val)
    } else if (token.startsWith('__diet:')) {
      const val = token.slice('__diet:'.length).trim()
      if (val) extractedDiet.push(val)
    } else {
      conditions.push(token)
    }
  }

  return {
    id: String(row.id || `fam_${Date.now()}`),
    name: String(row.name || 'Family Member'),
    relationship: row.relationship ? String(row.relationship) : undefined,
    allergies: Array.from(new Set(rawAllergies)),
    dietaryPreferences: Array.from(new Set(extractedDiet)),
    conditions: Array.from(new Set(conditions)),
    customAvoid: Array.from(new Set(extractedAvoid)),
    strictReligiousRules: row.strict_rules && typeof row.strict_rules === 'object' ? row.strict_rules : undefined,
    updatedAt: row.updated_at ? String(row.updated_at) : undefined,
  }
}

export function saveLocalFamilyProfiles(userId: string | null | undefined, members: FamilyMemberProfile[]): void {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(members))
  } catch {}
}

export function loadLocalFamilyProfiles(userId?: string | null): FamilyMemberProfile[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(getStorageKey(userId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.map(hydrateFamilyMemberRow)
  } catch {
    return []
  }
}

export async function syncFamilyProfilesFromCloud(userId: string): Promise<FamilyMemberProfile[]> {
  try {
    const { data, error } = await supabase
      .from('family_members')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })

    if (!error && Array.isArray(data)) {
      const members = data.map(hydrateFamilyMemberRow)
      saveLocalFamilyProfiles(userId, members)
      return members
    }
  } catch {
    // Fallback to cached local profile for offline/schema safety
  }
  return loadLocalFamilyProfiles(userId)
}

export async function persistFamilyMember(
  userId: string | null | undefined,
  member: FamilyMemberProfile
): Promise<FamilyMemberProfile> {
  const cleanMember: FamilyMemberProfile = {
    ...member,
    id: member.id || `fam_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: member.name.trim(),
    allergies: normalizeRestrictionTokens(member.allergies),
    dietaryPreferences: normalizeRestrictionTokens(member.dietaryPreferences),
    conditions: normalizeRestrictionTokens(member.conditions),
    customAvoid: normalizeRestrictionTokens(member.customAvoid),
    updatedAt: new Date().toISOString(),
  }

  if (userId) {
    // Encode custom avoid & dietary preferences cleanly inside conditions array too so older schemas preserve everything
    const encodedConditions = Array.from(
      new Set([
        ...cleanMember.conditions,
        ...cleanMember.dietaryPreferences.map((d) => `__diet:${d}`),
        ...cleanMember.customAvoid.map((a) => `__avoid:${a}`),
      ])
    )

    try {
      const { data, error } = await supabase
        .from('family_members')
        .upsert(
          {
            id: /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(cleanMember.id) ? cleanMember.id : undefined,
            user_id: userId,
            name: cleanMember.name,
            allergies: cleanMember.allergies,
            conditions: encodedConditions,
          },
          { onConflict: 'id' }
        )
        .select()
        .maybeSingle()

      if (!error && data) {
        const hydrated = hydrateFamilyMemberRow(data)
        const existing = loadLocalFamilyProfiles(userId).filter((m) => m.id !== hydrated.id && m.id !== cleanMember.id)
        saveLocalFamilyProfiles(userId, [...existing, hydrated])
        return hydrated
      }
    } catch {
      // Keep local fallback when offline
    }
  }

  const current = loadLocalFamilyProfiles(userId)
  const next = [...current.filter((m) => m.id !== cleanMember.id), cleanMember]
  saveLocalFamilyProfiles(userId, next)
  return cleanMember
}

export async function removeFamilyMember(userId: string | null | undefined, memberId: string): Promise<void> {
  if (userId && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(memberId)) {
    try {
      await supabase.from('family_members').delete().eq('id', memberId).eq('user_id', userId)
    } catch {}
  }
  const current = loadLocalFamilyProfiles(userId)
  saveLocalFamilyProfiles(
    userId,
    current.filter((m) => m.id !== memberId)
  )
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function resolveMemberGuardianConstraints(member: FamilyMemberProfile): {
  constraints: Constraint[]
  customTerms: string[]
  prefStrings: string[]
} {
  const constraints = new Set<Constraint>()
  const customTerms = new Set<string>(member.customAvoid.map((t) => t.trim()).filter(Boolean))
  const prefStrings = new Set<string>([
    ...member.allergies,
    ...member.dietaryPreferences,
    ...member.conditions,
  ])

  for (const token of [...member.allergies, ...member.dietaryPreferences, ...member.conditions]) {
    const norm = token.trim().toLowerCase()
    const mapped = ALLERGY_SYNONYMS_TO_CONSTRAINT[norm]
    if (mapped) {
      constraints.add(mapped)
    } else if (GUARDIAN_CONSTRAINT_SET.has(norm)) {
      constraints.add(norm as Constraint)
    } else if (
      norm &&
      !['vegan', 'vegetarian', 'diabetic', 'hypertension', 'pregnancy', 'pcod-pcos', 'kids-safe', 'renal-kidney', 'cardiovascular', 'dairy-free', 'gluten-free', 'eggless'].includes(norm)
    ) {
      // Preserve unknown/custom allergies directly as deterministic substring/word checks instead of dropping or coercing to milk!
      customTerms.add(token.trim())
    }
  }

  return {
    constraints: Array.from(constraints),
    customTerms: Array.from(customTerms),
    prefStrings: Array.from(prefStrings),
  }
}

export interface EvaluableProductInput {
  id: string
  name: string
  ingredients: Array<{ name: string; note?: string; reason?: string; status?: string }> | string[] | string
  allergensDeclared?: string[]
  allergenStatement?: string
  panelStatus?: 'extracted' | 'unreadable' | 'missing'
  rawAnalysis?: Partial<IngredientAnalysis>
}

/**
 * Evaluates a product against one or more Family Shield profiles using:
 * 1) Guardian deterministic verifier (`evaluateDeterministicSafety`)
 * 2) ScanSafe clinical preference engine (`applyPreferences`)
 * 3) Custom & strict ingredient checks + incomplete evidence fail-closed guards.
 */
export function evaluateProductForFamily(
  product: EvaluableProductInput,
  members: FamilyMemberProfile[]
): FamilyMemberEvaluation[] {
  const ingredientNames = Array.isArray(product.ingredients)
    ? product.ingredients
        .map((i) => (typeof i === 'string' ? i : i?.name || ''))
        .filter(Boolean)
    : typeof product.ingredients === 'string'
    ? product.ingredients.split(',').map((s) => s.trim()).filter(Boolean)
    : []

  const ingredientsText = ingredientNames.join(', ')
  const declaredList = Array.isArray(product.allergensDeclared)
    ? product.allergensDeclared.filter((a) => a && !/no major allergens declared/i.test(a))
    : []
  const allergenStatement =
    product.allergenStatement ||
    (declaredList.length > 0 ? `Contains: ${declaredList.join(', ')}` : '')

  const hasSufficientLabelEvidence =
    product.panelStatus !== 'unreadable' &&
    product.panelStatus !== 'missing' &&
    ingredientNames.length > 0

  const evidence: ProductEvidence = {
    id: product.id,
    name: product.name,
    ingredients: ingredientsText,
    allergenStatement,
    labelComplete: hasSufficientLabelEvidence,
    evidenceSource: 'Scanned Packaging Label',
    sourceType: 'USER_UPLOADED_LABEL',
    verificationStatus: 'MANUALLY_PROVIDED',
    evidenceLimitations: [],
    currency: 'INR',
  }

  return members.map((member) => {
    const findings: MemberEvaluationFinding[] = []
    const { constraints, customTerms, prefStrings } = resolveMemberGuardianConstraints(member)
    const hasAnyRestriction =
      constraints.length > 0 || customTerms.length > 0 || prefStrings.length > 0

    // 0. If no ingredient list is available, NEVER mark as Cleared!
    if (!hasSufficientLabelEvidence) {
      findings.push({
        ingredientOrSource: 'Missing / Unreadable Ingredient Panel',
        reason: `Incomplete ingredient evidence for ${member.name}. Do not assume safe without verifying the physical package label.`,
        severity: 'missing_evidence',
      })
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'insufficient_evidence',
        findings,
        summary: `Insufficient label evidence to verify ${member.name}'s profile.`,
      }
    }

    if (!hasAnyRestriction) {
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'no_conflict_detected',
        findings: [],
        summary: `No restrictions configured for ${member.name}; complete label reviewed.`,
      }
    }

    // 1. Run Guardian Deterministic Verifier
    if (constraints.length > 0) {
      const det = evaluateDeterministicSafety(evidence, constraints)
      if (det.status === 'excluded') {
        for (const r of det.reasons) {
          findings.push({
            ingredientOrSource: det.allergenHits?.join(', ') || 'Declared Ingredient / Cross-Contact',
            reason: r,
            severity: 'danger',
          })
        }
      } else if (det.status === 'needs_review') {
        for (const r of det.reasons) {
          findings.push({
            ingredientOrSource: det.precautionaryNotice ? 'Cross-Contact Advisory' : 'Unverified Claim / Evidence Gap',
            reason: r,
            severity: 'review',
          })
        }
      }
    }

    // 2. Run Clinical Preferences Engine (vegan, vegetarian, diabetic, PCOD, kids, renal, religious)
    if (product.rawAnalysis && prefStrings.length > 0) {
      const baseAnalysis: IngredientAnalysis = {
        product_name: product.rawAnalysis.product_name || product.name,
        brand: product.rawAnalysis.brand || 'Brand',
        health_score: product.rawAnalysis.health_score ?? null,
        health_score_reason: product.rawAnalysis.health_score_reason || '',
        safety_level: product.rawAnalysis.safety_level || 'insufficient_evidence',
        description: product.rawAnalysis.description || '',
        panel_status: product.panelStatus || product.rawAnalysis.panel_status || 'extracted',
        ingredients: ingredientNames.map((n) => ({ name: n, status: 'safe', reason: '' })),
        additives: product.rawAnalysis.additives || [],
        allergens: declaredList,
        allergens_declared: declaredList,
        nutrition_facts: product.rawAnalysis.nutrition_facts || { panel_status: 'extracted' },
        recommendations: [],
      }

      const prefResult = applyPreferences(baseAnalysis, prefStrings)
      const alerts = prefResult.dietary_compatibility?.dietary_alerts || []
      for (const al of alerts) {
        if (al.state === 'declared' || al.state === 'potential_match') {
          findings.push({
            ingredientOrSource: al.source_label_text || al.preference_label,
            reason: al.explanation,
            severity: 'danger',
          })
        } else if (al.state === 'cross_contact' || al.state === 'insufficient_info') {
          findings.push({
            ingredientOrSource: al.source_label_text || al.preference_label,
            reason: al.explanation,
            severity: 'review',
          })
        }
      }
    }

    // 3. Check custom / unrecognized restrictions & religious optional strict rules (verbatim preservation)
    const corpus = `${ingredientsText} ${allergenStatement}`.toLowerCase()
    const extraCustomChecks = [...customTerms]
    if (member.strictReligiousRules?.excludeRootVeg) {
      extraCustomChecks.push('potato', 'carrot', 'radish', 'beetroot', 'onion', 'garlic', 'ginger', 'turmeric')
    }
    if (member.strictReligiousRules?.excludeAsafoetida) {
      extraCustomChecks.push('hing', 'asafoetida', 'asafetida')
    }
    if (member.strictReligiousRules?.excludeHoney) {
      extraCustomChecks.push('honey')
    }
    if (member.strictReligiousRules?.excludeDairy) {
      extraCustomChecks.push('milk', 'butter', 'ghee', 'whey', 'casein', 'paneer', 'cheese', 'cream')
    }

    for (const term of Array.from(new Set(extraCustomChecks))) {
      const clean = term.trim()
      if (!clean) continue
      const regex = new RegExp(`(^|[^a-z0-9])${escapeRegExp(clean)}([^a-z0-9]|$)`, 'i')
      if (regex.test(corpus)) {
        const alreadyReported = findings.some(
          (f) => f.ingredientOrSource.toLowerCase().includes(clean.toLowerCase()) || f.reason.toLowerCase().includes(clean.toLowerCase())
        )
        if (!alreadyReported) {
          findings.push({
            ingredientOrSource: clean,
            reason: `Ingredient or warning matched ${member.name}'s restricted item "${clean}".`,
            severity: 'danger',
          })
        }
      }
    }

    // Deduplicate findings
    const uniqueFindings = findings.filter(
      (f, idx, arr) => arr.findIndex((x) => x.reason === f.reason) === idx
    )

    const hasDanger = uniqueFindings.some((f) => f.severity === 'danger')
    const hasMissing = uniqueFindings.some((f) => f.severity === 'missing_evidence')
    const hasReview = uniqueFindings.some((f) => f.severity === 'review')

    if (hasDanger) {
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'conflict_detected',
        findings: uniqueFindings,
        summary: uniqueFindings[0].reason,
      }
    }

    if (hasMissing) {
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'insufficient_evidence',
        findings: uniqueFindings,
        summary: uniqueFindings[0].reason,
      }
    }

    if (hasReview) {
      return {
        memberId: member.id,
        memberName: member.name,
        status: 'needs_review',
        findings: uniqueFindings,
        summary: uniqueFindings[0].reason,
      }
    }

    return {
      memberId: member.id,
      memberName: member.name,
      status: 'no_conflict_detected',
      findings: [],
      summary: `No conflict detected across ${member.allergies.length + member.dietaryPreferences.length + member.customAvoid.length} active rule(s) on complete ingredient text.`,
    }
  })
}
