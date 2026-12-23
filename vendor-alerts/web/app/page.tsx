import Browser from "@/components/Browser";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Page() {
  const s = await getSession();
  return <Browser initialPlan={s?.plan === "subscriber" ? "subscriber" : "demo"} email={s?.email ?? ""} />;
}
