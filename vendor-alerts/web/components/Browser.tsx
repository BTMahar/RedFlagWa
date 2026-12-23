"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";

// ---- row layout (see lib/data.ts) ----
const IND = 0, END = 1, VAL = 2, AG = 3, NO = 4, VEN = 5, OBJ = 6, DESC = 7, PROC = 8, ROWS = 9, START = 10, CMIN = 11, CCA = 12;
type Row = any[];
type Plan = "demo" | "subscriber";

const COLS = [
  { t: "", w: 62, x: true },
  { t: "Object (spending category)", c: OBJ, w: 280 },
  { t: "Contract description", c: DESC, w: 320 },
  { t: "Current vendor", c: VEN, w: 260 },
  { t: "Amount", c: VAL, w: 130, n: true },
  { t: "Agency", c: AG, w: 280 },
  { t: "Ends", c: END, w: 104, n: true },
];

const SIGNALS = [
  { k: "exp", label: "Expiring contracts", tip: "Contracts ending within the months you pick" },
  { k: "amd", label: "Contract amendments", tip: "Running contracts amended at least once" },
  { k: "nw", label: "New awards / competitors", tip: "Contracts that started in the last 12 months" },
  { k: "mst", label: "Off-contract & master-contract activity", tip: "Running statewide and DES master contracts. Off-contract payments come from Open Checkbook and aren't hooked up yet." },
  { k: "cca", label: "Climate Commitment Act awards", tip: "Vendor's name also appears as a recipient in the state's Climate Commitment Act report" },
] as const;
type SigKey = (typeof SIGNALS)[number]["k"];

// ---- value slider: log scale like the red flags page. 0 = $0, top = no maximum ----
const LO = 1e3, DEC = 5, ST = 1000;
const posToVal = (p: number) => {
  if (p <= 0) return 0;
  if (p >= ST) return Infinity;
  const v = LO * Math.pow(10, (DEC * p) / ST), m = Math.pow(10, Math.floor(Math.log10(v)) - 1);
  return Math.round(v / m) * m;
};

const usd = (n: number | null | undefined) => (n == null ? "" : "$" + Math.round(n).toLocaleString("en-US"));
const ds = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addMonths = (iso: string, n: number) => { const d = new Date(iso + "T00:00:00"); d.setMonth(d.getMonth() + n); return ds(d); };
const longDate = (iso: string) => new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; }
}
function store(key: string, v: unknown) { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage off */ } }

type Filters = { sig: Record<SigKey, boolean>; months: number; cats: string[]; ags: string[]; procs: string[]; lo: number; hi: number; q: string };
const START_FILTERS: Filters = { sig: { exp: true, amd: false, nw: false, mst: false, cca: false }, months: 3, cats: [], ags: [], procs: [], lo: 0, hi: ST, q: "" };
function Group({ k, title, count, open, toggle, children }: { k: string; title: string; count?: string; open: Record<string, boolean>; toggle: (k: string) => void; children: React.ReactNode }) {
  return (
    <div className="grp">
      <button type="button" className="gh" aria-expanded={!!open[k]} onClick={() => toggle(k)}>
        <span className="ar" aria-hidden>{open[k] ? "▼" : "▶"}</span>{title}
        {count ? <span className={"ct" + (count !== "All" ? " on" : "")}>{count}</span> : null}
      </button>
      {open[k] ? <div className="gb">{children}</div> : null}
    </div>
  );
}

function CheckList({ k, items, find, f, setF, agFind, setAgFind }: { k: "cats" | "ags" | "procs"; items: string[]; find?: boolean; f: Filters; setF: React.Dispatch<React.SetStateAction<Filters>>; agFind: string; setAgFind: (v: string) => void }) {
  const flip = (v: string) => setF((p) => ({ ...p, [k]: p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v] }));
  return (
    <>
      <div className="row">
        <button type="button" className="lnk" onClick={() => setF((p) => ({ ...p, [k]: [...items] }))}>Select all</button>
        <button type="button" className="lnk" onClick={() => setF((p) => ({ ...p, [k]: [] }))}>Clear</button>
      </div>
      {find ? <input className="find" type="search" placeholder="Find an agency…" value={agFind} onChange={(e) => setAgFind(e.target.value)} /> : null}
      <div className="list">
        {items.filter((i) => !find || i.toLowerCase().includes(agFind.toLowerCase())).map((i) => (
          <label className="ck" key={i}><input type="checkbox" checked={f[k].includes(i)} onChange={() => flip(i)} />{i}</label>
        ))}
      </div>
    </>
  );
}

