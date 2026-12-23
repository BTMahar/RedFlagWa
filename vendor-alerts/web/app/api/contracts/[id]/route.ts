import { NextResponse } from "next/server";
import { getDataset } from "@/lib/data";
import { currentPlan } from "@/lib/session";

// Every field on one contract, for the Detail view. id is the row's position in the list.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const d = await getDataset(await currentPlan());
  const row = d.rows[Number(id)];
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ detail: row[13] ?? {} });
}
