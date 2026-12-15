import { NextRequest, NextResponse } from "next/server";
import { evaluateInvoiceGuardrails } from "@/lib/guardrails";
import {
  appendLedgerEntry,
  mergeLedgerSnapshots,
  readLedger,
} from "@/lib/ledger-store";
import type { ExtractedInvoice, LedgerEntry } from "@/lib/types";

export const runtime = "nodejs";

export async function GET() {
  try {
    const entries = await readLedger();
    return NextResponse.json({ entries });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load ledger.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface ApproveLedgerBody {
  invoice: ExtractedInvoice;
  clerk_override_reason?: string;
  approved_by?: string;
  department?: string;
  notes?: string;
  client_ledger?: LedgerEntry[];
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as ApproveLedgerBody;
    if (!body?.invoice) {
      return NextResponse.json(
        { error: "Request body must include 'invoice'." },
        { status: 400 }
      );
    }

    const { invoice, clerk_override_reason, approved_by, department, notes } =
      body;

    const serverLedger = await readLedger();
    const effectiveLedger = mergeLedgerSnapshots(
      serverLedger,
      body.client_ledger
    );

    const evaluation = evaluateInvoiceGuardrails(invoice, effectiveLedger);

    if (
      evaluation.requires_override_note &&
      (!clerk_override_reason || clerk_override_reason.trim().length < 5)
    ) {
      return NextResponse.json(
        {
          error:
            "A Clerk Override Note (at least 5 characters) is required to approve an invoice with active warnings or holds.",
          evaluation,
        },
        { status: 422 }
      );
    }

    const nowIso = new Date().toISOString();
    const newEntry: LedgerEntry = {
      id: `LED-${new Date().getFullYear()}-${String(effectiveLedger.length + 1).padStart(4, "0")}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      vendor_name: invoice.vendor_name.trim(),
      vendor_tax_id: invoice.vendor_tax_id.trim(),
      vendor_bank_last4: invoice.vendor_bank_last4.trim().slice(-4),
      invoice_number: invoice.invoice_number.trim(),
      po_number: invoice.po_number.trim(),
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date || invoice.invoice_date,
      currency: invoice.currency || "USD",
      subtotal: Number(invoice.subtotal) || 0,
      tax_amount: Number(invoice.tax_amount) || 0,
      grand_total: Number(invoice.grand_total) || 0,
      status: "APPROVED_FOR_PAYMENT",
      triage_decision: evaluation.decision,
      clerk_override_reason: clerk_override_reason?.trim() || undefined,
      approved_by: approved_by?.trim() || "AP Clerk (Workbench)",
      approved_at: nowIso,
      department: department?.trim() || "General Municipal AP",
      notes:
        notes?.trim() ||
        invoice.line_items.map((l) => l.description).slice(0, 2).join("; "),
    };

    const updated = await appendLedgerEntry(newEntry);

    return NextResponse.json(
      {
        entry: newEntry,
        entries: updated,
        evaluation,
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to record invoice.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
