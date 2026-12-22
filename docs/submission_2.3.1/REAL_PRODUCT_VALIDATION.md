# Real Product Validation — ScanSafe Guardian AI 2.3.1

## Honest Status
- **Real-world ground-truth packaging photo study (target: 50 products / 20 authorized photos)**: `PENDING / TEMPLATES READY` in [`docs/validation_2.3.0/`](../validation_2.3.0/). Zero synthetic records are ever counted as real-world validation accuracy.
- **Verified Live Provider Retrievals Tested**:
  - **Open Food Facts** (`world.openfoodfacts.org`): live HTTP `200`, returned real packaged foods with ingredients, allergen tags, barcodes, images, and net weights.
  - **Open Prices** (`prices.openfoodfacts.org`): live HTTP `200`, returned real UAE **AED** observations (e.g., Carrefour Express `Cooking Cream` `AED 16.29` dated `2025-02-01`; Barakat `Chocolate crêpes` `AED 11.99` dated `2025-03-19`). Always tagged `HISTORICAL_PRICE`, never presented as live checkout price.
- **Real Live Bug Found & Fixed in 2.3.1**:
  - On Open Food Facts item `off_3229820100234` (`Bjorg Fourrés Chocolat Noir`), English allergen tags omitted `eggs` while French ingredient text read `Peut contenir du soja, des œufs`. Upgrading `verifier.ts` with French/Arabic Unicode-aware aliases and precautionary-segment separation now accurately classifies it as **`EXCLUDED` (`MAY_CONTAIN`)**.
- **Arabic Unit Parsing Bug Found & Fixed in 2.3.1**:
  - JS regex `\b` failed on non-ASCII Arabic units (`٢٠٠ غ`). Fixed with Unicode-safe trailing boundary `(?=$|[\s,.;)×/])`.
