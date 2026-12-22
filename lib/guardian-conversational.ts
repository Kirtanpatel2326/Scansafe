/**
 * ScanSafe 2.0 — Guardian AI Conversational Intent & Reasoning Layer
 * Parses natural language shopping queries ("Find eggless white chocolate similar to Toblerone",
 * "Find Swaminarayan-friendly snacks under ₹200", "Compare these products for my family",
 * "Explain why this product conflicts"), extracts structured constraints & budgets,
 * invokes deterministic verification, and formats honest, non-hallucinated responses
 * in English, Hindi, or Gujarati.
 */

import type { Constraint } from '@/lib/guardian-agent/orchestrator/types'
import { evaluateProductForFamily, type FamilyMemberProfile } from './family-shield'
import type { AppProductRecord } from './app-preview-data'

export type GuardianIntentType =
  | 'product_search'
  | 'explain_conflict'
  | 'lower_sugar_alternative'
  | 'family_compare'
  | 'general_food_qa'

export interface ParsedGuardianRequest {
  intent: GuardianIntentType
  extractedConstraints: Constraint[]
  extractedExtraTerms: string[]
  budget: number | null
  currency: 'INR' | 'AED' | 'USD' | 'GBP'
  cleanProductQuery: string
  familyAware: boolean
}

const NL_CONSTRAINT_PATTERNS: Array<{ constraint: Constraint; regex: RegExp }> = [
  { constraint: 'egg', regex: /(?:\b(?:eggless|egg-free)\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\beggs?\b)/i },
  { constraint: 'milk', regex: /(?:\b(?:dairy-free|milk-free|lactose-free)\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\b(?:milk|dairy)\b)/i },
  { constraint: 'peanut', regex: /(?:\bpeanut-free\b|\bgroundnut-free\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bpeanuts?\b)/i },
  { constraint: 'tree_nut', regex: /(?:\b(?:nut-free|tree-nut-free)\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bnuts?\b)/i },
  { constraint: 'gluten', regex: /(?:\bgluten-free\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bgluten\b)/i },
  { constraint: 'wheat', regex: /(?:\bwheat-free\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bwheat\b)/i },
  { constraint: 'soy', regex: /(?:\b(?:soy-free|soya-free)\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bsoy\b)/i },
  { constraint: 'sesame', regex: /(?:\bsesame-free\b|\b(?:without|no|avoid)\b[^.?!]{0,45}\bsesame\b)/i },
  { constraint: 'halal', regex: /\bhalal\b/i },
  { constraint: 'jain', regex: /\bjain\b/i },
  { constraint: 'swaminarayan', regex: /\bswaminarayan\b/i },
]

export function parseGuardianNaturalLanguageRequest(
  message: string,
  defaultCurrency: 'INR' | 'AED' | 'USD' | 'GBP' = 'INR'
): ParsedGuardianRequest {
  const lower = message.toLowerCase()

  let intent: GuardianIntentType = 'product_search'
  if (/why.*conflict|explain.*conflict|safe for me|can .* eat this/i.test(message)) {
    intent = 'explain_conflict'
  } else if (/lower.?sugar|less sugar|low glycemic|sugar.?free alternative/i.test(message)) {
    intent = 'lower_sugar_alternative'
  } else if (/compare|versus|\bvs\b|which is better/i.test(message)) {
    intent = 'family_compare'
  }

  const extractedConstraints = new Set<Constraint>()
  for (const rule of NL_CONSTRAINT_PATTERNS) {
    if (rule.regex.test(lower)) {
      extractedConstraints.add(rule.constraint)
    }
  }

  const extractedExtraTerms: string[] = []
  if (/(?:\b(?:without|no|avoid)\b[^.?!]{0,40}\bonion\b|\bonion-?free\b)/i.test(lower)) extractedExtraTerms.push('onion')
  if (/(?:\b(?:without|no|avoid)\b[^.?!]{0,40}\bgarlic\b|\bgarlic-?free\b)/i.test(lower)) extractedExtraTerms.push('garlic')
  if (/\bvegetarian\b/i.test(lower)) extractedExtraTerms.push('vegetarian')

  // Currency & budget extraction (e.g., "under ₹200", "below 25 AED", "$10")
  let currency: 'INR' | 'AED' | 'USD' | 'GBP' = defaultCurrency
  if (/aed|dirham/i.test(lower)) currency = 'AED'
  else if (/₹|\binr\b|rupee|rs\.?/i.test(lower)) currency = 'INR'
  else if (/\$|\busd\b|dollar/i.test(lower)) currency = 'USD'

  let budget: number | null = null
  const budgetMatch = message.match(/(?:under|below|less than|max(?:imum)?|budget)\s*(?:₹|rs\.?|inr|aed|\$|usd)?\s*(\d+(?:\.\d+)?)/i)
  if (budgetMatch && budgetMatch[1]) {
    budget = Number(budgetMatch[1])
  } else {
    const symbolMatch = message.match(/(?:₹|\$|AED\s*)(\d+(?:\.\d+)?)/i)
    if (symbolMatch && symbolMatch[1]) budget = Number(symbolMatch[1])
  }

  const familyAware = /\b(family|household|kids|aarav|papa|maa|everyone|members?)\b/i.test(lower)

  const cleanProductQuery = message
    .replace(/\b(find|search|recommend|show|me|please|under|below|similar to|for my family|my preferences)\b/gi, ' ')
    .replace(/(?:₹|aed|inr|usd|\$)\s*\d+(?:\.\d+)?/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return {
    intent,
    extractedConstraints: Array.from(extractedConstraints),
    extractedExtraTerms,
    budget,
    currency,
    cleanProductQuery: cleanProductQuery || message.trim(),
    familyAware,
  }
}

export function buildGuardianConflictExplanation(
  product: AppProductRecord,
  familyMembers: FamilyMemberProfile[],
  lang: 'en' | 'hi' | 'gu' | string = 'en'
): {
  headline: string
  details: string[]
  followUps: string[]
  uncertaintyNote: string
} {
  const familyEvals = familyMembers.length > 0 ? evaluateProductForFamily(product, familyMembers) : []
  const flaggedMembers = familyEvals.filter((e) => e.status === 'conflict_detected' || e.status === 'needs_review')
  const incompleteMembers = familyEvals.filter((e) => e.status === 'insufficient_evidence')

  const details: string[] = []
  if (product.status === 'danger') {
    details.push(`${product.name}: ${product.statusTitle} (${product.summaryReason})`)
  } else if (product.status === 'insufficient_evidence') {
    details.push(`${product.name}: Unable to verify safety reliably — ingredient or nutrition panel is incomplete.`)
  } else {
    details.push(`${product.name}: ${product.statusTitle}.`)
  }

  for (const fm of flaggedMembers) {
    details.push(`${fm.memberName}: ${fm.summary}`)
  }
  for (const inc of incompleteMembers) {
    details.push(`${inc.memberName}: ${inc.summary}`)
  }

  let headline = `Guardian Assessment for ${product.name}`
  if (lang === 'hi') {
    headline = `${product.name} के लिए गार्जियन सुरक्षा विश्लेषण`
  } else if (lang === 'gu') {
    headline = `${product.name} માટે ગાર્ડિયન સુરક્ષા વિશ્લેષણ`
  }

  const uncertaintyNote =
    'Deterministic evaluation reflects only visible package text and public catalog evidence. ScanSafe never assumes absent allergen text proves absence.'

  return {
    headline,
    details,
    followUps: [
      `Find lower-sugar alternative to ${product.name}`,
      'Compare scanned items for my family',
      'Explain high-risk additives or E-codes',
    ],
    uncertaintyNote,
  }
}
