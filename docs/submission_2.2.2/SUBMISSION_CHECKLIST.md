# Dubai Championship Submission Checklist — ScanSafe Guardian AI 2.2.2

Official portal: https://www.dubaichamberdigital.com/en/create-ai-agents

## Code & Prototype
- [x] Canonical version `2.2.2` across root, lockfiles, mobile, Expo, Android (`versionCode: 222`), iOS (`buildNumber: "222"`), shared contract, and `/api/version`
- [x] Public `/championship` sandbox with 5 scenarios (A–E), no login required, `Start Demo`, `Reset Demo`, `Present`, Arabic RTL
- [x] Smart Basket `EXACT_BOUNDED_SEARCH` shared across `/championship`, `/guardian/agent`, and mobile `GuardianScreen`
- [x] Approval expiry, snapshot binding (`goal`, `operator`, `scope`, `quantities`, `totalMinor`), non-revival, empty-shortlist rejection
- [x] Automated test suites verified (see `TEST_REPORT_2.2.2.md`)
- [x] **Deploy `2.2.2` to `https://scansafe.co.in` and verify `https://scansafe.co.in/championship` returns HTTP 200** (VERIFIED LIVE — deployment `dpl_c3q8EuWgiREgbW3fkBzDgznMtdYx`, commit `6e2bb68519c37e61d4d88fe490ab14bd669ff59b`)

## Submission Deliverables (Owner Actions)
- [x] Written submission package (`CHAMPIONSHIP_GUIDE_2.2.2.md`, `JUDGE_QUICK_START.md`, `DEMO_SCRIPT_2_MINUTES.md`, `PITCH_SCRIPT_6_MINUTES.md`, `JUDGES_QA.md`, `AGENT_ARCHITECTURE.md`, `RESPONSIBLE_AI.md`, `UAE_MARKET_STRATEGY.md`, `BUSINESS_MODEL.md`)
- [x] Editable PPTX pitch deck (`ScanSafe_2.2.2_Dubai_Championship_Deck.pptx`) — verify visually in PowerPoint/Keynote before submitting
- [ ] Record 2-minute working product demo video (following `DEMO_SCRIPT_2_MINUTES.md`)
- [ ] Record founder intro/closing segments for 6-minute pitch (following `PITCH_SCRIPT_6_MINUTES.md`)
- [ ] Verify exact portal closing date/time and upload final entry manually at `dubaichamberdigital.com/en/create-ai-agents`
