import { readFile } from "node:fs/promises";
import path from "node:path";

// Row layout (index -> field). Keep in sync with scripts/build_data.py and components/Browser.tsx.
// 0 industry, 1 end, 2 value, 3 agency, 4 contract no, 5 vendor, 6 object, 7 description,
// 8 procurement group, 9 filings on record, 10 start, 11 smallest value on file, 12 CCA name match, 13 detail fields
export type Row = [string, string, number, string, string, string, string, string, string, number, string, number | null, number, Record<string, unknown>?];
export type Dataset = { asOf: string; source: string; rows: Row[] };
export type Plan = "demo" | "subscriber";

const cache: Partial<Record<Plan, Dataset>> = {};

export async function getDataset(plan: Plan): Promise<Dataset> {
  if (!cache[plan]) {
    const file = path.join(process.cwd(), "data", plan === "subscriber" ? "current.json" : "demo.json");
    cache[plan] = JSON.parse(await readFile(file, "utf8")) as Dataset;
  }
  return cache[plan]!;
}

export type Officer = { office: string; officer: string; email: string; page: string };
export type Records = { source: string; asOf: string; agencies: Record<string, Officer> };
let records: Records | null = null;

// Public records officers by agency name, built by scripts/build_data.py.
export async function getRecords(): Promise<Records> {
  if (!records) {
    try { records = JSON.parse(await readFile(path.join(process.cwd(), "data", "records.json"), "utf8")) as Records; }
    catch { records = { source: "https://leg.wa.gov/media/e2za2xis/prolist.htm", asOf: "", agencies: {} }; }
  }
  return records;
}
