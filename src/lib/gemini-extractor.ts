import { GoogleGenAI, Type, type Schema } from "@google/genai";
import type { ExtractedInvoice } from "./types";

const confidenceSchema: Schema = {
  type: Type.STRING,
  enum: ["high", "medium", "low"],
};

const invoiceResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    vendor_name: {
      type: Type.STRING,
      description: "Legal or trading name of the supplier/vendor.",
    },
    vendor_tax_id: {
      type: Type.STRING,
      description: "Vendor tax ID / EIN / VAT number, or empty string if absent.",
    },
    vendor_bank_last4: {
      type: Type.STRING,
      description:
        "Last 4 digits of vendor bank account / IBAN / routing account shown on invoice, or empty string if absent.",
    },
    invoice_number: {
      type: Type.STRING,
      description: "Exact invoice or receipt reference number printed on document.",
    },
    po_number: {
      type: Type.STRING,
      description: "Purchase Order (PO) number if present, otherwise empty string.",
    },
    invoice_date: {
      type: Type.STRING,
      description: "Invoice issue date normalized to YYYY-MM-DD.",
    },
    due_date: {
      type: Type.STRING,
      description:
        "Payment due date normalized to YYYY-MM-DD, or empty string if not stated.",
    },
    date_format_ambiguous: {
      type: Type.BOOLEAN,
      description:
        "True if the raw printed invoice date is numeric like 12/09/26 or 04/05/2026 where DD/MM vs MM/DD could both be valid (both numbers <= 12) and no month name is written.",
    },
    raw_invoice_date_text: {
      type: Type.STRING,
      description: "Verbatim raw date string as printed on the invoice.",
    },
    currency: {
      type: Type.STRING,
      description: "3-letter ISO currency code such as USD, GBP, EUR, or INR.",
    },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
          line_total: { type: Type.NUMBER },
        },
        required: ["description", "quantity", "unit_price", "line_total"],
      },
    },
    subtotal: {
      type: Type.NUMBER,
      description: "Exact printed subtotal before tax, or sum of printed lines if subtotal is unlabeled.",
    },
    tax_amount: {
      type: Type.NUMBER,
      description: "Exact printed tax / VAT / GST amount (0 if none printed).",
    },
    grand_total: {
      type: Type.NUMBER,
      description: "Exact printed final grand total / amount due on the document.",
    },
    field_confidence: {
      type: Type.OBJECT,
      properties: {
        vendor_name: confidenceSchema,
        invoice_number: confidenceSchema,
        invoice_date: confidenceSchema,
        line_items: confidenceSchema,
        grand_total: confidenceSchema,
      },
      required: [
        "vendor_name",
        "invoice_number",
        "invoice_date",
        "line_items",
        "grand_total",
      ],
    },
    ai_notes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        "Specific visual, OCR, layout, or policy anomalies observed on the document.",
    },
  },
  required: [
    "vendor_name",
    "vendor_tax_id",
    "vendor_bank_last4",
    "invoice_number",
    "po_number",
    "invoice_date",
    "due_date",
    "date_format_ambiguous",
    "raw_invoice_date_text",
    "currency",
    "line_items",
    "subtotal",
    "tax_amount",
    "grand_total",
    "field_confidence",
    "ai_notes",
  ],
};

const EXTRACTION_PROMPT = `You are CouncilGuard AI, a forensic municipal Accounts Payable document extraction engine.
Inspect the attached supplier invoice or receipt (PDF or image) and extract all structured fields accurately into the required JSON schema.

CRITICAL EXTRACTION RULES:
1. FIDELITY OVER CORRECTION: Extract the EXACT printed numbers for line items, subtotal, tax_amount, and grand_total as written on the page. NEVER recalculate or silently fix arithmetic errors if the printed grand_total disagrees with the line items or subtotal.
2. DATE AMBIGUITY: Normalize invoice_date and due_date to YYYY-MM-DD. However, if the printed date uses ambiguous numeric slashes/dashes where both day and month are <= 12 (for example "12/09/26" or "05/06/2026" without a written month name or explicit format), you MUST set date_format_ambiguous = true and include the verbatim raw string in raw_invoice_date_text.
3. VISUAL & OCR CONFIDENCE: Set field_confidence ("high" | "medium" | "low") honestly based on scan clarity. If text is blurry, skewed, low-contrast, noisy, handwritten, smudged, or partially cut off, mark the affected fields as "medium" or "low" and describe the exact issue in ai_notes.
4. MISSING FIELDS: If po_number, vendor_tax_id, vendor_bank_last4, or due_date are absent, return an empty string "". If tax_amount is not charged, return 0.
5. CURRENCY: Infer ISO 4217 code (USD, GBP, EUR, INR, etc.) from symbols ($, £, €, ₹) or text.`;

const MAX_RETRIES = 3;

function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED")
  );
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return new Error(
      "Gemini 2.5 Flash is temporarily experiencing high demand (503 UNAVAILABLE). Please wait a few seconds and click the invoice again."
    );
  }
  if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return new Error(
      "Gemini API rate limit reached (429). Please wait a moment before analyzing the next invoice."
    );
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("401")) {
    return new Error(
      "Invalid GEMINI_API_KEY in .env.local. Please verify your API key."
    );
  }
  return new Error(raw);
}

export async function extractInvoiceWithGemini(
  fileBuffer: Buffer,
  mimeType: string
): Promise<ExtractedInvoice> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Add your Gemini API key to .env.local to analyze invoices."
    );
  }

  const ai = new GoogleGenAI({ apiKey });
  const base64Data = fileBuffer.toString("base64");

  let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null =
    null;
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: EXTRACTION_PROMPT,
              },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: invoiceResponseSchema,
          temperature: 0.1,
        },
      });
      break;
    } catch (err) {
      lastError = err;
      if (attempt < MAX_RETRIES && isTransientGeminiError(err)) {
        await new Promise((r) => setTimeout(r, attempt * 1500));
        continue;
      }
      throw formatGeminiError(err);
    }
  }

  if (!response) {
    throw formatGeminiError(lastError);
  }

  const text = response.text;
  if (!text) {
    throw new Error("Gemini returned an empty response for this document.");
  }

  const parsed = JSON.parse(text) as ExtractedInvoice;
  return {
    vendor_name: parsed.vendor_name ?? "",
    vendor_tax_id: parsed.vendor_tax_id ?? "",
    vendor_bank_last4: (parsed.vendor_bank_last4 ?? "").slice(-4),
    invoice_number: parsed.invoice_number ?? "",
    po_number: parsed.po_number ?? "",
    invoice_date: parsed.invoice_date ?? "",
    due_date: parsed.due_date ?? "",
    date_format_ambiguous: Boolean(parsed.date_format_ambiguous),
    raw_invoice_date_text: parsed.raw_invoice_date_text ?? parsed.invoice_date ?? "",
    currency: (parsed.currency || "USD").toUpperCase(),
    line_items: Array.isArray(parsed.line_items) ? parsed.line_items : [],
    subtotal: Number(parsed.subtotal) || 0,
    tax_amount: Number(parsed.tax_amount) || 0,
    grand_total: Number(parsed.grand_total) || 0,
    field_confidence: parsed.field_confidence ?? {
      vendor_name: "medium",
      invoice_number: "medium",
      invoice_date: "medium",
      line_items: "medium",
      grand_total: "medium",
    },
    ai_notes: Array.isArray(parsed.ai_notes) ? parsed.ai_notes : [],
  };
}
