"use client";

import React, { useMemo, useState } from "react";
import { Search, CheckCircle2, Clock, ShieldAlert, AlertTriangle } from "lucide-react";
import type { LedgerEntry } from "@/lib/types";
import { formatMoney } from "@/lib/guardrails";

interface LedgerViewProps {
  entries: LedgerEntry[];
  maskPii: boolean;
}

export function LedgerView({ entries, maskPii }: LedgerViewProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.vendor_name.toLowerCase().includes(q) ||
        e.invoice_number.toLowerCase().includes(q) ||
        e.po_number.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        (e.department || "").toLowerCase().includes(q)
    );
  }, [entries, query]);

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Council Paid Ledger &amp; Audit Log
          </h2>
          <p className="text-xs text-slate-500">
            Historical paid &amp; approved municipal invoices checked automatically
            for duplicate or split-bill prevention.
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search vendor, invoice #, PO, ID..."
            className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Ledger ID</th>
              <th className="px-4 py-2.5">Supplier / Tax ID</th>
              <th className="px-4 py-2.5">Invoice / PO</th>
              <th className="px-4 py-2.5">Dates</th>
              <th className="px-4 py-2.5 text-right">Amount</th>
              <th className="px-4 py-2.5">Bank</th>
              <th className="px-4 py-2.5">Status &amp; Audit Trail</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  No ledger entries match &ldquo;{query}&rdquo;.
                </td>
              </tr>
            ) : (
              filtered.map((entry) => {
                const statusBadge =
                  entry.status === "PAID"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-sky-50 text-sky-700 border-sky-200";

                const triageIcon =
                  entry.triage_decision === "SAFE_TO_APPROVE" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : entry.triage_decision === "HIGH_RISK_HOLD" ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  );

                return (
                  <tr key={entry.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 align-top font-mono text-[11px] font-medium text-slate-600">
                      {entry.id}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-slate-900">
                        {entry.vendor_name}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                        {maskPii && entry.vendor_tax_id
                          ? `${entry.vendor_tax_id.slice(0, 3)}••••${entry.vendor_tax_id.slice(-2)}`
                          : entry.vendor_tax_id || "—"}
                      </div>
                      {entry.department && (
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {entry.department}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[11px]">
                      <div className="font-semibold text-slate-900">
                        {entry.invoice_number}
                      </div>
                      <div className="text-slate-500">
                        {entry.po_number || "No PO"}
                      </div>
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[11px] text-slate-600">
                      <div>Issued: {entry.invoice_date}</div>
                      <div className="text-slate-400">
                        {entry.paid_at
                          ? `Paid: ${entry.paid_at.slice(0, 10)}`
                          : `Approved: ${entry.approved_at.slice(0, 10)}`}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right align-top font-mono text-xs font-semibold tabular-nums text-slate-900">
                      {formatMoney(entry.grand_total, entry.currency)}
                    </td>
                    <td className="px-4 py-3 align-top font-mono text-[11px] text-slate-600">
                      {entry.vendor_bank_last4
                        ? maskPii
                          ? "••••"
                          : `****${entry.vendor_bank_last4}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3 align-top">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${statusBadge}`}
                        >
                          {entry.status === "PAID" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {entry.status}
                        </span>
                        <span title={`Original triage: ${entry.triage_decision}`}>
                          {triageIcon}
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-slate-500">
                        By {entry.approved_by}
                      </div>
                      {entry.clerk_override_reason && (
                        <div className="mt-1 rounded border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-900">
                          Override: {entry.clerk_override_reason}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
