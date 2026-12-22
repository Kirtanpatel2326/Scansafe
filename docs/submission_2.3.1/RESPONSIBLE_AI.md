# Responsible AI, Security & Privacy — ScanSafe Guardian AI 2.3.1

## Responsible AI Commitments
- **Fail-Closed Safety**: `CONTAINS`, specific `MAY_CONTAIN`, `OVER_BUDGET`, and `PRICE_INVALID` are deterministically `EXCLUDED`. Missing evidence, stale records (>180 days), ambiguous disclosures (`Spices & Condiments`, `E471`, `E631`), and negative marketing claims (`eggless`, `no added egg`, `egg-free`) are `NEEDS_REVIEW` — never silently approved.
- **Multilingual Safety**: English, French, and Arabic allergen aliases with Unicode-aware word boundaries (`\p{L}\p{N}`).
- **Separate Evidence Domains**: Nutritional quality scores, allergen declarations, dietary/religious observance claims, price provenance, and live store availability are never blended into a single misleading badge.
- **Transparent Limitations**: Zero claims of 100% accuracy, medical advice, allergy-free certification, or live retailer stock.

## Security & Privacy Safeguards
- Server-side authorization & Supabase RLS verified statically across all 10 tables and simulated (`13/13` passing).
- Public search proxy (`/api/guardian/public-search`) is read-only, rate-limited (`25 req`), and never accesses private user records.
- Cloud Vision OCR (`/api/analyze`) enforces auth, credit checks, and rate limits.
- Isolated guest session storage (`scansafe_shopping_session_v231`) never writes to Supabase without explicit authenticated consent.
- Idempotent basket mutations (`processedOpIds`) stop double-click duplicate writes.
- Secret scan clean (`0` committed `.env` files or API keys); `security-audit` shows `0 Critical / 5 Warnings`.
