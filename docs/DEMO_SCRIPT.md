# ScanSafe Guardian AI 2.2.1 — Two-Minute Demonstration Script

**Resolution target:** 1920×1080  
**Route:** `/championship` (Arabic RTL toggle available in top bar)  
**Data disclosure:** Explicitly labeled **synthetic demonstration fixtures** running through the live deterministic engine.

| Time | Action on Screen | Narration |
| :--- | :--- | :--- |
| **00:00–00:15** | Open `/championship` (`Scenario A — Dubai Chocolate Challenge`) | "Shopping in Dubai with food allergies and family rules is hard — and generic AI chatbots hallucinate ingredients and ignore budgets. This is ScanSafe Guardian 2.2.1, built with deterministic fail-closed verification." |
| **00:15–00:35** | Highlight active restrictions: `Avoid eggs`, `Avoid peanuts`, currency `AED` | "Here are six chocolates: A is AED 21 clean, B contains egg, C says 'may contain peanuts', D is AED 60, E has no price, and F is priced in INR — not AED." |
| **00:35–00:55** | Point to **Up to AED 50** results | "Watch the real engine run: Shortlist is **A only**. B, C, and D are **Excluded** for egg, peanut cross-contact, and over-budget. E and F go to **Needs Review** — ScanSafe never invents a price or silently turns INR into AED." |
| **00:55–01:15** | Click **Up to AED 65**, then **Up to AED 19** | "Raise the inclusive budget to up to AED 65 and D joins the shortlist (`A, D`). Drop it to up to AED 19 and the shortlist becomes **None** — active approval is immediately cleared and cannot be revived without clicking Approve again." |
| **01:15–01:35** | Switch to **Scenario B — Family Smart Basket** & toggle `No Palm Oil` / `AED 100` | "For a Dubai family of four with Halal, peanut, milk, and egg rules, our Smart Basket demo optimizes distinct synthetic snacks within the exact AED budget and recalculates live when constraints change." |
| **01:35–01:50** | Switch to **Scenario C — Missing Evidence** → click **Supply Complete Back Panel & Price** | "With a front-only photo, Guardian refuses to guess and flags `needs_review`. Once the back panel and AED price arrive, it re-verifies deterministically." |
| **01:50–02:00** | Toggle **العربية (RTL)** briefly, return to Scenario A, click **Approve & Stage Shortlist** | "Nothing is saved or purchased without affirmative user approval. English and Arabic RTL ready — zero hallucinations on hard safety or budget rules." |
