"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FileCheck2, BookOpen } from "lucide-react";
import { CommandBar } from "@/components/CommandBar";
import { DocumentViewer } from "@/components/DocumentViewer";
import { TriagePanel } from "@/components/TriagePanel";
import { LedgerView } from "@/components/LedgerView";
import { evaluateInvoiceGuardrails, round2 } from "@/lib/guardrails";
import type { SampleInvoiceOption } from "@/lib/sample-invoices";
import type {
  AnalyzeInvoiceResponse,
  ExtractedInvoice,
  LedgerEntry,
} from "@/lib/types";

const LOCAL_STORAGE_KEY = "councilguard_ledger_v1";

export default function HomePage() {
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [activeTab, setActiveTab] = useState<"workbench" | "ledger">("workbench");
  const [maskPii, setMaskPii] = useState(true);

  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [extractedInvoice, setExtractedInvoice] =
    useState<ExtractedInvoice | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isApproving, setIsApproving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [approvedSuccessId, setApprovedSuccessId] = useState<string | null>(null);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const [invoicesProcessed, setInvoicesProcessed] = useState(0);
  const [duplicatesBlockedCount, setDuplicatesBlockedCount] = useState(0);
  const [dollarsSaved, setDollarsSaved] = useState(0);

  // Sync ledger from server + fallback browser localStorage on initial load
  useEffect(() => {
    let active = true;
    async function loadLedger() {
      try {
        const res = await fetch("/api/ledger", { cache: "no-store" });
        if (!res.ok) throw new Error("Failed to fetch ledger");
        const data = (await res.json()) as { entries: LedgerEntry[] };
        if (!active) return;

        let merged = data.entries;
        try {
          const cachedRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (cachedRaw) {
            const cached = JSON.parse(cachedRaw) as LedgerEntry[];
            const existingIds = new Set(merged.map((e) => e.id));
            const extra = cached.filter((e) => e && e.id && !existingIds.has(e.id));
            if (extra.length > 0) {
              merged = [...extra, ...merged];
            }
          }
          localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
        } catch {
          // Ignore storage quota issues
        }
        setLedger(merged);
      } catch {
        try {
          const cachedRaw = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (cachedRaw && active) {
            setLedger(JSON.parse(cachedRaw) as LedgerEntry[]);
          }
        } catch {
          // Ignore
        }
      }
    }
    loadLedger();
    return () => {
      active = false;
    };
  }, []);

  // Revoke previous object URL when file changes
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // Live deterministic evaluation recalculates instantly whenever invoice fields or ledger change
  const evaluation = useMemo(() => {
    if (!extractedInvoice) return null;
    return evaluateInvoiceGuardrails(extractedInvoice, ledger);
  }, [extractedInvoice, ledger]);

  const analyzeFile = useCallback(
    async (file: File) => {
      const objectUrl = URL.createObjectURL(file);
      setCurrentFile(file);
      setPreviewUrl(objectUrl);
      setIsAnalyzing(true);
      setErrorMessage(null);
      setResetNotice(null);
      setApprovedSuccessId(null);
      setActiveTab("workbench");

      try {
        const formData = new FormData();
        formData.append("file", file);
        if (ledger.length > 0) {
          formData.append("ledger_snapshot", JSON.stringify(ledger));
        }

        const res = await fetch("/api/analyze-invoice", {
          method: "POST",
          body: formData,
        });

        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload?.error || "Failed to analyze invoice.");
        }

        const result = payload as AnalyzeInvoiceResponse;
        setExtractedInvoice(result.invoice);
        setInvoicesProcessed((prev) => prev + 1);

        if (result.evaluation.decision === "HIGH_RISK_HOLD") {
          setDuplicatesBlockedCount((prev) => prev + 1);
          setDollarsSaved((prev) =>
            round2(prev + result.evaluation.potential_savings_blocked)
          );
        }
      } catch (err) {
        setExtractedInvoice(null);
        setErrorMessage(
          err instanceof Error ? err.message : "Unexpected analysis error."
        );
      } finally {
        setIsAnalyzing(false);
      }
    },
    [ledger]
  );

  const handleSelectSample = useCallback(
    async (sample: SampleInvoiceOption) => {
      setIsAnalyzing(true);
      setErrorMessage(null);
      try {
        const res = await fetch(sample.url);
        if (!res.ok) {
          throw new Error(
            `Sample fixture ${sample.filename} not found. Run 'npm run generate-samples'.`
          );
        }
        const blob = await res.blob();
        const file = new File([blob], sample.filename, {
          type: sample.mimeType,
        });
        await analyzeFile(file);
      } catch (err) {
        setIsAnalyzing(false);
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to load sample invoice."
        );
      }
    },
    [analyzeFile]
  );

  const handleApproveToLedger = async ({
    overrideReason,
    approvedBy,
    department,
  }: {
    overrideReason: string;
    approvedBy: string;
    department: string;
  }) => {
    if (!extractedInvoice) return;
    setIsApproving(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoice: extractedInvoice,
          clerk_override_reason: overrideReason,
          approved_by: approvedBy,
          department,
          client_ledger: ledger,
        }),
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to record invoice to ledger.");
      }
      const updatedEntries = payload.entries as LedgerEntry[];
      setLedger(updatedEntries);
      setApprovedSuccessId(payload.entry?.id || "RECORDED");
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(updatedEntries));
      } catch {
        // Ignore
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save to ledger."
      );
    } finally {
      setIsApproving(false);
    }
  };

  const handleResetLedger = async () => {
    setIsResetting(true);
    setErrorMessage(null);
    setResetNotice(null);
    try {
      const res = await fetch("/api/ledger/reset", { method: "POST" });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to reset ledger.");
      }
      const resetEntries = payload.entries as LedgerEntry[];
      setLedger(resetEntries);
      setApprovedSuccessId(null);
      setCurrentFile(null);
      setPreviewUrl(null);
      setExtractedInvoice(null);
      setInvoicesProcessed(0);
      setDuplicatesBlockedCount(0);
      setDollarsSaved(0);
      setResetNotice("Demo ledger reset to the 4 seeded historical council invoices.");
      try {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(resetEntries));
      } catch {
        // Ignore
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to reset demo ledger."
      );
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <CommandBar
        invoicesProcessed={invoicesProcessed}
        duplicatesBlockedCount={duplicatesBlockedCount}
        dollarsSaved={dollarsSaved}
        maskPii={maskPii}
        onToggleMaskPii={() => setMaskPii((prev) => !prev)}
        onSelectSample={handleSelectSample}
        onResetLedger={handleResetLedger}
        isAnalyzing={isAnalyzing}
        isResetting={isResetting}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6 sm:py-5">
        {/* View Switcher Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("workbench")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === "workbench"
                  ? "bg-[#0F1E36] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <FileCheck2 className="h-3.5 w-3.5" />
              Split-Screen Triage Workbench
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("ledger")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition ${
                activeTab === "ledger"
                  ? "bg-[#0F1E36] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Council Paid Ledger &amp; Audit Log ({ledger.length})
            </button>
          </div>

          <div className="text-[11px] text-slate-500">
            Seeded with 4 historical council payments • Deterministic math &amp;
            duplicate rules enforced server-side &amp; live in browser
          </div>
        </div>

        {resetNotice && (
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
            <span>{resetNotice}</span>
            <button
              type="button"
              onClick={() => setResetNotice(null)}
              className="ml-4 text-[11px] font-semibold text-emerald-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeTab === "workbench" ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5 xl:col-span-5">
              <DocumentViewer
                file={currentFile}
                previewUrl={previewUrl}
                isAnalyzing={isAnalyzing}
                onFileSelected={analyzeFile}
              />
            </div>
            <div className="lg:col-span-7 xl:col-span-7">
              <TriagePanel
                invoice={extractedInvoice}
                evaluation={evaluation}
                maskPii={maskPii}
                errorMessage={errorMessage}
                onUpdateInvoice={(updated) => {
                  setExtractedInvoice(updated);
                  setApprovedSuccessId(null);
                }}
                onApproveToLedger={handleApproveToLedger}
                onRetestDuplicate={
                  currentFile ? () => void analyzeFile(currentFile) : undefined
                }
                isApproving={isApproving}
                approvedSuccessId={approvedSuccessId}
              />
            </div>
          </div>
        ) : null}

        {/* Always show Ledger below or when selected so it's accessible at bottom AND via tab */}
        <div className={activeTab === "workbench" ? "mt-2" : ""}>
          <LedgerView entries={ledger} maskPii={maskPii} />
        </div>
      </main>
    </div>
  );
}
