'use client'

import React from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, Cpu, Eye, ShieldCheck, Layers, Sparkles } from 'lucide-react'
import { getIndiaPlansByCycle, SCAN_PACKS } from '@/lib/plans'
import { ScanSafeShieldMark } from '@/components/ScanSafeWordmark'

export default function PitchDeckPage() {
  const monthlyPlans = getIndiaPlansByCycle('monthly')
  const yearlyPlans = getIndiaPlansByCycle('yearly')

  return (
    <div className="min-h-screen bg-[#040B08] text-white selection:bg-[#059669] selection:text-white">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#D1FAE5]/12 bg-[#040B08]/90 backdrop-blur-xl px-4 sm:px-8 py-3.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2.5 text-sm font-bold text-[#D1FAE5] hover:text-white">
            <ArrowLeft className="w-4 h-4 text-[#10B981]" />
            <ScanSafeShieldMark className="w-8 h-8" />
            <span className="font-black tracking-tight">SCAN<span className="text-[#10B981]">SAFE</span> 2.0</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-semibold text-[#9BB8AA]">
            <span>https://scansafe.co.in</span>
            <Link
              href="/scan"
              className="rounded-xl bg-[#059669] hover:bg-[#10B981] px-3.5 py-1.5 font-bold text-white transition"
            >
              Launch Web App
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-8 py-12 space-y-16">
        {/* 1. COVER */}
        <section className="rounded-[32px] border border-[#10B981]/30 bg-gradient-to-br from-[#071710] via-[#05130D] to-[#040B08] p-8 sm:p-12 space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#10B981]/35 bg-[#059669]/15 px-3 py-1 text-xs font-bold text-[#D1FAE5]">
            <Sparkles className="w-3.5 h-3.5 text-[#10B981]" /> ScanSafe 2.0 — Guardian Intelligence · Investor Overview
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.08] max-w-4xl">
            Evidence-First Food Label Intelligence &amp; Deterministic Dietary Safety
          </h1>

          <p className="text-base sm:text-lg text-[#9BB8AA] max-w-3xl leading-relaxed">
            Built for Indian and global families navigating food allergies, cultural &amp; religious dietary laws, ultra-processed formulations, and incomplete labels — combining optical vision extraction with fail-closed deterministic safety rules.
          </p>

          <div className="grid sm:grid-cols-4 gap-3 pt-2">
            {[
              { k: 'Product Domain', v: 'https://scansafe.co.in' },
              { k: 'Founder', v: 'Kirtan Patel (Anand, Gujarat)' },
              { k: 'Platforms', v: 'Web (Next.js) + Expo Mobile' },
              { k: 'Verified Benchmarks', v: '255 Guardian Scenarios' },
            ].map((item) => (
              <div key={item.k} className="rounded-2xl border border-[#D1FAE5]/12 bg-[#040B08]/70 p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#10B981]">{item.k}</div>
                <div className="text-sm font-black text-white mt-1 break-words">{item.v}</div>
              </div>
            ))}
          </div>
        </section>

        {/* 2. THREE PRODUCT PILLARS */}
        <section className="space-y-6">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#10B981]">Architecture Pillars</div>
            <h2 className="text-2xl sm:text-3xl font-black mt-1">Three Core Intelligence Systems</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {[
              {
                icon: Eye,
                title: '1. ScanSafe Vision',
                points: [
                  'Client pre-flight blur, glare, low-light, and resolution quality checks.',
                  'Front & back label capture supporting English, Hindi, and Gujarati packages.',
                  'Strict dimension-aware nutrient normalization (100g vs 100ml vs per serving).',
                  'Preserves null scores & Unavailable nutrients when packaging text is unreadable.',
                ],
              },
              {
                icon: ShieldCheck,
                title: '2. Guardian AI',
                points: [
                  'Conversational natural-language research with structured constraint extraction.',
                  'Fail-closed deterministic verifier (15+ allergen classes, Halal, Jain, Swaminarayan).',
                  'Zero fabrication: never delegates allergen safety decisions to LLM guesswork.',
                  'Cryptographic HMAC verification tokens & Open Food Facts cross-referencing.',
                ],
              },
              {
                icon: Layers,
                title: '3. Personalized Food Intelligence',
                points: [
                  'Multi-restriction Family Shield evaluating every member independently.',
                  'Chemical synergy alerts, deceptive claim checks, and Smart Swaps filtering.',
                  'Separate nutrition consumption tracking vs scanned product reference history.',
                  'Versioned product reformulation change detection & multilingual audio (Aoede).',
                ],
              },
            ].map((pillar) => {
              const Icon = pillar.icon
              return (
                <div key={pillar.title} className="rounded-[24px] border border-[#D1FAE5]/14 bg-[#071710]/85 p-6 space-y-4">
                  <div className="w-10 h-10 rounded-xl bg-[#059669]/20 border border-[#10B981]/35 flex items-center justify-center text-[#10B981]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-black">{pillar.title}</h3>
                  <ul className="space-y-2 text-xs text-[#9BB8AA] leading-relaxed">
                    {pillar.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        </section>

        {/* 3. EXISTING vs TESTED vs PLANNED + VERIFIED BENCHMARKS */}
        <section className="space-y-6">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#10B981]">Engineering Maturity &amp; Transparency</div>
            <h2 className="text-2xl sm:text-3xl font-black mt-1">Implemented, Tested &amp; Planned Status</h2>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            <div className="rounded-[24px] border border-[#D1FAE5]/14 bg-[#071710]/85 p-6 space-y-3">
              <h3 className="text-base font-black text-white">Verified Automated Test Suites</h3>
              <ul className="space-y-2 text-xs text-[#D1FAE5]">
                <li>• <strong>255 / 255</strong> Guardian deterministic safety &amp; certification scenarios (<code className="text-[#10B981]">npm run test:guardian:benchmarks</code>)</li>
                <li>• <strong>26 / 26</strong> Resilience, rate-limit, abort lifecycle &amp; API integration checks (<code className="text-[#10B981]">npm run test:guardian:integration</code>)</li>
                <li>• <strong>13 / 13</strong> Row-level security &amp; persistence boundary checks (<code className="text-[#10B981]">npm run test:guardian:rls</code>)</li>
                <li>• <strong>30 / 30</strong> Synergy, greenwashing, smart swap &amp; clinical profile checks (<code className="text-[#10B981]">npm run test:unbeatable</code>)</li>
                <li>• <strong>9 / 9</strong> Phase 1 safety precedence, null score, unit normalization &amp; Family Shield tests (<code className="text-[#10B981]">npm run test:phase1</code>)</li>
              </ul>
              <p className="text-[11px] text-[#9BB8AA] pt-2 border-t border-white/10">
                Note: Live disposable database tests (`test:postgres`) and store-signed mobile builds require external test database and platform signing credentials. ScanSafe provides educational food-label assistance only — never 100% medical, nutritional, or AI accuracy.
              </p>
            </div>

            <div className="rounded-[24px] border border-[#D1FAE5]/14 bg-[#071710]/85 p-6 space-y-3">
              <h3 className="text-base font-black text-white">Traction &amp; Roadmap Boundaries</h3>
              <ul className="space-y-2.5 text-xs text-[#9BB8AA]">
                <li>
                  <strong className="text-white">Existing &amp; Deployed Foundation:</strong> Next.js 16 web application at <span className="text-[#10B981]">https://scansafe.co.in</span>, Supabase RLS database schemas, Vision OCR (`/api/analyze`), Barcode Catalog, Guardian AI, Compare, Saved Vault, and PDF exports.
                </li>
                <li>
                  <strong className="text-white">ScanSafe 2.0 Upgrades Implemented:</strong> Multi-restriction Family Shield, Emerald Green mobile web &amp; Expo React Native native mobile project, Vision 2.0 quality checks, Tap-to-Explain Ingredients, Consumed Intake Dashboard, Shopping Assistant, and Data Export/Deletion.
                </li>
                <li>
                  <strong className="text-white">Verified Commercial Traction:</strong> Early pre-seed / founder-built prototype stage. Live payment checkout remains gated (`LIVE_PAYMENTS_ENABLED=false`) pending merchant gateway &amp; production verification; zero fabricated customer or MRR metrics are reported.
                </li>
                <li>
                  <strong className="text-white">Planned Milestones (2026–2027):</strong> Controlled beta user cohort testing, Play Store &amp; App Store binary release once signing keys are provisioned, expanded verified Indian brand catalog, and automated manufacturer formulation feeds.
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* 4. SERVER-OWNED PRICING & FINANCIAL ASSUMPTIONS */}
        <section className="space-y-6">
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-[#10B981]">Monetization Catalog (Source: lib/plans.ts)</div>
            <h2 className="text-2xl sm:text-3xl font-black mt-1">Subscription Plans &amp; Scan Packs</h2>
            <p className="text-xs text-[#9BB8AA] mt-1">
              Pricing values below are read directly from the server-owned plan catalog (<code className="text-[#10B981]">lib/plans.ts</code>). Future revenue volumes represent modeling assumptions, not guaranteed traction.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-4">
            {monthlyPlans.map((plan, idx) => {
              const annual = yearlyPlans[idx]
              return (
                <div key={plan.id} className="rounded-[24px] border border-[#D1FAE5]/14 bg-[#071710]/85 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-lg font-black">{plan.name}</span>
                    <span className="rounded-full bg-[#059669]/20 border border-[#10B981]/35 px-2.5 py-0.5 text-[10px] font-bold text-[#10B981]">
                      {plan.isUnlimited ? 'Unlimited Scans' : `${plan.scans} Scans / mo`}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-black tabular-nums">₹{plan.priceInr}</span>
                    <span className="text-xs text-[#9BB8AA]">/month</span>
                    {annual && <span className="text-xs text-[#10B981] ml-auto font-bold">₹{annual.priceInr}/yr</span>}
                  </div>
                  <p className="text-xs text-[#9BB8AA]">{plan.description}</p>
                </div>
              )
            })}
          </div>

          <div className="rounded-2xl border border-[#D1FAE5]/12 bg-[#071710]/60 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#9BB8AA]">
            <span>
              <strong className="text-white">Zero-Expiry Scan Packs (INR):</strong>{' '}
              {Object.values(SCAN_PACKS)
                .map((p) => `${p.name} (₹${p.priceInr})`)
                .join(' · ')}
            </span>
            <Link href="/pricing" className="text-[#10B981] font-bold hover:underline">
              View Live Pricing Page →
            </Link>
          </div>
        </section>
      </main>
    </div>
  )
}
