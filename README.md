# The Invoice That Almost Got Paid: Syed Junaid Hussain

## The problem, in my words

City council accounts payable (AP) teams process hundreds of supplier invoices every week across public works, parks maintenance, IT, and local sole-trader contractors. Those documents arrive in inconsistent formats—clean digital PDFs, crooked phone photos, faded photocopies, and informal receipts—and clerks often review them under time pressure.

The highest-cost failure mode is paying the same invoice twice (e.g., when a vendor re-sends a statement under a different filename like `copy-final.pdf` or formats `INV-2026-089` as `INV 2026 089`), followed closely by silent arithmetic mismatches, unapproved high-value invoices missing a Purchase Order, or misread ambiguous dates (`12/09/26` meaning September 12 vs. December 9).

**CouncilGuard AI** gives accounts clerks an interactive triage workbench that pairs **Gemini 2.5 Flash native multimodal structured extraction** with a **strictly deterministic TypeScript verification engine**—so AI handles messy visual reading, while deterministic code owns every cent of arithmetic, every duplicate check, and every municipal policy threshold.

---

## Questions I asked (and the answers), and questions I'd still ask

See [`QUESTIONS_AND_ASSUMPTIONS.md`](./QUESTIONS_AND_ASSUMPTIONS.md) for the complete 6-question matrix. In summary:

1. **Duplicate Uniqueness Key:** Should duplicates match strictly on exact strings or normalized vendor + invoice IDs, and what about identical-amount split bills? *Implemented:* Normalized `(vendor_name + invoice_number)` exact duplicate holds + ±14-day identical-amount split-billing warnings.
2. **3-Way PO Matching Threshold:** At what dollar threshold does the council require a Purchase Order? *Implemented:* Invoices `> $5,000` without a PO trigger `MISSING_PO` human review.
3. **ERP Export Schema:** Which downstream ledger schema does the finance system expect? *Implemented:* Normalized flat ERP CSV (line-item granularity) + full JSON audit export.
4. **VAT / Tax Penny-Rounding Tolerance:** How much rounding variance is normal vs. suspicious? *Implemented:* `<= $0.02` passes, `$0.03–$1.00` triggers Amber review, `> $1.00` triggers Red High-Risk Hold.
5. **PII & Bank Account Handling:** How should supplier tax IDs and bank digits be minimized and displayed? *Implemented:* Only `vendor_bank_last4` is extracted (never full IBAN/account numbers), and the UI defaults to **PII Masked** mode.
6. **Multi-Currency & Date Conventions:** Which currencies are supported, and how are numeric dates handled? *Implemented:* Supports `USD`, `GBP`, `EUR`, `INR` and flags any ambiguous `XX/YY/ZZ` date (`<= 12` in both positions) via `date_format_ambiguous`.

**Questions I'd still ask the Council Finance Controller before production rollout:**
- Which exact ERP vendor API (e.g., Unit4, SAP, Oracle, TechnologyOne) should replace `data/ledger.json` for live 3-way PO and goods-receipt matching?
- Does the council require dual-clerk sign-off (maker-checker) when overriding a `HIGH_RISK_HOLD`?
- What is the council's data retention period and DPA requirement for storing original invoice PDFs/scans in object storage?

---

## Assumptions I made

- **Separation of AI Extraction vs. Deterministic Guardrails:** LLMs are probabilistic and can silently "fix" bad math or hallucinate ledger history. Gemini 2.5 Flash is instructed *never* to alter printed numbers and *only* to extract structured JSON with confidence scores (`high` / `medium` / `low`), while `src/lib/guardrails.ts` executes all math, duplicate, date-window, and threshold rules deterministically in TypeScript (both server-side and live in-browser as clerks edit fields).
- **Serverless-Safe Demo Persistence:** `data/ledger.json` comes pre-seeded with 4 historical paid council invoices (*Apex Roadworks Ltd — INV-2026-089*, *Midlands Office Supplies — INV-4412*, *GreenScape Parks Maintenance — GS-2026-104*, *CivicIT Cloud Services — INV-8891*). On read-only serverless filesystems (e.g., Vercel), writes transparently fall back to `/tmp/councilguard-ledger.json` paired with browser `localStorage` synchronization so newly approved invoices still trigger duplicate holds across requests.
- **No Unattended Auto-Payment:** Even when an invoice receives `SAFE_TO_APPROVE` (Green), a human clerk still clicks **"Approve & Record to Payment Ledger"** or exports the ERP CSV—preserving human-in-the-loop accountability.

