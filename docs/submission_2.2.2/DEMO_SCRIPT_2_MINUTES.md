# Two-Minute Demonstration Script — ScanSafe Guardian AI 2.2.2

**Status:** Script ready (actual video recording requires founder screen-capture / voiceover).  
**Target route:** `/championship` (1920×1080, toggle `Present` mode).

| Time | On-Screen Action | Narration |
| :--- | :--- | :--- |
| **00:00–00:15** | Open `/championship`, click `Start Demo` | "Imagine shopping in Dubai with an egg and peanut allergy plus a strict AED budget. Generic AI chatbots hallucinate ingredients and ignore prices. This is ScanSafe Guardian 2.2.2 — a fail-closed personal AI shopping agent." |
| **00:15–00:35** | Show Scenario A (`A–F` chocolate bars, `Up to AED 50`) | "Here are six labeled synthetic products: A is AED 21 clean, B has egg, C says 'may contain peanuts', D is AED 60, E has no price, and F is priced in INR. Shortlist: **A only**. E and F stay in **Needs Review** — ScanSafe never invents prices or converts INR silently." |
| **00:35–00:55** | Click `Under AED 21` → `Up to AED 21` → `Up to AED 65` → `Up to AED 19` | "Every monetary check uses integer minor units: `Under AED 21` excludes AED 21; `Up to AED 21` includes it. At AED 65, D joins A. At AED 19, the shortlist is empty — zero false positives." |
| **00:55–01:15** | Switch to `D — Replanning`, click `Up to AED 80` | "When Pass 1 returns four products and only some qualify, Guardian replans to Pass 2 without relaxing restrictions. At AED 80, it cleanly separates **3 recommended** from **1 additional alternative** — never showing `4/3`." |
| **01:15–01:35** | Switch to `B — Smart Basket` (`AED 150` → `AED 60`) | "For a Dubai family of four with Halal, peanut, milk, and egg rules, our exact bounded optimizer picks 5 items for AED 108 under AED 150, and 3 distinct items for AED 56 under AED 60." |
| **01:35–01:50** | Switch to `C — Missing Evidence` → `Supply Complete Back Panel & Price` | "Front-only photo? Guardian fails closed and asks for the missing panel instead of guessing. Complete evidence triggers instant deterministic re-evaluation." |
| **01:50–02:00** | Toggle `العربية (RTL)`, return to Scenario A, click `Approve & Stage Shortlist` | "Arabic RTL ready, and nothing saves without snapshot-bound approval — changing inputs invalidates approval immediately. Always verify the physical pack." |
