"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  Eye,
  EyeOff,
  RotateCcw,
  FileText,
  ChevronDown,
  DollarSign,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import { SAMPLE_INVOICES, type SampleInvoiceOption } from "@/lib/sample-invoices";
import { formatMoney } from "@/lib/guardrails";

interface CommandBarProps {
  invoicesProcessed: number;
  duplicatesBlockedCount: number;
  dollarsSaved: number;
  maskPii: boolean;
  onToggleMaskPii: () => void;
  onSelectSample: (sample: SampleInvoiceOption) => void;
  onResetLedger: () => Promise<void>;
  isAnalyzing: boolean;
  isResetting: boolean;
}

export function CommandBar({
  invoicesProcessed,
  duplicatesBlockedCount,
  dollarsSaved,
  maskPii,
  onToggleMaskPii,
  onSelectSample,
  onResetLedger,
  isAnalyzing,
  isResetting,
}: CommandBarProps) {
  const [sampleMenuOpen, setSampleMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F1E36] text-white shadow-sm">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        {/* Brand Identity */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/15 ring-1 ring-emerald-400/40">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                CouncilGuard AP Triage
              </h1>
              <span className="hidden rounded bg-slate-700/80 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-200 sm:inline-block">
                gemini-2.5-flash
              </span>
            </div>
            <p className="text-xs text-slate-300">
              City Council Accounts Payable — The Invoice That Almost Got Paid
            </p>
          </div>
        </div>

        {/* Live Telemetry Counters */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2 rounded-lg border border-slate-700/80 bg-slate-900/60 px-3 py-1.5">
            <CheckCircle2 className="h-4 w-4 text-sky-400" />
            <div className="leading-tight">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                Processed
              </div>
              <div className="tabular-nums text-sm font-semibold text-white">
                {invoicesProcessed}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-950/35 px-3 py-1.5">
            <DollarSign className="h-4 w-4 text-rose-400" />
            <div className="leading-tight">
              <div className="text-[10px] font-medium uppercase tracking-wider text-rose-200/80">
                Blocked ({duplicatesBlockedCount})
              </div>
              <div className="tabular-nums text-sm font-semibold text-rose-200">
                {formatMoney(dollarsSaved, "USD")} Saved
              </div>
            </div>
          </div>

          {/* PII Masking Toggle */}
          <button
            type="button"
            onClick={onToggleMaskPii}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition ${
              maskPii
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                : "border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-700"
            }`}
            title="Toggle masking of supplier bank account & tax ID digits"
          >
            {maskPii ? (
              <EyeOff className="h-3.5 w-3.5 text-emerald-300" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-slate-300" />
            )}
            <span>{maskPii ? "PII Masked" : "PII Visible"}</span>
          </button>

          {/* Load Sample Test Invoice Dropdown */}
          <div className="relative">
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => setSampleMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileText className="h-3.5 w-3.5" />
              )}
              <span>Load Sample Test Invoice</span>
              <ChevronDown className="h-3.5 w-3.5" />
            </button>

            {sampleMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-40"
                  onClick={() => setSampleMenuOpen(false)}
                />
                <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-xl sm:w-96">
                  <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2.5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Test Suite Fixtures (6 Scenarios)
                    </p>
                  </div>
                  <div className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
                    {SAMPLE_INVOICES.map((sample) => {
                      const badgeStyle =
                        sample.expectedOutcome === "SAFE_TO_APPROVE"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : sample.expectedOutcome === "HIGH_RISK_HOLD"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200";
                      const badgeText =
                        sample.expectedOutcome === "SAFE_TO_APPROVE"
                          ? "Safe"
                          : sample.expectedOutcome === "HIGH_RISK_HOLD"
                            ? "Hold"
                            : "Review";

                      return (
                        <button
                          key={sample.id}
                          type="button"
                          onClick={() => {
                            setSampleMenuOpen(false);
                            onSelectSample(sample);
                          }}
                          className="flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition hover:bg-slate-50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-slate-900">
                              {sample.label}
                            </span>
                            <span
                              className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badgeStyle}`}
                            >
                              {badgeText}
                            </span>
                          </div>
                          <span className="text-[11px] leading-snug text-slate-500">
                            {sample.summary}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Reset Demo Ledger */}
          <button
            type="button"
            disabled={isResetting}
            onClick={onResetLedger}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-60"
            title="Restore ledger to the 4 seeded council paid invoices"
          >
            <RotateCcw
              className={`h-3.5 w-3.5 ${isResetting ? "animate-spin" : ""}`}
            />
            <span className="hidden md:inline">Reset Demo Ledger</span>
          </button>
        </div>
      </div>
    </header>
  );
}
