import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { evaluateInvoiceGuardrails } from "../src/lib/guardrails";
import type { ExtractedInvoice, LedgerEntry } from "../src/lib/types";

const ledgerPath = path.join(process.cwd(), "data", "ledger.json");
const seededLedger = JSON.parse(
  fs.readFileSync(ledgerPath, "utf-8")
) as LedgerEntry[];

const refDate = new Date("2026-12-15T12:00:00Z");

const baseConfidence = {
  vendor_name: "high" as const,
  invoice_number: "high" as const,
  invoice_date: "high" as const,
  line_items: "high" as const,
  grand_total: "high" as const,
};

// 1. Clean digital invoice -> SAFE_TO_APPROVE
const cleanInvoice: ExtractedInvoice = {
  vendor_name: "Metro Civic Stationery & IT Co.",
  vendor_tax_id: "US-54-2091843",
  vendor_bank_last4: "7712",
  invoice_number: "INV-2026-9910",
  po_number: "PO-2026-514",
  invoice_date: "2026-12-10",
  due_date: "2027-01-09",
  date_format_ambiguous: false,
  raw_invoice_date_text: "December 10, 2026",
  currency: "USD",
  line_items: [
    { description: "Archival A4 Laser Paper", quantity: 12, unit_price: 42.5, line_total: 510 },
    { description: "Ergonomic Dual Monitor Desk Arms", quantity: 6, unit_price: 115, line_total: 690 },
    { description: "Encrypted USB-C Backup Drives", quantity: 4, unit_price: 85, line_total: 340 },
  ],
  subtotal: 1540.0,
  tax_amount: 123.2,
  grand_total: 1663.2,
  field_confidence: baseConfidence,
  ai_notes: [],
};
const eval1 = evaluateInvoiceGuardrails(cleanInvoice, seededLedger, refDate);
assert.equal(eval1.decision, "SAFE_TO_APPROVE");
assert.equal(eval1.triggered_codes.length, 0);

// 2. Duplicate Apex Roadworks INV-2026-089 -> HIGH_RISK_HOLD (CRITICAL_DUPLICATE)
const dupInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "APEX ROADWORKS LTD.",
  invoice_number: "inv 2026 089",
  po_number: "PO-2026-412",
  invoice_date: "2026-11-18",
  line_items: [
    { description: "Asphalt", quantity: 24, unit_price: 110, line_total: 2640 },
    { description: "Crew", quantity: 1, unit_price: 469.09, line_total: 469.09 },
  ],
  subtotal: 3109.09,
  tax_amount: 310.91,
  grand_total: 3420.0,
};
const eval2 = evaluateInvoiceGuardrails(dupInvoice, seededLedger, refDate);
assert.equal(eval2.decision, "HIGH_RISK_HOLD");
assert.ok(eval2.triggered_codes.includes("CRITICAL_DUPLICATE"));
assert.equal(eval2.potential_savings_blocked, 3420.0);

// 3. Math error ($450 vs $495) -> HIGH_RISK_HOLD (MATH_MISMATCH)
const mathInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "Harbor Fleet Maintenance LLC",
  invoice_number: "HFM-2026-318",
  po_number: "PO-2026-508",
  invoice_date: "2026-12-08",
  line_items: [
    { description: "Brake Service", quantity: 2, unit_price: 175, line_total: 350 },
    { description: "Oil Replacement", quantity: 2, unit_price: 50, line_total: 100 },
  ],
  subtotal: 450.0,
  tax_amount: 0.0,
  grand_total: 495.0,
};
const eval3 = evaluateInvoiceGuardrails(mathInvoice, seededLedger, refDate);
assert.equal(eval3.decision, "HIGH_RISK_HOLD");
assert.ok(eval3.triggered_codes.includes("MATH_MISMATCH"));
assert.equal(eval3.max_math_diff, 45.0);