---

## What I built and how to run it

### Architecture & Key Files
- **Frontend Workbench (`src/app/page.tsx`, `src/components/*`):**
  - `CommandBar.tsx`: Live telemetry counters (**Processed**, **Duplicates Blocked / $ Saved**), **PII Masking Toggle**, **Load Sample Test Invoice** 6-fixture picker, and **Reset Demo Ledger** button.
  - `DocumentViewer.tsx`: Drag-and-drop PDF/PNG/JPG/WebP inspector with embedded PDF viewer and zoomable (`50%–260%`) / rotatable image controls for inspecting tilted or blurry scans.
  - `TriagePanel.tsx`: Color-coded triage banner (`SAFE_TO_APPROVE`, `NEEDS_HUMAN_REVIEW`, `HIGH_RISK_HOLD`), rule-by-rule audit checklist, AI visual notes, inline-editable fields with confidence pills, interactive line-item editor with real-time math recalculation, mandatory **Clerk Override Note** for flagged invoices, and **Export ERP CSV / JSON** buttons.
  - `LedgerView.tsx`: Searchable **Council Paid Ledger & Audit Log** showing seeded history, newly approved invoices, and clerk override reasons.
- **Backend APIs (`src/app/api/*`):**
  - `POST /api/analyze-invoice`: Accepts `multipart/form-data`, calls `@google/genai` (`gemini-2.5-flash` with strict `responseSchema`), merges ledger state, and evaluates deterministic guardrails.
  - `GET /api/ledger` & `POST /api/ledger`: Reads and records verified invoices (enforcing server-side override note validation when warnings exist).
  - `POST /api/ledger/reset`: Resets the ledger back to the 4 seeded historical records.
- **Deterministic Engine & Sample Generator:**
  - `src/lib/guardrails.ts`: Core deterministic rule engine.
  - `scripts/generate-test-invoices.mjs`: Generates the 6 realistic PDF/PNG test fixtures in `public/sample-invoices/`.

### Local Setup & Running

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   ```bash
   cp .env.example .env.local
   # Edit .env.local and set GEMINI_API_KEY=your_actual_gemini_api_key
   ```
3. **Generate the 6 sample test invoices (already included in `public/sample-invoices/`):**
   ```bash
   npm run generate-samples
   ```
4. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## How I checked it works

1. **Sample Fixture Generation (`npm run generate-samples`):** Generated all 6 PDF and degraded PNG fixtures under `public/sample-invoices/` and visually inspected the generated PNG scans (`04-skewed-blurry-scan.png` and `06-ambiguous-date-contractor.png`) to confirm skew, smudge, contrast degradation, and ambiguous `12/09/26` date rendering.
2. **Deterministic Guardrail Verification (`npm run test:guardrails`):** Executed `scripts/verify-guardrails.ts` against `src/lib/guardrails.ts` and `data/ledger.json` covering all 6 sample scenarios plus penny-rounding tolerance and ±14-day split-billing checks (8/8 assertions passed).
3. **Live Production End-to-End Verification (`https://councilguard-ai.vercel.app`):** Ran live multipart `POST /api/analyze-invoice` requests against `gemini-2.5-flash` across all 6 sample fixtures, followed by approving Sample 01 (`POST /api/ledger` → `201`), re-uploading Sample 01 (`HIGH_RISK_HOLD` / `CRITICAL_DUPLICATE`), and resetting the ledger (`POST /api/ledger/reset` → 4 seeded entries).
4. **Typecheck, Lint & Production Build:** Verified `npm run typecheck`, `npm run lint`, and `npm run build` pass with zero errors.

### Verification Log (6 Sample Test Invoices)

