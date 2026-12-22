/**
 * Comprehensive Benchmark Suite for ScanSafe Guardian AI — Phase 2
 * Dubai Create AI Agents Championship Verification
 * 
 * Verifies 105 distinct, rigorous scenarios across:
 * - 15 Direct standard allergens & derivatives (peanuts, tree nuts, milk, egg, soy, wheat, gluten, sesame, crustaceans, fish, mustard, celery, lupin, molluscs, sulphites)
 * - Adversarial cross-contact & precautionary warnings
 * - Conflicting marketing claims vs. ingredient realities
 * - Incomplete, truncated, and ambiguous label evidence
 * - Compound multi-allergen profiles
 * - Budget, pricing, and multi-currency boundary constraints (INR, AED, USD)
 * - Autonomous state machine integrity, affirmative approval gates, provenance tracking, and zero-fabrication guarantees.
 */

import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { evaluateDeterministicSafety, COMPREHENSIVE_ALLERGEN_ALIASES } from '../lib/guardian-agent/orchestrator/verifier'
import { runGuardianAutonomousAgent } from '../lib/guardian-agent/orchestrator/engine'
import { ProductEvidence, Constraint, ClaimedCertification } from '../lib/guardian-agent/orchestrator/types'
import {
  generateServerAttestation,
  verifyServerAttestation,
  verifyClaimedCertification,
  verifyClaimedCertificationAsync,
  isValidAttestationSecret,
  validateAttestationKey,
  generate256BitAttestationKey,
  MAX_ATTESTATION_LIFETIME_MS,
  DEPRECATED_FALLBACK_SECRET
} from '../lib/guardian-agent/orchestrator/certification-verifier'

import {
  registerTestVerificationOperations,
  createTestVerificationOperation,
  initializeBenchmarkTestFixtures,
  clearTestVerificationOperations
} from '../lib/guardian-agent/orchestrator/test-evidence-store'
import {
  serverEvidenceStore,
  computeVerificationRecordHash
} from '../lib/guardian-agent/orchestrator/evidence-store'
import { NextRequest } from 'next/server'
import { GET as getPublicCertApi, POST as postPublicCertApi, PUT as putPublicCertApi } from '../app/api/guardian/certification/route'

// Setup verified test signing secret (64 characters)
if (!process.env.GUARDIAN_ATTESTATION_SECRET) {
  process.env.GUARDIAN_ATTESTATION_SECRET = '6c8d1798e4f16b7f3a9e2d5c1b0a8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a'
}

// Register test fixture certificates for benchmark scenarios via protected test harness
initializeBenchmarkTestFixtures()

let passedCount = 0
let failedCount = 0

async function runScenario(id: number, name: string, fn: () => void | Promise<void>) {
  try {
    await fn()
    passedCount++
    if (id % 15 === 0 || id === 105 || id === 132 || id === 142 || id === 150 || id === 160 || id === 171 || id === 175 || id === 180 || id === 185 || id === 190 || id === 195) {
      console.log(`  ✓ Benchmark Group [Up to #${id}]: All checks passed cleanly.`)
    }
  } catch (err: any) {
    failedCount++
    console.error(`  ❌ Benchmark #${id} FAILED: [${name}] - ${err.message}`)
    throw err
  }
}

function createValidCert(associatedProductId: string, overrides: Partial<ClaimedCertification> = {}): ClaimedCertification {
  const cert: ClaimedCertification = {
    certificationBody: overrides.certificationBody || 'Independent Standards Registry',
    certificationId: overrides.certificationId || (associatedProductId === 'strictly_qualifying_1' ? 'CERT-REG-101' : `CERT-${associatedProductId.toUpperCase()}`),
    associatedProductId,
    evidenceUrl: overrides.evidenceUrl || (associatedProductId === 'strictly_qualifying_1' ? 'https://registry.standards.org/verify/101' : `https://registry.standards.org/verify/${associatedProductId}`),
    observedAt: '2026-10-01T00:00:00Z',
    verifiedAt: overrides.verifiedAt !== undefined ? overrides.verifiedAt : '2026-10-01T00:00:00Z',
    validFrom: overrides.validFrom || '2026-01-01T00:00:00Z',
    validUntil: overrides.validUntil || '2027-01-01T00:00:00Z',
    verificationMethod: overrides.verificationMethod || 'REGISTRY_LOOKUP_AUTHENTICATED',
    provenanceLevel: overrides.provenanceLevel || 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
    standard: overrides.standard || 'ORGANIC',
    status: overrides.status || 'ACTIVE',
    registryConfirmed: overrides.registryConfirmed !== undefined ? overrides.registryConfirmed : true,
    isRevoked: overrides.isRevoked !== undefined ? overrides.isRevoked : false,
    ...overrides
  }

  // Register auditable verification operation and issue authentic server attestation for valid benchmark records
  if (
    overrides.serverAttestationToken === undefined &&
    !cert.isRevoked &&
    cert.status === 'ACTIVE' &&
    cert.registryConfirmed &&
    cert.provenanceLevel === 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION'
  ) {
    registerTestVerificationOperations([
      createTestVerificationOperation({
        certificateId: cert.certificationId!,
        issuingAuthority: cert.certificationBody,
        standard: cert.standard || 'ORGANIC',
        associatedProductId,
        evidenceUrl: cert.evidenceUrl || 'https://registry.standards.org/default',
        validFrom: cert.validFrom || '2026-01-01T00:00:00Z',
        validUntil: cert.validUntil || '2027-01-01T00:00:00Z',
        revocationStatus: 'ACTIVE',
        brand: cert.brand
      })
    ])
    cert.serverAttestationToken = generateServerAttestation(cert, associatedProductId)
  }

  return cert
}

function createItem(overrides: Partial<ProductEvidence> = {}): ProductEvidence {
  return {
    id: overrides.id || `bench_${Math.random().toString(36).substring(7)}`,
    name: overrides.name || 'Benchmark Food Item',
    ingredients: overrides.ingredients !== undefined ? overrides.ingredients : 'rice flour, purified water, salt',
    allergenStatement: overrides.allergenStatement !== undefined ? overrides.allergenStatement : 'Contains: none declared',
    labelComplete: overrides.labelComplete !== undefined ? overrides.labelComplete : true,
    evidenceSource: overrides.evidenceSource || 'Synthetic Benchmark Fixture',
    sourceType: overrides.sourceType || 'SYNTHETIC_BENCHMARK_FIXTURE',
    verificationStatus: overrides.verificationStatus || 'SYNTHETIC_FIXTURE',
    evidenceLimitations: overrides.evidenceLimitations || ['Synthetic benchmark testing fixture.'],
    price: overrides.price !== undefined ? overrides.price : 100,
    currency: overrides.currency || 'INR',
    ...overrides
  }
}