// 4. Skewed blurry scan (low confidence) -> NEEDS_HUMAN_REVIEW (LOW_CONFIDENCE)
const blurryInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "Northside Electrical Contractors",
  invoice_number: "NEC-2026-714",
  po_number: "PO-2026-522",
  invoice_date: "2026-12-06",
  line_items: [
    { description: "Streetlight Relay Box", quantity: 4, unit_price: 180, line_total: 720 },
    { description: "After-Hours Callout", quantity: 1, unit_price: 200, line_total: 200 },
  ],
  subtotal: 920.0,
  tax_amount: 73.6,
  grand_total: 993.6,
  field_confidence: {
    ...baseConfidence,
    invoice_number: "low",
    grand_total: "medium",
  },
};
const eval4 = evaluateInvoiceGuardrails(blurryInvoice, seededLedger, refDate);
assert.equal(eval4.decision, "NEEDS_HUMAN_REVIEW");
assert.ok(eval4.triggered_codes.includes("LOW_CONFIDENCE"));

// 5. High-value missing PO ($8,400) -> NEEDS_HUMAN_REVIEW (MISSING_PO)
const missingPoInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "Summit Structural Engineering Group",
  invoice_number: "SSE-2026-402",
  po_number: "",
  invoice_date: "2026-12-09",
  line_items: [
    { description: "Bridge Inspection", quantity: 1, unit_price: 5600, line_total: 5600 },
    { description: "Engineering Report", quantity: 1, unit_price: 2800, line_total: 2800 },
  ],
  subtotal: 8400.0,
  tax_amount: 0.0,
  grand_total: 8400.0,
};
const eval5 = evaluateInvoiceGuardrails(missingPoInvoice, seededLedger, refDate);
assert.equal(eval5.decision, "NEEDS_HUMAN_REVIEW");
assert.ok(eval5.triggered_codes.includes("MISSING_PO"));

// 6. Ambiguous date (12/09/26) -> NEEDS_HUMAN_REVIEW (AMBIGUOUS_DATE)
const ambiguousDateInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "Oakridge Plumbing & Drain",
  invoice_number: "OP-119",
  po_number: "PO-2026-530",
  invoice_date: "2026-09-12",
  date_format_ambiguous: true,
  raw_invoice_date_text: "12/09/26",
  line_items: [
    { description: "Emergency Valve Repair", quantity: 1, unit_price: 185, line_total: 185 },
  ],
  subtotal: 185.0,
  tax_amount: 0.0,
  grand_total: 185.0,
};
const eval6 = evaluateInvoiceGuardrails(ambiguousDateInvoice, seededLedger, refDate);
assert.equal(eval6.decision, "NEEDS_HUMAN_REVIEW");
assert.ok(eval6.triggered_codes.includes("AMBIGUOUS_DATE"));

// 7. Minor rounding variance ($0.05) -> NEEDS_HUMAN_REVIEW (not HIGH_RISK_HOLD)
const minorRoundingInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  invoice_number: "INV-2026-ROUND",
  grand_total: 1663.25,
};
const eval7 = evaluateInvoiceGuardrails(minorRoundingInvoice, seededLedger, refDate);
assert.equal(eval7.decision, "NEEDS_HUMAN_REVIEW");
assert.ok(eval7.triggered_codes.includes("MATH_MISMATCH"));

// 8. Near-duplicate split billing within +/-14 days -> NEEDS_HUMAN_REVIEW
const nearDupInvoice: ExtractedInvoice = {
  ...cleanInvoice,
  vendor_name: "GreenScape Parks Maintenance",
  invoice_number: "GS-2026-105-SPLIT",
  invoice_date: "2026-12-08",
  line_items: [
    { description: "Tree clearance split bill", quantity: 1, unit_price: 2000, line_total: 2000 },
  ],
  subtotal: 2000.0,
  tax_amount: 150.0,
  grand_total: 2150.0,
};
const eval8 = evaluateInvoiceGuardrails(nearDupInvoice, seededLedger, refDate);
assert.equal(eval8.decision, "NEEDS_HUMAN_REVIEW");
assert.ok(eval8.triggered_codes.includes("WARNING_NEAR_DUPLICATE"));

console.log("All 8 deterministic guardrail verification assertions passed!");
