import { promises as fs } from "fs";
import path from "path";
import type { LedgerEntry } from "./types";

const SEED_LEDGER_PATH = path.join(process.cwd(), "data", "ledger.json");
const TMP_LEDGER_PATH = path.join("/tmp", "councilguard-ledger.json");

const FALLBACK_SEED: LedgerEntry[] = [
  {
    id: "LED-2026-0001",
    vendor_name: "Apex Roadworks Ltd",
    vendor_tax_id: "US-94-3829104",
    vendor_bank_last4: "8841",
    invoice_number: "INV-2026-089",
    po_number: "PO-2026-412",
    invoice_date: "2026-11-18",
    due_date: "2026-12-18",
    currency: "USD",
    subtotal: 3109.09,
    tax_amount: 310.91,
    grand_total: 3420.0,
    status: "PAID",
    triage_decision: "SAFE_TO_APPROVE",
    approved_by: "M. Vance (AP Senior Clerk)",
    approved_at: "2026-11-24T10:15:00.000Z",
    paid_at: "2026-11-25T14:00:00.000Z",
    department: "Public Works & Highways",
    notes: "Asphalt resurfacing patch - Elm Ave & 4th St",
  },
  {
    id: "LED-2026-0002",
    vendor_name: "Midlands Office Supplies",
    vendor_tax_id: "US-31-7740192",
    vendor_bank_last4: "2190",
    invoice_number: "INV-4412",
    po_number: "PO-2026-389",
    invoice_date: "2026-11-22",
    due_date: "2026-12-22",
    currency: "USD",
    subtotal: 782.87,
    tax_amount: 62.63,
    grand_total: 845.5,
    status: "PAID",
    triage_decision: "SAFE_TO_APPROVE",
    approved_by: "S. Patel (AP Clerk)",
    approved_at: "2026-11-27T09:30:00.000Z",
    paid_at: "2026-11-29T16:20:00.000Z",
    department: "Civic Administration",
    notes: "Quarterly toner cartridges & archival paper stock",
  },
  {
    id: "LED-2026-0003",
    vendor_name: "GreenScape Parks Maintenance",
    vendor_tax_id: "US-72-5591033",
    vendor_bank_last4: "6034",
    invoice_number: "GS-2026-104",
    po_number: "PO-2026-445",
    invoice_date: "2026-12-01",
    due_date: "2026-12-31",
    currency: "USD",
    subtotal: 2000.0,
    tax_amount: 150.0,
    grand_total: 2150.0,
    status: "PAID",
    triage_decision: "SAFE_TO_APPROVE",
    approved_by: "M. Vance (AP Senior Clerk)",
    approved_at: "2026-12-03T11:45:00.000Z",
    paid_at: "2026-12-05T15:10:00.000Z",
    department: "Parks & Recreation",
    notes: "Autumn storm tree clearance - Riverside Park",
  },
  {
    id: "LED-2026-0004",
    vendor_name: "CivicIT Cloud Services",
    vendor_tax_id: "US-88-1129485",
    vendor_bank_last4: "4418",
    invoice_number: "INV-8891",
    po_number: "PO-2026-460",
    invoice_date: "2026-12-04",
    due_date: "2027-01-03",
    currency: "USD",
    subtotal: 5740.74,
    tax_amount: 459.26,
    grand_total: 6200.0,
    status: "PAID",
    triage_decision: "SAFE_TO_APPROVE",
    approved_by: "R. Chen (Finance Controller)",
    approved_at: "2026-12-06T14:20:00.000Z",
    paid_at: "2026-12-08T10:00:00.000Z",
    department: "Information Technology",
    notes: "Annual municipal portal hosting & backup tier",
  },
];

// Capture pristine seed data once on cold start so reset works even after local mutations
let initialSeedCache: LedgerEntry[] | null = null;

async function loadInitialSeed(): Promise<LedgerEntry[]> {
  if (initialSeedCache) return JSON.parse(JSON.stringify(initialSeedCache));
  try {
    const raw = await fs.readFile(SEED_LEDGER_PATH, "utf-8");
    const parsed = JSON.parse(raw) as LedgerEntry[];
    // Keep only the first 4 seeded records if ledger already grew prior to server restart
    const seed = parsed.slice(0, 4);
    initialSeedCache = seed.length >= 4 ? seed : FALLBACK_SEED;
  } catch {
    initialSeedCache = FALLBACK_SEED;
  }
  return JSON.parse(JSON.stringify(initialSeedCache));
}

async function writeLedgerFile(entries: LedgerEntry[]): Promise<void> {
  const payload = JSON.stringify(entries, null, 2) + "\n";
  try {
    await fs.writeFile(SEED_LEDGER_PATH, payload, "utf-8");
  } catch {
    // Vercel / read-only serverless container fallback
    await fs.writeFile(TMP_LEDGER_PATH, payload, "utf-8");
  }
}

export async function readLedger(): Promise<LedgerEntry[]> {
  // Check /tmp first if running on read-only serverless where /tmp was written
  try {
    const tmpRaw = await fs.readFile(TMP_LEDGER_PATH, "utf-8");
    return JSON.parse(tmpRaw) as LedgerEntry[];
  } catch {
    // Ignore if /tmp override does not exist
  }

  try {
    const raw = await fs.readFile(SEED_LEDGER_PATH, "utf-8");
    const parsed = JSON.parse(raw) as LedgerEntry[];
    if (!initialSeedCache && parsed.length >= 4) {
      initialSeedCache = JSON.parse(JSON.stringify(parsed.slice(0, 4)));
    }
    return parsed;
  } catch {
    return loadInitialSeed();
  }
}

export async function appendLedgerEntry(entry: LedgerEntry): Promise<LedgerEntry[]> {
  const current = await readLedger();
  const updated = [entry, ...current];
  await writeLedgerFile(updated);
  return updated;
}

export async function resetLedger(): Promise<LedgerEntry[]> {
  const seed = await loadInitialSeed();
  try {
    await fs.unlink(TMP_LEDGER_PATH);
  } catch {
    // Not present
  }
  try {
    await fs.writeFile(SEED_LEDGER_PATH, JSON.stringify(seed, null, 2) + "\n", "utf-8");
  } catch {
    await fs.writeFile(TMP_LEDGER_PATH, JSON.stringify(seed, null, 2) + "\n", "utf-8");
  }
  return seed;
}

export function mergeLedgerSnapshots(
  serverLedger: LedgerEntry[],
  clientSnapshot?: LedgerEntry[]
): LedgerEntry[] {
  if (!Array.isArray(clientSnapshot) || clientSnapshot.length === 0) {
    return serverLedger;
  }
  const byId = new Map<string, LedgerEntry>();
  for (const item of serverLedger) {
    byId.set(item.id, item);
  }
  for (const item of clientSnapshot) {
    if (item && item.id && !byId.has(item.id)) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}
