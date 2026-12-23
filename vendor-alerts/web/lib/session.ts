import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Plan } from "./data";

// PLACEHOLDER SESSION. A signed cookie saying who is signed in and on which plan.
// When accounts go live, replace this with Supabase Auth (or similar) and look the plan up
// from the subscriber's Stripe status instead of trusting the sign-up form.
const NAME = "wws_session";
const secret = () => process.env.SESSION_SECRET || "dev-only-secret-change-me";
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

export type Session = { email: string; plan: Plan };

export async function getSession(): Promise<Session | null> {
  const raw = (await cookies()).get(NAME)?.value;
  if (!raw) return null;
  const [body, sig] = raw.split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session; } catch { return null; }
}

export async function setSession(s: Session) {
  const body = Buffer.from(JSON.stringify(s)).toString("base64url");
  (await cookies()).set(NAME, `${body}.${sign(body)}`, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 30 });
}

export async function clearSession() { (await cookies()).delete(NAME); }

export async function currentPlan(): Promise<Plan> { return (await getSession())?.plan === "subscriber" ? "subscriber" : "demo"; }