// ---- public records request (chapter 42.56 RCW) for the full contract and its renewal terms ----
const RECORDS_DIRECTORY = "https://leg.wa.gov/media/e2za2xis/prolist.htm";
function recordsRequest(r: Row) {
  const ag = r[AG], ven = r[VEN], no = r[NO];
  const subject = `Public records request: ${ven} contract ${no}`;
  const items = [
    `Contract ${no} between ${ag} and ${ven}, including the statement of work or scope of work, all exhibits and attachments, and all amendments and extensions.`,
    `The part of the contract, or of the solicitation it was awarded under, that states the contract term and any renewal or extension options, including how many renewals are allowed and the latest possible end date.`,
    `The solicitation (bid, RFP or RFQ) and award notice this contract came from, if it was competitively bought.`,
    `If this contract or any of its amendments was a sole source or emergency purchase, the sole source filing justification or the emergency purchase documentation, and any Department of Enterprise Services approval.`,
  ];
  const body = `To the Public Records Officer, ${ag}:\n\nUnder the Public Records Act, chapter 42.56 RCW, I request copies of the following records:\n\n` +
    items.map((x, i) => `${i + 1}. ${x}`).join("\n") +
    `\n\nElectronic copies (PDF) sent by email are preferred. If any part of a record is withheld, please name the exemption that applies and release the rest.\n\nThank you,\n[Your name]\n[Your email or mailing address]`;
  return { subject, body };
}

type Officer = { office: string; officer: string; email: string; page: string };
type Records = { source: string; asOf: string; agencies: Record<string, Officer> };

