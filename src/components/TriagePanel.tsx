"use client";

import React, { useState } from "react";
import {
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Trash2,
  Download,
  FileJson,
  Lock,
  Sparkles,
  Calculator,
  Send,
  Loader2,
} from "lucide-react";
import type {
  ConfidenceLevel,
  ExtractedInvoice,
  GuardrailEvaluation,
  LineItem,
} from "@/lib/types";
import { formatMoney, round2 } from "@/lib/guardrails";
import { buildErpCsv, triggerFileDownload } from "@/lib/exporters";

interface TriagePanelProps {
  invoice: ExtractedInvoice | null;
  evaluation: GuardrailEvaluation | null;
  maskPii: boolean;
  errorMessage: string | null;
  onUpdateInvoice: (updated: ExtractedInvoice) => void;
  onApproveToLedger: (params: {
    overrideReason: string;
    approvedBy: string;
    department: string;
  }) => Promise<void>;
  onRetestDuplicate?: () => void;
  isApproving: boolean;
  approvedSuccessId: string | null;
}

function ConfidenceBadge({ level }: { level?: ConfidenceLevel }) {
  const safeLevel = level || "medium";
  const styles =
    safeLevel === "high"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : safeLevel === "medium"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : "bg-rose-50 text-rose-700 border-rose-200";
  return (
    <span
      className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${styles}`}
    >
      {safeLevel}
    </span>
  );
}

export function TriagePanel({
  invoice,
  evaluation,
  maskPii,
  errorMessage,
  onUpdateInvoice,
  onApproveToLedger,
  onRetestDuplicate,
  isApproving,
  approvedSuccessId,
}: TriagePanelProps) {
  const [overrideReason, setOverrideReason] = useState("");
  const [approvedBy, setApprovedBy] = useState("S. J. Hussain (AP Clerk)");
  const [department, setDepartment] = useState("Municipal Operations");

  if (errorMessage) {
    return (
      <section className="flex h-full flex-col justify-center rounded-xl border border-rose-200 bg-rose-50/70 p-6 shadow-sm">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-rose-600" />
          <div>
            <h3 className="text-sm font-semibold text-rose-900">
              Extraction Error
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-rose-800">
              {errorMessage}
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (!invoice || !evaluation) {
    return (
      <section className="flex h-full min-h-[540px] flex-col items-center justify-center rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-600">
          <Sparkles className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-slate-900">
          Awaiting Invoice Document
        </h3>
        <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
          Upload an invoice PDF or scan on the left—or choose a fixture from{" "}
          <strong>Load Sample Test Invoice</strong>—to run Gemini 2.5 Flash
          structured extraction and deterministic duplicate, math, and policy
          verification.
        </p>
      </section>
    );
  }

  const bannerConfig =
    evaluation.decision === "SAFE_TO_APPROVE"
      ? {
          bg: "bg-emerald-600 text-white border-emerald-700",
          icon: <CheckCircle2 className="h-6 w-6 shrink-0" />,
          title: "SAFE TO APPROVE — Ready for Ledger Export",
          subtitle:
            "All duplicate, arithmetic, PO threshold, and OCR confidence checks passed.",
        }
      : evaluation.decision === "NEEDS_HUMAN_REVIEW"
        ? {
            bg: "bg-amber-500 text-slate-950 border-amber-600",
            icon: <AlertTriangle className="h-6 w-6 shrink-0" />,
            title: "NEEDS HUMAN REVIEW — Verify Flagged Fields",
            subtitle:
              "Non-fatal policy, confidence, date ambiguity, or minor rounding warning detected.",
          }
        : {
            bg: "bg-rose-600 text-white border-rose-700",
            icon: <ShieldAlert className="h-6 w-6 shrink-0" />,
            title: "HOLD — DO NOT PAY (Critical Risk Detected)",
            subtitle:
              "Critical duplicate invoice or major arithmetic discrepancy blocked.",
          };

  const updateField = <K extends keyof ExtractedInvoice>(
    key: K,
    value: ExtractedInvoice[K]
  ) => {
    onUpdateInvoice({
      ...invoice,
      [key]: value,
    });
  };

  const handleLineItemChange = (
    index: number,
    field: keyof LineItem,
    rawValue: string
  ) => {
    const nextItems = invoice.line_items.map((item, idx) => {
      if (idx !== index) return item;
      if (field === "description") {
        return { ...item, description: rawValue };
      }
      const numVal = Number(rawValue) || 0;
      const updated = { ...item, [field]: numVal };
      if (field === "quantity" || field === "unit_price") {
        updated.line_total = round2(updated.quantity * updated.unit_price);
      }
      return updated;
    });

    const newCalculatedSubtotal = round2(
      nextItems.reduce((s, i) => s + i.quantity * i.unit_price, 0)
    );
    onUpdateInvoice({
      ...invoice,
      line_items: nextItems,
      subtotal: newCalculatedSubtotal,
      grand_total: round2(newCalculatedSubtotal + (Number(invoice.tax_amount) || 0)),
    });
  };

  const handleAddLineItem = () => {
    const nextItems = [
      ...invoice.line_items,
      { description: "New line item", quantity: 1, unit_price: 0, line_total: 0 },
    ];
    updateField("line_items", nextItems);
  };

  const handleRemoveLineItem = (index: number) => {
    const nextItems = invoice.line_items.filter((_, idx) => idx !== index);
    const newCalculatedSubtotal = round2(
      nextItems.reduce((s, i) => s + i.quantity * i.unit_price, 0)
    );
    onUpdateInvoice({
      ...invoice,
      line_items: nextItems,
      subtotal: newCalculatedSubtotal,
      grand_total: round2(newCalculatedSubtotal + (Number(invoice.tax_amount) || 0)),
    });
  };

  const handleRecalculateFromLines = () => {
    const sub = evaluation.calculated_subtotal;
    onUpdateInvoice({
      ...invoice,
      subtotal: sub,
      grand_total: round2(sub + (Number(invoice.tax_amount) || 0)),
    });
  };

  const maskedTaxId =
    maskPii && invoice.vendor_tax_id
      ? `${invoice.vendor_tax_id.slice(0, 3)}••••${invoice.vendor_tax_id.slice(-2)}`
      : invoice.vendor_tax_id;

  const maskedBank =
    maskPii && invoice.vendor_bank_last4 ? "••••" : invoice.vendor_bank_last4;

  const canApprove =
    !isApproving &&
    (!evaluation.requires_override_note || overrideReason.trim().length >= 5);

  const handleExportCsv = () => {
    const csv = buildErpCsv(invoice, evaluation, overrideReason);
    const safeName = (invoice.invoice_number || "invoice").replace(
      /[^a-zA-Z0-9-_]/g,
      "_"
    );
    triggerFileDownload(csv, `councilguard-${safeName}.csv`, "text/csv;charset=utf-8");
  };

  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        invoice,
        evaluation,
        clerk_override_reason: overrideReason || null,
      },
      null,
      2
    );
    const safeName = (invoice.invoice_number || "invoice").replace(
      /[^a-zA-Z0-9-_]/g,
      "_"
    );
    triggerFileDownload(
      payload,
      `councilguard-${safeName}.json`,
      "application/json"
    );
  };

  return (
    <section className="flex flex-col gap-4 overflow-hidden rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      {/* 1. Prominent Triage Banner */}
      <div
        className={`flex items-start gap-3 rounded-xl border px-4 py-3.5 shadow-sm ${bannerConfig.bg}`}
      >
        {bannerConfig.icon}
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold tracking-tight sm:text-base">
            {bannerConfig.title}
          </h2>
          <p className="mt-0.5 text-xs opacity-90">{bannerConfig.subtitle}</p>
        </div>
      </div>

      {/* 2. Risk & Audit Checklist Cards */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Deterministic Guardrail Audit Checklist
          </h3>
          <span className="font-mono text-[11px] text-slate-500">
            {evaluation.checks.filter((c) => c.status === "pass").length}/
            {evaluation.checks.length} Passed
          </span>
        </div>

        <div className="grid gap-2">
          {evaluation.checks.map((check) => {
            const cardStyle =
              check.status === "pass"
                ? "border-emerald-200/80 bg-white"
                : check.status === "warning"
                  ? "border-amber-300 bg-amber-50/70"
                  : "border-rose-300 bg-rose-50";

            const icon =
              check.status === "pass" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : check.status === "warning" ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              ) : (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              );

            return (
              <div
                key={check.id}
                className={`flex items-start gap-2.5 rounded-lg border px-3 py-2 ${cardStyle}`}
              >
                {icon}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {check.label}
                    </span>
                    <span className="font-mono text-[10px] font-medium text-slate-500">
                      {check.code}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-slate-700">
                    {check.message}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Gemini Forensic Notes */}
        {invoice.ai_notes.length > 0 && (
          <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-600">
              AI Visual & OCR Observations
            </p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
              {invoice.ai_notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* 3. Editable Structured Fields */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Extracted Header Fields (Inline Editable)
          </h3>
          {maskPii && (
            <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              <Lock className="h-3 w-3" /> PII Mask Active
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Vendor Name */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Vendor Name
              </label>
              <ConfidenceBadge level={invoice.field_confidence.vendor_name} />
            </div>
            <input
              type="text"
              value={invoice.vendor_name}
              onChange={(e) => updateField("vendor_name", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Invoice Number */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Invoice Number
              </label>
              <ConfidenceBadge level={invoice.field_confidence.invoice_number} />
            </div>
            <input
              type="text"
              value={invoice.invoice_number}
              onChange={(e) => updateField("invoice_number", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* PO Number */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                PO Number
              </label>
              {!invoice.po_number.trim() && invoice.grand_total > 5000 && (
                <span className="text-[10px] font-semibold text-amber-700">
                  Required &gt;$5k
                </span>
              )}
            </div>
            <input
              type="text"
              placeholder="e.g. PO-2026-501"
              value={invoice.po_number}
              onChange={(e) => updateField("po_number", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Currency */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Currency
              </label>
            </div>
            <select
              value={invoice.currency}
              onChange={(e) => updateField("currency", e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            >
              <option value="USD">USD ($)</option>
              <option value="GBP">GBP (£)</option>
              <option value="EUR">EUR (€)</option>
              <option value="INR">INR (₹)</option>
            </select>
          </div>

          {/* Invoice Date */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Invoice Date (YYYY-MM-DD)
              </label>
              <ConfidenceBadge level={invoice.field_confidence.invoice_date} />
            </div>
            <input
              type="text"
              value={invoice.invoice_date}
              onChange={(e) =>
                onUpdateInvoice({
                  ...invoice,
                  invoice_date: e.target.value,
                  date_format_ambiguous: false,
                })
              }
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
            {invoice.raw_invoice_date_text && (
              <p className="mt-0.5 text-[10px] text-slate-500">
                Printed text: <span className="font-mono">{invoice.raw_invoice_date_text}</span>
                {invoice.date_format_ambiguous ? " (ambiguous — edit to confirm)" : ""}
              </p>
            )}
          </div>

          {/* Due Date */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-700">
                Due Date
              </label>
            </div>
            <input
              type="text"
              value={invoice.due_date}
              onChange={(e) => updateField("due_date", e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>

          {/* Tax ID */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Vendor Tax ID / EIN
            </label>
            <input
              type="text"
              readOnly={maskPii}
              value={maskedTaxId}
              onChange={(e) => updateField("vendor_tax_id", e.target.value)}
              className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-sky-500 focus:outline-none ${
                maskPii ? "bg-slate-100 text-slate-500" : "text-slate-900"
              }`}
            />
          </div>

          {/* Bank Last 4 */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Bank Account Last 4
            </label>
            <input
              type="text"
              readOnly={maskPii}
              maxLength={4}
              value={maskedBank}
              onChange={(e) => updateField("vendor_bank_last4", e.target.value)}
              className={`w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono text-xs focus:border-sky-500 focus:outline-none ${
                maskPii ? "bg-slate-100 text-slate-500" : "text-slate-900"
              }`}
            />
          </div>
        </div>
      </div>

      {/* 4. Interactive Line-Items Table & Monetary Totals */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
              Line Items & Math Reconciliation
            </h3>
            <ConfidenceBadge level={invoice.field_confidence.line_items} />
          </div>
          <div className="flex items-center gap-2">
            {evaluation.max_math_diff > 0.02 && invoice.line_items.length > 0 && (
              <button
                type="button"
                onClick={handleRecalculateFromLines}
                className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100"
              >
                <Calculator className="h-3 w-3" />
                Sync Totals to Lines
              </button>
            )}
            <button
              type="button"
              onClick={handleAddLineItem}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3 w-3" />
              Add Line
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600">
              <tr>
                <th className="px-2.5 py-2">Description</th>
                <th className="w-16 px-2 py-2 text-right">Qty</th>
                <th className="w-24 px-2 py-2 text-right">Unit Price</th>
                <th className="w-24 px-2 py-2 text-right">Line Total</th>
                <th className="w-9 px-2 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.line_items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-slate-400">
                    No line items extracted. Click &ldquo;Add Line&rdquo; to enter
                    manually.
                  </td>
                </tr>
              ) : (
                invoice.line_items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/70">
                    <td className="px-2 py-1.5">
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          handleLineItemChange(idx, "description", e.target.value)
                        }
                        className="w-full rounded border border-transparent px-1.5 py-1 text-xs text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        step="any"
                        value={item.quantity}
                        onChange={(e) =>
                          handleLineItemChange(idx, "quantity", e.target.value)
                        }
                        className="w-full rounded border border-transparent px-1.5 py-1 text-right font-mono text-xs tabular-nums text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={item.unit_price}
                        onChange={(e) =>
                          handleLineItemChange(idx, "unit_price", e.target.value)
                        }
                        className="w-full rounded border border-transparent px-1.5 py-1 text-right font-mono text-xs tabular-nums text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={item.line_total}
                        onChange={(e) =>
                          handleLineItemChange(idx, "line_total", e.target.value)
                        }
                        className="w-full rounded border border-transparent px-1.5 py-1 text-right font-mono text-xs font-medium tabular-nums text-slate-900 hover:border-slate-200 focus:border-sky-500 focus:bg-white focus:outline-none"
                      />
                    </td>
                    <td className="px-1.5 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleRemoveLineItem(idx)}
                        className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        title="Remove line item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Summary Totals Grid */}
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Stated Subtotal
            </label>
            <input
              type="number"
              step="0.01"
              value={invoice.subtotal}
              onChange={(e) => updateField("subtotal", Number(e.target.value) || 0)}
              className="mt-0.5 w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-slate-900 focus:outline-none"
            />
            {invoice.line_items.length > 0 && (
              <p className="text-[10px] text-slate-500">
                Computed: {formatMoney(evaluation.calculated_subtotal, invoice.currency)}
              </p>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <label className="block text-[11px] font-medium text-slate-500">
              Tax / VAT
            </label>
            <input
              type="number"
              step="0.01"
              value={invoice.tax_amount}
              onChange={(e) =>
                updateField("tax_amount", Number(e.target.value) || 0)
              }
              className="mt-0.5 w-full bg-transparent font-mono text-sm font-semibold tabular-nums text-slate-900 focus:outline-none"
            />
          </div>

          <div
            className={`rounded-lg border px-3 py-2 ${
              evaluation.max_math_diff > 1
                ? "border-rose-300 bg-rose-50"
                : evaluation.max_math_diff > 0.02
                  ? "border-amber-300 bg-amber-50"
                  : "border-emerald-200 bg-emerald-50/50"
            }`}
          >
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-600">
                Grand Total
              </label>
              <ConfidenceBadge level={invoice.field_confidence.grand_total} />
            </div>
            <input
              type="number"
              step="0.01"
              value={invoice.grand_total}
              onChange={(e) =>
                updateField("grand_total", Number(e.target.value) || 0)
              }
              className="mt-0.5 w-full bg-transparent font-mono text-sm font-bold tabular-nums text-slate-900 focus:outline-none"
            />
            <p className="text-[10px] text-slate-600">
              Expected: {formatMoney(evaluation.calculated_total, invoice.currency)}
            </p>
          </div>
        </div>
      </div>

      {/* 5. Clerk Action Footer */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              Reviewing Clerk
            </label>
            <input
              type="text"
              value={approvedBy}
              onChange={(e) => setApprovedBy(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-600">
              Cost Center / Department
            </label>
            <input
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        {evaluation.requires_override_note && (
          <div className="mt-3">
            <label className="mb-1 block text-xs font-semibold text-amber-900">
              Clerk Override Note (Required to approve with active warnings/holds)
            </label>
            <textarea
              rows={2}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain why you are overriding this warning (e.g. 'Confirmed with supplier that 12/09/26 is Dec 9, 2026; PO exempt under emergency callout')..."
              className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
            />
          </div>
        )}

        {approvedSuccessId && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                Recorded to Payment Ledger ({approvedSuccessId}). Re-uploading{" "}
                <strong className="font-mono">{invoice.invoice_number}</strong>{" "}
                (original PDF/image, not CSV) will now trigger a Critical Duplicate Hold!
              </span>
            </div>
            {onRetestDuplicate && (
              <button
                type="button"
                onClick={onRetestDuplicate}
                className="rounded-md border border-emerald-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-800 shadow-2xs transition hover:bg-emerald-100"
              >
                Re-Test Original Invoice as Duplicate
              </button>
            )}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              title="Download flat ERP accounting CSV (output file for finance import)"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              Export ERP CSV
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              title="Download full JSON audit payload"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-100"
            >
              <FileJson className="h-3.5 w-3.5" />
              Export JSON
            </button>
          </div>

          <button
            type="button"
            disabled={!canApprove}
            onClick={() =>
              onApproveToLedger({
                overrideReason,
                approvedBy,
                department,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-[#0F1E36] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isApproving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>Approve &amp; Record to Payment Ledger</span>
          </button>
        </div>
      </div>
    </section>
  );
}