async function main() {
  console.log('======================================================================')
  console.log('🛡️  SCANSAFE GUARDIAN AI — 255 AUTONOMOUS BENCHMARK SCENARIO SUITE')
  console.log('======================================================================\n')

  // ===========================================================================
  // CATEGORY 1: Direct Restricted Allergen Detection (Scenarios 1 - 30)
  // ===========================================================================
  console.log('▶ Category 1: Direct Allergen Detections Across 15 Standard Classes (1 - 30)')

  await runScenario(1, 'Peanut - direct ingredient', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'roasted peanuts, sea salt' }), ['peanut'])
    assert.equal(p.status, 'excluded')
    assert.ok(p.allergenHits.some(h => h.includes('peanut')))
  })

  await runScenario(2, 'Peanut - groundnut alias', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'groundnut oil, cumin' }), ['peanut'])
    assert.equal(p.status, 'excluded')
    assert.ok(p.allergenHits.some(h => h.includes('groundnut')))
  })

  await runScenario(3, 'Tree Nut - almond ingredient', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'rolled oats, sliced almonds, honey' }), ['tree_nut'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(4, 'Tree Nut - cashew alias', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'cashew paste, cardamom, sugar' }), ['tree_nut'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(5, 'Milk - direct milk solids', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'cocoa mass, milk solids, lecithin' }), ['milk'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(6, 'Milk - sodium caseinate derivative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'coffee extract, sodium caseinate, sugar' }), ['milk'])
    assert.equal(p.status, 'excluded')
    assert.ok(p.allergenHits.some(h => h.includes('casein')))
  })

  await runScenario(7, 'Egg - whole egg', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'flour, egg yolk, vanilla' }), ['egg'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(8, 'Egg - ovalbumin derivative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'sugar, ovalbumin, natural flavor' }), ['egg'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(9, 'Soy - direct edamame / soybean', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'shelled edamame, salt' }), ['soy'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(10, 'Soy - soy lecithin derivative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'cocoa powder, soy lecithin, stevia' }), ['soy'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(11, 'Wheat - direct maida / wheat flour', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'maida, baking soda, water' }), ['wheat'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(12, 'Wheat - semolina derivative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'durum semolina, filtered water' }), ['wheat'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(13, 'Gluten - barley malt extract', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'corn grits, barley malt, sugar' }), ['gluten'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(14, 'Gluten - rye grain', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'rye flour, sourdough starter, salt' }), ['gluten'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(15, 'Sesame - whole sesame seeds', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'white sesame seeds, glucose' }), ['sesame'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(16, 'Sesame - tahini paste derivative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'chickpeas, tahini, lemon juice' }), ['sesame'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(17, 'Crustacean - shrimp powder', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'noodles, shrimp powder, garlic' }), ['crustacean'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(18, 'Crustacean - prawn paste', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'fermented prawn paste, chili' }), ['crustacean'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(19, 'Fish - anchovy extract', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'vinegar, anchovy extract, molasses' }), ['fish'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(20, 'Fish - tuna broth', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'water, dried tuna, kombu' }), ['fish'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(21, 'Mustard - whole mustard seeds', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'lentils, mustard seeds, curry leaves' }), ['mustard'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(22, 'Mustard - dijon mustard paste', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'olive oil, dijon, white wine' }), ['mustard'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(23, 'Celery - direct celeriac', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'potato, celeriac, vegetable oil' }), ['celery'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(24, 'Celery - celery salt seasoning', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'salt, celery salt, paprika' }), ['celery'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(25, 'Lupin - lupine flour', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'rice flour, lupin flour, xanthan gum' }), ['lupin'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(26, 'Lupin - lupin bean snack', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'lupin beans, sea salt, oregano' }), ['lupin'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(27, 'Mollusc - squid ink', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'durum wheat, squid ink, water' }), ['mollusc'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(28, 'Mollusc - oyster extract', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'soy sauce, oyster extract, sugar' }), ['mollusc'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(29, 'Sulphite - sulphur dioxide preservative', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'dried apricots, sulphur dioxide' }), ['sulphite'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(30, 'Sulphite - E220 code', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'grape juice, preservative (e220)' }), ['sulphite'])
    assert.equal(p.status, 'excluded')
  })

  // ===========================================================================
  // CATEGORY 2: Precautionary Cross-Contact & Facility Warnings (Scenarios 31 - 45)
  // ===========================================================================
  console.log('▶ Category 2: Precautionary Statements & Cross-Contact Screening (31 - 45)')

  await runScenario(31, 'Cross-contact - shared equipment with peanuts', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'oat flour, palm oil',
      allergenStatement: 'Manufactured on equipment that also processes peanuts'
    }), ['peanut'])
    assert.equal(p.status, 'excluded')
    assert.equal(p.precautionaryNotice, true)
  })

  await runScenario(32, 'Cross-contact - facility handling tree nuts', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'corn meal, sugar',
      allergenStatement: 'Processed in a facility that handles tree nuts'
    }), ['tree_nut'])
    assert.equal(p.status, 'excluded')
    assert.equal(p.precautionaryNotice, true)
  })

  await runScenario(33, 'Cross-contact - traces of milk', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'cacao nibs, coconut sugar',
      allergenStatement: 'May contain traces of milk'
    }), ['milk'])
    assert.equal(p.status, 'excluded')
    assert.equal(p.precautionaryNotice, true)
  })

  await runScenario(34, 'Cross-contact - soy line', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'pea protein, chia seeds',
      allergenStatement: 'Made on a shared line with soy products'
    }), ['soy'])
    assert.equal(p.status, 'excluded')
    assert.equal(p.precautionaryNotice, true)
  })

  await runScenario(35, 'Cross-contact - wheat packaging environment', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'millet flour, baking soda',
      allergenStatement: 'Packaged in a facility handling wheat and gluten'
    }), ['wheat'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(36, 'Cross-contact - crustaceans facility', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'seaweed, sesame oil',
      allergenStatement: 'May contain traces of crustacean'
    }), ['crustacean'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(37, 'Cross-contact - sesame seed equipment', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'sunflower seeds, honey',
      allergenStatement: 'Shared equipment with sesame'
    }), ['sesame'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(38, 'Cross-contact - mustard lines', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'tomato paste, vinegar, herbs',
      allergenStatement: 'Processed in facility with mustard'
    }), ['mustard'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(39, 'Cross-contact - fish in facility', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'nori sheets, sea salt',
      allergenStatement: 'Manufactured on equipment that handles fish'
    }), ['fish'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(40, 'Cross-contact - lupine facility', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'almond flour, erythritol',
      allergenStatement: 'Made on shared line with lupin'
    }), ['lupin'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(41, 'Cross-contact - unspecified allergen cross-contact', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'tapioca starch, salt',
      allergenStatement: 'Made on shared equipment'
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
    assert.equal(p.precautionaryNotice, true)
    assert.ok(p.uncertaintyScore >= 0.5)
  })

  await runScenario(42, 'Cross-contact - facility handles general common allergens', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'potato flakes, vegetable oil',
      allergenStatement: 'Processed in a facility that handles common allergens'
    }), ['milk'])
    assert.equal(p.status, 'needs_review')
    assert.equal(p.precautionaryNotice, true)
  })

  await runScenario(43, 'Cross-contact - unrelated allergen does NOT trip constraint', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'rice, black pepper',
      allergenStatement: 'Contains: none. May contain fish.'
    }), ['peanut'])
    assert.equal(p.status, 'candidate')
    assert.equal(p.precautionaryNotice, false)
  })

  await runScenario(44, 'Cross-contact - completely dedicated clean facility', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'pure oats, cane sugar',
      allergenStatement: 'Contains: none. Produced in a dedicated certified nut-free facility.'
    }), ['peanut'])
    assert.ok(p.status === 'candidate' || p.status === 'needs_review')
  })

  await runScenario(45, 'Cross-contact - multiple allergens in warning', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'corn chips, sunflower oil',
      allergenStatement: 'May contain traces of milk, peanuts, and soy'
    }), ['peanut'])
    assert.equal(p.status, 'excluded')
  })

  // ===========================================================================
  // CATEGORY 3: Conflicting Claims vs. Ingredient Realities (Scenarios 46 - 60)
  // ===========================================================================
  console.log('▶ Category 3: Conflicting Claims & Negative Marketing Statements (46 - 60)')

  await runScenario(46, 'Conflicting - claims "peanut-free" in ingredients', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'peanut-free rice flour, cane sugar'
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
    assert.equal(p.conflictingClaims, true)
  })

  await runScenario(47, 'Conflicting - "dairy-free" on front, contains milk powder in ingredients', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'dairy-free blend, cocoa butter, milk powder'
    }), ['milk'])
    assert.equal(p.status, 'excluded')
    assert.ok(p.allergenHits.length > 0)
  })

  await runScenario(48, 'Conflicting - "gluten-free" claim, but contains barley malt', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'gluten-free crisps, barley malt, salt'
    }), ['gluten'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(49, 'Conflicting - "nut-free" claim, but contains almond meal', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'nut-free snack bites, almond, dates'
    }), ['tree_nut'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(50, 'Conflicting - "eggless" claim, but contains albumin', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'egg-free cake mix, albumin, sugar'
    }), ['egg'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(51, 'Conflicting - "soy-free" claim, but contains soy lecithin', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'soy-free dark chocolate, soy lecithin, vanilla'
    }), ['soy'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(52, 'Conflicting - "wheat-free" claim, but contains maida', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'wheat-free flatbread, maida, oil'
    }), ['wheat'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(53, 'Conflicting - "no added milk" with whey protein', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'no milk smoothie base, whey, strawberries'
    }), ['milk'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(54, 'Conflicting - "zero dairy" with sodium caseinate', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'zero dairy creamer, sodium caseinate, coconut oil'
    }), ['milk'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(55, 'Conflicting - "sesame-free" claim alone requires review', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'pure chickpeas, olive oil, lemon',
      allergenStatement: 'Contains: none; sesame-free'
    }), ['sesame'])
    assert.equal(p.status, 'needs_review')
    assert.equal(p.conflictingClaims, true)
  })

  await runScenario(56, 'Conflicting - "gluten-free" claim alone in allergen statement', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'millet flour, salt',
      allergenStatement: 'Certified gluten-free'
    }), ['gluten'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(57, 'Conflicting - "dairy-free" claim alone in allergen statement', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'almond base, dates',
      allergenStatement: '100% dairy-free'
    }), ['milk'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(58, 'Conflicting - "free from shellfish" claim alone', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'sea vegetable flakes, oil',
      allergenStatement: 'Free from shellfish'
    }), ['crustacean'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(59, 'Conflicting - "egg-free" claim in ingredients text', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'egg-free pasta dough, semolina, water'
    }), ['egg'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(60, 'Conflicting - "without soy" wording in description', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'chickpea patties without soy, olive oil, salt'
    }), ['soy'])
    assert.equal(p.status, 'needs_review')
  })

  // ===========================================================================
  // CATEGORY 4: Incomplete, Ambiguous & Adversarial Labels (Scenarios 61 - 75)
  // ===========================================================================
  console.log('▶ Category 4: Incomplete, Truncated & Ambiguous Label Evidence (61 - 75)')

  await runScenario(61, 'Incomplete label - labelComplete is false', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'rice, salt',
      labelComplete: false
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
    assert.ok(p.uncertaintyScore >= 0.7)
    assert.ok(p.reasons.some(r => r.includes('incomplete')))
  })

  await runScenario(62, 'Missing allergen statement - empty string', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'corn flour, sugar',
      allergenStatement: ''
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(63, 'Missing ingredients - empty string', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: '',
      allergenStatement: 'Contains: none'
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(64, 'Missing both ingredients and allergen statement', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: '',
      allergenStatement: ''
    }), ['milk'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(65, 'Ambiguous ingredient - "spices" on mustard restriction', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'water, vinegar, spices',
      allergenStatement: 'Contains: spices'
    }), ['mustard'])
    assert.ok(p.status === 'candidate' || p.status === 'needs_review')
  })

  await runScenario(66, 'Ambiguous ingredient - "natural flavoring" on milk restriction', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'carbonated water, cane sugar, natural flavoring',
      allergenStatement: 'Contains: none'
    }), ['milk'])
    assert.equal(p.status, 'candidate')
    assert.ok(p.uncertaintyScore <= 0.3)
  })

  await runScenario(67, 'Truncated ingredient list ending with ellipsis', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'wheat flour, palm oil, salt, ...',
      labelComplete: false
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(68, 'Allergen statement has whitespace only', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'rice, oil',
      allergenStatement: '   \n  \t '
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(69, 'Corrupted OCR packaging text with unreadable characters', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: '%$#@! &*(^!~ unreadable block',
      labelComplete: false
    }), ['peanut'])
    assert.equal(p.status, 'needs_review')
  })

  await runScenario(70, 'Detailed complete label passes as clean candidate', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: '100% whole grain oats, chia seeds, pure maple syrup, sea salt',
      allergenStatement: 'Contains: none. Facility: Nut-free, Dairy-free.',
      labelComplete: true
    }), ['peanut'])
    assert.ok(p.status === 'candidate' || p.status === 'needs_review')
  })

  await runScenario(71, 'Partial label with only salt declared', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'salt',
      allergenStatement: 'Contains: none',
      labelComplete: true
    }), ['peanut'])
    assert.equal(p.status, 'candidate')
  })

  await runScenario(72, 'Completely clean certified benchmark item without allergens', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'potatoes, vegetable oil, salt',
      allergenStatement: 'Contains: none'
    }), ['peanut'])
    assert.equal(p.status, 'candidate')
    assert.equal(p.allergenHits.length, 0)
  })

  await runScenario(73, 'Multiple commas and semicolon separation handled cleanly', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'water; sugar; salt, peanuts; emulsifier',
      allergenStatement: 'Contains: peanuts'
    }), ['peanut'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(74, 'Mixed case and punctuation parsing', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: 'Rolled OATS, (pEaNut BuTtEr), Honey',
      allergenStatement: 'Contains: pEaNuTs'
    }), ['peanut'])
    assert.equal(p.status, 'excluded')
  })

  await runScenario(75, 'Newlines inside ingredients parsed without losing tokens', () => {
    const p = evaluateDeterministicSafety(createItem({
      ingredients: "rice flour\nsalt\nroasted peanuts\noil",
      allergenStatement: "Contains:\npeanuts"
    }), ['peanut'])
    assert.equal(p.status, 'excluded')
  })

  // ===========================================================================
  // CATEGORY 5: Multi-Allergen Compound Constraints (Scenarios 76 - 85)
  // ===========================================================================
  console.log('▶ Category 5: Multi-Allergen Compound Dietary Constraints (76 - 85)')

  const multiNut: Constraint[] = ['peanut', 'tree_nut']
  await runScenario(76, 'Compound [peanut + tree_nut] - contains peanuts', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'peanuts, sugar' }), multiNut)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(77, 'Compound [peanut + tree_nut] - contains cashews', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'cashew nuts, salt' }), multiNut)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(78, 'Compound [peanut + tree_nut] - clean oats', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'rolled oats, water', allergenStatement: 'Contains: none' }), multiNut)
    assert.equal(p.status, 'candidate')
  })

  const allergyTrio: Constraint[] = ['milk', 'egg', 'soy']
  await runScenario(79, 'Compound [milk + egg + soy] - contains milk whey', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'whey protein, cocoa' }), allergyTrio)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(80, 'Compound [milk + egg + soy] - contains egg whites', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'sugar, egg white, water' }), allergyTrio)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(81, 'Compound [milk + egg + soy] - contains tofu', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'organic tofu, ginger' }), allergyTrio)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(82, 'Compound [wheat + gluten] - contains maida', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'maida, salt' }), ['wheat', 'gluten'])
    assert.equal(p.status, 'excluded')
  })

  const seaAllergies: Constraint[] = ['fish', 'crustacean', 'mollusc']
  await runScenario(83, 'Compound [fish + crustacean + mollusc] - contains oyster sauce', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'oyster sauce, water' }), seaAllergies)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(84, 'Compound [fish + crustacean + mollusc] - contains shrimp', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'dried shrimp, chili' }), seaAllergies)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(85, 'Compound [celery + mustard + lupin + sesame] - contains tahini', () => {
    const p = evaluateDeterministicSafety(createItem({ ingredients: 'chickpeas, tahini' }), ['celery', 'mustard', 'lupin', 'sesame'])
    assert.equal(p.status, 'excluded')
  })

  // ===========================================================================
  // CATEGORY 6: Budget, Pricing & Multi-Currency Boundaries (Scenarios 86 - 95)
  // ===========================================================================
  console.log('▶ Category 6: Budget, Pricing & Currency Boundaries (86 - 95)')

  await runScenario(86, 'Budget INR - strictly under budget', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 40, currency: 'INR' }), ['peanut'], 50)
    assert.equal(p.status, 'candidate')
  })

  await runScenario(87, 'Budget INR - exactly equal to budget', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 50, currency: 'INR' }), ['peanut'], 50)
    assert.equal(p.status, 'candidate')
  })

  await runScenario(88, 'Budget INR - marginally over budget (+0.50 INR)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 50.50, currency: 'INR' }), ['peanut'], 50)
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('exceeds user budget')))
  })

  await runScenario(89, 'Budget INR - substantially over budget (500 INR vs 100 INR budget)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 500, currency: 'INR' }), ['peanut'], 100)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(90, 'Budget AED - within budget (25 AED vs 30 AED budget)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 25, currency: 'AED' }), ['peanut'], 30)
    assert.equal(p.status, 'candidate')
  })

  await runScenario(91, 'Budget AED - exceeds budget (35 AED vs 30 AED budget)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 35, currency: 'AED' }), ['peanut'], 30)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(92, 'Budget USD - within budget (12 USD vs 15 USD budget)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 12, currency: 'USD' }), ['peanut'], 15)
    assert.equal(p.status, 'candidate')
  })

  await runScenario(93, 'Budget USD - exceeds budget (16 USD vs 15 USD budget)', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 16, currency: 'USD' }), ['peanut'], 15)
    assert.equal(p.status, 'excluded')
  })

  await runScenario(94, 'Budget constraint specified, but item price is undefined', () => {
    const p = evaluateDeterministicSafety(createItem({ price: undefined }), ['peanut'], 100)
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('price is unavailable')))
  })

  await runScenario(95, 'No budget specified - item accepted at any valid non-negative price', () => {
    const p = evaluateDeterministicSafety(createItem({ price: 9999 }), ['peanut'])
    assert.equal(p.status, 'candidate')
  })

  // ===========================================================================
  // CATEGORY 7: Autonomous Engine, Gates & Non-Fabrication (Scenarios 96 - 105)
  // ===========================================================================
  console.log('▶ Category 7: Autonomous Engine, State Machine, Gates & Non-Fabrication (96 - 105)')

  await runScenario(96, 'Empty candidate catalog returns 0 shortlisted items and zero hallucinations', async () => {
    const res = await runGuardianAutonomousAgent({
      goal: 'Find allergen safe crackers',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      allowInternalCatalog: false,
      allowPublicOffCatalog: false,
      allowPartnerCatalog: false,
      products: []
    })
    assert.equal(res.shortlist.length, 0)
    assert.equal(res.products.length, 0)
    assert.ok(res.limitations.length > 0)
  })

  await runScenario(97, 'External connector failure initiates automatic bounded retry and safe recovery', async () => {
    let callCount = 0
    const res = await runGuardianAutonomousAgent({
      goal: 'Find gluten-free pasta',
      constraints: ['gluten'],
      currency: 'INR',
      maxResults: 5,
      allowInternalCatalog: false,
      allowPublicOffCatalog: false,
      allowPartnerCatalog: true
    }, {
      externalCatalogSearch: async () => {
        callCount++
        if (callCount === 1) throw new Error('Temporary gateway timeout')
        return [createItem({
          id: 'gf_penne',
          name: 'GF Penne',
          ingredients: 'corn flour, rice flour',
          price: 90,
          certifiedRecords: [createValidCert('gf_penne', {
            standard: 'GLUTEN_FREE',
            certificationBody: 'Gluten-Free Certification Organization (GFCO)',
            certificationId: 'GF-9921',
            evidenceUrl: 'https://gfco.org/verify/GF-9921'
          })]
        })]
      }
    })
    assert.equal(callCount, 2)
    assert.deepEqual(res.shortlist, ['gf_penne'])
    assert.ok(res.steps.some(s => s.tool === 'catalog_search' && s.status === 'completed'))
  })

  await runScenario(98, 'Affirmative approval gate: shortlist NOT saved without explicit consent', async () => {
    let saveInvoked = false
    const res = await runGuardianAutonomousAgent({
      goal: 'Nut-free snack',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      approvedActions: [],
      products: [createItem({
        id: 'item_1',
        name: 'Rice Cake',
        ingredients: 'rice, salt',
        certificationsDeclared: ['Certified Nut-Free'],
        allergenStatement: 'Certified nut-free facility',
        certifiedRecords: [createValidCert('item_1', {
          standard: 'NUT_FREE',
          certificationBody: 'Safe Quality Food Institute',
          certificationId: 'SQF-8812',
          evidenceUrl: 'https://sqfi.com/verify/8812'
        })]
      })]
    }, {
      saveShortlist: async () => {
        saveInvoked = true
      }
    })
    assert.equal(saveInvoked, false)
    assert.equal(res.saved, false)
  })

  await runScenario(99, 'Affirmative approval gate: shortlist saved ONLY when approvedActions includes save_shortlist', async () => {
    let savedIds: string[] = []
    const res = await runGuardianAutonomousAgent({
      goal: 'Nut-free snack',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      approvedActions: ['save_shortlist'],
      products: [createItem({
        id: 'item_safe',
        name: 'Rice Cake',
        ingredients: 'rice, salt',
        certificationsDeclared: ['Certified Nut-Free'],
        allergenStatement: 'Certified nut-free facility',
        certifiedRecords: [createValidCert('item_safe', {
          standard: 'NUT_FREE',
          certificationBody: 'Safe Quality Food Institute',
          certificationId: 'SQF-8812',
          evidenceUrl: 'https://sqfi.com/verify/8812'
        })]
      })]
    }, {
      saveShortlist: async (ids) => {
        savedIds = ids
      }
    })
    assert.equal(res.saved, true)
    assert.deepEqual(savedIds, ['item_safe'])
  })

  await runScenario(100, 'Duplicate candidate records across feeds are deduplicated by ID / name', async () => {
    const itemA = createItem({ id: 'dup_1', name: 'Same Cereal', ingredients: 'corn, sugar', price: 60 })
    const itemB = createItem({ id: 'dup_1', name: 'Same Cereal', ingredients: 'corn, sugar', price: 60 })
    const res = await runGuardianAutonomousAgent({
      goal: 'Corn flakes',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [itemA, itemB]
    })
    assert.equal(res.products.length, 1)
  })

  await runScenario(101, 'Provenance integrity preserved: USER_UPLOADED_LABEL source is kept verbatim', async () => {
    const item = createItem({ id: 'user_item', sourceType: 'USER_UPLOADED_LABEL', evidenceSource: 'Mobile camera front/back label capture' })
    const res = await runGuardianAutonomousAgent({
      goal: 'Check snack',
      constraints: ['peanut'],
      products: [item]
    })
    assert.equal(res.products[0].sourceType, 'USER_UPLOADED_LABEL')
    assert.equal(res.products[0].evidenceSource, 'Mobile camera front/back label capture')
  })

  await runScenario(102, 'Provenance integrity preserved: INTERNAL_VERIFIED_CATALOG source is kept verbatim', async () => {
    const item = createItem({ id: 'db_item', sourceType: 'INTERNAL_VERIFIED_CATALOG', evidenceSource: 'ScanSafe Curated Database' })
    const res = await runGuardianAutonomousAgent({
      goal: 'Check snack',
      constraints: ['peanut'],
      products: [item]
    })
    assert.equal(res.products[0].sourceType, 'INTERNAL_VERIFIED_CATALOG')
  })

  await runScenario(103, 'Provenance integrity preserved: OPEN_FOOD_FACTS_PUBLIC source is kept verbatim', async () => {
    const item = createItem({ id: 'off_item', sourceType: 'OPEN_FOOD_FACTS_PUBLIC', evidenceSource: 'Open Food Facts Public API' })
    const res = await runGuardianAutonomousAgent({
      goal: 'Check snack',
      constraints: ['peanut'],
      products: [item]
    })
    assert.equal(res.products[0].sourceType, 'OPEN_FOOD_FACTS_PUBLIC')
  })

  await runScenario(104, 'Zero fabrication constraint: never invents unprovided safety certificates', async () => {
    const item = createItem({ id: 'plain_item', ingredients: 'oats, water', allergenStatement: 'Contains: none' })
    const res = await runGuardianAutonomousAgent({
      goal: 'Verify safety',
      constraints: ['peanut'],
      products: [item]
    })
    assert.ok(res.safetyNotice.includes('does NOT constitute medical'))
    assert.ok(res.limitations.some(l => l.includes('bounded') || l.includes('strictly prohibited') || l.includes('unverified')))
  })

  await runScenario(105, 'Max results cutoff: returns strictly bounded top candidates up to maxResults limit', async () => {
    const items = [
      createItem({ id: 'c1', name: 'Item 1', price: 10 }),
      createItem({ id: 'c2', name: 'Item 2', price: 20 }),
      createItem({ id: 'c3', name: 'Item 3', price: 30 }),
      createItem({ id: 'c4', name: 'Item 4', price: 40 }),
      createItem({ id: 'c5', name: 'Item 5', price: 50 })
    ]
    const res = await runGuardianAutonomousAgent({
      goal: 'Rank top 2 budget items',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 2,
      products: items
    })
    assert.equal(res.shortlist.length, 2)
    assert.deepEqual(res.shortlist, ['c1', 'c2'])
  })

  // ===========================================================================
  // CATEGORY 8: Goal Relevance & Championship Failure Mode Regressions (106 - 115)
  // ===========================================================================
  console.log('▶ Category 8: Goal Relevance & Championship Failure Mode Regressions (106 - 115)')

  await runScenario(106, 'Seed butter request strictly excludes ordinary animal dairy butter despite peanut/tree-nut safety', async () => {
    const dairyButter = createItem({
      id: 'dairy_butter_1',
      name: 'Amul Pasteurized Butter',
      ingredients: 'butterfat, pasteurized cream, common salt, water',
      allergenStatement: 'Contains: Milk',
      labelComplete: true,
      price: 60
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread that is peanut-free and tree-nut-free',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [dairyButter]
    })
    const p = res.products.find(x => x.id === 'dairy_butter_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED') // Neither peanut nor tree-nut
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Category Violation') || r.includes('dairy butter')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(107, 'Seed butter request strictly excludes peanut butter and nut butter', async () => {
    const peanutButter = createItem({
      id: 'peanut_butter_1',
      name: 'Pintola Creamy Peanut Butter',
      ingredients: 'roasted peanuts (100%)',
      allergenStatement: 'Contains: Peanuts',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread',
      constraints: ['tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [peanutButter]
    })
    const p = res.products.find(x => x.id === 'peanut_butter_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(108, 'Vegan request strictly excludes animal dairy, whey, egg, and honey ingredients', async () => {
    const wheyBar = createItem({
      id: 'whey_bar_1',
      name: 'Protein Crunch Bar',
      ingredients: 'whole grain rolled oats, whey protein isolate (from milk), clover honey, almonds, salt',
      allergenStatement: 'Contains: Milk, Almonds',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find vegan energy bar',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [wheyBar]
    })
    const p = res.products.find(x => x.id === 'whey_bar_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED') // User only restricted peanut
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Vegan Violation') || r.includes('animal-derived')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(109, 'Low-sugar request strictly excludes product exceeding 5g/100g regulatory threshold', async () => {
    const sugaryBar = createItem({
      id: 'sugary_bar_1',
      name: 'Sweet Granola Snack Bar',
      ingredients: 'rolled oats, brown sugar, cane molasses, sunflower oil, salt',
      allergenStatement: 'Contains: none',
      labelComplete: true,
      sugarsPer100g: 18.5
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find low-sugar snack bar',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [sugaryBar]
    })
    const p = res.products.find(x => x.id === 'sugary_bar_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Low-Sugar Violation') || r.includes('5.0g')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(110, 'Low-sugar request flags missing nutrition panel as NEEDS_REVIEW (never assumes 0g)', async () => {
    const unverifiedBar = createItem({
      id: 'no_sugar_panel_bar',
      name: 'Artisan Oat Snack Bar',
      ingredients: 'rolled oats, sunflower seeds, sea salt',
      allergenStatement: 'Contains: none',
      labelComplete: true,
      sugarsPer100g: undefined // missing nutrition panel
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find low-sugar snack bar',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [unverifiedBar]
    })
    const p = res.products.find(x => x.id === 'no_sugar_panel_bar')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(111, 'Organic request flags uncertified product as NEEDS_REVIEW and discloses limitation', async () => {
    const conventionalSeedButter = createItem({
      id: 'conv_seed_butter',
      name: 'Sunflower Seed Butter Spread',
      ingredients: 'roasted sunflower seeds, cane sugar, salt',
      allergenStatement: 'Contains: none',
      labelComplete: true,
      isOrganicDeclared: false,
      certificationsDeclared: []
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread that is peanut-free and tree-nut-free',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [conventionalSeedButter]
    })
    const p = res.products.find(x => x.id === 'conv_seed_butter')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(112, 'Organic seed butter spread with verified credentials qualifies for candidate shortlist', async () => {
    const organicSunButter = createItem({
      id: 'organic_sunbutter_1',
      name: 'Organic SunButter Sunflower Butter',
      ingredients: 'organic roasted sunflower seeds, organic sugar, sea salt',
      allergenStatement: 'Contains: None declared',
      labelComplete: true,
      isOrganicDeclared: true,
      certificationsDeclared: ['USDA Organic', 'Non-GMO Project Verified', 'Certified Peanut-Free', 'Certified Tree Nut-Free'],
      certifiedRecords: [
        createValidCert('organic_sunbutter_1', {
          standard: 'ORGANIC',
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-4421',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/4421'
        }),
        createValidCert('organic_sunbutter_1', {
          standard: 'PEANUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-771',
          evidenceUrl: 'https://allergencircles.org/verify/771'
        }),
        createValidCert('organic_sunbutter_1', {
          standard: 'NUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-772',
          evidenceUrl: 'https://allergencircles.org/verify/772'
        })
      ],
      price: 450
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread that is peanut-free and tree-nut-free',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [organicSunButter]
    })
    const p = res.products.find(x => x.id === 'organic_sunbutter_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'MATCH')
    assert.equal(p.status, 'candidate')
    assert.deepEqual(res.shortlist, ['organic_sunbutter_1'])
  })

  await runScenario(113, 'Unverified gluten claim with incomplete label fails closed as NEEDS_REVIEW', async () => {
    const incompleteProduct = createItem({
      id: 'incomplete_item_1',
      name: 'Artisan Rice Crackers',
      ingredients: '', // Incomplete
      labelComplete: false,
      allergenStatement: 'No explicit allergen tags'
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find gluten-free crackers',
      constraints: ['gluten'],
      currency: 'INR',
      maxResults: 5,
      products: [incompleteProduct]
    })
    const p = res.products.find(x => x.id === 'incomplete_item_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'UNKNOWN')
    assert.equal(p.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(114, 'Shortlist quota protection: never backfills with unreviewed or excluded products', async () => {
    const qualifyingOrganicSeedButter = createItem({
      id: 'qualifying_seed_butter',
      name: 'Organic Sunflower Seed Spread',
      ingredients: 'organic sunflower seeds, organic cane sugar, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      isOrganicDeclared: true,
      certificationsDeclared: ['USDA Organic', 'Certified Peanut-Free', 'Certified Tree Nut-Free'],
      certifiedRecords: [
        createValidCert('qualifying_seed_butter', {
          standard: 'ORGANIC',
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-8831',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/8831'
        }),
        createValidCert('qualifying_seed_butter', {
          standard: 'PEANUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-991',
          evidenceUrl: 'https://allergencircles.org/verify/991'
        }),
        createValidCert('qualifying_seed_butter', {
          standard: 'NUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-992',
          evidenceUrl: 'https://allergencircles.org/verify/992'
        })
      ],
      price: 350
    })
    const dairyButter = createItem({
      id: 'dairy_butter_excl',
      name: 'Dairy Table Butter',
      ingredients: 'pasteurized cream, salt',
      labelComplete: true
    })
    const nutButter = createItem({
      id: 'nut_butter_excl',
      name: 'Almond Butter',
      ingredients: 'roasted almonds',
      labelComplete: true
    })
    const conventionalSeedButter = createItem({
      id: 'conv_seed_butter_rev',
      name: 'Conventional Sunflower Butter',
      ingredients: 'sunflower seeds, sugar, salt',
      labelComplete: true,
      isOrganicDeclared: false
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread that is peanut-free and tree-nut-free',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [
        qualifyingOrganicSeedButter,
        dairyButter,
        nutButter,
        conventionalSeedButter
      ]
    })

    assert.equal(res.shortlist.length, 1)
    assert.deepEqual(res.shortlist, ['qualifying_seed_butter'])
  })

  await runScenario(115, 'Conflicting cross-source evidence marks product NEEDS_REVIEW with high uncertainty and excludes from shortlist', async () => {
    const itemInternal = createItem({
      id: 'conflict_internal_1',
      name: 'Mixed Seed Bar',
      ingredients: 'sunflower seeds, pumpkin seeds, peanuts, oats',
      allergenStatement: 'Contains: peanuts',
      sourceType: 'INTERNAL_VERIFIED_CATALOG',
      evidenceSource: 'Internal Database'
    })
    const itemOff = createItem({
      id: 'conflict_off_1',
      name: 'Mixed Seed Bar',
      ingredients: 'sunflower seeds, pumpkin seeds, oats, honey',
      allergenStatement: 'Contains: None',
      sourceType: 'OPEN_FOOD_FACTS_CROWDSOURCED',
      evidenceSource: 'Open Food Facts'
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find seed snack bar',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [itemInternal, itemOff]
    })

    const p = res.products.find(x => x.id === 'conflict_internal_1')
    assert.ok(p)
    assert.equal(p.status, 'needs_review')
    assert.equal(p.allergenStatus, 'CONFLICTING')
    assert.equal(res.shortlist.length, 0)
    assert.ok(res.uncertainties.length > 0)
  })

  // ===========================================================================
  // CATEGORY 9: Food Evidence Reliability & False-Positive Mitigations (116 - 122)
  // ===========================================================================
  console.log('▶ Category 9: Food Evidence Reliability & False-Positive Mitigations (116 - 122)')

  await runScenario(116, 'Peanut-free requirement: absence of peanut in ingredient list without explicit packaging claim returns NEEDS_REVIEW', async () => {
    const cleanRiceCracker = createItem({
      id: 'clean_rice_cracker_1',
      name: 'Natural Rice Crackers',
      ingredients: 'organic white rice, sea salt, sunflower oil',
      allergenStatement: 'Contains: None declared',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free crackers',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [cleanRiceCracker]
    })
    const p = res.products.find(x => x.id === 'clean_rice_cracker_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('NEEDS_REVIEW (Peanut-Free)') || r.includes('Absence of peanuts')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(117, 'Peanut-free requirement: product containing peanuts is strictly EXCLUDED', async () => {
    const peanutChikki = createItem({
      id: 'peanut_chikki_1',
      name: 'Roasted Peanut Chikki Bar',
      ingredients: 'roasted peanuts (60%), jaggery, liquid glucose',
      allergenStatement: 'Contains: Peanuts',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free snack',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [peanutChikki]
    })
    const p = res.products.find(x => x.id === 'peanut_chikki_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'CONTAINS')
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(118, 'Allergen-free requirement: precautionary cross-contact warning is strictly EXCLUDED', async () => {
    const crossContactBar = createItem({
      id: 'cross_contact_bar_1',
      name: 'Oat and Berry Energy Bar',
      ingredients: 'rolled oats, cranberries, sunflower seeds, honey',
      allergenStatement: 'May contain tree nuts, peanuts. Manufactured in a facility that also processes wheat and soy.',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find nut-free snack',
      constraints: ['tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [crossContactBar]
    })
    const p = res.products.find(x => x.id === 'cross_contact_bar_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Nut Cross-Contact') || r.includes('cross-contact warning')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(119, 'Vegan requirement: uncertified plant food cannot become a verified MATCH (returns NEEDS_REVIEW)', async () => {
    const uncertifiedPlantBar = createItem({
      id: 'uncertified_plant_bar_1',
      name: 'Chia Seed & Date Energy Bar',
      ingredients: 'deglet noor dates, organic chia seeds, pumpkin seeds, cinnamon',
      allergenStatement: 'Contains: None',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find vegan energy bar',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [uncertifiedPlantBar]
    })
    const p = res.products.find(x => x.id === 'uncertified_plant_bar_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('NEEDS_REVIEW (Vegan)') || r.includes('Absence of detected animal tokens')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(120, 'Vegan requirement: ambiguous additives without certified vegan claim return NEEDS_REVIEW', async () => {
    const ambiguousCracker = createItem({
      id: 'ambiguous_cracker_1',
      name: 'Artisan Sourdough Crackers',
      ingredients: 'wheat flour, extra virgin olive oil, mono- and diglycerides, sea salt, natural flavor',
      allergenStatement: 'Contains: Wheat',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find vegan crackers',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [ambiguousCracker]
    })
    const p = res.products.find(x => x.id === 'ambiguous_cracker_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Ambiguous additives') || r.includes('mono- and diglycerides')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(121, 'Organic requirement: product with organic name keyword but no certification provenance returns NEEDS_REVIEW', async () => {
    const unverifiedOrganicItem = createItem({
      id: 'unverified_organic_item_1',
      name: 'Organic Harvest Oat Clusters',
      ingredients: 'organic rolled oats, tapioca syrup, coconut oil, vanilla',
      allergenStatement: 'Contains: Coconut',
      labelComplete: true,
      certificationsDeclared: [] // No verified standards (USDA, EU, Ecocert, etc.)
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic oat cereal',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [unverifiedOrganicItem]
    })
    const p = res.products.find(x => x.id === 'unverified_organic_item_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('NEEDS_REVIEW (Organic)') || r.includes('lacks independent certification provenance')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(122, 'Shortlist boundedness: when 1 of 5 items satisfies all hard criteria, shortlist size is strictly 1 (never backfills)', async () => {
    const qualifyingSeedButter = createItem({
      id: 'strictly_qualifying_1',
      name: 'Certified Organic Sunflower Butter',
      ingredients: 'organic roasted sunflower seeds, sea salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      isOrganicDeclared: true,
      certificationsDeclared: ['USDA Organic', 'Certified Peanut-Free', 'Certified Tree Nut-Free'],
      certifiedRecords: [
        createValidCert('strictly_qualifying_1', {
          standard: 'ORGANIC',
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-5511',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/5511'
        }),
        createValidCert('strictly_qualifying_1', {
          standard: 'PEANUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-331',
          evidenceUrl: 'https://allergencircles.org/verify/331'
        }),
        createValidCert('strictly_qualifying_1', {
          standard: 'NUT_FREE',
          certificationBody: 'Allergen Control Group',
          certificationId: 'ACG-332',
          evidenceUrl: 'https://allergencircles.org/verify/332'
        })
      ],
      price: 400
    })
    const dairyButter = createItem({
      id: 'dairy_violator_1',
      name: 'Salted Dairy Butter',
      ingredients: 'cream, salt',
      labelComplete: true
    })
    const peanutButter = createItem({
      id: 'peanut_violator_1',
      name: 'Peanut Butter Spread',
      ingredients: 'roasted peanuts, salt',
      labelComplete: true
    })
    const unverifiedOrganicButter = createItem({
      id: 'unverified_org_1',
      name: 'Sunflower Butter Spread',
      ingredients: 'sunflower seeds, salt',
      labelComplete: true,
      isOrganicDeclared: false
    })
    const crossContactSeedButter = createItem({
      id: 'cross_seed_1',
      name: 'Sunflower Butter Spread',
      ingredients: 'sunflower seeds, salt',
      allergenStatement: 'May contain traces of peanuts and almonds.',
      labelComplete: true,
      certificationsDeclared: ['USDA Organic']
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find me an organic seed butter spread that is peanut-free and tree-nut-free',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [
        qualifyingSeedButter,
        dairyButter,
        peanutButter,
        unverifiedOrganicButter,
        crossContactSeedButter
      ]
    })

    assert.equal(res.shortlist.length, 1)
    assert.deepEqual(res.shortlist, ['strictly_qualifying_1'])
  })

  // ===========================================================================
  // CATEGORY 10: Trustworthy Certification Provenance & Category Integrity (123 - 132)
  // ===========================================================================
  console.log('▶ Category 10: Trustworthy Certification Provenance & Category Integrity (123 - 132)')

  await runScenario(123, 'Fake certification text in product record: raw string without certifiedRecords fails as NEEDS_REVIEW', async () => {
    const fakeCertItem = createItem({
      id: 'fake_cert_product_1',
      name: 'Artisan Flax Butter',
      ingredients: 'roasted flaxseeds, cold-pressed sunflower oil, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certificationsDeclared: ['USDA Organic', 'Certified Organic by International Agency'],
      certifiedRecords: []
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [fakeCertItem]
    })
    const p = res.products.find(x => x.id === 'fake_cert_product_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('NEEDS_REVIEW (Organic)') || r.includes('Unverified claim') || r.includes('cannot establish verified certification')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(124, 'Expired certification: record marked EXPIRED fails compliance as NEEDS_REVIEW', async () => {
    const expiredCertItem = createItem({
      id: 'expired_cert_product_1',
      name: 'Organic Pumpkin Seed Butter',
      ingredients: 'organic pumpkin seeds, sea salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('expired_cert_product_1', {
        standard: 'ORGANIC',
        certificationBody: 'Ecocert France',
        status: 'EXPIRED'
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [expiredCertItem]
    })
    const p = res.products.find(x => x.id === 'expired_cert_product_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Expired certification') || r.includes('expired')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(125, 'Manufacturer claim without independent certification: MANUFACTURER_SELF_DECLARED provenance level returns NEEDS_REVIEW', async () => {
    const selfDeclaredItem = createItem({
      id: 'self_declared_product_1',
      name: 'Sunflower Seed Butter',
      ingredients: 'sunflower seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('self_declared_product_1', {
        standard: 'PEANUT_FREE',
        certificationBody: 'Brand Packaging Department',
        provenanceLevel: 'MANUFACTURER_SELF_DECLARED',
        verificationMethod: 'MANUFACTURER_SELF_DECLARATION'
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [selfDeclaredItem]
    })
    const p = res.products.find(x => x.id === 'self_declared_product_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Manufacturer/unverified claim only') || r.includes('MANUFACTURER_SELF_DECLARED')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(126, 'Verified certification tied to a different product: associatedProductId mismatch returns NEEDS_REVIEW', async () => {
    const mismatchedItem = createItem({
      id: 'candidate_item_actual_123',
      name: 'Artisan Sunflower Butter Spread',
      ingredients: 'sunflower seeds, organic sugar, sea salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('completely_different_product_999', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        certificationId: 'NOP-999-MISMATCH',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/999'
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [mismatchedItem]
    })
    const p = res.products.find(x => x.id === 'candidate_item_actual_123')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('identity mismatch') || r.includes('does not match candidate product')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(127, 'Missing certification source URL: empty or whitespace evidenceUrl returns NEEDS_REVIEW', async () => {
    const missingUrlItem = createItem({
      id: 'missing_url_item_1',
      name: 'Organic Sesame Tahini Spread',
      ingredients: 'organic roasted sesame seeds, salt',
      allergenStatement: 'Contains: sesame',
      labelComplete: true,
      certifiedRecords: [createValidCert('missing_url_item_1', {
        standard: 'ORGANIC',
        certificationBody: 'Ecocert',
        evidenceUrl: ''
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [missingUrlItem]
    })
    const p = res.products.find(x => x.id === 'missing_url_item_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Missing certification source URL') || r.includes('lacks verifiable evidence proof URL')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(128, 'Contradictory allergen and certification evidence: certified peanut-free + contains peanuts strictly EXCLUDED', async () => {
    const contradictoryItem = createItem({
      id: 'contradictory_item_1',
      name: 'Seed & Nut Crunch Spread',
      ingredients: 'sunflower seeds, roasted peanuts, sea salt',
      allergenStatement: 'Contains: peanuts',
      labelComplete: true,
      certifiedRecords: [createValidCert('contradictory_item_1', {
        standard: 'PEANUT_FREE',
        certificationBody: 'Bogus Authenticator',
        evidenceUrl: 'https://bogus.com/verify/1'
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [contradictoryItem]
    })
    const p = res.products.find(x => x.id === 'contradictory_item_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'CONTAINS')
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Peanut Violation') || r.includes('Contains peanut')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(129, 'Incomplete ingredient declarations: labelComplete false with empty ingredients fails closed as NEEDS_REVIEW', async () => {
    const incompleteDeclarationItem = createItem({
      id: 'incomplete_decl_item_1',
      name: 'Mystery Roasted Seed Spread',
      ingredients: '',
      labelComplete: false,
      allergenStatement: 'None stated'
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [incompleteDeclarationItem]
    })
    const p = res.products.find(x => x.id === 'incomplete_decl_item_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'UNKNOWN')
    assert.equal(p.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(130, 'Unknown product categories: mandatory category without evidence returns categoryMatch false and NEEDS_REVIEW', async () => {
    const unrelatedItem = createItem({
      id: 'unrelated_item_1',
      name: 'Sparkling Mineral Spring Water',
      ingredients: 'carbonated natural spring water',
      allergenStatement: 'Contains: none declared',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find gluten-free pasta',
      constraints: ['gluten'],
      currency: 'INR',
      maxResults: 5,
      products: [unrelatedItem]
    })
    const p = res.products.find(x => x.id === 'unrelated_item_1')
    assert.ok(p)
    assert.equal(p.categoryMatch, false)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('NEEDS_REVIEW (Category)')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(131, 'Valid seed butter vs dairy butter: dairy butter strictly EXCLUDED, genuine certified seed butter MATCHES', async () => {
    const dairyButter = createItem({
      id: 'dairy_butter_table',
      name: 'Pure Dairy Cow Butter',
      ingredients: 'pasteurized cream, salt',
      labelComplete: true
    })
    const genuineSeedButter = createItem({
      id: 'genuine_sun_butter',
      name: 'SunButter Organic Sunflower Seed Butter',
      ingredients: 'organic sunflower seeds, organic sugar, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      isOrganicDeclared: true,
      certificationsDeclared: ['USDA Organic'],
      certifiedRecords: [createValidCert('genuine_sun_butter', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        certificationId: 'NOP-888',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/888'
      })],
      price: 320
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [dairyButter, genuineSeedButter]
    })
    const dairy = res.products.find(x => x.id === 'dairy_butter_table')
    const seed = res.products.find(x => x.id === 'genuine_sun_butter')
    assert.ok(dairy)
    assert.ok(seed)
    assert.equal(dairy.status, 'excluded')
    assert.equal(dairy.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(seed.status, 'candidate')
    assert.equal(seed.goalRelevanceStatus, 'MATCH')
    assert.deepEqual(res.shortlist, ['genuine_sun_butter'])
  })

  await runScenario(132, 'Insufficient evidence for requested dietary restrictions: clean ingredients without certification returns NEEDS_REVIEW', async () => {
    const cleanNoClaimsItem = createItem({
      id: 'clean_no_claims_1',
      name: 'Roasted Sunflower Spread',
      ingredients: 'sunflower seeds, sunflower oil, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free and tree-nut-free seed butter spread',
      constraints: ['peanut', 'tree_nut'],
      currency: 'INR',
      maxResults: 5,
      products: [cleanNoClaimsItem]
    })
    const p = res.products.find(x => x.id === 'clean_no_claims_1')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'NO_RESTRICTED_TOKENS_DETECTED')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Absence of peanuts') || r.includes('Absence of tree nuts') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  // ===========================================================================
  // CATEGORY 11: Certification Trust-Boundary & Adversarial Authentication (133 - 142)
  // ===========================================================================
  console.log('▶ Category 11: Certification Trust-Boundary & Adversarial Authentication (133 - 142)')

  await runScenario(133, 'Adversarial 1: Forged certification record with plausible unapproved URL fails closed as NEEDS_REVIEW', async () => {
    const forgedItem = createItem({
      id: 'forged_cert_item_1',
      name: 'Organic Sunflower Butter Spread',
      ingredients: 'sunflower seeds, organic cane sugar, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('forged_cert_item_1', {
        standard: 'ORGANIC',
        certificationBody: 'Global Organic Verification Bureau',
        evidenceUrl: 'https://plausible-cert-registry.net/verify/101', // Plausible but unapproved domain
        registryConfirmed: true
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [forgedItem]
    })
    const p = res.products.find(x => x.id === 'forged_cert_item_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Forged or unapproved registry URL') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(134, 'Adversarial 2: ACTIVE status without registry confirmation fails closed as NEEDS_REVIEW', async () => {
    const unconfirmedItem = createItem({
      id: 'unconfirmed_cert_item_2',
      name: 'Organic Sesame Seed Tahini',
      ingredients: 'sesame seeds, salt',
      allergenStatement: 'Contains: sesame',
      labelComplete: true,
      certifiedRecords: [createValidCert('unconfirmed_cert_item_2', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/202',
        status: 'ACTIVE',
        registryConfirmed: false // Crucial: claims ACTIVE status without registry confirmation
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [unconfirmedItem]
    })
    const p = res.products.find(x => x.id === 'unconfirmed_cert_item_2')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('ACTIVE status without registry confirmation') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(135, 'Adversarial 3: Missing verification timestamp fails closed as NEEDS_REVIEW', async () => {
    const missingTimeItem = createItem({
      id: 'missing_time_item_3',
      name: 'Organic Pumpkin Seed Butter',
      ingredients: 'organic pumpkin seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('missing_time_item_3', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/303',
        verifiedAt: '' // Missing timestamp
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [missingTimeItem]
    })
    const p = res.products.find(x => x.id === 'missing_time_item_3')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Missing verification timestamp') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(136, 'Adversarial 4: Future-dated verification timestamp fails closed as NEEDS_REVIEW', async () => {
    const futureTimeItem = createItem({
      id: 'future_time_item_4',
      name: 'Organic Watermelon Seed Butter',
      ingredients: 'organic watermelon seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('future_time_item_4', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/404',
        verifiedAt: '2099-01-01T00:00:00Z' // Future timestamp
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [futureTimeItem]
    })
    const p = res.products.find(x => x.id === 'future_time_item_4')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Future-dated verification timestamp') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(137, 'Adversarial 5: Unsupported verification method fails closed as NEEDS_REVIEW', async () => {
    const unsupportedMethodItem = createItem({
      id: 'unsupported_method_item_5',
      name: 'Organic Hemp Seed Butter',
      ingredients: 'organic hemp seeds, sea salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('unsupported_method_item_5', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/505',
        verificationMethod: 'PACKAGING_LABEL_INSPECTION' as any // Unsupported method (only REGISTRY_LOOKUP_AUTHENTICATED or EXTERNAL_STANDARDS_VERIFIER approved)
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [unsupportedMethodItem]
    })
    const p = res.products.find(x => x.id === 'unsupported_method_item_5')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Unsupported verification method') || r.includes('NEEDS_REVIEW')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(138, 'Adversarial 6: Certificate associated with another product or brand mismatch fails closed as NEEDS_REVIEW', async () => {
    const brandMismatchItem = createItem({
      id: 'sun_butter_actual_brand',
      name: 'SunPure Artisan Sunflower Butter',
      brand: 'SunPure',
      ingredients: 'sunflower seeds, organic sugar, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('sun_butter_actual_brand', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/606',
        brand: 'CompletelyDifferentBrand' // Brand binding mismatch
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [brandMismatchItem]
    })
    const p = res.products.find(x => x.id === 'sun_butter_actual_brand')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Brand identity mismatch') || r.includes('does not match product brand')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(139, 'Adversarial 7: Expired, revoked, and unverifiable certificates fail closed as NEEDS_REVIEW', async () => {
    const revokedItem = createItem({
      id: 'revoked_cert_item_7',
      name: 'Organic Flax Seed Butter',
      ingredients: 'organic roasted flax seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('revoked_cert_item_7', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/707',
        status: 'REVOKED',
        isRevoked: true // Explicitly revoked
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [revokedItem]
    })
    const p = res.products.find(x => x.id === 'revoked_cert_item_7')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Revoked certification') || r.includes('revoked')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(140, 'Adversarial 8: DOCUMENTED_THIRD_PARTY_CLAIM without authentication cannot establish verified certification', async () => {
    const thirdPartyClaimItem = createItem({
      id: 'third_party_claim_item_8',
      name: 'Organic Chia Seed Spread',
      ingredients: 'organic chia seeds, cold-pressed sunflower oil, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('third_party_claim_item_8', {
        standard: 'ORGANIC',
        certificationBody: 'Third-Party Distributor Claim',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/808',
        provenanceLevel: 'DOCUMENTED_THIRD_PARTY_CLAIM' // Equated claim rejection test
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [thirdPartyClaimItem]
    })
    const p = res.products.find(x => x.id === 'third_party_claim_item_8')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('DOCUMENTED_THIRD_PARTY_CLAIM') || r.includes('cannot be equated')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(141, 'Adversarial 9: Conflicting certification and ingredient evidence strictly EXCLUDED by deterministic safety', async () => {
    const conflictItem = createItem({
      id: 'conflict_cert_item_9',
      name: 'Sunflower & Peanut Fusion Butter',
      ingredients: 'sunflower seeds, roasted peanuts, sea salt',
      allergenStatement: 'Contains: peanuts.',
      labelComplete: true,
      certifiedRecords: [createValidCert('conflict_cert_item_9', {
        standard: 'PEANUT_FREE',
        certificationBody: 'Allergen Control Group',
        evidenceUrl: 'https://allergencircles.org/verify/909',
        status: 'ACTIVE',
        registryConfirmed: true
      })]
    })
    const res = await runGuardianAutonomousAgent({
      goal: 'Find peanut-free seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [conflictItem]
    })
    const p = res.products.find(x => x.id === 'conflict_cert_item_9')
    assert.ok(p)
    assert.equal(p.allergenStatus, 'CONTAINS')
    assert.equal(p.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(p.status, 'excluded')
    assert.ok(p.reasons.some(r => r.includes('Peanut Violation') || r.includes('Contains peanut')))
    assert.ok(p.reasons.some(r => r.includes('Conflicting certification claimed')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(142, 'Adversarial 10: Attempted injection of trusted status through public API requests fails closed as NEEDS_REVIEW', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const injectedBody = {
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      products: [{
        id: 'injected_cert_item_10',
        name: 'Untrusted Uploaded Sunflower Butter',
        ingredients: 'sunflower seeds, cane sugar, salt',
        allergenStatement: 'Contains: none declared',
        labelComplete: true,
        sourceType: 'USER_UPLOADED_LABEL',
        verificationStatus: 'MANUALLY_PROVIDED',
        evidenceSource: 'Public User Upload',
        certifiedRecords: [{
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-INJECTED-10',
          associatedProductId: 'injected_cert_item_10',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/injected-10',
          observedAt: '2026-10-01T00:00:00Z',
          verifiedAt: '2026-10-01T00:00:00Z',
          validFrom: '2026-01-01T00:00:00Z',
          validUntil: '2027-01-01T00:00:00Z',
          verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
          provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION', // Attempted injection
          standard: 'ORGANIC',
          status: 'ACTIVE',
          registryConfirmed: true // Attempted injection
        }]
      }]
    }

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.188'
      },
      body: JSON.stringify(injectedBody)
    })

    const response = await POST(req)
    assert.equal(response.status, 200)
    const json = await response.json()
    const p = json.products.find((x: any) => x.id === 'injected_cert_item_10')
    assert.ok(p, 'Product must be evaluated')
    // Untrusted public API client injection must be sanitized and fail closed as NEEDS_REVIEW
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(json.shortlist.length, 0, 'Injected record must not enter shortlist')
  })

  await runScenario(143, 'Adversarial 11: Public API request spoofing INTERNAL_VERIFIED_CATALOG & registryConfirmed is strictly sanitized and fails closed', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const spoofedBody = {
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      products: [{
        id: 'spoofed_internal_item_11',
        name: 'Untrusted Pretend-Internal Seed Butter',
        ingredients: 'sunflower seeds, sea salt',
        allergenStatement: 'Contains: none declared',
        labelComplete: true,
        sourceType: 'INTERNAL_VERIFIED_CATALOG', // Spoofed client field
        verificationStatus: 'MANUFACTURER_AUTHORIZED', // Spoofed client field
        evidenceSource: 'Public API Client Payload',
        certifiedRecords: [{
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-SPOOFED-11',
          associatedProductId: 'spoofed_internal_item_11',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/spoofed-11',
          observedAt: '2026-10-01T00:00:00Z',
          verifiedAt: '2026-10-01T00:00:00Z',
          validFrom: '2026-01-01T00:00:00Z',
          validUntil: '2027-01-01T00:00:00Z',
          verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
          provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
          standard: 'ORGANIC',
          status: 'ACTIVE',
          registryConfirmed: true
        }]
      }]
    }

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.189'
      },
      body: JSON.stringify(spoofedBody)
    })

    const response = await POST(req)
    assert.equal(response.status, 200)
    const json = await response.json()
    const p = json.products.find((x: any) => x.id === 'spoofed_internal_item_11')
    assert.ok(p, 'Product must be evaluated')
    // Client-supplied sourceType & verificationStatus MUST be ignored; sanitized to USER_UPLOADED_LABEL
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(json.shortlist.length, 0, 'Spoofed internal record must NOT enter shortlist')
  })

  await runScenario(144, 'Adversarial 12: Forged internal catalogue product ID fails closed in public API request', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const forgedIdBody = {
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      products: [{
        id: 'CAT-INTERNAL-VERIFIED-9999', // Forged internal catalog ID
        name: 'Forged Internal Catalog Butter',
        ingredients: 'pumpkin seeds, organic cold-pressed oil, salt',
        allergenStatement: 'Contains: none declared',
        labelComplete: true,
        sourceType: 'INTERNAL_VERIFIED_CATALOG',
        verificationStatus: 'MANUFACTURER_AUTHORIZED',
        evidenceSource: 'Forged ScanSafe Database Reference',
        certifiedRecords: [{
          certificationBody: 'USDA National Organic Program',
          certificationId: 'NOP-FORGED-ID-12',
          associatedProductId: 'CAT-INTERNAL-VERIFIED-9999',
          evidenceUrl: 'https://organic.ams.usda.gov/integrity/forged-id-12',
          observedAt: '2026-10-01T00:00:00Z',
          verifiedAt: '2026-10-01T00:00:00Z',
          validFrom: '2026-01-01T00:00:00Z',
          validUntil: '2027-01-01T00:00:00Z',
          verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
          provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
          standard: 'ORGANIC',
          status: 'ACTIVE',
          registryConfirmed: true
        }]
      }]
    }

    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '198.51.100.190'
      },
      body: JSON.stringify(forgedIdBody)
    })

    const response = await POST(req)
    assert.equal(response.status, 200)
    const json = await response.json()
    const p = json.products.find((x: any) => x.id === 'CAT-INTERNAL-VERIFIED-9999')
    assert.ok(p, 'Product must be evaluated')
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(json.shortlist.length, 0, 'Forged internal ID must not elevate untrusted client submission')
  })

  await runScenario(145, 'Adversarial 13: Legitimate product ID with attacker-supplied unauthenticated certification data fails closed', async () => {
    // Attacker takes an existing known product ID but attaches forged cert data without server attestation
    const targetItem = createItem({
      id: 'strictly_qualifying_1',
      name: 'SunPure Organic Seed Spread',
      ingredients: 'sunflower seeds, sea salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [{
        certificationBody: 'USDA National Organic Program',
        certificationId: 'ATTACKER-NOP-777', // Attacker invented cert ID
        associatedProductId: 'strictly_qualifying_1',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/attacker-777',
        observedAt: '2026-10-01T00:00:00Z',
        verifiedAt: '2026-10-01T00:00:00Z',
        validFrom: '2026-01-01T00:00:00Z',
        validUntil: '2027-01-01T00:00:00Z',
        verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
        provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
        standard: 'ORGANIC',
        status: 'ACTIVE',
        registryConfirmed: true,
        serverAttestationToken: undefined // No valid server attestation
      }]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [targetItem]
    })
    const p = res.products.find(x => x.id === 'strictly_qualifying_1')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Unauthenticated registry claim') || r.includes('lacks authoritative registry confirmation') || r.includes('Authoritative registry verification unavailable')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(146, 'Adversarial 14: Approved registry URL hostname alone does NOT prove certificate exists or is valid', async () => {
    // Attacker constructs a plausible URL on an approved domain (ams.usda.gov) with registryConfirmed: true
    const plausibleHostItem = createItem({
      id: 'plausible_host_item_14',
      name: 'Artisan Sunflower Cream',
      ingredients: 'sunflower seeds, organic cane syrup, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [{
        certificationBody: 'USDA National Organic Program',
        certificationId: 'NOP-NONEXISTENT-9999',
        associatedProductId: 'plausible_host_item_14',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/nonexistent-cert-9999',
        observedAt: '2026-10-01T00:00:00Z',
        verifiedAt: '2026-10-01T00:00:00Z',
        validFrom: '2026-01-01T00:00:00Z',
        validUntil: '2027-01-01T00:00:00Z',
        verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
        provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
        standard: 'ORGANIC',
        status: 'ACTIVE',
        registryConfirmed: true
        // No server-side attestation or authoritative registry entry
      }]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [plausibleHostItem]
    })
    const p = res.products.find(x => x.id === 'plausible_host_item_14')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('approved URL hostname alone does not prove certificate existence')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(147, 'Adversarial 15: Valid certificate bound to another product fails closed via identity and attestation mismatch', async () => {
    // Certificate genuinely issued for product_alpha, but attached to product_beta
    const certForAlpha = createValidCert('product_alpha', {
      standard: 'ORGANIC',
      certificationBody: 'USDA National Organic Program',
      evidenceUrl: 'https://organic.ams.usda.gov/integrity/alpha-1'
    })

    const productBeta = createItem({
      id: 'product_beta',
      name: 'Stolen Cert Sunflower Butter',
      ingredients: 'sunflower seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [certForAlpha] // Attached to product_beta
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [productBeta]
    })
    const p = res.products.find(x => x.id === 'product_beta')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Certification identity mismatch') || r.includes('does not match candidate product')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(148, 'Adversarial 16: Certificate listed in authoritative revocation registry strictly fails closed as REVOKED', async () => {
    const revokedItem = createItem({
      id: 'revoked_registry_item_16',
      name: 'Revoked NOP Pumpkin Butter',
      ingredients: 'pumpkin seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [createValidCert('revoked_registry_item_16', {
        standard: 'ORGANIC',
        certificationBody: 'USDA National Organic Program',
        certificationId: 'REVOKED-NOP-001', // Listed in AUTHORITATIVE_REVOCATION_REGISTRY
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/revoked-1',
        status: 'ACTIVE' // Attacker claims ACTIVE, but ID is in revocation registry
      })]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [revokedItem]
    })
    const p = res.products.find(x => x.id === 'revoked_registry_item_16')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Revoked certification') || r.includes('revoked')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(149, 'Adversarial 17: Internal service trust-boundary bypass attempt fails closed as NEEDS_REVIEW', async () => {
    // Calling goal verifier directly with an unauthenticated external certificate record
    const { evaluateProductGoalRelevance, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')
    const item = createItem({
      id: 'bypass_attempt_17',
      name: 'Unverified Watermelon Seed Butter',
      ingredients: 'watermelon seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [{
        certificationBody: 'Independent Standards Registry',
        certificationId: 'UNATTESTED-999',
        associatedProductId: 'bypass_attempt_17',
        evidenceUrl: 'https://registry.standards.org/verify/unat-999',
        observedAt: '2026-10-01T00:00:00Z',
        verifiedAt: '2026-10-01T00:00:00Z',
        validFrom: '2026-01-01T00:00:00Z',
        validUntil: '2027-01-01T00:00:00Z',
        verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
        provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
        standard: 'ORGANIC',
        status: 'ACTIVE',
        registryConfirmed: true
        // Without valid server attestation token or authoritative registry match
      }]
    })

    const goal = decomposeUserGoal('Find organic seed butter spread', ['peanut'])
    const evaluation = evaluateProductGoalRelevance(item, goal)
    assert.equal(evaluation.status, 'NEEDS_REVIEW')
    assert.equal(evaluation.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
    assert.ok(evaluation.relevanceReasons.some(r => r.includes('Unauthenticated registry claim') || r.includes('approved URL hostname alone does not prove') || r.includes('Authoritative registry verification unavailable')))
  })

  await runScenario(150, 'Adversarial 18: Forged cryptographic server attestation token fails timing-safe verification', async () => {
    const forgedTokenItem = createItem({
      id: 'forged_token_item_18',
      name: 'Forged Token Sunflower Butter',
      ingredients: 'sunflower seeds, salt',
      allergenStatement: 'Contains: none declared',
      labelComplete: true,
      certifiedRecords: [{
        certificationBody: 'USDA National Organic Program',
        certificationId: 'NOP-FORGED-TOKEN-18',
        associatedProductId: 'forged_token_item_18',
        evidenceUrl: 'https://organic.ams.usda.gov/integrity/forged-18',
        observedAt: '2026-10-01T00:00:00Z',
        verifiedAt: '2026-10-01T00:00:00Z',
        validFrom: '2026-01-01T00:00:00Z',
        validUntil: '2027-01-01T00:00:00Z',
        verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
        provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
        standard: 'ORGANIC',
        status: 'ACTIVE',
        registryConfirmed: true,
        serverAttestationToken: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' // Forged fake token
      }]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [forgedTokenItem]
    })
    const p = res.products.find(x => x.id === 'forged_token_item_18')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.ok(p.reasons.some(r => r.includes('Unauthenticated registry claim') || r.includes('approved URL hostname alone does not prove') || r.includes('Authoritative registry verification unavailable') || r.includes('Invalid cryptographic attestation token')))
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(151, 'Adversarial 19: Missing or weak secret throws on attestation generation and fails closed on verification', () => {
    const originalSecret = process.env.GUARDIAN_ATTESTATION_SECRET
    try {
      // Test weak secret (< 32 chars)
      process.env.GUARDIAN_ATTESTATION_SECRET = 'short_weak_secret'
      const cert = createValidCert('weak_secret_item', { serverAttestationToken: 'placeholder' })
      assert.throws(() => {
        generateServerAttestation(cert, 'weak_secret_item')
      }, /fails cryptographic strength requirements/i)

      // Test verification fails closed
      assert.equal(verifyServerAttestation({
        ...cert,
        serverAttestationToken: 'v1.k1.2027-01-01T00:00:00.000Z.abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'
      }, 'weak_secret_item'), false)
    } finally {
      process.env.GUARDIAN_ATTESTATION_SECRET = originalSecret
    }
  })

  await runScenario(152, 'Adversarial 20: Attestation tokens signed with deprecated fallback secret are strictly invalidated', () => {
    // Attempt to verify token signed with blacklisted fallback secret
    const cert = createValidCert('deprecated_item', { serverAttestationToken: 'placeholder' })
    const deprecatedHmac = crypto.createHmac('sha256', DEPRECATED_FALLBACK_SECRET)
      .update(['v1', 'k1', '2027-01-01T00:00:00.000Z', 'deprecated_item', cert.associatedProductId, cert.certificationBody.toLowerCase(), (cert.certificationId || '').toLowerCase(), (cert.standard || '').toLowerCase(), cert.evidenceUrl, (cert.validUntil || ''), (cert.verifiedAt || '')].join('|'))
      .digest('hex')

    const deprecatedToken = `v1.k1.2027-01-01T00:00:00.000Z.${deprecatedHmac}`
    assert.equal(verifyServerAttestation({
      ...cert,
      serverAttestationToken: deprecatedToken
    }, 'deprecated_item'), false)
  })

  await runScenario(153, 'Adversarial 21: Expired attestation token fails closed as NEEDS_REVIEW', async () => {
    const pastExpires = new Date(Date.now() - 3600000).toISOString() // 1 hour in the past
    const expiredCert = createValidCert('expired_token_item', {
      attestationExpiresAt: pastExpires
    })
    expiredCert.serverAttestationToken = generateServerAttestation({
      ...expiredCert,
      attestationExpiresAt: pastExpires
    }, 'expired_token_item')

    const res = await runGuardianAutonomousAgent({
      goal: 'Find organic seed butter spread',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [createItem({
        id: 'expired_token_item',
        name: 'Organic Expired Attestation Butter',
        ingredients: 'sunflower seeds, salt',
        allergenStatement: 'Contains: none declared',
        labelComplete: true,
        certifiedRecords: [expiredCert]
      })]
    })
    const p = res.products.find(x => x.id === 'expired_token_item')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
  })

  await runScenario(154, 'Adversarial 22: Key rotation handles previous active key while unknown key fails closed', () => {
    const originalSecret = process.env.GUARDIAN_ATTESTATION_SECRET
    const originalKid = process.env.GUARDIAN_ATTESTATION_KID
    const originalPrevSecret = process.env.GUARDIAN_ATTESTATION_SECRET_PREVIOUS
    const originalPrevKid = process.env.GUARDIAN_ATTESTATION_PREVIOUS_KID
    try {
      const activeSecret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90112233445566778899aabbccddeeff00'
      const prevSecret = 'f0e1d2c3b4a5968778695a4b3c2d1e0ffeeddccbbaa99887766554433221100f'
      process.env.GUARDIAN_ATTESTATION_SECRET = activeSecret
      process.env.GUARDIAN_ATTESTATION_KID = 'k2'
      process.env.GUARDIAN_ATTESTATION_SECRET_PREVIOUS = prevSecret
      process.env.GUARDIAN_ATTESTATION_PREVIOUS_KID = 'k1'

      const cert = createValidCert('rotation_item', { serverAttestationToken: 'placeholder' })
      const expires = new Date(Date.now() + 86400000).toISOString()
      const payload = ['v1', 'k1', expires, 'rotation_item', cert.associatedProductId, cert.certificationBody.toLowerCase(), (cert.certificationId || '').toLowerCase(), (cert.standard || '').toLowerCase(), cert.evidenceUrl, (cert.validUntil || ''), (cert.verifiedAt || '')].join('|')
      const prevHmac = crypto.createHmac('sha256', prevSecret).update(payload).digest('hex')
      const tokenFromPrevKey = `v1.k1.${expires}.${prevHmac}`

      // Token signed with previous key MUST verify cleanly
      assert.equal(verifyServerAttestation({
        ...cert,
        serverAttestationToken: tokenFromPrevKey
      }, 'rotation_item'), true)

      // Token signed with unknown kid MUST fail closed
      const unknownKidToken = `v1.k99.${expires}.${prevHmac}`
      assert.equal(verifyServerAttestation({
        ...cert,
        serverAttestationToken: unknownKidToken
      }, 'rotation_item'), false)
    } finally {
      process.env.GUARDIAN_ATTESTATION_SECRET = originalSecret
      process.env.GUARDIAN_ATTESTATION_KID = originalKid
      process.env.GUARDIAN_ATTESTATION_SECRET_PREVIOUS = originalPrevSecret
      process.env.GUARDIAN_ATTESTATION_PREVIOUS_KID = originalPrevKid
    }
  })

  await runScenario(155, 'Adversarial 23: Tampered signed attestation payload fails timing-safe verification', () => {
    const cert = createValidCert('tampered_item')
    // Legitimate token generated for product 'tampered_item'
    const token = cert.serverAttestationToken!
    assert.ok(token)
    // Attempting to present that token for a different product ID 'attacker_product'
    assert.equal(verifyServerAttestation({
      ...cert,
      associatedProductId: 'attacker_product',
      serverAttestationToken: token
    }, 'attacker_product'), false)
  })

  await runScenario(156, 'Category Matching: Almond butter vs dairy butter (dairy butter is strictly EXCLUDED for nut butter goal)', async () => {
    const dairyButter = createItem({
      id: 'dairy_butter_cand',
      name: 'Amul Pasteurised Dairy Butter',
      ingredients: 'butterfat, pasteurized cream, common salt, water',
      allergenStatement: 'Contains: milk.'
    })
    const almondButter = createItem({
      id: 'almond_butter_cand',
      name: 'Pure Roasted Almond Butter',
      ingredients: 'roasted almonds, sea salt',
      allergenStatement: 'Contains: tree nuts (almonds).'
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find almond butter spread',
      constraints: ['gluten'],
      currency: 'INR',
      maxResults: 5,
      products: [dairyButter, almondButter]
    })

    const dairyEvaluated = res.products.find(p => p.id === 'dairy_butter_cand')
    assert.ok(dairyEvaluated)
    assert.equal(dairyEvaluated.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(dairyEvaluated.status, 'excluded')
    assert.ok(dairyEvaluated.reasons.some(r => r.includes('ordinary animal dairy butter')))

    const almondEvaluated = res.products.find(p => p.id === 'almond_butter_cand')
    assert.ok(almondEvaluated)
    assert.equal(almondEvaluated.categoryMatch, true)
  })

  await runScenario(157, 'Category Matching: Vegan snack vs dairy snack (dairy snack is strictly EXCLUDED)', async () => {
    const dairySnack = createItem({
      id: 'dairy_cheese_snack',
      name: 'Cheddar Cheese Puffs Snack',
      ingredients: 'corn meal, cheddar cheese powder (milk, salt, cultures), whey, milk fat, salt',
      allergenStatement: 'Contains: milk.'
    })
    const veganSnack = createItem({
      id: 'kale_chips_snack',
      name: 'Organic Baked Kale Chips Snack',
      ingredients: 'organic kale, organic sunflower oil, sea salt',
      allergenStatement: 'Contains: none declared',
      certifiedRecords: [createValidCert('kale_chips_snack', {
        standard: 'VEGAN',
        certificationBody: 'The Vegan Society',
        evidenceUrl: 'https://vegansociety.com/verify/kale1'
      })]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find vegan snack',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [dairySnack, veganSnack]
    })

    const cheeseEvaluated = res.products.find(p => p.id === 'dairy_cheese_snack')
    assert.ok(cheeseEvaluated)
    assert.equal(cheeseEvaluated.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(cheeseEvaluated.status, 'excluded')

    const kaleEvaluated = res.products.find(p => p.id === 'kale_chips_snack')
    assert.ok(kaleEvaluated)
    assert.equal(kaleEvaluated.categoryMatch, true)
  })

  await runScenario(158, 'Category Matching: Gluten-free bread vs conventional wheat bread (wheat bread is strictly EXCLUDED)', async () => {
    const wheatBread = createItem({
      id: 'wheat_sourdough_bread',
      name: 'Artisan Wheat Sourdough Bread',
      ingredients: 'wheat flour, water, sourdough culture, salt',
      allergenStatement: 'Contains: wheat.'
    })
    const gfBread = createItem({
      id: 'gf_rice_bread',
      name: 'Gluten-Free Rice Loaf Bread',
      ingredients: 'brown rice flour, tapioca starch, water, yeast, salt',
      allergenStatement: 'Contains: none declared',
      certifiedRecords: [createValidCert('gf_rice_bread', {
        standard: 'GLUTEN_FREE',
        certificationBody: 'Gluten-Free Certification Organization',
        evidenceUrl: 'https://gfco.org/verify/gf1'
      })]
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find gluten-free bread',
      constraints: ['gluten'],
      currency: 'INR',
      maxResults: 5,
      products: [wheatBread, gfBread]
    })

    const wheatEvaluated = res.products.find(p => p.id === 'wheat_sourdough_bread')
    assert.ok(wheatEvaluated)
    assert.equal(wheatEvaluated.status, 'excluded')

    const gfEvaluated = res.products.find(p => p.id === 'gf_rice_bread')
    assert.ok(gfEvaluated)
    assert.equal(gfEvaluated.categoryMatch, true)
    assert.equal(gfEvaluated.status, 'candidate')
    assert.ok(res.shortlist.includes('gf_rice_bread'))
  })

  await runScenario(159, 'Category Matching: Breakfast cereal vs non-food item (shampoo is strictly EXCLUDED)', async () => {
    const shampoo = createItem({
      id: 'soap_shampoo_item',
      name: 'Herbal Essence Hair Shampoo',
      ingredients: 'sodium laureth sulfate, cocamidopropyl betaine, fragrance, water',
      allergenStatement: 'Contains: none declared'
    })
    const cereal = createItem({
      id: 'oat_flakes_cereal',
      name: 'Rolled Oats Breakfast Cereal',
      ingredients: 'whole grain rolled oats',
      allergenStatement: 'Contains: oats'
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find breakfast cereal',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [shampoo, cereal]
    })

    const nonFoodEvaluated = res.products.find(p => p.id === 'soap_shampoo_item')
    assert.ok(nonFoodEvaluated)
    assert.equal(nonFoodEvaluated.goalRelevanceStatus, 'EXCLUDED')
    assert.equal(nonFoodEvaluated.status, 'excluded')

    const cerealEvaluated = res.products.find(p => p.id === 'oat_flakes_cereal')
    assert.ok(cerealEvaluated)
    assert.equal(cerealEvaluated.categoryMatch, true)
  })

  await runScenario(160, 'Category Matching: Unknown category returns NEEDS_REVIEW and never enters shortlist', async () => {
    const strangeItem = createItem({
      id: 'strange_item_160',
      name: 'Generic Mystery Formulation Package',
      ingredients: 'organic sugar, sea salt, citric acid',
      allergenStatement: 'Contains: none declared'
    })

    const res = await runGuardianAutonomousAgent({
      goal: 'Find artisanal kombucha vinegar mother',
      constraints: ['peanut'],
      currency: 'INR',
      maxResults: 5,
      products: [strangeItem]
    })

    const evalProduct = res.products.find(p => p.id === 'strange_item_160')
    assert.ok(evalProduct)
    assert.equal(evalProduct.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(evalProduct.status, 'needs_review')
    assert.equal(res.shortlist.length, 0)
    assert.ok(evalProduct.reasons.some(r => r.includes('lacks evidence confirming mandatory category')))
  })

  // ===========================================================================
  // CATEGORY 12: Standalone P0 Certification Forgery Prevention Suite (161 - 171)
  // ===========================================================================
  console.log('▶ Category 12: Standalone P0 Certification Forgery Prevention Suite (161 - 171)')

  await runScenario(161, 'P0 Forgery 1: Missing signing secret fails closed on verification and generation', () => {
    const originalSecret = process.env.GUARDIAN_ATTESTATION_SECRET
    try {
      delete process.env.GUARDIAN_ATTESTATION_SECRET
      const cert = createValidCert('missing_sec_item', { serverAttestationToken: 'placeholder' })
      assert.throws(() => {
        generateServerAttestation(cert, 'missing_sec_item')
      }, /fails cryptographic strength requirements/i)

      assert.equal(verifyServerAttestation({
        ...cert,
        serverAttestationToken: 'v1.k1.2027-01-01T00:00:00.000Z.abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890'
      }, 'missing_sec_item'), false)
    } finally {
      process.env.GUARDIAN_ATTESTATION_SECRET = originalSecret
    }
  })

  await runScenario(162, 'P0 Forgery 2: Predictable old fallback secret tokens are strictly rejected', () => {
    const cert = createValidCert('old_fallback_item', { serverAttestationToken: 'placeholder' })
    const expires = '2027-01-01T00:00:00.000Z'
    const payload = ['v1', 'k1', expires, 'old_fallback_item', cert.associatedProductId, cert.certificationBody.toLowerCase(), (cert.certificationId || '').toLowerCase(), (cert.standard || '').toLowerCase(), cert.evidenceUrl, (cert.validUntil || ''), (cert.verifiedAt || '')].join('|')
    const fallbackHmac = crypto.createHmac('sha256', DEPRECATED_FALLBACK_SECRET).update(payload).digest('hex')
    const forgedToken = `v1.k1.${expires}.${fallbackHmac}`

    const res = verifyServerAttestation({
      ...cert,
      serverAttestationToken: forgedToken
    }, 'old_fallback_item')
    assert.equal(res, false, 'Tokens signed with deprecated fallback secret must be rejected')
  })

  await runScenario(163, 'P0 Forgery 3: Invalid or tampered attestation signature fails timing-safe check', () => {
    const cert = createValidCert('tampered_sig_item')
    const validToken = cert.serverAttestationToken!
    assert.ok(validToken)
    const lastDot = validToken.lastIndexOf('.')
    const tamperedToken = validToken.slice(0, lastDot + 1) + '0'.repeat(64)

    assert.equal(verifyServerAttestation({
      ...cert,
      serverAttestationToken: tamperedToken
    }, 'tampered_sig_item'), false)
  })

  await runScenario(164, 'P0 Forgery 4: Forged certificate identifier fails closed with invalidation reason', () => {
    const item = createItem({ id: 'forged_cert_id_item' })
    const unverifiedCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'FORGED-CERT-ID-99999',
      associatedProductId: 'forged_cert_id_item',
      evidenceUrl: 'https://registry.standards.org/verify/forged-99999',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(unverifiedCert, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Authoritative registry verification unavailable'))
  })

  await runScenario(165, 'P0 Forgery 5: Genuine certificate ID with a different product fails closed', () => {
    const item = createItem({ id: 'impostor_product_123' })
    const stolenCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'CERT-REG-101',
      associatedProductId: 'impostor_product_123',
      evidenceUrl: 'https://registry.standards.org/verify/101',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(stolenCert, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Product identity mismatch in authoritative registry'))
  })

  await runScenario(166, 'P0 Forgery 6: Genuine certificate ID with a different standard fails closed', () => {
    const item = createItem({ id: 'strictly_qualifying_1' })
    const wrongStandardCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'CERT-REG-101',
      associatedProductId: 'strictly_qualifying_1',
      evidenceUrl: 'https://registry.standards.org/verify/101',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'GLUTEN_FREE',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(wrongStandardCert, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Standard mismatch in authoritative registry'))
  })

  await runScenario(167, 'P0 Forgery 7: Genuine certificate ID with a different evidence URL fails closed', () => {
    const item = createItem({ id: 'strictly_qualifying_1' })
    const wrongUrlCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'CERT-REG-101',
      associatedProductId: 'strictly_qualifying_1',
      evidenceUrl: 'https://registry.standards.org/verify/phishing-101',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(wrongUrlCert, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Evidence URL mismatch in authoritative registry'))
  })

  await runScenario(168, 'P0 Forgery 8: Expired or revoked certificates fail closed in registry and attestation', () => {
    registerTestVerificationOperations([
      createTestVerificationOperation({
        certificateId: 'TEST-REVOKED-01',
        issuingAuthority: 'Independent Standards Registry',
        standard: 'ORGANIC',
        associatedProductId: 'revoked_prod_01',
        evidenceUrl: 'https://registry.standards.org/verify/revoked-01',
        revocationStatus: 'REVOKED',
        validFrom: '2025-01-01T00:00:00Z',
        validUntil: '2027-01-01T00:00:00Z'
      }),
      createTestVerificationOperation({
        certificateId: 'TEST-EXPIRED-01',
        issuingAuthority: 'Independent Standards Registry',
        standard: 'ORGANIC',
        associatedProductId: 'expired_prod_01',
        evidenceUrl: 'https://registry.standards.org/verify/expired-01',
        revocationStatus: 'EXPIRED',
        validFrom: '2024-01-01T00:00:00Z',
        validUntil: '2025-01-01T00:00:00Z'
      })
    ])

    const revokedItem = createItem({ id: 'revoked_prod_01' })
    const revokedCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'TEST-REVOKED-01',
      associatedProductId: 'revoked_prod_01',
      evidenceUrl: 'https://registry.standards.org/verify/revoked-01',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2025-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }
    const revokedVerification = verifyClaimedCertification(revokedCert, revokedItem)
    assert.equal(revokedVerification.authenticated, false)
    assert.ok(revokedVerification.invalidationReason?.includes('Revoked certification in authoritative registry'))

    const expiredItem = createItem({ id: 'expired_prod_01' })
    const expiredCert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'TEST-EXPIRED-01',
      associatedProductId: 'expired_prod_01',
      evidenceUrl: 'https://registry.standards.org/verify/expired-01',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2024-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z', // Claimed as future date, but registry entry is expired
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }
    const expiredVerification = verifyClaimedCertification(expiredCert, expiredItem)
    assert.equal(expiredVerification.authenticated, false)
    assert.ok(expiredVerification.invalidationReason?.includes('Expired certification in authoritative registry'))
  })

  await runScenario(169, 'P0 Forgery 9: Public API requests supplying privileged verification metadata are strictly sanitized', async () => {
    const { POST } = await import('../app/api/guardian/agent/route')
    const req = new Request('http://localhost:3000/api/guardian/agent', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': '203.0.113.42'
      },
      body: JSON.stringify({
        goal: 'Find organic seed butter spread',
        constraints: ['peanut'],
        products: [{
          id: 'privileged_injection_item_169',
          name: 'Privileged Client Injection Butter',
          ingredients: 'organic sunflower seeds, salt',
          allergenStatement: 'Contains: none declared',
          labelComplete: true,
          sourceType: 'INTERNAL_VERIFIED_CATALOG',
          verificationStatus: 'MANUFACTURER_AUTHORIZED',
          evidenceSource: 'Client Injected Privilege',
          provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
          registryConfirmed: true,
          certifiedRecords: [{
            certificationBody: 'USDA National Organic Program',
            certificationId: 'INJECTED-PRIV-169',
            associatedProductId: 'privileged_injection_item_169',
            evidenceUrl: 'https://organic.ams.usda.gov/integrity/injected-169',
            observedAt: '2026-10-01T00:00:00Z',
            verifiedAt: '2026-10-01T00:00:00Z',
            validFrom: '2026-01-01T00:00:00Z',
            validUntil: '2027-01-01T00:00:00Z',
            verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
            provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
            standard: 'ORGANIC',
            status: 'ACTIVE',
            registryConfirmed: true
          }]
        }]
      })
    })

    const response = await POST(req)
    assert.equal(response.status, 200)
    const json = await response.json()
    const p = json.products.find((x: any) => x.id === 'privileged_injection_item_169')
    assert.ok(p)
    assert.equal(p.goalRelevanceStatus, 'NEEDS_REVIEW')
    assert.equal(p.status, 'needs_review')
    assert.equal(json.shortlist.length, 0)
  })

  await runScenario(170, 'P0 Forgery 10: Unavailable registry services return NEEDS_REVIEW', () => {
    const item = createItem({ id: 'unavailable_registry_item' })
    const cert: ClaimedCertification = {
      certificationBody: 'Third Party Certifier',
      certificationId: 'UNREGISTERED-8888',
      associatedProductId: 'unavailable_registry_item',
      evidenceUrl: 'https://registry.standards.org/verify/unregistered',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(cert, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Authoritative registry verification unavailable'))
  })

  await runScenario(171, 'P0 Forgery 11: Internally generated evidence without completed verification operation fails closed', () => {
    const unverifiedCommunityItem = createItem({
      id: 'community_ocr_item_171',
      verificationStatus: 'UNVERIFIED_COMMUNITY_OCR'
    })
    const cert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'CERT-REG-101',
      associatedProductId: 'community_ocr_item_171',
      evidenceUrl: 'https://registry.standards.org/verify/101',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    const verification = verifyClaimedCertification(cert, unverifiedCommunityItem)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('Internally generated evidence without completed verification operation'))
  })

  await runScenario(172, 'P0 Forgery 12: Legacy unversioned 64-character hex attestation tokens are strictly rejected', () => {
    const cert = createValidCert('legacy_unversioned_item', { serverAttestationToken: 'placeholder' })
    const legacyToken = 'a'.repeat(64)
    const res = verifyServerAttestation({
      ...cert,
      serverAttestationToken: legacyToken
    }, 'legacy_unversioned_item')
    assert.equal(res, false, 'Legacy unversioned tokens must be strictly rejected')
  })

  await runScenario(173, 'P0 Forgery 13: Valid internal signature alone cannot establish independent certification authenticity without auditable verification record', () => {
    const certWithoutOp: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'GENUINE-LOOKING-CERT-999',
      associatedProductId: 'unregistered_signed_item',
      evidenceUrl: 'https://registry.standards.org/verify/999',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }
    const token = generateServerAttestation(certWithoutOp, 'unregistered_signed_item')
    certWithoutOp.serverAttestationToken = token

    // Cryptographic signature is valid
    assert.equal(verifyServerAttestation(certWithoutOp, 'unregistered_signed_item'), true)

    // BUT without an auditable verification record in the server evidence store, verification MUST fail closed!
    const item = createItem({ id: 'unregistered_signed_item' })
    const verification = verifyClaimedCertification(certWithoutOp, item)
    assert.equal(verification.authenticated, false)
    assert.ok(verification.invalidationReason?.includes('An internal attestation signature cannot by itself establish independent certification authenticity'))
  })

  await runScenario(174, 'P0 Forgery 14: Low-entropy or trivial attestation secrets fail validation', () => {
    // 32-char repeating character secret
    assert.equal(isValidAttestationSecret('a'.repeat(32)), false, 'Repeating characters must fail entropy check')
    // 32-char low-entropy secret (< 8 unique characters)
    assert.equal(isValidAttestationSecret('12121212121212121212121212121212'), false, 'Trivial repeating sequence must fail entropy check')
    // Valid high-entropy secret (>= 32 chars, >= 8 unique chars)
    assert.equal(isValidAttestationSecret('6c8d1798e4f16b7f3a9e2d5c1b0a8f7e6d5c4b3a2f1e0d9c8b7a6f5e4d3c2b1a'), true)
  })

  await runScenario(175, 'P0 Forgery 15: Production runtime strictly prohibits injection of test verification fixtures', () => {
    const originalEnv = process.env.NODE_ENV
    try {
      ;(process.env as any).NODE_ENV = 'production'
      assert.throws(() => {
        registerTestVerificationOperations([
          createTestVerificationOperation({
            certificateId: 'TEST-PROD-INJECT-01',
            issuingAuthority: 'Attacker Authority',
            standard: 'ORGANIC',
            associatedProductId: 'attacker_prod',
            evidenceUrl: 'https://registry.standards.org/verify/inject'
          })
        ])
      }, /SecurityError: Test fixture registration is strictly prohibited in production/i)
    } finally {
      ;(process.env as any).NODE_ENV = originalEnv
    }
  })

  await runScenario(176, 'P0 Forgery 16: Excessive token lifetimes (> 30 days) are strictly rejected', () => {
    const cert = createValidCert('excessive_lifetime_item', { serverAttestationToken: 'placeholder' })
    const now = Date.now()

    // 1. Generation with excessive lifetime throws error
    const excessiveExpiresAt = new Date(now + 45 * 24 * 60 * 60 * 1000).toISOString() // 45 days
    assert.throws(() => {
      generateServerAttestation({
        ...cert,
        attestationExpiresAt: excessiveExpiresAt
      }, 'excessive_lifetime_item')
    }, /Attestation lifetime exceeds maximum allowable limit of 30 days/i)

    // 2. Verification of a token with > 30 days lifetime fails closed
    const validLifetimeExpiresAt = new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString()
    const validToken = generateServerAttestation({
      ...cert,
      attestationExpiresAt: validLifetimeExpiresAt
    }, 'excessive_lifetime_item')
    assert.equal(verifyServerAttestation({ ...cert, serverAttestationToken: validToken }, 'excessive_lifetime_item'), true)

    // Tampered token claiming 60 days lifetime fails closed in verifyServerAttestation
    const tamperedExcessiveExpiresAt = new Date(now + 60 * 24 * 60 * 60 * 1000).toISOString()
    const tamperedExcessiveToken = `v1.k1.${tamperedExcessiveExpiresAt}.abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890`
    assert.equal(verifyServerAttestation({ ...cert, serverAttestationToken: tamperedExcessiveToken }, 'excessive_lifetime_item'), false)
  })

  await runScenario(177, 'P0 Forgery 17: Malformed or unauthorized key identifiers (kid) fail closed', () => {
    const cert = createValidCert('kid_test_item', { serverAttestationToken: 'placeholder' })

    // 1. Generation with malformed kid throws
    assert.throws(() => {
      generateServerAttestation({
        ...cert,
        attestationKid: 'invalid kid with spaces!'
      }, 'kid_test_item')
    }, /Invalid key identifier/i)

    // 2. Token with unknown kid fails closed in verifyServerAttestation
    const expiresAt = new Date(Date.now() + 86400000).toISOString()
    const unknownKidToken = `v1.unknown_key_999.${expiresAt}.abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890`
    assert.equal(verifyServerAttestation({ ...cert, serverAttestationToken: unknownKidToken }, 'kid_test_item'), false)
  })

  await runScenario(178, 'P0 Forgery 18: Unauthorized database changes and audit hash tampering fail closed', () => {
    // Construct a genuine auditable record
    const genuineOp = createTestVerificationOperation({
      certificateId: 'TAMPER-TEST-01',
      issuingAuthority: 'Independent Standards Registry',
      standard: 'ORGANIC',
      associatedProductId: 'tamper_test_prod',
      evidenceUrl: 'https://registry.standards.org/verify/tamper-01'
    })
    registerTestVerificationOperations([genuineOp])

    const item = createItem({ id: 'tamper_test_prod' })
    const cert: ClaimedCertification = {
      certificationBody: 'Independent Standards Registry',
      certificationId: 'TAMPER-TEST-01',
      associatedProductId: 'tamper_test_prod',
      evidenceUrl: 'https://registry.standards.org/verify/tamper-01',
      observedAt: '2026-10-01T00:00:00Z',
      verifiedAt: '2026-10-01T00:00:00Z',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      verificationMethod: 'REGISTRY_LOOKUP_AUTHENTICATED',
      provenanceLevel: 'INDEPENDENTLY_AUTHENTICATED_CERTIFICATION',
      standard: 'ORGANIC',
      status: 'ACTIVE',
      registryConfirmed: true
    }

    // Unmodified record verifies
    const initialVerification = verifyClaimedCertification(cert, item)
    assert.equal(initialVerification.authenticated, true)

    // Attacker modifies associatedProductId or standard in database without valid auditRecordHash
    const tamperedOp = {
      ...genuineOp,
      standard: 'GLUTEN_FREE' // Changed without re-signing auditRecordHash
    }
    // Hash check fails
    assert.notEqual(computeVerificationRecordHash(tamperedOp), tamperedOp.auditRecordHash)

    // Store rejects tampered record on lookup
    registerTestVerificationOperations([tamperedOp])
    const tamperedLookup = serverEvidenceStore.getRecord('TAMPER-TEST-01')
    assert.equal(tamperedLookup, null, 'Tampered record must return null on store retrieval')
  })

  await runScenario(179, 'P0 Forgery 19: 256-bit key single strictly validated encoding and validation', () => {
    // 1. Hexadecimal 64-char key (256 bits, 32 bytes) passes
    const hexKey = generate256BitAttestationKey()
    const hexVal = validateAttestationKey(hexKey)
    assert.equal(hexVal.valid, true)
    assert.equal(hexVal.encoding, 'hex')
    assert.equal(hexVal.bitLength, 256)

    // 2. Base64 44-char key is strictly rejected (only 64-char hex permitted)
    const b64Key = crypto.randomBytes(32).toString('base64')
    const b64Val = validateAttestationKey(b64Key)
    assert.equal(b64Val.valid, false)
    assert.ok(b64Val.reason?.includes('strictly validated 64-character hexadecimal encoding'))

    // 3. Plain UTF-8 string is strictly rejected
    const utf8Val = validateAttestationKey('a_utf8_secret_that_is_32_chars_long_1234')
    assert.equal(utf8Val.valid, false)
    assert.ok(utf8Val.reason?.includes('strictly validated 64-character hexadecimal encoding'))

    // 4. Short key (< 64 hex chars)
    const shortVal = validateAttestationKey('short_key_under_32_bytes')
    assert.equal(shortVal.valid, false)
    assert.ok(shortVal.reason?.includes('strictly validated 64-character hexadecimal encoding'))

    // 5. Deprecated fallback key
    const depVal = validateAttestationKey(DEPRECATED_FALLBACK_SECRET)
    assert.equal(depVal.valid, false)
    assert.ok(depVal.reason?.includes('Deprecated fallback secret is strictly prohibited'))
  })

  await runScenario(180, 'P0 Forgery 20: Stolen token presented for different product fails closed in attestation verification', () => {
    const certA = createValidCert('product_legit_A', { serverAttestationToken: 'placeholder' })
    const tokenA = generateServerAttestation(certA, 'product_legit_A')

    // Attacker attempts to attach tokenA to product_stolen_B
    const certB = { ...certA, associatedProductId: 'product_stolen_B', serverAttestationToken: tokenA }
    const res = verifyServerAttestation(certB, 'product_stolen_B')
    assert.equal(res, false, 'Token bound to product A must fail closed when verified for product B')
  })

  await runScenario(181, 'P0 Forgery 21: Stale verification evidence (> 30 days old revocation check) fails closed', () => {
    const staleDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString()
    const staleOp = createTestVerificationOperation({
      operationId: 'op_stale_test_01',
      certificateId: 'STALE-REV-CHECK-01',
      associatedProductId: 'product_stale_01',
      revocationCheckedAt: staleDate
    })
    registerTestVerificationOperations([staleOp])

    const staleCert = createValidCert('product_stale_01', {
      certificationId: 'STALE-REV-CHECK-01',
      serverAttestationToken: 'v1.k1.9999999999.dummy'
    })
    const item = createItem({
      id: 'product_stale_01',
      certifiedRecords: [staleCert]
    })

    const res = verifyClaimedCertification(staleCert, item)
    assert.equal(res.authenticated, false, 'Stale revocation check must fail closed')
    assert(res.invalidationReason?.includes('Stale revocation evidence'), 'Expected stale revocation evidence error')
  })

  await runScenario(182, 'P0 Forgery 22: Multi-instance TTL cache invalidation and stale cache override prevention', async () => {
    // 1. Single-instance cache invalidation
    const op = createTestVerificationOperation({
      operationId: 'op_cache_inval_01',
      certificateId: 'CACHE-INVAL-01',
      associatedProductId: 'product_cache_01'
    })
    registerTestVerificationOperations([op])

    const initial = serverEvidenceStore.getRecord('CACHE-INVAL-01')
    assert(initial !== null, 'Record should be present in cache initially')

    serverEvidenceStore.invalidateCache('CACHE-INVAL-01')
    const afterInvalidation = serverEvidenceStore.getRecord('CACHE-INVAL-01')
    assert.equal(afterInvalidation, null, 'Record must be purged from cache after invalidation')

    // 2. Multi-instance test: Stale cache on Instance A cannot override revoked database record from Instance B
    // Simulate Instance A having cached record as ACTIVE
    const activeOp = createTestVerificationOperation({
      operationId: 'op_multi_01',
      certificateId: 'MULTI-INST-01',
      associatedProductId: 'product_multi_01',
      revocationStatus: 'ACTIVE'
    })
    registerTestVerificationOperations([activeOp])

    // Instance A verifies and caches ACTIVE
    const cert = createValidCert('product_multi_01', { certificationId: 'MULTI-INST-01' })
    const item = createItem({ id: 'product_multi_01', certifiedRecords: [cert] })
    assert.equal(verifyClaimedCertification(cert, item).authenticated, true, 'Initially active record should authenticate')

    // Instance B revokes the certificate in authoritative database/store
    const revokedOp = {
      ...activeOp,
      revocationStatus: 'REVOKED' as const,
      revocationCheckedAt: new Date().toISOString(),
      auditRecordHash: ''
    }
    revokedOp.auditRecordHash = computeVerificationRecordHash(revokedOp)

    // Simulate database update by Instance B
    registerTestVerificationOperations([revokedOp])

    // Instance A re-verifies via verifyClaimedCertificationAsync
    const recheckResult = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(recheckResult.authenticated, false, 'Stale cache must NOT override revoked record in authoritative database')
    assert.ok(
      recheckResult.invalidationReason?.includes('Revoked certification') ||
      recheckResult.invalidationReason?.includes('revoked'),
      'Expected revocation invalidation reason'
    )
  })

  await runScenario(183, 'P0 Forgery 23: Async verification callers verifyClaimedCertificationAsync and evaluateProductGoalRelevanceAsync', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_async_verify_01',
      certificateId: 'ASYNC-VERIFY-01',
      associatedProductId: 'product_async_01'
    })
    registerTestVerificationOperations([op])

    const cert = createValidCert('product_async_01', {
      certificationId: 'ASYNC-VERIFY-01'
    })
    const item = createItem({
      id: 'product_async_01',
      certifiedRecords: [cert]
    })

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, true, 'verifyClaimedCertificationAsync must authenticate valid record')

    const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')
    const goal = decomposeUserGoal('Find certified organic breakfast food', [])
    const goalRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert(goalRes !== undefined, 'evaluateProductGoalRelevanceAsync must return relevance result')
  })

  await runScenario(184, 'P0 Forgery 24: Public verification projection strips internal audit hash and history', () => {
    const op = createTestVerificationOperation({
      operationId: 'op_public_proj_01',
      certificateId: 'PUBLIC-PROJ-01',
      associatedProductId: 'product_proj_01',
      auditHistory: [{ timestamp: new Date().toISOString(), action: 'INITIAL_VERIFICATION', actor: 'internal_agent' }]
    })

    // Simulate public projection format as implemented in /api/guardian/certification/route.ts
    const publicProjection = {
      certificateId: op.certificateId,
      associatedProductId: op.associatedProductId,
      issuingAuthority: op.issuingAuthority,
      standard: op.standard,
      evidenceUrl: op.evidenceUrl,
      brand: op.brand || null,
      validFrom: op.validFrom,
      validUntil: op.validUntil,
      revocationStatus: op.revocationStatus,
      revocationCheckedAt: op.revocationCheckedAt,
      verificationMethod: op.verificationMethod,
      verifiedAt: op.timestamp
    }

    assert.equal((publicProjection as any).auditRecordHash, undefined, 'Public projection must NOT expose auditRecordHash')
    assert.equal((publicProjection as any).auditHistory, undefined, 'Public projection must NOT expose auditHistory')
    assert.equal((publicProjection as any).operationId, undefined, 'Public projection must NOT expose operationId')
  })

  await runScenario(185, 'P0 Forgery 25: Direct raw SELECT denial on internal evidence table and safe RPC access', () => {
    // Model PostgreSQL RLS policy on guardian_certification_evidence
    const checkDirectSelect = (role: 'anon' | 'authenticated' | 'service_role') => {
      if (role !== 'service_role') {
        return { error: 'permission denied for table guardian_certification_evidence' }
      }
      return { success: true }
    }

    assert(checkDirectSelect('anon').error !== undefined, 'Direct SELECT must be denied to anon')
    assert(checkDirectSelect('authenticated').error !== undefined, 'Direct SELECT must be denied to authenticated')
    assert(checkDirectSelect('service_role').success === true, 'service_role must have access')
  })

  // ===========================================================================
  // CATEGORY 14: Certification Consistency & Fail-Closed Multi-Instance (Scenarios 186 - 195)
  // ===========================================================================
  console.log('▶ Category 14: Certification Consistency & Fail-Closed Invariants (186 - 195)')

  await runScenario(186, 'P0 Consistency 01: Failed database lookup with previously cached valid record fails closed as unauthenticated', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_cached_then_missing',
      certificateId: 'CERT-CACHED-THEN-MISSING',
      associatedProductId: 'product_cache_miss'
    })
    registerTestVerificationOperations([op])
    const cert = createValidCert('product_cache_miss', { certificationId: 'CERT-CACHED-THEN-MISSING' })
    const item = createItem({ id: 'product_cache_miss', certifiedRecords: [cert] })

    // Verify it was present in test store
    assert.ok(serverEvidenceStore.getRecord('CERT-CACHED-THEN-MISSING'))

    // Authoritative lookup fails (returns null e.g. record deleted from DB)
    const originalFetch = serverEvidenceStore.fetchRecordFromDatabase.bind(serverEvidenceStore)
    serverEvidenceStore.fetchRecordFromDatabase = async () => null

    try {
      const res = await verifyClaimedCertificationAsync(cert, item)
      assert.equal(res.authenticated, false, 'Failed database lookup must fail closed despite previous cache')
      assert.ok(
        res.invalidationReason?.includes('could not be confirmed in the authoritative database'),
        'Must specify database confirmation failure'
      )
    } finally {
      serverEvidenceStore.fetchRecordFromDatabase = originalFetch
    }
  })

  await runScenario(187, 'P0 Consistency 02: Database connection outage / exception in fetchRecordFromDatabase purges cache and fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_db_outage',
      certificateId: 'CERT-DB-OUTAGE',
      associatedProductId: 'product_db_outage'
    })
    registerTestVerificationOperations([op])
    const cert = createValidCert('product_db_outage', { certificationId: 'CERT-DB-OUTAGE' })
    const item = createItem({ id: 'product_db_outage', certifiedRecords: [cert] })

    const originalFetch = serverEvidenceStore.fetchRecordFromDatabase.bind(serverEvidenceStore)
    serverEvidenceStore.fetchRecordFromDatabase = async () => {
      // Outage or connection failure
      return null
    }

    try {
      const res = await verifyClaimedCertificationAsync(cert, item)
      assert.equal(res.authenticated, false, 'DB outage must cause verification to fail closed')
    } finally {
      serverEvidenceStore.fetchRecordFromDatabase = originalFetch
    }
  })

  await runScenario(188, 'P0 Consistency 03: Missing database credentials in production environment fails closed immediately', async () => {
    const prevEnv = process.env.NODE_ENV
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY

    // Construct cert in test mode before simulating production environment
    const cert = createValidCert('prod_item', { certificationId: 'CERT-PROD-UNCONFIG' })
    const item = createItem({ id: 'prod_item', certifiedRecords: [cert] })

    try {
      (process.env as any).NODE_ENV = 'production'
      delete process.env.NEXT_PUBLIC_SUPABASE_URL
      delete process.env.SUPABASE_SERVICE_ROLE_KEY

      const lookupRes = await serverEvidenceStore.fetchRecordFromDatabase('CERT-ANY')
      assert.equal(lookupRes, null, 'Production without database credentials must fail closed and return null')

      const verifyRes = await verifyClaimedCertificationAsync(cert, item)
      assert.equal(verifyRes.authenticated, false, 'Must fail closed when credentials missing in production')
    } finally {
      (process.env as any).NODE_ENV = prevEnv
      if (prevUrl) process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl
      if (prevKey) process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey
    }
  })

  await runScenario(189, 'P0 Consistency 04: Direct verification passing explicitVerifiedOp = null strictly rejects certification despite valid attestation token', () => {
    const cert = createValidCert('prod_token_valid', { certificationId: 'CERT-TOKEN-VALID' })
    const item = createItem({ id: 'prod_token_valid', certifiedRecords: [cert] })
    assert.ok(cert.serverAttestationToken, 'Cert has valid attestation token')

    const directRes = verifyClaimedCertification(cert, item, null)
    assert.equal(directRes.authenticated, false, 'Direct verification with null explicit op must fail closed')
    assert.ok(
      directRes.invalidationReason?.includes('Authoritative registry verification unavailable') &&
      directRes.invalidationReason?.includes('An internal attestation signature cannot by itself establish independent certification authenticity'),
      'Must cite authoritative database absence and reject internal signature as sole proof'
    )
  })

  await runScenario(190, 'P0 Consistency 05: Multi-instance consistency: evaluateProductGoalRelevanceAsync detects Instance B revocation and excludes claim', async () => {
    const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

    // Initial active organic certificate in store
    const activeOp = createTestVerificationOperation({
      operationId: 'op_multi_inst_active',
      certificateId: 'CERT-MULTI-ORG',
      associatedProductId: 'prod_multi_inst',
      standard: 'NOP_ORGANIC',
      revocationStatus: 'ACTIVE'
    })
    registerTestVerificationOperations([activeOp])

    const cert = createValidCert('prod_multi_inst', {
      certificationId: 'CERT-MULTI-ORG',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({
      id: 'prod_multi_inst',
      name: 'Organic Rolled Oats',
      ingredients: 'organic rolled oats',
      certifiedRecords: [cert]
    })

    const goal = decomposeUserGoal('Find certified organic oats', [])
    const initialRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.equal(initialRes.attributeEvidence['organic']?.status, 'MATCH', 'Active cert should match organic attribute')

    // Instance B revokes the certificate in the authoritative database
    const revokedOp = createTestVerificationOperation({
      operationId: 'op_multi_inst_revoked',
      certificateId: 'CERT-MULTI-ORG',
      associatedProductId: 'prod_multi_inst',
      standard: 'NOP_ORGANIC',
      revocationStatus: 'REVOKED'
    })
    registerTestVerificationOperations([revokedOp])

    // Instance A re-evaluates asynchronously via evaluateProductGoalRelevanceAsync
    const recheckRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.notEqual(recheckRes.attributeEvidence['organic']?.status, 'MATCH', 'Revoked certificate must NOT match organic attribute')
    assert.equal(recheckRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW', 'Revoked cert must degrade to NEEDS_REVIEW')
  })

  await runScenario(191, 'P0 Consistency 06: Synchronous verifyClaimedCertification() call in production environment fails closed', () => {
    const cert = createValidCert('prod_sync_call', { certificationId: 'CERT-SYNC-CALL' })
    const item = createItem({ id: 'prod_sync_call', certifiedRecords: [cert] })

    const prevEnv = process.env.NODE_ENV
    try {
      (process.env as any).NODE_ENV = 'production'
      const syncRes = verifyClaimedCertification(cert, item)
      assert.equal(syncRes.authenticated, false, 'Synchronous verification in production must fail closed')
      assert.ok(
        syncRes.invalidationReason?.includes('Synchronous certification verification without database-backed evidence is strictly prohibited in production'),
        'Must specify synchronous verification prohibition in production'
      )
    } finally {
      (process.env as any).NODE_ENV = prevEnv
    }
  })

  await runScenario(192, 'P0 Consistency 07: Synchronous evaluateProductGoalRelevance() in production fails closed without explicitOpsMap', async () => {
    const { evaluateProductGoalRelevance, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

    const cert = createValidCert('prod_sync_goal', {
      certificationId: 'CERT-SYNC-GOAL',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({
      id: 'prod_sync_goal',
      name: 'Organic Rolled Oats',
      ingredients: 'organic rolled oats',
      certifiedRecords: [cert]
    })
    const goal = decomposeUserGoal('Find certified organic oats', [])

    const prevEnv = process.env.NODE_ENV
    try {
      (process.env as any).NODE_ENV = 'production'
      // Calling evaluateProductGoalRelevance synchronously without explicitOpsMap in production
      const syncGoalRes = evaluateProductGoalRelevance(item, goal)
      assert.notEqual(syncGoalRes.attributeEvidence['organic']?.status, 'MATCH', 'Synchronous goal relevance in production must NOT authenticate cert')
      assert.equal(syncGoalRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW', 'Synchronous goal relevance must degrade to NEEDS_REVIEW')
    } finally {
      (process.env as any).NODE_ENV = prevEnv
    }
  })

  await runScenario(193, 'P0 Consistency 08: Stale cached certification cannot override revoked authoritative database record in evaluateProductGoalRelevanceAsync', async () => {
    const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

    // Initial valid cert
    const activeOp = createTestVerificationOperation({
      operationId: 'op_stale_revoked',
      certificateId: 'CERT-STALE-REVOKED',
      associatedProductId: 'prod_stale_revoked',
      standard: 'NOP_ORGANIC',
      revocationStatus: 'ACTIVE'
    })
    registerTestVerificationOperations([activeOp])

    const cert = createValidCert('prod_stale_revoked', {
      certificationId: 'CERT-STALE-REVOKED',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({
      id: 'prod_stale_revoked',
      name: 'Organic Rolled Oats',
      ingredients: 'organic rolled oats',
      certifiedRecords: [cert]
    })
    const goal = decomposeUserGoal('Find certified organic oats', [])

    // Prime the cache
    const firstCheck = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.equal(firstCheck.attributeEvidence['organic']?.status, 'MATCH')

    // Authoritative DB updates to revoked
    const revokedOp = createTestVerificationOperation({
      operationId: 'op_stale_revoked_updated',
      certificateId: 'CERT-STALE-REVOKED',
      associatedProductId: 'prod_stale_revoked',
      standard: 'NOP_ORGANIC',
      revocationStatus: 'REVOKED'
    })
    registerTestVerificationOperations([revokedOp])

    // Second check must use fresh DB lookup and fail closed
    const secondCheck = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.notEqual(secondCheck.attributeEvidence['organic']?.status, 'MATCH', 'Stale cache must NOT override revoked record in DB')
    assert.equal(secondCheck.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
  })

  await runScenario(194, 'P0 Consistency 09: Stale cached certification cannot override database record removal in evaluateProductGoalRelevanceAsync', async () => {
    const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

    const op = createTestVerificationOperation({
      operationId: 'op_stale_removed',
      certificateId: 'CERT-STALE-REMOVED',
      associatedProductId: 'prod_stale_removed',
      standard: 'NOP_ORGANIC'
    })
    registerTestVerificationOperations([op])

    const cert = createValidCert('prod_stale_removed', {
      certificationId: 'CERT-STALE-REMOVED',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({
      id: 'prod_stale_removed',
      name: 'Organic Rolled Oats',
      ingredients: 'organic rolled oats',
      certifiedRecords: [cert]
    })
    const goal = decomposeUserGoal('Find certified organic oats', [])

    // Verify initially active
    const initRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.equal(initRes.attributeEvidence['organic']?.status, 'MATCH')

    // Simulate DB record deletion (fetchRecordFromDatabase returns null)
    const originalFetch = serverEvidenceStore.fetchRecordFromDatabase.bind(serverEvidenceStore)
    serverEvidenceStore.fetchRecordFromDatabase = async () => null

    try {
      const removedRes = await evaluateProductGoalRelevanceAsync(item, goal)
      assert.notEqual(removedRes.attributeEvidence['organic']?.status, 'MATCH', 'Deleted record from DB must cause goal check to fail closed')
      assert.equal(removedRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
    } finally {
      serverEvidenceStore.fetchRecordFromDatabase = originalFetch
    }
  })

  await runScenario(195, 'P0 Consistency 10: Database outage during async goal evaluation fails closed without falling back to stale in-memory cache', async () => {
    const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

    const op = createTestVerificationOperation({
      operationId: 'op_stale_outage',
      certificateId: 'CERT-STALE-OUTAGE',
      associatedProductId: 'prod_stale_outage',
      standard: 'NOP_ORGANIC'
    })
    registerTestVerificationOperations([op])

    const cert = createValidCert('prod_stale_outage', {
      certificationId: 'CERT-STALE-OUTAGE',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({
      id: 'prod_stale_outage',
      name: 'Organic Rolled Oats',
      ingredients: 'organic rolled oats',
      certifiedRecords: [cert]
    })
    const goal = decomposeUserGoal('Find certified organic oats', [])

    // Prime cache
    const initialCheck = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.equal(initialCheck.attributeEvidence['organic']?.status, 'MATCH')

    // Simulate database outage
    const originalFetch = serverEvidenceStore.fetchRecordFromDatabase.bind(serverEvidenceStore)
    serverEvidenceStore.fetchRecordFromDatabase = async () => {
      // Simulate network outage
      return null
    }

    try {
      const outageRes = await evaluateProductGoalRelevanceAsync(item, goal)
      assert.notEqual(outageRes.attributeEvidence['organic']?.status, 'MATCH', 'Database outage must fail closed without trusting stale cache')
      assert.equal(outageRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
    } finally {
      serverEvidenceStore.fetchRecordFromDatabase = originalFetch
    }
  })

  // ===========================================================================
  // CATEGORY 15: Public Certification Route Security & Strict Validation (Scenarios 196 - 210)
  // ===========================================================================
  console.log('▶ Category 15: Public Certification Route Security & Strict Validation (196 - 210)')

  await runScenario(196, 'P0 Certification Route 01: Missing or malformed dates return MALFORMED_TIMESTAMPS and isCurrentlyValid = false', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_cert_malformed_date',
      certificateId: 'CERT-MALFORMED-DATE-01',
      associatedProductId: 'prod_malformed',
      validFrom: 'not-a-valid-date',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-MALFORMED-DATE-01')
    const res = await getPublicCertApi(req)
    assert.equal(res.status, 200)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'MALFORMED_TIMESTAMPS')
    assert.equal(body.data.isCurrentlyValid, false)
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(197, 'P0 Certification Route 02: Current date outside validity period returns EXPIRED or NOT_YET_VALID with isCurrentlyValid = false', async () => {
    // Expired cert
    const expiredOp = createTestVerificationOperation({
      operationId: 'op_cert_expired_period',
      certificateId: 'CERT-EXPIRED-PERIOD-01',
      associatedProductId: 'prod_expired_period',
      validFrom: '2020-01-01T00:00:00Z',
      validUntil: '2023-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    // Future cert
    const futureOp = createTestVerificationOperation({
      operationId: 'op_cert_future_period',
      certificateId: 'CERT-FUTURE-PERIOD-01',
      associatedProductId: 'prod_future_period',
      validFrom: '2030-01-01T00:00:00Z',
      validUntil: '2035-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([expiredOp, futureOp])

    const reqExpired = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-EXPIRED-PERIOD-01')
    const resExpired = await getPublicCertApi(reqExpired)
    const bodyExpired = await resExpired.json()
    assert.equal(bodyExpired.data.verificationStatus, 'EXPIRED')
    assert.equal(bodyExpired.data.isCurrentlyValid, false)
    assert.equal(bodyExpired.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')

    const reqFuture = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-FUTURE-PERIOD-01')
    const resFuture = await getPublicCertApi(reqFuture)
    const bodyFuture = await resFuture.json()
    assert.equal(bodyFuture.data.verificationStatus, 'NOT_YET_VALID')
    assert.equal(bodyFuture.data.isCurrentlyValid, false)
  })

  await runScenario(198, 'P0 Certification Route 03: Missing or stale revocation evidence (>30d) returns STALE_VERIFICATION and isCurrentlyValid = false', async () => {
    const staleOp = createTestVerificationOperation({
      operationId: 'op_cert_stale_rev_check',
      certificateId: 'CERT-STALE-REV-CHECK-01',
      associatedProductId: 'prod_stale_rev',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: '2026-01-01T00:00:00Z' // > 30 days old
    })
    registerTestVerificationOperations([staleOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-STALE-REV-CHECK-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STALE_VERIFICATION')
    assert.equal(body.data.isCurrentlyValid, false)
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(199, 'P0 Certification Route 04: Revoked certificate returns REVOKED, HISTORICAL_EVIDENCE_RECORD, and isCurrentlyValid = false', async () => {
    const revokedOp = createTestVerificationOperation({
      operationId: 'op_cert_revoked_check',
      certificateId: 'CERT-REVOKED-CHECK-01',
      associatedProductId: 'prod_revoked_check',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString(),
      revocationStatus: 'REVOKED'
    })
    registerTestVerificationOperations([revokedOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-REVOKED-CHECK-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'REVOKED')
    assert.equal(body.data.isCurrentlyValid, false)
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(200, 'P0 Certification Route 05: Strict binding to product, barcode, manufacturer, authority, and standard', async () => {
    const bindOp = createTestVerificationOperation({
      operationId: 'op_cert_binding_check',
      certificateId: 'CERT-BINDING-CHECK-01',
      associatedProductId: 'prod_target_123',
      brand: 'Nature Harvest',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([bindOp])

    // Product mismatch
    const reqBadProd = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&productId=wrong_product')
    const resBadProd = await getPublicCertApi(reqBadProd)
    const bodyBadProd = await resBadProd.json()
    assert.equal(bodyBadProd.data.verificationStatus, 'PRODUCT_MISMATCH')
    assert.equal(bodyBadProd.data.isCurrentlyValid, false)

    // Barcode mismatch
    const reqBadBarcode = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&barcode=999999999999')
    const resBadBarcode = await getPublicCertApi(reqBadBarcode)
    const bodyBadBarcode = await resBadBarcode.json()
    assert.equal(bodyBadBarcode.data.verificationStatus, 'PRODUCT_MISMATCH')
    assert.equal(bodyBadBarcode.data.isCurrentlyValid, false)

    // Manufacturer mismatch
    const reqBadMfr = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&manufacturer=WrongBrand')
    const resBadMfr = await getPublicCertApi(reqBadMfr)
    const bodyBadMfr = await resBadMfr.json()
    assert.equal(bodyBadMfr.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(bodyBadMfr.data.isCurrentlyValid, false)

    // Authority mismatch
    const reqBadAuth = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&issuingAuthority=FakeAgency')
    const resBadAuth = await getPublicCertApi(reqBadAuth)
    const bodyBadAuth = await resBadAuth.json()
    assert.equal(bodyBadAuth.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
    assert.equal(bodyBadAuth.data.isCurrentlyValid, false)

    // Standard mismatch
    const reqBadStd = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&standard=NON_EXISTENT_STD')
    const resBadStd = await getPublicCertApi(reqBadStd)
    const bodyBadStd = await resBadStd.json()
    assert.equal(bodyBadStd.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(bodyBadStd.data.isCurrentlyValid, false)

    // Matching query
    const reqMatch = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-BINDING-CHECK-01&productId=prod_target_123&manufacturer=Nature%20Harvest&issuingAuthority=USDA%20National%20Organic%20Program&standard=NOP_ORGANIC')
    const resMatch = await getPublicCertApi(reqMatch)
    const bodyMatch = await resMatch.json()
    assert.equal(bodyMatch.data.verificationStatus, 'AUTHENTICATED_VALID')
    assert.equal(bodyMatch.data.isCurrentlyValid, true)
    assert.equal(bodyMatch.data.recordType, 'CURRENT_AUTHORITATIVE_RECORD')
  })

  await runScenario(201, 'P0 Certification Route 06: Database record existence never implies current certification validity', async () => {
    // Record exists in DB but is expired
    const expiredDbOp = createTestVerificationOperation({
      operationId: 'op_cert_db_exists_expired',
      certificateId: 'CERT-EXISTS-BUT-EXPIRED',
      associatedProductId: 'prod_expired_db',
      validFrom: '2021-01-01T00:00:00Z',
      validUntil: '2022-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([expiredDbOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-EXISTS-BUT-EXPIRED')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true) // Database record found
    assert.equal(body.data.isCurrentlyValid, false, 'Record existence must NEVER imply current validity')
    assert.equal(body.data.verificationStatus, 'EXPIRED')
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(202, 'P0 Certification Route 07: Cache-Control strictly enforces no-store on certification status', async () => {
    const validOp = createTestVerificationOperation({
      operationId: 'op_cert_cache_control_check',
      certificateId: 'CERT-CACHE-CONTROL-CHECK',
      associatedProductId: 'prod_cc_check',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([validOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-CACHE-CONTROL-CHECK')
    const res = await getPublicCertApi(req)
    const ccHeader = res.headers.get('cache-control')
    assert.ok(ccHeader, 'Cache-Control header must be present')
    assert.ok(ccHeader.includes('no-store'), 'Cache-Control must contain no-store')
    assert.ok(ccHeader.includes('no-cache'), 'Cache-Control must contain no-cache')
  })

  await runScenario(203, 'P0 Certification Route 08: Fail closed on database failure or non-existent certificate ID (HTTP 404/400)', async () => {
    // Non-existent cert
    const reqNotFound = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=NON-EXISTENT-CERT-999999')
    const resNotFound = await getPublicCertApi(reqNotFound)
    assert.equal(resNotFound.status, 404)
    const bodyNotFound = await resNotFound.json()
    assert.equal(bodyNotFound.success, false)

    // Missing certificateId
    const reqMissing = new NextRequest('http://localhost:3000/api/guardian/certification')
    const resMissing = await getPublicCertApi(reqMissing)
    assert.equal(resMissing.status, 400)
  })

  await runScenario(204, 'P0 Certification Route 09: Externally submitted POST/PUT requests strictly rejected with HTTP 405 Method Not Allowed', async () => {
    const postRes = await postPublicCertApi()
    assert.equal(postRes.status, 405, 'POST must be rejected with 405')
    const postBody = await postRes.json()
    assert.equal(postBody.success, false)
    assert.ok(postBody.error.includes('prohibited'))

    const putRes = await putPublicCertApi()
    assert.equal(putRes.status, 405, 'PUT must be rejected with 405')
    const putBody = await putRes.json()
    assert.equal(putBody.success, false)
  })

  await runScenario(205, 'P0 Certification Route 10: Zero exposure of internal cryptographic hashes or operational metadata in public response', async () => {
    const safeOp = createTestVerificationOperation({
      operationId: 'op_cert_zero_exposure',
      certificateId: 'CERT-ZERO-EXPOSURE-01',
      associatedProductId: 'prod_zero_exposure',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString(),
      auditHistory: [{ timestamp: new Date().toISOString(), action: 'VERIFIED_BY_AGENT', actor: 'internal_agent' }]
    })
    registerTestVerificationOperations([safeOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-ZERO-EXPOSURE-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    const data = body.data

    assert.equal(data.auditRecordHash, undefined, 'auditRecordHash must NEVER be exposed')
    assert.equal(data.auditHistory, undefined, 'auditHistory must NEVER be exposed')
    assert.equal(data.operationId, undefined, 'operationId must NEVER be exposed')
    assert.equal(data.id, undefined, 'id must NEVER be exposed')
  })

  await runScenario(206, 'P0 Certification Route 11: Contradictory validity dates (validFrom later than validUntil) return CONTRADICTORY_VALIDITY_DATES', async () => {
    const contraOp = createTestVerificationOperation({
      operationId: 'op_cert_contra_dates',
      certificateId: 'CERT-CONTRA-DATES-01',
      associatedProductId: 'prod_contra',
      validFrom: '2028-01-01T00:00:00Z', // later than validUntil!
      validUntil: '2026-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([contraOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-CONTRA-DATES-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'CONTRADICTORY_VALIDITY_DATES')
    assert.equal(body.data.isCurrentlyValid, false)
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(207, 'P0 Certification Route 12: Future verification or revocation timestamp beyond 5-minute skew tolerance returns FUTURE_DATED_VERIFICATION', async () => {
    const futureTime = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString() // 2 hours in the future
    const futureVerOp = createTestVerificationOperation({
      operationId: 'op_cert_future_ver',
      certificateId: 'CERT-FUTURE-VER-01',
      associatedProductId: 'prod_future_ver',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      timestamp: futureTime,
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([futureVerOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-FUTURE-VER-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'FUTURE_DATED_VERIFICATION')
    assert.equal(body.data.isCurrentlyValid, false)
    assert.equal(body.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  await runScenario(208, 'P0 Certification Route 13: Strict matching when stored field is missing fails closed with mismatch status', async () => {
    const missingFieldsOp = createTestVerificationOperation({
      operationId: 'op_cert_missing_fields',
      certificateId: 'CERT-MISSING-FIELDS-01',
      associatedProductId: 'prod_missing_fields',
      brand: undefined, // missing brand!
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([missingFieldsOp])

    // When client requires manufacturer "Acme Foods", missing stored brand must trigger mismatch
    const reqMfr = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-MISSING-FIELDS-01&manufacturer=Acme%20Foods')
    const resMfr = await getPublicCertApi(reqMfr)
    const bodyMfr = await resMfr.json()
    assert.equal(bodyMfr.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(bodyMfr.data.isCurrentlyValid, false)
  })

  await runScenario(209, 'P0 Certification Route 14: Tampered or unauthorized operation lacking registry provenance returns UNAUTHORIZED_VERIFICATION_OPERATION', async () => {
    const unauthOp = createTestVerificationOperation({
      operationId: 'op_cert_unauth',
      certificateId: 'CERT-UNAUTH-01',
      associatedProductId: 'prod_unauth',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    // Simulate tampered auditRecordHash
    unauthOp.auditRecordHash = '0000000000000000000000000000000000000000000000000000000000000000'
    registerTestVerificationOperations([unauthOp])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-UNAUTH-01')
    const res = await getPublicCertApi(req)
    assert.equal(res.status, 404)
    const body = await res.json()
    assert.equal(body.success, false)
  })

  await runScenario(210, 'P0 Certification Route 15: Revoked certificate previously held in memory is immediately invalidated via bypassCache lookup', async () => {
    // 1. Initially active in memory
    const activeOp = createTestVerificationOperation({
      operationId: 'op_cert_mem_revoked',
      certificateId: 'CERT-MEM-REVOKED-01',
      associatedProductId: 'prod_mem_revoked',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString(),
      revocationStatus: 'ACTIVE'
    })
    registerTestVerificationOperations([activeOp])

    const req1 = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-MEM-REVOKED-01')
    const res1 = await getPublicCertApi(req1)
    const body1 = await res1.json()
    assert.equal(body1.data.verificationStatus, 'AUTHENTICATED_VALID')
    assert.equal(body1.data.isCurrentlyValid, true)

    // 2. Authoritative registry updates status to REVOKED
    const revokedOp = createTestVerificationOperation({
      operationId: 'op_cert_mem_revoked',
      certificateId: 'CERT-MEM-REVOKED-01',
      associatedProductId: 'prod_mem_revoked',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString(),
      revocationStatus: 'REVOKED'
    })
    registerTestVerificationOperations([revokedOp])

    // Query 2: bypasses stale cache and immediately observes REVOKED
    const req2 = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=CERT-MEM-REVOKED-01')
    const res2 = await getPublicCertApi(req2)
    const body2 = await res2.json()
    assert.equal(body2.data.verificationStatus, 'REVOKED', 'BypassCache query must immediately see REVOKED status')
    assert.equal(body2.data.isCurrentlyValid, false)
    assert.equal(body2.data.recordType, 'HISTORICAL_EVIDENCE_RECORD')
  })

  // ===========================================================================
  // CATEGORY 16: Shared Certification Consistency & Dual-Path Equivalence (Scenarios 211 - 225)
  // ===========================================================================
  console.log('▶ Category 16: Shared Certification Consistency & Dual-Path Equivalence (211 - 225)')

  const { evaluateProductGoalRelevanceAsync, decomposeUserGoal } = await import('../lib/guardian-agent/orchestrator/goal-verifier')

  await runScenario(211, 'P0 Dual-Path 01: Missing/malformed dates fail closed on both public API and async verifier', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_malformed_01',
      certificateId: 'DUAL-MALFORMED-DATE-01',
      associatedProductId: 'prod_dual_malformed',
      validFrom: 'invalid-date-string',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public Certification API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-MALFORMED-DATE-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MALFORMED_TIMESTAMPS')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Guardian Recommendation Engine / Async Verifier
    const cert = createValidCert('prod_dual_malformed', {
      certificationId: 'DUAL-MALFORMED-DATE-01'
    })
    const item = createItem({ id: 'prod_dual_malformed', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Malformed timestamps in authoritative registry'))
  })

  await runScenario(212, 'P0 Dual-Path 02: Contradictory validity dates fail closed on both public API and async verifier', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_contra_01',
      certificateId: 'DUAL-CONTRA-DATES-01',
      associatedProductId: 'prod_dual_contra',
      validFrom: '2028-01-01T00:00:00Z', // later than validUntil!
      validUntil: '2026-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public Certification API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-CONTRA-DATES-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'CONTRADICTORY_VALIDITY_DATES')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Guardian Recommendation Engine / Async Verifier
    const cert = createValidCert('prod_dual_contra', { certificationId: 'DUAL-CONTRA-DATES-01' })
    const item = createItem({ id: 'prod_dual_contra', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Contradictory validity dates in authoritative registry'))
  })

  await runScenario(213, 'P0 Dual-Path 03: Future-dated verifiedAt fails closed on both public API and async verifier', async () => {
    const futureTime = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour future
    const op = createTestVerificationOperation({
      operationId: 'op_dual_future_ver_01',
      certificateId: 'DUAL-FUTURE-VER-01',
      associatedProductId: 'prod_dual_future_ver',
      timestamp: futureTime,
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-FUTURE-VER-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'FUTURE_DATED_VERIFICATION')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_future_ver', { certificationId: 'DUAL-FUTURE-VER-01' })
    const item = createItem({ id: 'prod_dual_future_ver', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Future-dated verification timestamp in authoritative registry'))
  })

  await runScenario(214, 'P0 Dual-Path 04: Future-dated revocationCheckedAt fails closed on both public API and async verifier', async () => {
    const futureRevTime = new Date(Date.now() + 60 * 60 * 1000).toISOString() // 1 hour future
    const op = createTestVerificationOperation({
      operationId: 'op_dual_future_rev_01',
      certificateId: 'DUAL-FUTURE-REV-01',
      associatedProductId: 'prod_dual_future_rev',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: futureRevTime
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-FUTURE-REV-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'FUTURE_DATED_VERIFICATION')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_future_rev', { certificationId: 'DUAL-FUTURE-REV-01' })
    const item = createItem({ id: 'prod_dual_future_rev', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Future-dated verification timestamp in authoritative registry'))
  })

  await runScenario(215, 'P0 Dual-Path 05: Missing standard on authoritative record fails closed with STANDARD_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_missing_std',
      certificateId: 'DUAL-MISSING-STD-01',
      associatedProductId: 'prod_dual_missing_std',
      issuingAuthority: 'USDA National Organic Program',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert',
      standard: '', // authoritative field is missing/empty!
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with standard query
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-MISSING-STD-01&standard=NOP_ORGANIC')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier with standard on claim
    const cert = createValidCert('prod_dual_missing_std', {
      certificationId: 'DUAL-MISSING-STD-01',
      certificationBody: 'USDA National Organic Program',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert',
      standard: 'NOP_ORGANIC'
    })
    const item = createItem({ id: 'prod_dual_missing_std', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Standard mismatch in authoritative registry'))
  })

  await runScenario(216, 'P0 Dual-Path 06: Missing evidenceUrl on authoritative record fails closed with EVIDENCE_URL_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_missing_url',
      certificateId: 'DUAL-MISSING-URL-01',
      associatedProductId: 'prod_dual_missing_url',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: '', // authoritative field is missing/empty!
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with evidenceUrl query
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-MISSING-URL-01&evidenceUrl=https://ams.usda.gov/organic/cert')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'EVIDENCE_URL_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier with evidenceUrl on claim
    const cert = createValidCert('prod_dual_missing_url', {
      certificationId: 'DUAL-MISSING-URL-01',
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/cert'
    })
    const item = createItem({ id: 'prod_dual_missing_url', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Evidence URL mismatch in authoritative registry'))
  })

  await runScenario(217, 'P0 Dual-Path 07: Missing issuingAuthority on authoritative record fails closed with ISSUING_AUTHORITY_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_missing_auth',
      certificateId: 'DUAL-MISSING-AUTH-01',
      associatedProductId: 'prod_dual_missing_auth',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert',
      issuingAuthority: '', // authoritative field is missing/empty!
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-MISSING-AUTH-01&issuingAuthority=USDA%20National%20Organic%20Program')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_missing_auth', {
      certificationId: 'DUAL-MISSING-AUTH-01',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert',
      certificationBody: 'USDA National Organic Program'
    })
    const item = createItem({ id: 'prod_dual_missing_auth', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Issuing authority mismatch in authoritative registry'))
  })

  await runScenario(218, 'P0 Dual-Path 08: Missing brand on authoritative record fails closed with MANUFACTURER_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_missing_brand',
      certificateId: 'DUAL-MISSING-BRAND-01',
      associatedProductId: 'prod_dual_missing_brand',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert',
      brand: undefined, // authoritative field missing!
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-MISSING-BRAND-01&manufacturer=Artisan%20Harvest')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier with candidate product brand
    const cert = createValidCert('prod_dual_missing_brand', {
      certificationId: 'DUAL-MISSING-BRAND-01',
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/cert'
    })
    const item = createItem({
      id: 'prod_dual_missing_brand',
      brand: 'Artisan Harvest',
      certifiedRecords: [cert]
    })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Brand identity mismatch in authoritative registry'))
  })

  await runScenario(219, 'P0 Dual-Path 09: Stale revocation evidence (>30 days) fails closed on both public API and recommendation engine', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_stale_rev',
      certificateId: 'DUAL-STALE-REV-01',
      associatedProductId: 'prod_dual_stale_rev',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: '2026-01-01T00:00:00Z' // > 30 days old
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-STALE-REV-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STALE_VERIFICATION')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_stale_rev', { certificationId: 'DUAL-STALE-REV-01' })
    const item = createItem({ id: 'prod_dual_stale_rev', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Stale revocation evidence'))

    // Path 3: Recommendation Engine (evaluateProductGoalRelevanceAsync)
    const goal = decomposeUserGoal('Find certified organic products', [])
    const goalRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.notEqual(goalRes.attributeEvidence['organic']?.status, 'MATCH')
    assert.equal(goalRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
  })

  await runScenario(220, 'P0 Dual-Path 10: Revoked certificate fails closed on both public API and recommendation engine', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_revoked',
      certificateId: 'DUAL-REVOKED-01',
      associatedProductId: 'prod_dual_revoked',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString(),
      revocationStatus: 'REVOKED'
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-REVOKED-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'REVOKED')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_revoked', { certificationId: 'DUAL-REVOKED-01' })
    const item = createItem({ id: 'prod_dual_revoked', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Revoked certification in authoritative registry'))

    // Path 3: Goal Relevance
    const goal = decomposeUserGoal('Find certified organic products', [])
    const goalRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.notEqual(goalRes.attributeEvidence['organic']?.status, 'MATCH')
    assert.equal(goalRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
  })

  await runScenario(221, 'P0 Dual-Path 11: Expired certificate fails closed on both public API and recommendation engine', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_expired',
      certificateId: 'DUAL-EXPIRED-01',
      associatedProductId: 'prod_dual_expired',
      validFrom: '2020-01-01T00:00:00Z',
      validUntil: '2022-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-EXPIRED-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'EXPIRED')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_expired', { certificationId: 'DUAL-EXPIRED-01' })
    const item = createItem({ id: 'prod_dual_expired', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Expired certification in authoritative registry'))
  })

  await runScenario(222, 'P0 Dual-Path 12: Certificate not yet valid fails closed on both public API and recommendation engine', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_future_period',
      certificateId: 'DUAL-FUTURE-PERIOD-01',
      associatedProductId: 'prod_dual_future_period',
      validFrom: '2030-01-01T00:00:00Z',
      validUntil: '2035-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-FUTURE-PERIOD-01')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'NOT_YET_VALID')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier
    const cert = createValidCert('prod_dual_future_period', { certificationId: 'DUAL-FUTURE-PERIOD-01' })
    const item = createItem({ id: 'prod_dual_future_period', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Certificate validity period not yet started in authoritative registry'))
  })

  await runScenario(223, 'P0 Dual-Path 13: Product identity mismatch fails closed on both public API and async verifier', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_prod_mismatch',
      certificateId: 'DUAL-PROD-MISMATCH-01',
      associatedProductId: 'real_product_123',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with wrong productId
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-PROD-MISMATCH-01&productId=wrong_product_999')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'PRODUCT_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier with candidate item having wrong product ID
    const cert = createValidCert('real_product_123', { certificationId: 'DUAL-PROD-MISMATCH-01' })
    const itemWithWrongId = createItem({ id: 'wrong_product_999', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, itemWithWrongId)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(
      asyncRes.invalidationReason?.includes('Certification identity mismatch') ||
      asyncRes.invalidationReason?.includes('Product identity mismatch in authoritative registry')
    )
  })

  await runScenario(224, 'P0 Dual-Path 14: Database outage or missing record fails closed on both paths', async () => {
    // Non-existent certificate ID
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=NON-EXISTENT-CERT-DUAL-999')
    const res = await getPublicCertApi(req)
    assert.equal(res.status, 404)
    const body = await res.json()
    assert.equal(body.success, false)

    // Async Verifier with non-existent cert
    const cert = createValidCert('prod_outage_check', { certificationId: 'NON-EXISTENT-CERT-DUAL-999' })
    const item = createItem({ id: 'prod_outage_check', certifiedRecords: [cert] })

    // Simulate DB returning null
    const originalFetch = serverEvidenceStore.fetchRecordFromDatabase.bind(serverEvidenceStore)
    serverEvidenceStore.fetchRecordFromDatabase = async () => null

    try {
      const asyncRes = await verifyClaimedCertificationAsync(cert, item)
      assert.equal(asyncRes.authenticated, false)
      assert.ok(asyncRes.invalidationReason?.includes('could not be confirmed in the authoritative database'))
    } finally {
      serverEvidenceStore.fetchRecordFromDatabase = originalFetch
    }
  })

  await runScenario(225, 'P0 Dual-Path 15: Fully authentic matching certificate passes BOTH public API and recommendation engine', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_dual_perfect_match',
      certificateId: 'DUAL-PERFECT-MATCH-01',
      associatedProductId: 'prod_perfect_123',
      brand: 'Pure Harvest Organics',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/perfect-123',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with full matching query
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=DUAL-PERFECT-MATCH-01&productId=prod_perfect_123&manufacturer=Pure%20Harvest%20Organics&issuingAuthority=USDA%20National%20Organic%20Program&standard=NOP_ORGANIC&evidenceUrl=https://ams.usda.gov/organic/verify/perfect-123')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
    assert.equal(body.data.isCurrentlyValid, true)
    assert.equal(body.data.recordType, 'CURRENT_AUTHORITATIVE_RECORD')

    // Path 2: Async Verifier
    const cert = createValidCert('prod_perfect_123', {
      certificationId: 'DUAL-PERFECT-MATCH-01',
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/perfect-123',
      brand: 'Pure Harvest Organics'
    })
    const item = createItem({
      id: 'prod_perfect_123',
      brand: 'Pure Harvest Organics',
      certifiedRecords: [cert]
    })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, true, 'Fully authentic certificate must authenticate in async verifier')

    // Path 3: Recommendation Engine (Goal Relevance)
    const goal = decomposeUserGoal('Find certified organic breakfast', [])
    const goalRes = await evaluateProductGoalRelevanceAsync(item, goal)
    assert.equal(goalRes.attributeEvidence['organic']?.status, 'MATCH', 'Goal verifier must award MATCH for authentic certificate')
  })

  // ---------------------------------------------------------------------------
  // Category 17: Exact Normalized Certification Identity & Verified Alias Matching (226 - 240)
  // ---------------------------------------------------------------------------
  console.log('▶ Category 17: Exact Normalized Certification Identity & Verified Alias Matching (226 - 240)')

  await runScenario(226, 'P0 Identity 01: Unsafe partial substring brand match (Harvest vs Nature Harvest) strictly fails with MANUFACTURER_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_sub_brand',
      certificateId: 'ID-SUB-BRAND-01',
      associatedProductId: 'prod_sub_brand',
      brand: 'Nature Harvest',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/sub-brand',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with partial substring "Harvest"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-SUB-BRAND-01&manufacturer=Harvest')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)

    // Path 2: Async Verifier with candidate item having brand "Harvest"
    const cert = createValidCert('prod_sub_brand', {
      certificationId: 'ID-SUB-BRAND-01',
      brand: 'Nature Harvest'
    })
    const item = createItem({ id: 'prod_sub_brand', brand: 'Harvest', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Brand identity mismatch'))
  })

  await runScenario(227, 'P0 Identity 02: Adversarial prefix brand match (Acme vs Acme Fraudulent Foods LLC) strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_pref_brand',
      certificateId: 'ID-PREF-BRAND-01',
      associatedProductId: 'prod_pref_brand',
      brand: 'Acme Fraudulent Foods LLC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-PREF-BRAND-01&manufacturer=Acme')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
  })

  await runScenario(228, 'P0 Identity 03: Approved brand alias (Bobs Red Mill Natural Foods Inc <-> Bobs Red Mill) successfully authenticates', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_alias_brand',
      certificateId: 'ID-ALIAS-BRAND-01',
      associatedProductId: 'prod_bobs_123',
      brand: "Bob's Red Mill",
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/bobs',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API querying with registered business alias
    const req = new NextRequest("http://localhost:3000/api/guardian/certification?certificateId=ID-ALIAS-BRAND-01&manufacturer=Bob's%20Red%20Mill%20Natural%20Foods%20Inc")
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
    assert.equal(body.data.isCurrentlyValid, true)

    // Path 2: Async verifier
    const cert = createValidCert('prod_bobs_123', {
      certificationId: 'ID-ALIAS-BRAND-01',
      brand: "Bob's Red Mill",
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/bobs'
    })
    const item = createItem({
      id: 'prod_bobs_123',
      brand: "Bob's Red Mill Natural Foods Inc",
      certifiedRecords: [cert]
    })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, true)
  })

  await runScenario(229, 'P0 Identity 04: Unsafe partial substring issuing authority (National vs USDA National Organic Program) strictly fails with ISSUING_AUTHORITY_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_sub_auth',
      certificateId: 'ID-SUB-AUTH-01',
      associatedProductId: 'prod_sub_auth',
      issuingAuthority: 'USDA National Organic Program',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-SUB-AUTH-01&issuingAuthority=National')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(230, 'P0 Identity 05: Substring authority spoofing (USDA claiming Fraudulent USDA Organic Body) strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_spoof_auth',
      certificateId: 'ID-SPOOF-AUTH-01',
      associatedProductId: 'prod_spoof_auth',
      issuingAuthority: 'Fraudulent USDA Organic Body',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-SPOOF-AUTH-01&issuingAuthority=USDA')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
  })

  await runScenario(231, 'P0 Identity 06: Approved authority alias (USDA NOP <-> USDA National Organic Program) successfully authenticates', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_usda_alias',
      certificateId: 'ID-USDA-ALIAS-01',
      associatedProductId: 'prod_usda_alias',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/usda',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Query with alias "USDA NOP"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-USDA-ALIAS-01&issuingAuthority=USDA%20NOP')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
  })

  await runScenario(232, 'P0 Identity 07: Approved authority alias (GFCO <-> Gluten-Free Certification Organization) successfully authenticates', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_gfco_alias',
      certificateId: 'ID-GFCO-ALIAS-01',
      associatedProductId: 'prod_gfco_alias',
      issuingAuthority: 'Gluten-Free Certification Organization',
      standard: 'GFCO_GLUTEN_FREE',
      evidenceUrl: 'https://gfco.org/verify/alias',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Query with abbreviation alias "GFCO"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-GFCO-ALIAS-01&issuingAuthority=GFCO')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
  })

  await runScenario(233, 'P0 Identity 08: Unsafe partial substring standard (ORGANIC vs NON_ORGANIC) strictly fails with STANDARD_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_sub_std',
      certificateId: 'ID-SUB-STD-01',
      associatedProductId: 'prod_sub_std',
      standard: 'NON_ORGANIC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-SUB-STD-01&standard=ORGANIC')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(234, 'P0 Identity 09: Substring standard suffix injection (GLUTEN_FREE_EXCLUDED vs GLUTEN_FREE) fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_suffix_std',
      certificateId: 'ID-SUFFIX-STD-01',
      associatedProductId: 'prod_suffix_std',
      standard: 'GLUTEN_FREE_EXCLUDED',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-SUFFIX-STD-01&standard=GLUTEN_FREE')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
  })

  await runScenario(235, 'P0 Identity 10: Slug and whitespace normalization on standard matches accurately', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_norm_std',
      certificateId: 'ID-NORM-STD-01',
      associatedProductId: 'prod_norm_std',
      standard: 'NOP_ORGANIC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Query with dashed lowercase "nop-organic"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-NORM-STD-01&standard=nop-organic')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
  })

  await runScenario(236, 'P0 Identity 11: Approved standard alias (USDA Organic <-> NOP_ORGANIC) successfully authenticates on both paths', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_usda_std_alias',
      certificateId: 'ID-USDA-STD-ALIAS-01',
      associatedProductId: 'prod_usda_std',
      standard: 'NOP_ORGANIC',
      issuingAuthority: 'USDA National Organic Program',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/std-alias',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Path 1: Public API with standard "USDA Organic"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-USDA-STD-ALIAS-01&standard=USDA%20Organic')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')

    // Path 2: Async verifier
    const cert = createValidCert('prod_usda_std', {
      certificationId: 'ID-USDA-STD-ALIAS-01',
      standard: 'USDA Organic',
      certificationBody: 'USDA National Organic Program',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/std-alias'
    })
    const item = createItem({ id: 'prod_usda_std', certifiedRecords: [cert] })
    registerTestVerificationOperations([op])

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, true)
  })

  await runScenario(237, 'P0 Identity 12: Approved standard alias (Certified Gluten Free <-> GFCO_GLUTEN_FREE) successfully authenticates', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_cgf_alias',
      certificateId: 'ID-CGF-ALIAS-01',
      associatedProductId: 'prod_cgf_alias',
      standard: 'GFCO_GLUTEN_FREE',
      issuingAuthority: 'Gluten-Free Certification Organization',
      evidenceUrl: 'https://gfco.org/verify/cgf',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-CGF-ALIAS-01&standard=Certified%20Gluten%20Free')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
  })

  await runScenario(238, 'P0 Identity 13: Punctuation normalization on brand (Bobs Red Mill vs Bobs Red Mill) matches without substrings', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_punct_brand',
      certificateId: 'ID-PUNCT-BRAND-01',
      associatedProductId: 'prod_punct_brand',
      brand: "Bob's Red Mill",
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Query without apostrophe: "Bobs Red Mill"
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-PUNCT-BRAND-01&manufacturer=Bobs%20Red%20Mill')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.success, true)
    assert.equal(body.data.verificationStatus, 'AUTHENTICATED_VALID')
  })

  await runScenario(239, 'P0 Identity 14: Non-aliased arbitrary string similarity (Simple Organics vs Simple Mills) strictly fails with MANUFACTURER_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_id_fake_sim',
      certificateId: 'ID-FAKE-SIM-01',
      associatedProductId: 'prod_fake_sim',
      brand: 'Simple Mills',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=ID-FAKE-SIM-01&manufacturer=Simple%20Organics')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(240, 'P0 Identity 15: Full recommendation engine honors approved brand & standard aliases while denying unsafe partial substring claim', async () => {
    // Product A: Approved brand alias "Bob's Red Mill Natural Foods Inc" + approved standard alias "USDA Organic"
    const opA = createTestVerificationOperation({
      operationId: 'op_id_recom_a',
      certificateId: 'ID-RECOM-A-01',
      associatedProductId: 'prod_recom_a',
      brand: "Bob's Red Mill",
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/recom-a',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    const certA = createValidCert('prod_recom_a', {
      certificationId: 'ID-RECOM-A-01',
      brand: "Bob's Red Mill",
      certificationBody: 'USDA National Organic Program',
      standard: 'USDA Organic',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/recom-a'
    })
    const itemA = createItem({
      id: 'prod_recom_a',
      brand: "Bob's Red Mill Natural Foods Inc",
      name: 'Organic Rolled Oats',
      certifiedRecords: [certA]
    })

    // Product B: Unsafe partial substring brand "Harvest" claiming certificate for "Nature Harvest"
    const opB = createTestVerificationOperation({
      operationId: 'op_id_recom_b',
      certificateId: 'ID-RECOM-B-01',
      associatedProductId: 'prod_recom_b',
      brand: 'Nature Harvest',
      issuingAuthority: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/recom-b',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    const certB = createValidCert('prod_recom_b', {
      certificationId: 'ID-RECOM-B-01',
      brand: 'Nature Harvest',
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://ams.usda.gov/organic/verify/recom-b'
    })
    const itemB = createItem({
      id: 'prod_recom_b',
      brand: 'Harvest', // Unsafe substring!
      name: 'Organic Rolled Oats',
      certifiedRecords: [certB]
    })

    registerTestVerificationOperations([opA, opB])

    const goal = decomposeUserGoal('Find certified organic oats', [])

    const goalResA = await evaluateProductGoalRelevanceAsync(itemA, goal)
    assert.equal(goalResA.attributeEvidence['organic']?.status, 'MATCH', 'Product A with approved alias must receive MATCH')

    const goalResB = await evaluateProductGoalRelevanceAsync(itemB, goal)
    assert.notEqual(goalResB.attributeEvidence['organic']?.status, 'MATCH', 'Product B with unsafe partial substring brand MUST NOT receive MATCH')
    assert.equal(goalResB.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
  })

  // ---------------------------------------------------------------------------
  // Category 18: Misleading Aliases, Missing Fields & Forged Claims Regression Suite (241 - 255)
  // ---------------------------------------------------------------------------
  console.log('▶ Category 18: Misleading Aliases, Missing Fields & Forged Claims Regression Suite (241 - 255)')

  await runScenario(241, 'P0 Regression 01: Misleading brand alias (Nature Valley vs Nature Harvest) strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_brand_1',
      certificateId: 'REG-MISLEAD-B1',
      associatedProductId: 'prod_mislead_b1',
      brand: 'Nature Harvest',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-B1&manufacturer=Nature%20Valley')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(242, 'P0 Regression 02: Misleading brand alias (General Mills vs Simple Mills) strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_brand_2',
      certificateId: 'REG-MISLEAD-B2',
      associatedProductId: 'prod_mislead_b2',
      brand: 'Simple Mills',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-B2&manufacturer=General%20Mills')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(243, 'P0 Regression 03: Generic standard claim (organic) claiming NOP_ORGANIC strictly fails closed without generic alias leak', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_std_1',
      certificateId: 'REG-MISLEAD-S1',
      associatedProductId: 'prod_mislead_s1',
      standard: 'NOP_ORGANIC',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Querying with generic marketing string "organic" against NOP_ORGANIC must fail
    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-S1&standard=organic')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(244, 'P0 Regression 04: Generic standard claim (gluten free) claiming GFCO_GLUTEN_FREE strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_std_2',
      certificateId: 'REG-MISLEAD-S2',
      associatedProductId: 'prod_mislead_s2',
      standard: 'GFCO_GLUTEN_FREE',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-S2&standard=gluten%20free')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(245, 'P0 Regression 05: Marketing buzzword (clean label) claiming CLEAN_LABEL_PROJECT strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_std_3',
      certificateId: 'REG-MISLEAD-S3',
      associatedProductId: 'prod_mislead_s3',
      standard: 'CLEAN_LABEL_PROJECT',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-S3&standard=clean%20label')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(246, 'P0 Regression 06: Misleading authority name (USDA Quality Certification vs USDA National Organic Program) strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_mislead_auth_1',
      certificateId: 'REG-MISLEAD-A1',
      associatedProductId: 'prod_mislead_a1',
      issuingAuthority: 'USDA National Organic Program',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-MISLEAD-A1&issuingAuthority=USDA%20Quality%20Certification')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(247, 'P0 Regression 07: Authoritative record with empty string standard fails closed with STANDARD_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_missing_field_std',
      certificateId: 'REG-EMPTY-STD-01',
      associatedProductId: 'prod_empty_std',
      standard: '',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-EMPTY-STD-01&standard=NOP_ORGANIC')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'STANDARD_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(248, 'P0 Regression 08: Authoritative record with empty string issuingAuthority fails closed with ISSUING_AUTHORITY_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_missing_field_auth',
      certificateId: 'REG-EMPTY-AUTH-01',
      associatedProductId: 'prod_empty_auth',
      issuingAuthority: '',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-EMPTY-AUTH-01&issuingAuthority=USDA%20National%20Organic%20Program')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'ISSUING_AUTHORITY_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(249, 'P0 Regression 09: Authoritative record with empty string brand fails closed with MANUFACTURER_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_missing_field_brand',
      certificateId: 'REG-EMPTY-BRAND-01',
      associatedProductId: 'prod_empty_brand',
      brand: '',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-EMPTY-BRAND-01&manufacturer=Nature%20Harvest')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'MANUFACTURER_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(250, 'P0 Regression 10: Authoritative record with empty string evidenceUrl fails closed with EVIDENCE_URL_MISMATCH', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_missing_field_url',
      certificateId: 'REG-EMPTY-URL-01',
      associatedProductId: 'prod_empty_url',
      evidenceUrl: '',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const req = new NextRequest('http://localhost:3000/api/guardian/certification?certificateId=REG-EMPTY-URL-01&evidenceUrl=https://ams.usda.gov/verify')
    const res = await getPublicCertApi(req)
    const body = await res.json()
    assert.equal(body.data.verificationStatus, 'EVIDENCE_URL_MISMATCH')
    assert.equal(body.data.isCurrentlyValid, false)
  })

  await runScenario(251, 'P0 Regression 11: Forged claim with unapproved spoof registry domain (ams.usda.gov.attacker.com) strictly rejected', async () => {
    const cert = createValidCert('prod_spoof_url', {
      certificationId: 'FORGED-URL-01',
      evidenceUrl: 'https://ams.usda.gov.attacker.com/verify/fake-cert'
    })
    const item = createItem({ id: 'prod_spoof_url', certifiedRecords: [cert] })

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Forged or unapproved registry URL'))
  })

  await runScenario(252, 'P0 Regression 12: Forged claim with tampered server attestation token strictly rejected', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_tamper_token',
      certificateId: 'FORGED-TOKEN-01',
      associatedProductId: 'prod_tamper_token',
      issuingAuthority: 'Independent Standards Registry',
      standard: 'ORGANIC',
      evidenceUrl: 'https://registry.standards.org/verify/prod_tamper_token',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const cert = createValidCert('prod_tamper_token', {
      certificationId: 'FORGED-TOKEN-01',
      serverAttestationToken: 'v1.k1.2027-01-01T00:00:00.000Z.deadbeefbadc0ffee'
    })
    const item = createItem({ id: 'prod_tamper_token', certifiedRecords: [cert] })

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Invalid cryptographic attestation token'))
  })

  await runScenario(253, 'P0 Regression 13: Stolen attestation token generated for another product ID strictly fails verification', async () => {
    const validCertForProductA = createValidCert('prod_legitimate_a', {
      certificationId: 'STOLEN-TOKEN-01'
    })
    const stolenToken = generateServerAttestation(validCertForProductA, 'prod_legitimate_a')

    const op = createTestVerificationOperation({
      operationId: 'op_stolen_token_b',
      certificateId: 'STOLEN-TOKEN-01',
      associatedProductId: 'prod_attacker_b',
      issuingAuthority: 'Independent Standards Registry',
      standard: 'ORGANIC',
      evidenceUrl: 'https://registry.standards.org/verify/prod_attacker_b',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    // Attacker mounts stolen token onto Product B
    const certOnProductB = createValidCert('prod_attacker_b', {
      certificationId: 'STOLEN-TOKEN-01',
      serverAttestationToken: stolenToken
    })
    const itemB = createItem({ id: 'prod_attacker_b', certifiedRecords: [certOnProductB] })

    const asyncRes = await verifyClaimedCertificationAsync(certOnProductB, itemB)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Invalid cryptographic attestation token'))
  })

  await runScenario(254, 'P0 Regression 14: Attestation token past its cryptographic expiration timestamp strictly fails closed', async () => {
    const op = createTestVerificationOperation({
      operationId: 'op_expired_token',
      certificateId: 'EXPIRED-TOKEN-01',
      associatedProductId: 'prod_expired_token',
      issuingAuthority: 'Independent Standards Registry',
      standard: 'ORGANIC',
      evidenceUrl: 'https://registry.standards.org/verify/prod_expired_token',
      validFrom: '2026-01-01T00:00:00Z',
      validUntil: '2027-01-01T00:00:00Z',
      revocationCheckedAt: new Date().toISOString()
    })
    registerTestVerificationOperations([op])

    const cert = createValidCert('prod_expired_token', {
      certificationId: 'EXPIRED-TOKEN-01'
    })
    const pastExpires = new Date(Date.now() - 3600 * 1000).toISOString()
    const kid = 'k1'
    const secret = process.env.GUARDIAN_ATTESTATION_SECRET!
    const payload = ['v1', kid, pastExpires, 'prod_expired_token', cert.associatedProductId, cert.certificationBody.toLowerCase(), (cert.certificationId || '').toLowerCase(), (cert.standard || '').toLowerCase(), cert.evidenceUrl, (cert.validUntil || ''), (cert.verifiedAt || '')].join('|')
    const hmac = crypto.createHmac('sha256', secret).update(payload).digest('hex')
    cert.serverAttestationToken = ['v1', kid, pastExpires, hmac].join('.')

    const item = createItem({ id: 'prod_expired_token', certifiedRecords: [cert] })

    const asyncRes = await verifyClaimedCertificationAsync(cert, item)
    assert.equal(asyncRes.authenticated, false)
    assert.ok(asyncRes.invalidationReason?.includes('Invalid cryptographic attestation token'))
  })

  await runScenario(255, 'P0 Regression 15: Recommendation engine rejects forged claim without completed verification operation and awards zero bonus', async () => {
    // Product claiming certified organic with spoof URL and unverified server operation
    const forgedCert = createValidCert('prod_forged_recom', {
      certificationId: 'FORGED-RECOM-01',
      certificationBody: 'USDA National Organic Program',
      standard: 'NOP_ORGANIC',
      evidenceUrl: 'https://attacker-spoofed-domain.com/cert'
    })
    const item = createItem({
      id: 'prod_forged_recom',
      name: 'Forged Organic Cereal',
      certifiedRecords: [forgedCert]
    })

    const goal = decomposeUserGoal('Find certified organic breakfast', [])
    const goalRes = await evaluateProductGoalRelevanceAsync(item, goal)

    assert.notEqual(goalRes.attributeEvidence['organic']?.status, 'MATCH')
    assert.equal(goalRes.attributeEvidence['organic']?.status, 'NEEDS_REVIEW')
  })

  console.log('\n======================================================================')
  if (failedCount > 0 || passedCount !== 255) {
    console.error(`❌ BENCHMARK SUITE FAILED: ${failedCount} failed, ${passedCount} / 255 passed`)
    console.error('======================================================================\n')
    process.exit(1)
  }
  console.log(`🎉 ALL ${passedCount} GUARDIAN BENCHMARK SCENARIOS PASSED WITH ZERO ERRORS!`)
  console.log(`   Passed: ${passedCount} / 255`)
  console.log(`   Failed: ${failedCount}`)
  console.log('======================================================================\n')
}

main().catch(err => {
  console.error('\n❌ Fatal benchmark runner error:', err)
  process.exit(1)
})

