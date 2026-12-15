export interface SampleInvoiceOption {
  id: string;
  label: string;
  filename: string;
  url: string;
  mimeType: string;
  expectedOutcome: "SAFE_TO_APPROVE" | "NEEDS_HUMAN_REVIEW" | "HIGH_RISK_HOLD";
  summary: string;
}

export const SAMPLE_INVOICES: SampleInvoiceOption[] = [
  {
    id: "01-clean",
    label: "01 — Clean Digital Invoice (Safe)",
    filename: "01-clean-digital-invoice.pdf",
    url: "/sample-invoices/01-clean-digital-invoice.pdf",
    mimeType: "application/pdf",
    expectedOutcome: "SAFE_TO_APPROVE",
    summary: "Multi-line office & IT supplies invoice with valid PO & exact math.",
  },
  {
    id: "02-duplicate",
    label: "02 — Disguised Duplicate: Apex Roadworks (Hold)",
    filename: "02-duplicate-apex-roadworks.pdf",
    url: "/sample-invoices/02-duplicate-apex-roadworks.pdf",
    mimeType: "application/pdf",
    expectedOutcome: "HIGH_RISK_HOLD",
    summary:
      "Exact duplicate of seeded Apex Roadworks INV-2026-089 under a different filename.",
  },
  {
    id: "03-math-error",
    label: "03 — Hidden $45 Surcharge Math Error (Hold)",
    filename: "03-math-error-surcharge.pdf",
    url: "/sample-invoices/03-math-error-surcharge.pdf",
    mimeType: "application/pdf",
    expectedOutcome: "HIGH_RISK_HOLD",
    summary: "Line items total $450.00 but stated Grand Total is $495.00.",
  },
  {
    id: "04-blurry-scan",
    label: "04 — Skewed & Blurry Scan (Review)",
    filename: "04-skewed-blurry-scan.png",
    url: "/sample-invoices/04-skewed-blurry-scan.png",
    mimeType: "image/png",
    expectedOutcome: "NEEDS_HUMAN_REVIEW",
    summary: "Tilted, low-contrast, noisy scan triggering low OCR confidence.",
  },
  {
    id: "05-missing-po",
    label: "05 — $8,400 Invoice Missing PO (Review)",
    filename: "05-high-value-missing-po.pdf",
    url: "/sample-invoices/05-high-value-missing-po.pdf",
    mimeType: "application/pdf",
    expectedOutcome: "NEEDS_HUMAN_REVIEW",
    summary: "Exceeds $5,000 council PO threshold with no Purchase Order number.",
  },
  {
    id: "06-ambiguous-date",
    label: "06 — Ambiguous Date 12/09/26 Receipt (Review)",
    filename: "06-ambiguous-date-contractor.png",
    url: "/sample-invoices/06-ambiguous-date-contractor.png",
    mimeType: "image/png",
    expectedOutcome: "NEEDS_HUMAN_REVIEW",
    summary: "Sole-trader receipt with ambiguous DD/MM vs MM/DD date (12/09/26).",
  },
];
