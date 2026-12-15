import { NextResponse } from "next/server";
import { resetLedger } from "@/lib/ledger-store";

export const runtime = "nodejs";

export async function POST() {
  try {
    const entries = await resetLedger();
    return NextResponse.json({
      entries,
      message: "Demo ledger reset to 4 seeded historical council invoices.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to reset ledger.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