| # | Sample Fixture | Expected Triage Outcome | Observed Live Result (`gemini-2.5-flash` + Guardrails) | What Gemini Got Right vs. Deterministic Guardrail Role |
|---|---|---|---|---|
| **1** | `01-clean-digital-invoice.pdf` | **Safe to Approve** (Green) | **PASSED (`SAFE_TO_APPROVE`, HTTP 200):** 0 triggered codes; `Metro Civic Stationery & IT Co.` / `INV-2026-9910` / `PO-2026-514` / `$1,663.20 == $1,663.20`. After approval, re-uploading triggered `HIGH_RISK_HOLD` (`CRITICAL_DUPLICATE`). | Gemini extracted all fields with `"high"` confidence; deterministic engine verified zero duplicates and exact arithmetic (`diff = $0.00`). |
| **2** | `02-duplicate-apex-roadworks.pdf` | **High-Risk Hold** (Red) | **PASSED (`HIGH_RISK_HOLD`, HTTP 200):** `CRITICAL_DUPLICATE` blocked `$3,420.00` against seeded `LED-2026-0001` (`Apex Roadworks Ltd / INV-2026-089`). | Gemini extracted vendor & invoice # despite disguised filename and "COPY / RESUBMITTED" watermark; deterministic normalizer caught the exact match against `data/ledger.json`. |
| **3** | `03-math-error-surcharge.pdf` | **High-Risk Hold** (Red) | **PASSED (`HIGH_RISK_HOLD`, HTTP 200):** `MATH_MISMATCH` detected `$45.00` discrepancy (`calculated_total = $450.00` vs. `grand_total = $495.00`). | Prompt forbade Gemini from silently fixing totals; deterministic TypeScript arithmetic flagged `max_math_diff = $45.00 > $1.00`. |
| **4** | `04-skewed-blurry-scan.png` | **Needs Human Review** (Amber) | **PASSED (`NEEDS_HUMAN_REVIEW`, HTTP 200):** `LOW_CONFIDENCE` triggered (`invoice_number: "medium"` on smudged/tilted `NEC-2026-714` scan). | Gemini read the blurred scan accurately while honestly downgrading `invoice_number` confidence to `"medium"`; deterministic engine routed to human review. |
| **5** | `05-high-value-missing-po.pdf` | **Needs Human Review** (Amber) | **PASSED (`NEEDS_HUMAN_REVIEW`, HTTP 200):** `MISSING_PO` flagged `$8,400.00 > $5,000` threshold (`po_number: ""`). | Gemini faithfully extracted empty `po_number: ""`; deterministic policy engine enforced the `$5,000` municipal PO threshold. |
| **6** | `06-ambiguous-date-contractor.png` | **Needs Human Review** (Amber) | **PASSED (`NEEDS_HUMAN_REVIEW`, HTTP 200):** `AMBIGUOUS_DATE` triggered (`raw_invoice_date_text: "12/09/26"`, `date_format_ambiguous: true`). | Gemini detected numeric date ambiguity (`12/09/26`) and flagged `date_format_ambiguous: true`; deterministic engine required clerk confirmation. |

---

## How I used AI tools

- **Runtime AI (`@google/genai` — `gemini-2.5-flash`):** Used strictly as a structured multimodal parser (`responseMimeType: "application/json"` + `responseSchema`) for native PDF and image understanding without fragile external OCR pipelines. All financial calculations, duplicate comparisons, and policy rules are intentionally implemented in deterministic TypeScript (`src/lib/guardrails.ts`).
- **Development Workflow:** Used AI coding assistance to scaffold the Next.js App Router API routes, TypeScript guardrail engine, Tailwind civic workbench UI, and the Node.js `pdfkit`/`sharp` sample-invoice generator, followed by automated assertion tests and production build verification.

---

## What I'd do next with more time

1. **Live 3-Way ERP Matching:** Connect to the council's procurement database to verify `po_number` exists, is still open, and has matching Goods Received Note (GRN) quantities before permitting approval.
2. **Perceptual Image Hashing & Vendor Bank-Change Alerts:** Add pHash/checksum deduplication for scanned images where the invoice number is completely illegible, plus an alert whenever a known supplier's `vendor_bank_last4` differs from their historical ledger record (BEC / invoice-redirect fraud prevention).
3. **Role-Based Auth & Dual-Control Maker-Checker:** Integrate municipal SSO (OIDC) so `HIGH_RISK_HOLD` overrides require a Finance Controller's secondary approval.
4. **Batch Queue Processing:** Allow clerks to drop a zip or folder of 50+ morning invoices into an asynchronous triage queue sorted by risk severity (`HIGH_RISK_HOLD` first).

---

## Demo: <link to a 3–5 minute video>
