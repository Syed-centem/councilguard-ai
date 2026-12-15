import type { ExtractedInvoice, GuardrailEvaluation } from "./types";

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildErpCsv(
  invoice: ExtractedInvoice,
  evaluation: GuardrailEvaluation,
  overrideNote?: string
): string {
  const headers = [
    "vendor_name",
    "vendor_tax_id",
    "vendor_bank_last4",
    "invoice_number",
    "po_number",
    "invoice_date",
    "due_date",
    "currency",
    "subtotal",
    "tax_amount",
    "grand_total",
    "triage_decision",
    "triggered_rules",
    "clerk_override_note",
    "line_item_index",
    "line_description",
    "line_quantity",
    "line_unit_price",
    "line_total",
  ];

  const rows =
    invoice.line_items.length > 0
      ? invoice.line_items.map((item, idx) => [
          invoice.vendor_name,
          invoice.vendor_tax_id,
          invoice.vendor_bank_last4 ? `****${invoice.vendor_bank_last4}` : "",
          invoice.invoice_number,
          invoice.po_number,
          invoice.invoice_date,
          invoice.due_date,
          invoice.currency,
          invoice.subtotal.toFixed(2),
          invoice.tax_amount.toFixed(2),
          invoice.grand_total.toFixed(2),
          evaluation.decision,
          evaluation.triggered_codes.join("|") || "NONE",
          overrideNote || "",
          idx + 1,
          item.description,
          item.quantity,
          item.unit_price.toFixed(2),
          item.line_total.toFixed(2),
        ])
      : [
          [
            invoice.vendor_name,
            invoice.vendor_tax_id,
            invoice.vendor_bank_last4 ? `****${invoice.vendor_bank_last4}` : "",
            invoice.invoice_number,
            invoice.po_number,
            invoice.invoice_date,
            invoice.due_date,
            invoice.currency,
            invoice.subtotal.toFixed(2),
            invoice.tax_amount.toFixed(2),
            invoice.grand_total.toFixed(2),
            evaluation.decision,
            evaluation.triggered_codes.join("|") || "NONE",
            overrideNote || "",
            1,
            "Invoice Summary",
            1,
            invoice.subtotal.toFixed(2),
            invoice.grand_total.toFixed(2),
          ],
        ];

  return [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.map(escapeCsvCell).join(",")),
  ].join("\n");
}

export function triggerFileDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
