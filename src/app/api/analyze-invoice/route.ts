import { NextRequest, NextResponse } from "next/server";
import { extractInvoiceWithGemini } from "@/lib/gemini-extractor";
import { evaluateInvoiceGuardrails } from "@/lib/guardrails";
import { mergeLedgerSnapshots, readLedger } from "@/lib/ledger-store";
import type { AnalyzeInvoiceResponse, LedgerEntry } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

const SUPPORTED_MIME_TYPES = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function inferMimeType(file: File): string {
  if (file.type && SUPPORTED_MIME_TYPES.has(file.type.toLowerCase())) {
    return file.type.toLowerCase() === "image/jpg"
      ? "image/jpeg"
      : file.type.toLowerCase();
  }
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) return "application/pdf";
  if (name.endsWith(".png")) return "image/png";
  if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
  if (name.endsWith(".webp")) return "image/webp";
  return file.type;
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "Missing invoice file in multipart/form-data field 'file'." },
        { status: 400 }
      );
    }

    const mimeType = inferMimeType(file);
    if (!SUPPORTED_MIME_TYPES.has(mimeType)) {
      const lowerName = file.name.toLowerCase();
      if (lowerName.endsWith(".csv") || lowerName.endsWith(".json") || mimeType === "text/csv") {
        return NextResponse.json(
          {
            error: `Unsupported file type (${file.name}). Exported ERP CSV/JSON files are accounting outputs—to test duplicate detection, re-upload the original supplier invoice (PDF, PNG, JPG, or WebP).`,
          },
          { status: 400 }
        );
      }
      return NextResponse.json(
        {
          error: `Unsupported file type (${file.type || file.name}). Please upload PDF, PNG, JPG, or WebP.`,
        },
        { status: 400 }
      );
    }

    if (file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File exceeds 15 MB upload limit." },
        { status: 400 }
      );
    }

    let clientSnapshot: LedgerEntry[] | undefined;
    const rawSnapshot = formData.get("ledger_snapshot");
    if (typeof rawSnapshot === "string" && rawSnapshot.trim()) {
      try {
        clientSnapshot = JSON.parse(rawSnapshot) as LedgerEntry[];
      } catch {
        // Ignore malformed client snapshot
      }
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const extracted = await extractInvoiceWithGemini(buffer, mimeType);
    const serverLedger = await readLedger();
    const effectiveLedger = mergeLedgerSnapshots(serverLedger, clientSnapshot);
    const evaluation = evaluateInvoiceGuardrails(extracted, effectiveLedger);

    const payload: AnalyzeInvoiceResponse = {
      invoice: extracted,
      evaluation,
      model: "gemini-2.5-flash",
      processed_at: new Date().toISOString(),
      filename: file.name,
    };

    return NextResponse.json(payload);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to analyze invoice.";
    const status =
      message.includes("GEMINI_API_KEY") || message.includes("503")
        ? 503
        : message.includes("429")
          ? 429
          : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
