import { NextResponse } from "next/server";
import { getDataset, getRecords } from "@/lib/data";
import { currentPlan } from "@/lib/session";

// List of contracts for the table. Demo visitors get the older data; subscribers get current data.
// Detail fields are left out here and fetched one contract at a time from /api/contracts/[id].
export async function GET() {
  const plan = await currentPlan();
  const [d, records] = await Promise.all([getDataset(plan), getRecords()]);
  return NextResponse.json({ plan, asOf: d.asOf, source: d.source, records, rows: d.rows.map((r) => r.slice(0, 13)) }, { headers: { "Cache-Control": "private, max-age=300" } });
}
