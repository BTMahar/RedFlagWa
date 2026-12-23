import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

// PLACEHOLDER SAVED ALERTS. The browser keeps saved alerts on the visitor's own device for now.
// This route checks the shape of a saved alert so the real version can drop in later:
//   - store it in Supabase (table "alerts": vendor_id, name, filters jsonb, via_email, via_text, frequency)
//   - a daily job (Vercel Cron) runs each alert against the newest data and sends only new matches,
//     by email through Resend and by text through Twilio.
export async function POST(req: Request) {
  const s = await getSession();
  if (!s || s.plan !== "subscriber") return NextResponse.json({ error: "Sign up to have alerts sent to you." }, { status: 401 });
  const a = await req.json().catch(() => null);
  if (!a || !String(a.name || "").trim() || typeof a.filters !== "object") return NextResponse.json({ error: "An alert needs a name and filters." }, { status: 400 });
  if (!a.viaEmail && !a.viaText) return NextResponse.json({ error: "Pick email, text or both." }, { status: 400 });
  return NextResponse.json({ ok: true, stored: "browser-only (placeholder)" });
}