function RecordsRequest({ r, records }: { r: Row; records?: Records }) {
  const rc = records?.agencies?.[r[AG]];
  const dir = records?.source || RECORDS_DIRECTORY;
  const { subject, body } = recordsRequest(r);
  const [msg, setMsg] = useState("");
  const [show, setShow] = useState(false);
  const copy = () => navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`).then(() => setMsg("Request copied. Paste it into an email or the agency's request form."), () => setMsg("Couldn't copy automatically. Select the text below and copy it."));
  const findPage = "https://duckduckgo.com/?q=" + encodeURIComponent(`"${r[AG]}" public records request site:wa.gov`);
  return (
    <div className="req">
      <h3>Get the full contract and its renewal terms</h3>
      <p>The state&apos;s data doesn&apos;t say whether this contract can be renewed again. That&apos;s in the contract itself. Anyone can ask the agency for a copy under Washington&apos;s Public Records Act (chapter 42.56 RCW), and agencies must respond within five business days.</p>
      <div className="rbtns">
        <a className="rb" href={`mailto:${rc?.email ? encodeURIComponent(rc.email) : ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>Email the request</a>
        {rc?.page && /^https?:\/\//i.test(rc.page) ? <a className="rb" href={rc.page} target="_blank" rel="noopener noreferrer">Agency request page</a> : null}
        <button type="button" className="rb" onClick={copy}>Copy request text</button>
        <button type="button" className="rb" onClick={() => setShow((v) => !v)}>{show ? "Hide" : "Show"} the request</button>
      </div>
      {rc ? (
        <p className="small">Goes to <b>{rc.officer || rc.office}</b>{rc.email ? <>, {rc.email}</> : null}, the agency&apos;s public records officer from the <a href={dir} target="_blank" rel="noopener noreferrer">Code Reviser&apos;s directory</a>{records?.asOf ? ` (as of ${records.asOf})` : ""}. “Email the request” opens it in your own email program, and nothing is sent until you send it. Some agencies ask for requests through their own form instead; if so, copy the text and paste it there. Fill in your name and contact details first.</p>
      ) : (
        <p className="small">No records officer is on file for this agency yet. “Email the request” opens it in your own email program with no recipient; find the officer in the <a href={dir} target="_blank" rel="noopener noreferrer">Code Reviser&apos;s directory of public records officers</a>, or <a href={findPage} target="_blank" rel="noopener noreferrer">look up the agency&apos;s request page</a>. Fill in your name and contact details first.</p>
      )}
      {msg ? <p className="small" aria-live="polite">{msg}</p> : null}
      {show ? <pre className="rtext">{`Subject: ${subject}\n\n${body}`}</pre> : null}
    </div>
  );
}

type Saved = { id: string; name: string; filters: Filters; viaEmail: boolean; viaText: boolean; freq: string; created: string };

export default function Browser({ initialPlan, email }: { initialPlan: Plan; email: string }) {
  const [plan, setPlan] = useState<Plan>(initialPlan);
  const [who, setWho] = useState(email);
  const [data, setData] = useState<{ asOf: string; source: string; rows: Row[]; records?: Records } | null>(null);
  const [err, setErr] = useState("");
  const [f, setF] = useState<Filters>(START_FILTERS);
  const [open, setOpen] = useState<Record<string, boolean>>({ signals: true, value: true });
  const [sort, setSort] = useState<{ c: number; d: 1 | -1 }>({ c: VAL, d: -1 });
  const [order, setOrder] = useState<number[]>(COLS.map((_, i) => i));
  const [widths, setWidths] = useState<number[]>(COLS.map((c) => c.w));
  const [limit, setLimit] = useState(1000);
  const [theme, setTheme] = useState("auto");
  const [sideW, setSideW] = useState(300);
  const [detail, setDetail] = useState<{ r: Row; id: number; extra: Record<string, unknown> | null } | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  // remembered settings
  useEffect(() => {
    const o = load<number[]>("wws_colorder_v2", []);
    if (o.length === COLS.length && [...o].sort((a, b) => a - b).every((v, i) => v === i)) setOrder(o);
    const w = load<number[]>("wws_colw_v3", []);
    if (w.length === COLS.length) setWidths(w);
    setTheme(load<string>("wws_theme_v2", "auto"));
    const sw = load<number>("wws_sidew_v1", 300);
    if (sw >= 200 && sw <= 700) setSideW(sw);
  }, []);

  // data for this visitor's plan
  useEffect(() => {
    setData(null); setErr("");
    fetch("/api/contracts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => setData(d))
      .catch(() => setErr("Couldn't load the contract data."));
  }, [plan]);

  const today = data?.asOf ?? ds(new Date());
  const until = addMonths(today, f.months);
  const yearAgo = addMonths(today, -12);
  const lo = posToVal(f.lo), hi = posToVal(f.hi);

  const isExp = (r: Row) => r[END] >= today && r[END] <= until;
  const running = (r: Row) => !r[END] || r[END] >= today;
  const isAmd = (r: Row) => r[ROWS] > 1 && running(r);
  const isNew = (r: Row) => !!r[START] && r[START] >= yearAgo && r[START] <= today;
  const isMst = (r: Row) => r[PROC] === "Statewide / master contract" && running(r);
  const isCca = (r: Row) => !!r[CCA];
  const TESTS: Record<SigKey, (r: Row) => boolean> = { exp: isExp, amd: isAmd, nw: isNew, mst: isMst, cca: isCca };

  const options = useMemo(() => {
    const u = (i: number) => [...new Set((data?.rows ?? []).map((r) => r[i] as string))].filter(Boolean).sort();
    return { cats: u(IND), ags: u(AG), procs: u(PROC) };
  }, [data]);

  const hits = useMemo(() => {
    if (!data) return [];
    const on = SIGNALS.filter((s) => f.sig[s.k]).map((s) => TESTS[s.k]);
    const q = f.q.trim().toLowerCase();
    const cats = new Set(f.cats), ags = new Set(f.ags), procs = new Set(f.procs);
    const out: { r: Row; id: number }[] = [];
    data.rows.forEach((r, id) => {
      if (r[VAL] < lo || r[VAL] > hi) return;
      if (cats.size && !cats.has(r[IND])) return;
      if (ags.size && !ags.has(r[AG])) return;
      if (procs.size && !procs.has(r[PROC])) return;
      if (q && !String(r[DESC]).toLowerCase().includes(q)) return;
      if (on.length ? !on.some((t) => t(r)) : !running(r)) return;
      out.push({ r, id });
    });
    const { c, d } = sort;
    out.sort((a, b) => { const p = a.r[c] ?? "", q2 = b.r[c] ?? ""; return (p < q2 ? -1 : p > q2 ? 1 : 0) * d; });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, f, sort]);

  const total = hits.reduce((s, h) => s + h.r[VAL], 0);
  useEffect(() => setLimit(1000), [f, sort, data]);

  // ---- theme ----
  useEffect(() => {
    const el = document.documentElement;
    if (theme === "auto") el.removeAttribute("data-theme"); else el.setAttribute("data-theme", theme);
  }, [theme]);
  const cycleTheme = () => { const n = theme === "auto" ? "light" : theme === "light" ? "dark" : "auto"; setTheme(n); store("wws_theme_v2", n); try { localStorage.setItem("wws_theme", n); } catch { } };

  // ---- columns: sort, resize, move ----
  const lastResize = useRef(0);
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const clickHead = (ci: number) => {
    const c = COLS[ci].c; if (c == null || Date.now() - lastResize.current < 300) return;
    setSort((s) => (s.c === c ? { c, d: (s.d * -1) as 1 | -1 } : { c, d: c === VAL ? -1 : 1 }));
  };
  const startResize = (e: React.PointerEvent, ci: number) => {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); el.classList.add("on");
    const x0 = e.clientX, w0 = widths[ci];
    const mv = (ev: PointerEvent) => setWidths((w) => { const n = [...w]; n[ci] = Math.max(50, w0 + ev.clientX - x0); return n; });
    const up = () => {
      el.classList.remove("on"); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up);
      lastResize.current = Date.now(); setWidths((w) => { store("wws_colw_v3", w); return w; });
    };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
  };
  const resetWidth = (ci: number) => setWidths((w) => { const n = [...w]; n[ci] = COLS[ci].w; store("wws_colw_v3", n); return n; });
  const drop = (target: number) => {
    const from = dragFrom.current; setOver(null); dragFrom.current = null;
    if (from == null || from === target) return;
    setOrder((o) => { const n = o.filter((x) => x !== from); n.splice(n.indexOf(target), 0, from); store("wws_colorder_v2", n); return n; });
    lastResize.current = Date.now();
  };

  // ---- divider between the side panel and the table ----
  const startSplit = (e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); el.classList.add("on");
    const x0 = e.clientX, w0 = sideW;
    const clamp = (w: number) => Math.max(200, Math.min(700, Math.min(w, window.innerWidth - 360)));
    const mv = (ev: PointerEvent) => setSideW(clamp(w0 + ev.clientX - x0));
    const up = () => { el.classList.remove("on"); el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); setSideW((w) => { store("wws_sidew_v1", w); return w; }); };
    el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up);
  };
  const splitKey = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -20 : e.key === "ArrowRight" ? 20 : 0;
    if (!d) return;
    e.preventDefault();
    setSideW((w) => { const n = Math.max(200, Math.min(700, w + d)); store("wws_sidew_v1", n); return n; });
  };

  // ---- detail ----
  const showDetail = (h: { r: Row; id: number }) => {
    setDetail({ ...h, extra: null });
    dlg.current?.showModal();
    fetch(`/api/contracts/${h.id}`).then((r) => r.json()).then((d) => setDetail((cur) => (cur && cur.id === h.id ? { ...cur, extra: d.detail ?? {} } : cur))).catch(() => { });
  };

  // ---- saved alerts (kept in this browser for now; see app/api/alerts) ----
  const [saved, setSaved] = useState<Saved[]>([]);
  const [alertForm, setAlertForm] = useState({ name: "", viaEmail: true, viaText: false, freq: "daily" });
  const [alertMsg, setAlertMsg] = useState("");
  useEffect(() => setSaved(load<Saved[]>("wws_saved_alerts_v1", [])), []);
  const saveAlert = async () => {
    const name = alertForm.name.trim();
    if (!name) return setAlertMsg("Give this alert a name.");
    if (!alertForm.viaEmail && !alertForm.viaText) return setAlertMsg("Pick email, text or both.");
    const a: Saved = { id: String(Date.now()), name, filters: f, viaEmail: alertForm.viaEmail, viaText: alertForm.viaText, freq: alertForm.freq, created: ds(new Date()) };
    if (plan === "subscriber") {
      const r = await fetch("/api/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(a) });
      if (!r.ok) return setAlertMsg((await r.json().catch(() => ({}))).error || "Couldn't save the alert.");
    }
    const n = [a, ...saved]; setSaved(n); store("wws_saved_alerts_v1", n);
    setAlertForm({ ...alertForm, name: "" });
    setAlertMsg(plan === "subscriber" ? "Saved. Alerts will go out once sending is switched on." : "Saved in this browser. Sign up to have it sent to you.");
  };
  const delAlert = (id: string) => { const n = saved.filter((s) => s.id !== id); setSaved(n); store("wws_saved_alerts_v1", n); };

  // ---- sign-up (placeholder; see app/api/signup) ----
  const [su, setSu] = useState({ company: "", contact: "", email: "", phone: "", viaEmail: true, viaText: false, freq: "daily" });
  const [suErr, setSuErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const signUp = async () => {
    setBusy(true); setSuErr({});
    const r = await fetch("/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(su) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setSuErr(j.errors || { form: "Couldn't sign up." });
    setWho(su.email); setPlan("subscriber"); setOpen((o) => ({ ...o, signup: false }));
  };
  const signOut = async () => { await fetch("/api/signup", { method: "DELETE" }); setWho(""); setPlan("demo"); };

  // ---- sidebar pieces ----
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const pickCount = (a: string[]) => (a.length ? `${a.length} picked` : "All");
  const [agFind, setAgFind] = useState("");
  const gp = { open, toggle };
  const cl = { f, setF, agFind, setAgFind };
  const sigOn = SIGNALS.filter((s) => f.sig[s.k]).length;

  const a = Math.min(f.lo, f.hi), b = Math.max(f.lo, f.hi);
  const setLo = (v: number) => setF((p) => ({ ...p, lo: Math.min(v, p.hi) }));
  const setHi = (v: number) => setF((p) => ({ ...p, hi: Math.max(v, p.lo) }));

  const tableWidth = widths.reduce((s, w) => s + w, 0);

  return (
    <div className="app">
      <header className="top">
        <b>Watch WA Spend</b><span className="sub">Vendor Alerts</span>
        <span className={"plan " + (plan === "subscriber" ? "sub" : "demo")}>{plan === "subscriber" ? "Subscriber · current data" : "Demo · older data"}</span>
        <span className="spacer" />
        {who ? <><span className="sub">{who}</span><button type="button" className="hbtn" onClick={signOut}>Sign out</button></> : null}
        <button type="button" className="hbtn" onClick={cycleTheme} title="Switch light or dark colors">Colors: {theme[0].toUpperCase() + theme.slice(1)}</button>
      </header>
      {plan === "demo" && data ? (
        <div className="banner">
          You&apos;re looking at real Washington State contracts as they stood on <b>{longDate(data.asOf)}</b>, so none of these are still open.{" "}
          <button type="button" onClick={() => setOpen((o) => ({ ...o, signup: true }))}>Sign up</button> to see today&apos;s contracts and get alerts by email or text.
        </div>
      ) : null}

      <div className="body">
        <aside className="side" style={{ width: sideW }} aria-label="Filters, saved alerts and sign-up">
          <Group {...gp} k="signals" title="Alert signals" count={sigOn ? `${sigOn} on` : "All running"}>
            {SIGNALS.map((s) => (
              <div key={s.k}>
                <label className="ck" title={s.tip}><input type="checkbox" checked={f.sig[s.k]} onChange={() => setF((p) => ({ ...p, sig: { ...p.sig, [s.k]: !p.sig[s.k] } }))} />{s.label}</label>
                {s.k === "exp" ? (
                  <select className="mo" aria-label="Expiring within" value={f.months} onChange={(e) => setF((p) => ({ ...p, months: +e.target.value }))}>
                    {[3, 6, 9, 12].map((m) => <option key={m} value={m}>within {m} months</option>)}
                  </select>
                ) : null}
              </div>
            ))}
            <span className="note">Checked signals combine with “or”.</span>
          </Group>

          <Group {...gp} k="value" title="Contract value" count={f.lo === 0 && f.hi === ST ? "All" : "Set"}>
            <span className="out">{lo ? usd(lo) : "$0"} – {hi === Infinity ? "no max" : usd(hi)}</span>
            <div className="dual">
              <span className="track" />
              <span className="fill" style={{ left: `calc(8px + (100% - 16px) * ${a / ST})`, width: `calc((100% - 16px) * ${(b - a) / ST})` }} />
              <input type="range" min={0} max={ST} value={f.lo} onChange={(e) => setLo(+e.target.value)} aria-label="Lowest contract value" style={{ zIndex: f.lo > ST * 0.9 ? 3 : 2 }} />
              <input type="range" min={0} max={ST} value={f.hi} onChange={(e) => setHi(+e.target.value)} aria-label="Highest contract value" />
            </div>
            <div className="ticks" aria-hidden><span style={{ left: 0 }}>$0</span><span style={{ left: "20%" }}>$10K</span><span style={{ left: "40%" }}>$100K</span><span style={{ left: "60%" }}>$1M</span><span style={{ left: "80%" }}>$10M</span><span style={{ left: "100%" }}>No max</span></div>
          </Group>

          <Group {...gp} k="cats" title="Spending categories" count={pickCount(f.cats)}><CheckList {...cl} k="cats" items={options.cats} /></Group>
          <Group {...gp} k="ags" title="Agencies" count={pickCount(f.ags)}><CheckList {...cl} k="ags" items={options.ags} find /></Group>
          <Group {...gp} k="procs" title="Procurement methods" count={pickCount(f.procs)}><CheckList {...cl} k="procs" items={options.procs} /></Group>

          <Group {...gp} k="saved" title="Saved alerts" count={saved.length ? String(saved.length) : undefined}>
            <span className="note">Saves the signals and filters you have set now.</span>
            <input className="txt" placeholder="Alert name, e.g. IT renewals over $50K" value={alertForm.name} onChange={(e) => setAlertForm({ ...alertForm, name: e.target.value })} />
            <span className="sublbl">Send by</span>
            <label className="ck"><input type="checkbox" checked={alertForm.viaEmail} onChange={() => setAlertForm({ ...alertForm, viaEmail: !alertForm.viaEmail })} />Email</label>
            <label className="ck"><input type="checkbox" checked={alertForm.viaText} onChange={() => setAlertForm({ ...alertForm, viaText: !alertForm.viaText })} />Text message</label>
            <span className="sublbl">How often</span>
            <select value={alertForm.freq} onChange={(e) => setAlertForm({ ...alertForm, freq: e.target.value })}>
              <option value="immediate">As soon as it shows up</option><option value="daily">Daily summary</option><option value="weekly">Weekly summary</option>
            </select>
            <button type="button" className="btn" onClick={saveAlert}>Save alert</button>
            {alertMsg ? <span className="note">{alertMsg}</span> : null}
            {saved.map((s) => (
              <div className="saved" key={s.id}>
                <span title={s.name}>{s.name}<br /><small>{[s.viaEmail && "Email", s.viaText && "Text"].filter(Boolean).join(" + ")} · {s.freq}</small></span>
                <button type="button" className="lnk" onClick={() => setF(s.filters)}>Load</button>
                <button type="button" className="lnk" onClick={() => delAlert(s.id)}>Delete</button>
              </div>
            ))}
          </Group>

          <Group {...gp} k="signup" title={plan === "subscriber" ? "Your account" : "Sign up"}>
            {plan === "subscriber" ? (
              <>
                <span className="ok">Signed in as {who}. You&apos;re seeing current contracts.</span>
                <span className="note">Billing and account settings will go here.</span>
                <button type="button" className="btn ghost" onClick={signOut}>Sign out</button>
              </>
            ) : (
              <>
                <span className="note">Get today&apos;s contracts and alerts sent to you. (Placeholder: nothing is charged or stored yet.)</span>
                <span className="sublbl">Company</span>
                <input className="txt" autoComplete="organization" value={su.company} onChange={(e) => setSu({ ...su, company: e.target.value })} />
                {suErr.company ? <span className="err">{suErr.company}</span> : null}
                <span className="sublbl">Contact name</span>
                <input className="txt" autoComplete="name" value={su.contact} onChange={(e) => setSu({ ...su, contact: e.target.value })} />
                <span className="sublbl">Email</span>
                <input className="txt" type="email" autoComplete="email" value={su.email} onChange={(e) => setSu({ ...su, email: e.target.value })} />
                {suErr.email ? <span className="err">{suErr.email}</span> : null}
                <span className="sublbl">Mobile phone (for text alerts)</span>
                <input className="txt" type="tel" autoComplete="tel" value={su.phone} onChange={(e) => setSu({ ...su, phone: e.target.value })} />
                {suErr.phone ? <span className="err">{suErr.phone}</span> : null}
                <span className="sublbl">Send my alerts by</span>
                <label className="ck"><input type="checkbox" checked={su.viaEmail} onChange={() => setSu({ ...su, viaEmail: !su.viaEmail })} />Email</label>
                <label className="ck"><input type="checkbox" checked={su.viaText} onChange={() => setSu({ ...su, viaText: !su.viaText })} />Text message</label>
                {suErr.via ? <span className="err">{suErr.via}</span> : null}
                {suErr.form ? <span className="err">{suErr.form}</span> : null}
                <button type="button" className="btn alt" disabled={busy} onClick={signUp}>{busy ? "Signing up…" : "Sign up"}</button>
              </>
            )}
          </Group>
        </aside>
        <div className="split" role="separator" aria-orientation="vertical" aria-label="Resize the filter panel" aria-valuenow={sideW} aria-valuemin={200} aria-valuemax={700} tabIndex={0}
          title="Drag to resize, double-click to reset" onPointerDown={startSplit} onKeyDown={splitKey}
          onDoubleClick={() => { setSideW(300); store("wws_sidew_v1", 300); }} />

        <main className="main">
          <div className="bar">
            <input type="search" placeholder="Search contract descriptions…" aria-label="Search contract descriptions" value={f.q} onChange={(e) => setF((p) => ({ ...p, q: e.target.value }))} />
            <button type="button" className="hbtn" style={{ color: "var(--blue)", borderColor: "var(--line)" }} onClick={() => setF(START_FILTERS)}>Reset filters</button>
            <span className="sum">{data ? <><b>{hits.length.toLocaleString()}</b> contracts · <b>{usd(total)}</b></> : err || "Loading…"}</span>
          </div>
          <div className="tw">
            <table style={{ width: tableWidth }}>
              <colgroup>{order.map((ci) => <col key={ci} style={{ width: widths[ci] }} />)}</colgroup>
              <thead>
                <tr>
                  {order.map((ci) => {
                    const c = COLS[ci], sortable = c.c != null;
                    return (
                      <th key={ci}
                        className={[c.x ? "x" : "", c.n ? "n" : "", over === ci ? "over" : ""].join(" ")}
                        aria-sort={sortable && sort.c === c.c ? (sort.d > 0 ? "ascending" : "descending") : undefined}
                        draggable={sortable}
                        title={sortable ? "Click to sort, drag to move" : undefined}
                        onClick={() => clickHead(ci)}
                        onDragStart={(e) => { dragFrom.current = ci; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(ci)); }}
                        onDragOver={(e) => { if (sortable && dragFrom.current != null && dragFrom.current !== ci) { e.preventDefault(); setOver(ci); } }}
                        onDragLeave={() => setOver((o) => (o === ci ? null : o))}
                        onDrop={(e) => { e.preventDefault(); drop(ci); }}
                        onDragEnd={() => { setOver(null); dragFrom.current = null; }}
                        style={{ position: "sticky" }}
                      >
                        {c.t}
                        {sortable ? <span className="rz" title="Drag to resize, double-click to reset" draggable={false} onPointerDown={(e) => startResize(e, ci)} onDoubleClick={(e) => { e.stopPropagation(); resetWidth(ci); }} onClick={(e) => e.stopPropagation()} /> : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {hits.slice(0, limit).map((h) => (
                  <tr key={h.id}>
                    {order.map((ci) => {
                      if (ci === 0) return <td key={ci} className="b"><button type="button" onClick={() => showDetail(h)}>Detail</button></td>;
                      const c = COLS[ci], v = c.c === VAL ? usd(h.r[VAL]) : h.r[c.c!];
                      return <td key={ci} className={c.n ? "n" : undefined} title={String(v ?? "")}>{v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {data && !hits.length ? <div className="empty">No contracts match these signals and filters.</div> : null}
            {hits.length > limit ? <div className="empty"><button type="button" className="hbtn" style={{ color: "var(--blue)", borderColor: "var(--blue)", fontSize: 14, padding: "6px 16px" }} onClick={() => setLimit(hits.length)}>Show all {hits.length.toLocaleString()} rows</button></div> : null}
          </div>
          <div className="foot">
            Source: {data?.source ?? "data.wa.gov agency contracts"}{data ? `, as of ${longDate(data.asOf)}` : ""}. Contracts listed at $0 are left out. Spending category is grouped from the state&apos;s object code. End dates are the latest on file, so later extensions may not show.
          </div>
        </main>
      </div>

      <dialog ref={dlg} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
        {detail ? (
          <>
            <div className="dh">
              <div>
                <h2>{detail.r[VEN]}</h2>
                <p>{SIGNALS.filter((s) => TESTS[s.k](detail.r)).map((s) => <span className="sig" key={s.k}>{s.label}</span>)}{detail.r[AG]}</p>
              </div>
              <button type="button" onClick={() => dlg.current?.close()}>Close</button>
            </div>
            <dl>
              {(
                [
                  ["Current vendor", detail.r[VEN]], ["Agency", detail.r[AG]], ["Agency contract number", detail.r[NO]],
                  ["Object (spending category)", detail.r[OBJ]], ["Industry group", detail.r[IND]], ["Contract description", detail.r[DESC]],
                  ["Contract value", usd(detail.r[VAL]) + (detail.r[CMIN] && detail.r[VAL] > detail.r[CMIN] ? ` (up ${Math.round((detail.r[VAL] / detail.r[CMIN] - 1) * 100)}% from ${usd(detail.r[CMIN])})` : "")],
                  ["Start date", detail.r[START]], ["End date", detail.r[END]], ["Procurement method", detail.r[PROC]],
                  ["Filings on record (original + amendments)", detail.r[ROWS]],
                  ["Climate Commitment Act", detail.r[CCA] ? "Vendor name also appears as a CCA recipient" : "No match"],
                  ...Object.entries(detail.extra ?? {}).map(([k, v]) => [k, typeof v === "number" ? usd(v) : v]),
                ] as [string, unknown][]
              ).filter(([, v]) => v !== "" && v != null).map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{String(v)}</dd></Fragment>))}
              {!detail.extra ? <><dt>More fields</dt><dd>Loading…</dd></> : null}
            </dl>
            <RecordsRequest key={detail.id} r={detail.r} records={data?.records} />
          </>
        ) : null}
      </dialog>
    </div>
  );
}
