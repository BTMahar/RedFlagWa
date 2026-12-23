import { NextResponse } from "next/server";
import { setSession, clearSession, getSession } from "@/lib/session";

// PLACEHOLDER SIGN-UP. Checks the form and signs the visitor in as a subscriber so the
// current data can be tried out. Nothing is stored or charged yet.
// To go live:
//   1. Create the account in Supabase (auth.users plus a "vendors" table for company, contact, phone).
//   2. Start a Stripe Checkout session for STRIPE_PRICE_ID and redirect to it.
//   3. In a Stripe webhook (checkout.session.completed / customer.subscription.updated),
//      mark the vendor as a subscriber, and only then give them the subscriber plan.
export async function POST(req: Request) {
  const f = await req.json().catch(() => ({}));
  const email = String(f.email || "").trim();
  const errors: Record<string, string> = {};
  if (!String(f.company || "").trim()) errors.company = "Company name is required.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address.";
  if (f.viaText && !/^\+?[\d\s().-]{10,}$/.test(String(f.phone || ""))) errors.phone = "Enter a mobile number to get text alerts.";
  if (!f.viaEmail && !f.viaText) errors.via = "Pick at least one way to get alerts.";
  if (Object.keys(errors).length) return NextResponse.json({ errors }, { status: 400 });
  await setSession({ email, plan: "subscriber" });
  return NextResponse.json({ ok: true, plan: "subscriber" });
}

export async function GET() { return NextResponse.json({ session: await getSession() }); }

export async function DELETE() { await clearSession(); return NextResponse.json({ ok: true }); }
