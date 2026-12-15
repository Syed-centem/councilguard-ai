import type {
  AuditRuleResult,
  ExtractedInvoice,
  GuardrailEvaluation,
  LedgerEntry,
  RuleCode,
  TriageDecision,
} from "./types";

const PO_REQUIRED_THRESHOLD = 5000;
const ROUNDING_TOLERANCE = 0.02;
const CRITICAL_MATH_THRESHOLD = 1.0;
const NEAR_DUP_WINDOW_DAYS = 14;
const STALE_INVOICE_DAYS = 180;

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeVendorName(name: string): string {
  return (name || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[.,/#!$%^*;:{}=\-_`~()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeInvoiceNumber(invoiceNumber: string): string {
  return (invoiceNumber || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

function diffDays(dateA: string, dateB: string): number | null {
  if (!isValidIsoDate(dateA) || !isValidIsoDate(dateB)) return null;
  const a = new Date(`${dateA}T00:00:00Z`).getTime();
  const b = new Date(`${dateB}T00:00:00Z`).getTime();
  return Math.abs(Math.round((a - b) / (1000 * 60 * 60 * 24)));
}

export function formatMoney(amount: number, currency = "USD"): string {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: safeCurrency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${safeCurrency} ${(amount || 0).toFixed(2)}`;
  }
}

/**
 * Deterministic AP Guardrail & Triage Engine.
 * Never delegates math reconciliation, duplicate detection, or policy thresholds to the LLM.
 */
export function evaluateInvoiceGuardrails(
  invoice: ExtractedInvoice,
  ledger: LedgerEntry[],
  referenceDate: Date = new Date()
): GuardrailEvaluation {
  const triggered_codes: RuleCode[] = [];
  const checks: AuditRuleResult[] = [];

  const normVendor = normalizeVendorName(invoice.vendor_name);
  const normInvNum = normalizeInvoiceNumber(invoice.invoice_number);
  const currency = invoice.currency || "USD";

  // ── Rule 1: Exact Duplicate Check ─────────────────────────────────────────
  const duplicateMatch =
    normVendor && normInvNum
      ? ledger.find(
          (entry) =>
            normalizeVendorName(entry.vendor_name) === normVendor &&
            normalizeInvoiceNumber(entry.invoice_number) === normInvNum
        ) ?? null
      : null;

  if (duplicateMatch) {
    triggered_codes.push("CRITICAL_DUPLICATE");
    const priorDate = duplicateMatch.paid_at
      ? duplicateMatch.paid_at.slice(0, 10)
      : duplicateMatch.approved_at.slice(0, 10);
    checks.push({
      id: "rule-duplicate",
      code: "CRITICAL_DUPLICATE",
      label: "Exact Duplicate Invoice Check",
      status: "critical",
      message: `Duplicate blocked: ${duplicateMatch.vendor_name} #${duplicateMatch.invoice_number} was already recorded (${duplicateMatch.status}) on ${priorDate} for ${formatMoney(duplicateMatch.grand_total, duplicateMatch.currency)} (Ledger ID: ${duplicateMatch.id}).`,
      details: {
        ledger_id: duplicateMatch.id,
        prior_date: priorDate,
        prior_amount: duplicateMatch.grand_total,
      },
    });
  } else {
    checks.push({
      id: "rule-duplicate",
      code: "DUPLICATE_CLEAR",
      label: "Exact Duplicate Invoice Check",
      status: "pass",
      message: `No matching vendor + invoice number found across ${ledger.length} historical ledger entries.`,
    });
  }

  // ── Rule 2: Near-Duplicate / Split-Billing Check ──────────────────────────
  let nearDuplicateMatch: LedgerEntry | null = null;
  if (!duplicateMatch && normVendor && invoice.grand_total > 0) {
    nearDuplicateMatch =
      ledger.find((entry) => {
        if (normalizeVendorName(entry.vendor_name) !== normVendor) return false;
        if (normalizeInvoiceNumber(entry.invoice_number) === normInvNum) {
          return false;
        }
        const amountClose =
          Math.abs(entry.grand_total - invoice.grand_total) <= 0.01;
        if (!amountClose) return false;
        const entryDate = isValidIsoDate(entry.invoice_date)
          ? entry.invoice_date
          : entry.approved_at.slice(0, 10);
        const days = diffDays(invoice.invoice_date, entryDate);
        return days !== null && days <= NEAR_DUP_WINDOW_DAYS;
      }) ?? null;
  }

  if (nearDuplicateMatch) {
    triggered_codes.push("WARNING_NEAR_DUPLICATE");
    checks.push({
      id: "rule-near-duplicate",
      code: "WARNING_NEAR_DUPLICATE",
      label: "Near-Duplicate / Split-Billing Check",
      status: "warning",
      message: `Same vendor (${nearDuplicateMatch.vendor_name}) billed identical total (${formatMoney(nearDuplicateMatch.grand_total, nearDuplicateMatch.currency)}) on ${nearDuplicateMatch.invoice_date} under invoice #${nearDuplicateMatch.invoice_number} (within ±${NEAR_DUP_WINDOW_DAYS} days).`,
      details: {
        ledger_id: nearDuplicateMatch.id,
        prior_invoice_number: nearDuplicateMatch.invoice_number,
      },
    });
  } else {
    checks.push({
      id: "rule-near-duplicate",
      code: "NEAR_DUP_CLEAR",
      label: "Near-Duplicate / Split-Billing Check",
      status: "pass",
      message: `No identical-amount invoices from this vendor within ±${NEAR_DUP_WINDOW_DAYS} days.`,
    });
  }

  // ── Rule 3: Deterministic Math Reconciliation ─────────────────────────────
  const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
  const calculated_subtotal = round2(
    items.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unit_price) || 0),
      0
    )
  );
  const statedSubtotal = round2(Number(invoice.subtotal) || 0);
  const statedTax = round2(Number(invoice.tax_amount) || 0);
  const statedGrandTotal = round2(Number(invoice.grand_total) || 0);

  // If line items exist, verify line-level totals and subtotal; always verify subtotal + tax = grand_total
  const lineItemDiffs = items.map((item) =>
    round2(
      Math.abs(
        (Number(item.quantity) || 0) * (Number(item.unit_price) || 0) -
          (Number(item.line_total) || 0)
      )
    )
  );
  const maxLineItemDiff = lineItemDiffs.length > 0 ? Math.max(...lineItemDiffs) : 0;

  const subtotal_diff =
    items.length > 0 ? round2(Math.abs(calculated_subtotal - statedSubtotal)) : 0;
  const calculated_total = round2(
    (items.length > 0 ? calculated_subtotal : statedSubtotal) + statedTax
  );
  const statedMathTotal = round2(statedSubtotal + statedTax);
  const total_diff = round2(Math.abs(statedMathTotal - statedGrandTotal));
  const endToEndDiff =
    items.length > 0
      ? round2(Math.abs(calculated_subtotal + statedTax - statedGrandTotal))
      : total_diff;
  const max_math_diff = round2(
    Math.max(subtotal_diff, total_diff, endToEndDiff, maxLineItemDiff)
  );

  let criticalMath = false;
  if (max_math_diff > CRITICAL_MATH_THRESHOLD) {
    criticalMath = true;
    triggered_codes.push("MATH_MISMATCH");
    checks.push({
      id: "rule-math",
      code: "MATH_MISMATCH",
      label: "Line-Item & Tax Math Reconciliation",
      status: "critical",
      message: `Critical arithmetic discrepancy of ${formatMoney(max_math_diff, currency)}: expected total ${formatMoney(calculated_total, currency)} (subtotal ${formatMoney(items.length > 0 ? calculated_subtotal : statedSubtotal, currency)} + tax ${formatMoney(statedTax, currency)}), but document states ${formatMoney(statedGrandTotal, currency)}.`,
      details: {
        calculated_subtotal,
        stated_subtotal: statedSubtotal,
        calculated_total,
        stated_total: statedGrandTotal,
        max_math_diff,
      },
    });
  } else if (max_math_diff > ROUNDING_TOLERANCE) {
    triggered_codes.push("MATH_MISMATCH");
    checks.push({
      id: "rule-math",
      code: "MATH_MISMATCH",
      label: "Line-Item & Tax Math Reconciliation",
      status: "warning",
      message: `Minor rounding variance of ${formatMoney(max_math_diff, currency)} detected (expected ${formatMoney(calculated_total, currency)} vs. stated ${formatMoney(statedGrandTotal, currency)}). Review before posting.`,
      details: {
        calculated_subtotal,
        calculated_total,
        stated_total: statedGrandTotal,
        max_math_diff,
      },
    });
  } else {
    checks.push({
      id: "rule-math",
      code: "MATH_CLEAR",
      label: "Line-Item & Tax Math Reconciliation",
      status: "pass",
      message: `All ${items.length} line item(s), subtotal (${formatMoney(statedSubtotal, currency)}), and tax (${formatMoney(statedTax, currency)}) reconcile cleanly to ${formatMoney(statedGrandTotal, currency)}.`,
    });
  }

  // ── Rule 4a: Purchase Order Threshold Check ───────────────────────────────
  const hasPo = Boolean(invoice.po_number && invoice.po_number.trim().length > 0);
  if (statedGrandTotal > PO_REQUIRED_THRESHOLD && !hasPo) {
    triggered_codes.push("MISSING_PO");
    checks.push({
      id: "rule-po",
      code: "MISSING_PO",
      label: "Council PO Threshold Policy",
      status: "warning",
      message: `Invoice total (${formatMoney(statedGrandTotal, currency)}) exceeds the ${formatMoney(PO_REQUIRED_THRESHOLD, currency)} municipal threshold without a valid Purchase Order number.`,
      details: {
        threshold: PO_REQUIRED_THRESHOLD,
        grand_total: statedGrandTotal,
      },
    });
  } else {
    checks.push({
      id: "rule-po",
      code: "PO_CLEAR",
      label: "Council PO Threshold Policy",
      status: "pass",
      message: hasPo
        ? `Valid PO reference present (${invoice.po_number.trim()}).`
        : `Total (${formatMoney(statedGrandTotal, currency)}) is within the ${formatMoney(PO_REQUIRED_THRESHOLD, currency)} non-PO threshold.`,
    });
  }

  // ── Rule 4b: OCR / Extraction Confidence Check ────────────────────────────
  const conf = invoice.field_confidence;
  const criticalFields: Array<keyof typeof conf> = [
    "vendor_name",
    "invoice_number",
    "invoice_date",
    "line_items",
    "grand_total",
  ];
  const degradedFields = criticalFields.filter(
    (key) => conf?.[key] === "low" || conf?.[key] === "medium"
  );

  if (degradedFields.length > 0) {
    triggered_codes.push("LOW_CONFIDENCE");
    checks.push({
      id: "rule-confidence",
      code: "LOW_CONFIDENCE",
      label: "Document Scan & OCR Confidence",
      status: "warning",
      message: `Reduced extraction confidence on ${degradedFields.length} field(s): ${degradedFields
        .map((f) => `${f.replace("_", " ")} (${conf[f]})`)
        .join(", ")}. Verify against original document scan.`,
    });
  } else {
    checks.push({
      id: "rule-confidence",
      code: "CONFIDENCE_CLEAR",
      label: "Document Scan & OCR Confidence",
      status: "pass",
      message: "High extraction confidence across all critical header, date, and monetary fields.",
    });
  }

  // ── Rule 4c: Date Ambiguity & Staleness Check ─────────────────────────────
  const dateValid = isValidIsoDate(invoice.invoice_date);
  const todayIso = referenceDate.toISOString().slice(0, 10);

  if (invoice.date_format_ambiguous || !dateValid) {
    triggered_codes.push("AMBIGUOUS_DATE");
    checks.push({
      id: "rule-date",
      code: "AMBIGUOUS_DATE",
      label: "Invoice Date Format & Window",
      status: "warning",
      message: !dateValid
        ? `Invoice date "${invoice.invoice_date || "missing"}" could not be validated as YYYY-MM-DD.`
        : `Ambiguous numeric date format detected (${invoice.raw_invoice_date_text || invoice.invoice_date}) — could represent DD/MM vs. MM/DD. Confirm invoice date with supplier or receipt.`,
    });
  } else {
    const invTime = new Date(`${invoice.invoice_date}T00:00:00Z`).getTime();
    const refTime = new Date(`${todayIso}T00:00:00Z`).getTime();
    const ageDays = Math.round((refTime - invTime) / (1000 * 60 * 60 * 24));

    if (ageDays > STALE_INVOICE_DAYS || ageDays < -1) {
      triggered_codes.push("STALE_DATE");
      checks.push({
        id: "rule-date",
        code: "STALE_DATE",
        label: "Invoice Date Format & Window",
        status: "warning",
        message:
          ageDays < -1
            ? `Invoice date (${invoice.invoice_date}) is future-dated (${Math.abs(ageDays)} days ahead of ${todayIso}).`
            : `Stale invoice date (${invoice.invoice_date}) is ${ageDays} days old (exceeds ${STALE_INVOICE_DAYS}-day council policy window).`,
      });
    } else {
      checks.push({
        id: "rule-date",
        code: "DATE_CLEAR",
        label: "Invoice Date Format & Window",
        status: "pass",
        message: `Unambiguous invoice date (${invoice.invoice_date}) within active ${STALE_INVOICE_DAYS}-day fiscal window.`,
      });
    }
  }

  // ── Final Triage Decision ─────────────────────────────────────────────────
  let decision: TriageDecision = "SAFE_TO_APPROVE";
  if (duplicateMatch !== null || criticalMath) {
    decision = "HIGH_RISK_HOLD";
  } else if (triggered_codes.length > 0) {
    decision = "NEEDS_HUMAN_REVIEW";
  }

  const potential_savings_blocked =
    decision === "HIGH_RISK_HOLD"
      ? duplicateMatch
        ? statedGrandTotal
        : max_math_diff
      : 0;

  return {
    decision,
    triggered_codes,
    checks,
    calculated_subtotal,
    calculated_total,
    subtotal_diff,
    total_diff,
    max_math_diff,
    duplicate_match: duplicateMatch,
    near_duplicate_match: nearDuplicateMatch,
    requires_override_note: decision !== "SAFE_TO_APPROVE",
    potential_savings_blocked: round2(potential_savings_blocked),
  };
}
