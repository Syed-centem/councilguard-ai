export type ConfidenceLevel = "high" | "medium" | "low";

export interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface FieldConfidence {
  vendor_name: ConfidenceLevel;
  invoice_number: ConfidenceLevel;
  invoice_date: ConfidenceLevel;
  line_items: ConfidenceLevel;
  grand_total: ConfidenceLevel;
}

export interface ExtractedInvoice {
  vendor_name: string;
  vendor_tax_id: string;
  vendor_bank_last4: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  due_date: string;
  date_format_ambiguous: boolean;
  raw_invoice_date_text?: string;
  currency: string;
  line_items: LineItem[];
  subtotal: number;
  tax_amount: number;
  grand_total: number;
  field_confidence: FieldConfidence;
  ai_notes: string[];
}

export type TriageDecision =
  | "SAFE_TO_APPROVE"
  | "NEEDS_HUMAN_REVIEW"
  | "HIGH_RISK_HOLD";

export type RuleCode =
  | "CRITICAL_DUPLICATE"
  | "WARNING_NEAR_DUPLICATE"
  | "MATH_MISMATCH"
  | "MISSING_PO"
  | "LOW_CONFIDENCE"
  | "AMBIGUOUS_DATE"
  | "STALE_DATE";

export type CheckStatus = "pass" | "warning" | "critical";

export interface AuditRuleResult {
  id: string;
  code: string;
  label: string;
  status: CheckStatus;
  message: string;
  details?: Record<string, string | number | boolean | null>;
}

export interface LedgerEntry {
  id: string;
  vendor_name: string;
  vendor_tax_id: string;
  vendor_bank_last4: string;
  invoice_number: string;
  po_number: string;
  invoice_date: string;
  due_date: string;
  currency: string;
  subtotal: number;
  tax_amount: number;
  grand_total: number;
  status: "PAID" | "APPROVED_FOR_PAYMENT";
  triage_decision: TriageDecision;
  clerk_override_reason?: string;
  approved_by: string;
  approved_at: string;
  paid_at?: string;
  department?: string;
  notes?: string;
}

export interface GuardrailEvaluation {
  decision: TriageDecision;
  triggered_codes: RuleCode[];
  checks: AuditRuleResult[];
  calculated_subtotal: number;
  calculated_total: number;
  subtotal_diff: number;
  total_diff: number;
  max_math_diff: number;
  duplicate_match: LedgerEntry | null;
  near_duplicate_match: LedgerEntry | null;
  requires_override_note: boolean;
  potential_savings_blocked: number;
}

export interface AnalyzeInvoiceResponse {
  invoice: ExtractedInvoice;
  evaluation: GuardrailEvaluation;
  model: string;
  processed_at: string;
  filename: string;
}
