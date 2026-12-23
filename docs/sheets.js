/* The spreadsheet pages. Each page is a small HTML file with <div class="app" data-sheet="pay|con|al|cl">;
   this file draws the left panel, the bar for the selected record, the grid and the detail pane.

   Data (window objects, so the pages also open straight from disk):
     sheet_pay.js, sheet_contracts.js, sheet_detail.js   built by sheets.py (row layouts are explained there)
     sheet_extras.js   records officers and agency websites, from contract_extras.py
     cca_data.js       Climate Commitment Act awards, from cca.py
   Shared with other pages: ai_ask.js (AIAsk), discussion.js (Disc), feedback.js, field_help.js (FieldHelp).

   Red flag cut-offs (K) are applied here, not in the build. A flag means "worth a closer look".
   Paid features: locked() is true when the owner's test switch on admin.html is on in this browser. */
{
const APP = document.querySelector('.app'), cur = APP.dataset.sheet;
const $ = i => document.getElementById(i), qs = s => document.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US'), pct = x => (x * 100).toFixed(x < .1 ? 1 : 0) + '%';
const many = (n, one, more) => n.toLocaleString() + ' ' + (n === 1 ? one : more || one + 's');
const isUrl = u => /^https?:\/\//i.test(String(u || '')), G = q => 'https://www.google.com/search?q=' + encodeURIComponent(q);
const pad = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, today = iso(new Date());
const plus = m => { const d = new Date(); d.setDate(d.getDate() + Math.round(m * 30.44)); return iso(d); };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ymT = s => MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4), ymI = s => +s.slice(0, 4) * 12 + +s.slice(5, 7) - 1;
const get = (k, d) => { try { return JSON.parse(localStorage.getItem('wws_sheet_' + k)) ?? d; } catch { return d; } };
const put = (k, v) => { try { localStorage.setItem('wws_sheet_' + k, JSON.stringify(v)); } catch {} };
const val = p => { if (p <= 0) return 0; if (p >= 1000) return Infinity; const v = 1e3 * 10 ** (6 * p / 1000), m = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; };
const locked = () => get('lock', false) === true;
const CB = 'https://fiscal.wa.gov/Spending/Checkbook', CON_URL = 'https://data.wa.gov/d/sdx6-a8b8', MS_URL = 'https://data.wa.gov/d/n8q6-4twj', SOS = 'https://ccfs.sos.wa.gov/#/AdvancedSearch';

// ---------------------------------------------------------------- red flags
// what each check does and the ordinary reasons it can fire (check numbers skip 4, 5, 11 and 13 on purpose)
const CHECKS = {
  1: { name: 'Paid more than the contract is worth', about: 'Contract-type payments from one agency to one vendor in 2025–27 add up to more than the total value of every contract that agency reported with that vendor (fiscal years 2019–2026). Flagged when the overage is at least the smallest flag amount. The evidence also lists each contract’s own dates with what was paid during them.', why: 'an amendment that raised the value but was not reported, a contract reported under a slightly different vendor name, or work bought through a statewide master contract instead.' },
  2: { name: 'Paid after the contract ended', about: 'Contract-type payments made in months after the latest end date of every contract that agency reported with that vendor, beyond the grace months. Flagged when those payments come to at least the smallest flag amount.', why: 'late invoices for work done before the end date, an extension not yet reported, or a newer contract filed under a different vendor name.' },
  3: { name: 'Big payments with no contract', about: 'Payments for professional services, contracted services, data processing or software come to at least the smallest flag amount, but the agency reported no contract with that vendor in fiscal years 2019–2026.', why: 'the contract is reported under a different vendor name, the purchase went through a statewide master contract, or the contract is older than 2019.' },
  6: { name: 'High non-competitive share', about: 'Share of an agency’s contract dollars (contracts starting July 2025 or later) that were bought without competition: sole source, direct buy, emergency and exception contracts. Client-service, interlocal, grant and revenue contracts are left out of the total. Flagged when the non-competitive dollars are at least the smallest flag amount.', why: 'only one supplier can do the work, emergencies, or many small direct buys that are allowed under the limits.' },
  7: { name: 'Year-end spending surge', about: 'June 2026 (the last month of the fiscal year) compared with the same agency’s average month from July 2025 to May 2026. Flagged when June’s total is at least the smallest flag amount.', why: 'seasonal work, grants and reimbursements paid at year end, disaster spending, or a large purchase planned months ahead.' },
  8: { name: 'New vendor, big money', about: 'A vendor with no payments from any agency in 2023–25 whose payments since July 2025 come to at least the smallest flag amount.', why: 'a new company or joint venture formed for a large project, a company that changed its name, or a contract awarded after open bidding.' },
  9: { name: 'One vendor dominates', about: 'One vendor received at least the chosen share of an agency’s spending in one spending category in fiscal year 2026, and the amount is at least the smallest flag amount.', why: 'a single large system or construction contract, or a category with very few possible suppliers.' },
  12: { name: 'Many amendments', about: 'Contracts with at least the chosen number of amendments in the Agency Contracts data (fiscal years 2023–2026, the years that record amendment numbers), whose largest reported value is at least the smallest flag amount. An amendment reported again in a later year counts once. Each amendment is listed with the agency’s own note. Agencies report amendment amounts differently: some give the contract’s new total, some only the amount added, and some $0. So no growth percentage is calculated.', why: 'a long-running contract extended or renewed year by year, added work approved through normal amendments, routine changes such as new contacts, rates or terms, or an agency that files each budget period as an amendment.' },
  14: { name: 'Vague purpose', about: 'Contracts in the fiscal year 2026 Agency Contracts data whose purpose is only a catch-all spending category starting with “Other” (such as “Other Contractual Services”), with no description of the work in any year reported, and a value of at least the smallest flag amount. Other large contracts with no description aren’t flagged; they get a “No description given” badge in the contract tables.', why: 'the description is in the contract itself but wasn’t entered in the state’s reporting system, the work covers several kinds of services, or the agency’s reporting software leaves that field out.' },
  10: { name: 'Reported sales vs. payments', about: 'What a vendor reported selling to an agency through statewide master contracts in fiscal year 2026 (July 2025–June 2026, built from calendar quarters) compared with what Open Checkbook shows that agency paid the same vendor. Flagged when the difference is at least the smallest flag amount.', why: 'purchases paid by state purchase card or fuel card, which Open Checkbook leaves out, timing differences between quarters and payments, or reporting errors by the vendor.' },
};
const FNAME = { 1: 'Paid more than contract', 2: 'Paid after contract ended', 3: 'Big payments, no contract', 6: 'High non-competitive share', 7: 'Year-end surge', 8: 'New vendor, big money', 9: 'One vendor dominates', 10: 'Sales vs. payments', 12: 'Many amendments', 14: 'Vague purpose' };
const PAYF = [1, 2, 3, 10, 9, 8], WIDEF = [7, 6], CONF = [12, 14];
const DEF = { min: 10000, grace: 3, dom: 50, june: 2, sole: 50, amend: 6, mult: 5 }, K = Object.assign({}, DEF, get('cut', {}));
const CUT = {
  pay: [['min', 'Smallest flag amount ($)', 1000, 1e9, 1000], ['grace', 'Grace months after a contract ends', 0, 12, 1], ['dom', 'One-vendor share (%)', 25, 100, 5], ['june', 'June surge multiple', 1.2, 20, .1], ['sole', 'Non-competitive share (%)', 10, 100, 5]],
  con: [['min', 'Smallest flag amount ($)', 1000, 1e9, 1000], ['amend', 'Many amendments: at least', 3, 50, 1]],
  cl: [['mult', 'Cost per emissions cut: times the median', 2, 100, 1]]
};
// what each flag found: [check number, dollars, sentence]
function pairFlags(f, agency) {
  const o = [], add = (n, a, t) => { if (a >= K.min) o.push([n, a, t]); };
  if (f[1]) add(1, f[1][2], `Paid ${usd(f[1][0])} for contract-type work, ${usd(f[1][2])} more than the ${usd(f[1][1])} total of its ${many(f[1][3], 'reported contract')}.`);
  if (f[2]) { const a = f[2][1].filter(x => ymI(x[0]) > ymI(f[2][0]) + K.grace), t = a.reduce((s, x) => s + x[1], 0); if (a.length) add(2, t, `${usd(t)} paid in ${many(a.length, 'month')} after the last reported contract ended on ${f[2][0]}${K.grace ? ` (plus ${many(K.grace, 'grace month')})` : ''}.`); }
  if (f[3]) add(3, f[3][0], `Paid ${usd(f[3][0])}, mostly for ${f[3][1].toLowerCase()}, with no contract found between this agency and vendor.`);
  if (f[8]) add(8, f[8][0], `No state payments in 2023–25, then ${usd(f[8][0])} since ${ymT(f[8][1])}${f[8][2] > 1 ? `, from ${f[8][2]} agencies together` : ''}.`);
  (f[9] || []).forEach(x => { if (x[3] >= K.dom / 100) add(9, x[1], `Received ${pct(x[3])} of this agency’s ${x[0].toLowerCase()} spending in fiscal year 2026 (${usd(x[1])} of ${usd(x[2])}), among ${x[4]} payees.`); });
  if (f[10]) add(10, Math.abs(f[10][2]), f[10][2] > 0 ? `Vendor reported ${usd(f[10][0])} in master-contract sales in fiscal year 2026, but Open Checkbook shows ${usd(f[10][1])} paid.` : `Open Checkbook shows ${usd(f[10][1])} paid in fiscal year 2026, but the vendor reported only ${usd(f[10][0])} in master-contract sales.`);
  return o;
}
function conFlags(c) {
  const o = [];
  if (c.am >= K.amend && c.val >= K.min) o.push([12, c.val, `${c.am} amendments reported. The contract’s largest reported value is ${usd(c.val)}.`]);
  if (c.vague && c.val >= K.min) o.push([14, c.val, `Worth ${usd(c.val)}, and described only as “${c.pu}”, with no description of the work.`]);
  return o;
}
const names = fl => [...new Set(fl.map(x => FNAME[x[0]]))];
function bucket(t) {   // the state's wording varies by year
  const p = String(t || '').toLowerCase();
  if (!p || p === 'nan' || p === 'none') return 'Type not reported';
  if (/sole.?source/.test(p)) return 'Sole source'; if (/direct.?buy/.test(p)) return 'Direct buy'; if (/emergency/.test(p)) return 'Emergency';
  if (/non.?competitive|exception|exempt|director|direct negotiation/.test(p)) return 'Other non-competitive';
  if (/statewide|master contract|convenience/.test(p)) return 'Statewide or master contract';
  if (/competitive|rfp|rfq|request for|informal solicitation/.test(p)) return 'Competitive';
  if (/interlocal|intergovernmental/.test(p)) return 'Interlocal'; if (/client/.test(p)) return 'Client services'; if (/grant/.test(p)) return 'Grant';
  return 'Other';
}
const BY = ['Competitive', 'Statewide or master contract', 'Sole source', 'Direct buy', 'Emergency', 'Other non-competitive', 'Interlocal', 'Client services', 'Grant', 'Other', 'Type not reported'];

// ---------------------------------------------------------------- sheets and columns
const C = (k, t, w, n) => ({ k, t, w, n }), NM = 'Name match', DM = 'Date match';
const SH = {
  pay: { lo: 500, unit: 'vendor', sum: 'Total paid', cols: [C('v', 'Vendor', 290), C('a', 'Agency', 220), C('no', 'Contracts', 130), C('m', 'Paid since Jul 2025', 155, 1), C('nm', NM, 165, 1), C('dm', DM, 140), C('fl', 'Red flags', 230), C('c', 'Spending category', 220), C('kd', 'Vendor kind', 190)], note: 'A flag means worth a closer look, not proof of wrongdoing.' },
  con: { lo: 500, unit: 'contract', sum: 'Total contract value', cols: [C('no', 'Contract no.', 150), C('v', 'Vendor', 260), C('a', 'Agency', 210), C('d', 'What it’s for', 300), C('m', 'Contract value', 140, 1), C('st', 'Starts', 106, 1), C('e', 'Ends', 110, 1), C('pd', 'Paid to vendor', 140, 1), C('nm', NM, 120, 1), C('dm', DM, 140), C('am', 'Amendments', 110, 1), C('b', 'How it was bought', 190), C('fl', 'Red flags', 190)], note: 'Paid to vendor is all this agency paid the vendor since July 2025, not this contract alone.' },
  al: { lo: 0, unit: 'record', sum: 'Total amount', cols: [C('fl', 'Why it’s here', 190), C('d', 'What it’s for', 320), C('v', 'Current vendor', 250), C('a', 'Agency', 210), C('m', 'Amount', 140, 1), C('e', 'Ends', 110, 1), C('b', 'How it was bought', 190), C('no', 'Contract no.', 150)], note: 'An end date doesn’t mean a new bid. For official bid notices, register in WEBS.' },
  cl: { lo: 0, unit: 'award', sum: 'Total awarded', cols: [C('v', 'Recipient', 270), C('a', 'Agency', 240), C('m', 'Amount', 130, 1), C('ap', 'Budget line', 260), C('d', 'Project description', 340), C('fy', 'Fiscal year', 100, 1), C('pd', 'Paid by agency', 135, 1), C('fl', 'Worth a closer look', 270), C('ac', 'CCA account', 260)], note: 'Many CCA programs aren’t meant to cut emissions directly.' }
};
const S = SH[cur], ks = S.cols.map(c => c.k), so = get(cur + '_o', null);
Object.assign(S, { sort: 'm', dir: -1, cf: {}, w: get(cur + '_w', {}), order: Array.isArray(so) && so.length === ks.length && ks.every(x => so.includes(x)) ? so : ks });
const NMF = ['100', '90 to 99.9', 'No contract found', 'Agency not in the contract data'], NOPAY = 'No payment matched', NODATE = 'No payments in its dates';
const VIEWS = ['No emissions cut reported', 'Benefits not measured', 'High cost per emissions cut', 'Agency paid less than awarded', 'Missing recipient or description'];
const PAYFILE = 'sheet_pay', CONFILE = 'sheet_contracts';

// ---------------------------------------------------------------- page frame
const ck = (g, a) => a.map(x => `<label><input type="checkbox" data-g="${g}" value="${esc(x)}">${esc(x)}<em></em></label>`).join('');
const srch = (p, h = 'Search everything') => `<h2>${h}</h2><input type="search" id="q" placeholder="${p}" aria-label="${h}">`;
const slide = `<h2>Dollar range</h2><div class="val" role="group" aria-label="Dollar range"><output></output><span class="dual"><i></i><i class="fill"></i><input id="lo" type="range" min="0" max="1000" value="${S.lo}" aria-label="Lowest amount"><input id="hi" type="range" min="0" max="1000" value="1000" aria-label="Highest amount"></span></div>`;
const ms = (m, l) => `<div class="ms" data-m="${m}" data-l="${l}"></div>`;
const cuts = CUT[cur] ? `<div class="ms" id="cuts"><button type="button" aria-expanded="false">Flag cut-offs<span></span></button><div class="pn">${CUT[cur].map(c => `<label>${c[1]}<input type="number" data-cut="${c[0]}" min="${c[2]}" max="${c[3]}" step="${c[4]}" value="${K[c[0]]}"></label>`).join('')}<button type="button" class="lk" id="cut0">Reset cut-offs</button></div></div>` : '';
const cmtBox = '<h2>Comments</h2><label><input type="checkbox" id="hascmt">Only records with comments</label>';
const SIDE = {
  pay: srch('Vendor, agency, contract…') + slide + `<h2>Red flags <span>none picked shows every vendor</span></h2>${ck('fl', PAYF.map(n => FNAME[n]))}${ck('fw', WIDEF.map(n => FNAME[n]))}${cuts}<h2>${NM} <span>score out of 100</span></h2>${ck('nm', NMF)}<h2>${DM}</h2>${ck('dm', ['One contract', 'Shared', 'Mixed', 'Outside dates'])}${cmtBox}${ms('a', 'Agency')}${ms('c', 'Spending category')}${ms('kd', 'Vendor kind (guessed)')}`,
  con: srch('Vendor, purpose, number…') + `<h2>Show</h2><label><input type="radio" name="act" value="1" checked>Open now</label><label><input type="radio" name="act" value="0">Open or ended</label>` + slide + `<h2>Red flags</h2>${ck('fl', CONF.map(n => FNAME[n]))}${cuts}<h2>${NM} <span>score out of 100</span></h2>${ck('nm', ['100', '90 to 99.9', NOPAY])}<h2>${DM}</h2>${ck('dm', ['One contract', 'Shared', 'Mixed', NODATE])}${cmtBox}${ms('a', 'Agency')}${ms('b', 'How it was bought')}`,
  al: `<h2>My alerts <span>kept in this browser</span></h2><select id="sv" aria-label="My saved alerts"></select><button type="button" class="lk" id="save">Save this alert</button> <button type="button" class="lk" id="del" hidden>· Delete it</button><label id="newL" hidden><input type="checkbox" id="onlyNew">Only new since last time<em></em></label>` + srch('e.g. software, paving', 'What do you sell?') + `<h2>Watch for</h2><label class="in"><input type="checkbox" id="s1" checked>Ending within <select id="mo" aria-label="Months"><option value="3">3 months</option><option value="6" selected>6 months</option><option value="9">9 months</option><option value="12">12 months</option></select></label><label class="in"><input type="checkbox" id="s2">Amended at least <input type="number" id="am" min="1" max="99" value="6" aria-label="Amendments">times</label><label><input type="checkbox" id="s3">Large payments ($100,000 up)</label><label><input type="checkbox" id="s4">No contract found</label><label><input type="checkbox" id="s5">Climate awards</label>${slide}${cmtBox}${ms('a', 'Agency')}${ms('b', 'How it was bought')}`,
  cl: srch('Recipient, project…') + slide + `<h2>Worth a closer look</h2>${ck('fl', VIEWS)}${cuts}<h2>Fiscal year</h2><div id="fys"></div>${cmtBox}${ms('a', 'Agency')}${ms('ap', 'Budget line')}${ms('ac', 'CCA account')}<h2>Where the money went <span>awards shown</span></h2><div class="barlist" id="went"></div>`
}[cur];
APP.insertAdjacentHTML('beforeend', `<div class="body"><div id="side" class="card" role="group" aria-label="Selections and filters"><button type="button" class="lk" id="clear">Clear all filters</button>${SIDE}</div>
<div class="right"><div id="tools" class="card" role="toolbar" aria-label="Buttons for the selected record"><h2 id="tT">Loading…</h2><button type="button" class="b p" id="bD">See detail</button><a class="b" id="bG" target="_blank" rel="noopener">Search the web</a><button type="button" class="b" id="bA">Investigate with AI</button><button type="button" class="b" id="bC">Discussion</button><button type="button" class="b" id="bR">Records request</button><button type="button" class="b" id="bS">Business record</button><p id="say" role="status"></p></div>
<div class="main card"><div class="gridcol" id="tw" tabindex="0" role="region" aria-label="Records. Up and down arrows move, right arrow opens a row, Enter shows detail."><table id="grid"><colgroup></colgroup><thead></thead><tbody></tbody></table><div class="none" id="none">Loading the state’s records…</div></div>
<aside id="pane" hidden aria-label="Record detail"><div class="h"><h2 id="pT"></h2><button type="button" class="b" id="pX">Close</button></div><div class="ev" id="pB"></div></aside></div></div></div>
<div class="foot"><span id="cnt" role="status"></span><span id="sum"></span><span id="note">${S.note}</span><a href="#about">How this works, sources and legal notice</a><a href="#" data-feedback>Send feedback</a></div>
<dialog id="dlg" aria-labelledby="dT"><h2 id="dT"></h2><div id="dB"></div><button type="button" class="b" id="dX">Close</button></dialog>`);
const MS = {};
function multi(el, items) {
  const set = new Set(), k = el.dataset.m; el.innerHTML = `<button type="button" aria-expanded="false">${el.dataset.l}<span></span></button><div class="pn">${items.length > 12 ? `<input type="search" placeholder="Find…" aria-label="Find ${el.dataset.l}">` : ''}<div class="opts"></div></div>`;
  const b = el.querySelector('button'), o = el.querySelector('.opts'), q = el.querySelector('input');
  const list = () => { const f = (q?.value || '').toLowerCase(); o.innerHTML = items.filter(i => i.toLowerCase().includes(f)).map(i => `<label><input type="checkbox" value="${esc(i)}" ${set.has(i) ? 'checked' : ''}>${esc(i)}</label>`).join(''); };
  const head = () => b.querySelector('span').textContent = !set.size ? 'All' : set.size === 1 ? [...set][0] : set.size + ' picked';
  if (q) q.oninput = e => { e.stopPropagation(); list(); };
  o.onchange = e => { e.stopPropagation(); e.target.checked ? set.add(e.target.value) : set.delete(e.target.value); head(); apply(); };
  list(); head(); MS[k] = { set, put(a) { set.clear(); a.forEach(x => set.add(x)); list(); head(); } };
}
$('side').addEventListener('click', e => { const b = e.target.closest('.ms>button'); if (b) b.setAttribute('aria-expanded', b.parentNode.classList.toggle('open')); });
const picked = g => new Set(qa(`[data-g=${g}]:checked`).map(x => x.value));

// ---------------------------------------------------------------- data
const files = {};
const need = f => files[f] ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = f + '.js'; s.onload = ok; s.onerror = () => { delete files[f]; no(new Error(f)); }; document.head.appendChild(s); });
let PAY = null, CON = null, WIDE = [], CCA = null, AG = [], X = {}, META = {};
const siteOf = a => X.agency_sites && isUrl(X.agency_sites[a]) ? X.agency_sites[a] : (window.CCA_DATA?.agency_sites || {})[a];
const agLink = a => `<a href="${esc(isUrl(siteOf(a)) ? siteOf(a) : G(`"${a}" site:wa.gov`))}" target="_blank" rel="noopener">${isUrl(siteOf(a)) ? 'Agency website' : 'Find agency website'}</a>`;
const band = p => p.s >= 100 ? '100' : p.s >= META.match_at ? '90 to 99.9' : p.h === 5 ? NMF[3] : NMF[2];
const dmOf = q => { if (!q) return ''; const t = [['One contract', q[1]], ['Shared', q[3]], ['Outside dates', q[5]]].filter(x => x[1]); return t.length === 1 ? t[0][0] : t.length ? 'Mixed' : ''; };
async function loadPay() {
  if (PAY) return; await need(PAYFILE); if (PAY) return;
  const D = window.SHEET_PAY, T = D.t; META = D.meta; AG = T.ag;
  WIDE = D.wide.map(w => w[0] === 6 ? { n: 6, a: AG[w[1]], total: w[2], m: w[3], share: w[4], nn: w[5], nc: w[6], types: w[7] } : { n: 7, a: AG[w[1]], m: w[2], avg: w[3], ratio: w[4] });
  PAY = D.vendors.map((r, i) => {
    const v = { k: 'v', id: 'v' + i, v: r[0], vk: r[1], kd: T.kind[r[2]], site: r[3] };
    v.ags = r[4].map((p, j) => { const a = { k: 'a', id: `v${i}a${j}`, v: r[0], vk: r[1], kd: v.kd, site: r[3], a: AG[p[0]], m: p[1], c: p[2].map(x => T.cat[x]).join(', '), cs: p[2].map(x => T.cat[x]), s: p[3], h: p[4], how: T.how[p[4]], mv: p[5] || (p[3] >= META.match_at ? r[0] : ''), q: p[6] || null, ids: p[7], live: p[8], f: p[9] };
      a.bd = band(a); a.nm = a.s >= META.match_at ? String(a.s) : a.h === 5 ? 'Not in data' : 'No contract'; a.dm = dmOf(a.q); a.no = a.ids.length ? many(a.ids.length, 'contract') : ''; a.kids = a.ids.length ? pairKids : null; return a; });
    return v; });
  reflag();
}
async function loadCon() {
  if (CON) return; await loadPay(); await need(CONFILE); if (CON) return; const D = window.SHEET_CONTRACTS, T = D.t;
  CON = D.rows.map((r, i) => {
    const p = r[13] ? r[13].map(x => PAY[x[0]].ags[x[1]]) : null, q = r[12] || null, c = { k: 'c', id: 'c' + i, no: r[0], v: r[1], a: AG[r[2]], st: r[3], e: r[4] === 'open' ? 'No end date' : r[4], m: r[5], val: r[5], ty: T.type[r[6]], pu: T.purpose[r[7]], ds: r[8], d: r[8] || T.purpose[r[7]], am: r[9] || '', vague: r[10], fy: r[11], q, p, kids: conKids };
    c.b = bucket(c.ty); c.s = p ? Math.max(...p.map(x => x.s)) : 0; c.nm = p ? String(c.s) : 'No payment'; c.bd = p ? c.s >= 100 ? '100' : '90 to 99.9' : NOPAY; c.pd = p ? p.reduce((s, x) => s + x.m, 0) : '';
    c.dm = !p ? '' : q[1] && q[3] ? 'Mixed' : q[1] ? 'One contract' : q[3] ? 'Shared' : NODATE; return c; });
  reflag();
}
function reflag() {
  if (PAY) PAY.forEach(v => v.ags.forEach(a => { a.fx = pairFlags(a.f, a.a); a.fa = names(a.fx); a.fl = a.fa.join(', '); }));
  if (CON) CON.forEach(c => { c.fx = conFlags(c); c.fa = names(c.fx); c.fl = c.fa.join(', '); });
}
const NOTCOL = /not\s*collected/i, unk = v => !v || NOTCOL.test(v), HIDDEN = 'Individual (name withheld)';
async function loadCca() {
  if (CCA) return; await need('cca_data'); if (CCA) return; const R = window.CCA_DATA.rows, med = {}, grp = {}, gk = r => r.ag + '|' + r.rec + '|' + r.fy;
  R.forEach(r => { if (r.ghg > 0 && r.amt > 0) (med[r.ap] ??= []).push(r.amt / r.ghg); if (typeof r.cbag === 'number') grp[gk(r)] = (grp[gk(r)] || 0) + r.amt; });
  for (const k in med) { const a = med[k].sort((x, y) => x - y), n = a.length; med[k] = { n, m: n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2 }; }
  CCA = R.map(r => ({ k: 'r', id: 'r' + r.id, v: r.rec || '(No recipient named)', a: r.ag || 'Agency not reported', m: r.amt, ap: r.ap || 'Not reported', d: r.desc || '', fy: r.fy || '', ac: r.ac || 'Not reported', pd: typeof r.cbag === 'number' ? r.cbag : '', r, med: med[r.ap], grp: grp[gk(r)], ratio: r.ghg > 0 && r.amt > 0 && med[r.ap]?.n >= 5 ? (r.amt / r.ghg) / med[r.ap].m : 0, e: '', b: '', no: '' }));
  reaward();
}
function reaward() { CCA?.forEach(w => { const r = w.r; w.fa = [!(r.ghg > 0), unk(r.cr) && unk(r.fg) && unk(r.ea), w.ratio >= K.mult, typeof r.cbag === 'number' && r.cbname && !r.cbpart && w.grp > r.cbag, !r.rec || (!r.desc && r.rec !== HIDDEN)].map((y, i) => y ? VIEWS[i] : '').filter(Boolean); w.fl = w.fa.join(', '); w.fx = []; }); }

// ---------------------------------------------------------------- rows inside a row
const barRow = (id, h) => ({ k: 'b', id: id + 'b', h });
function pairKids() {
  if (!CON) return [barRow(this.id, 'Loading contracts…')];
  return [barRow(this.id, `Contracts ${esc(this.a)} has with this vendor <a class="b" href="contracts.html?${new URLSearchParams({ v: CON[this.ids[0]].v, a: this.a })}">Show on the Contracts sheet</a> <a class="b" href="${CON_URL}" target="_blank" rel="noopener">State contract data</a>`),
    ...this.ids.map(i => { const c = CON[i]; return Object.assign(Object.create(c), { id: this.id + 'c' + i, m: c.q ? c.q[0] + c.q[2] : 0, kids: null, c: '', kd: '', up: this }); })];
}
function conKids() {
  if (!this.p) return [barRow(this.id, 'No payments found from this agency to this vendor since July 2025.')];
  const q = this.q, p0 = this.p[0], R = (t, d, n, m, dm) => ({ k: 's', id: this.id + t, v: this.p.map(x => x.v).join('; '), a: this.a, d, pd: m, m: '', dm, no: n ? many(n, 'month') : '', up: this });
  const o = [barRow(this.id, `Payments to this vendor since July 2025 <a class="b" href="index.html?${new URLSearchParams({ v: p0.v, a: this.a })}">Show on Vendor payments</a> <a class="b" href="${CB}" target="_blank" rel="noopener">Open Checkbook</a>`)];
  if (q[1]) o.push(R('x', 'Paid while only this contract was open', q[1], q[0], 'One contract')); if (q[3]) o.push(R('y', 'Paid while other contracts were open too', q[3], q[2], 'Shared'));
  const out = this.p.reduce((s, x) => s + (x.q ? x.q[4] : 0), 0), rest = this.pd - q[0] - q[2] - out;
  if (Math.abs(rest) > 5) o.push(R('z', 'Paid outside this contract’s dates, under other contracts', 0, rest, 'Other contract')); if (Math.abs(out) > 5) o.push(R('w', 'Paid when no contract was open', Math.max(...this.p.map(x => x.q ? x.q[5] : 0)), out, 'Outside dates'));
  return o;
}
function venKids() { return this.one ? this.one.kids.call(this.one) : this.ags; }

// ---------------------------------------------------------------- filter, sort, count
let hits = [], vis = [], open = new Set(), sel = -1, run = 0, last = '', NEW = null;
const num = (f, v) => { const m = /^\s*([<>])=?\s*\$?([\d,.]+)\s*([kmb]?)/i.exec(f); if (m) { const n = +m[2].replace(/,/g, '') * ({ k: 1e3, m: 1e6, b: 1e9 }[m[3].toLowerCase()] || 1), x = parseFloat(v); return isNaN(x) ? false : m[1] === '>' ? x >= n : x <= n; } return String(v).includes(f.replace(/[$,]/g, '')); };
const colOK = (r, k) => { const f = S.cf[k]; if (!f) return true; const v = r[k] ?? ''; return ['m', 'pd', 'am'].includes(k) || k === 'nm' && /[<>]/.test(f) ? num(f, v) : String(v).toLowerCase().includes(f.toLowerCase()); };
const cKey = c => 'contract:' + c.a + '|' + c.no, count = k => window.Disc ? Disc.count(k) : 0;
function threads(r) {   // the discussion threads that belong to a record, its own first
  if (r.k === 'r') return ['award:' + r.r.id]; if (r.k === 'w') return ['agency:' + r.a]; if (r.k === 'c') return [cKey(r)]; if (r.k === 's') return threads(r.up);
  const p = r.k === 'v' ? r.ags : [r];
  return [...(r.k === 'v' && !r.one ? [`vendor:*|${r.vk}`] : []), ...p.map(x => `vendor:${x.a}|${x.vk}`), ...(CON ? p.flatMap(x => x.ids.map(i => cKey(CON[i]))) : [])];
}
const cmts = r => threads(r).reduce((s, k) => s + count(k), 0);
async function apply() {
  const me = ++run, L = $('lo'), H = $('hi');
  if (+L.value > +H.value) { document.activeElement === L ? L.value = H.value : H.value = L.value; }
  L.style.zIndex = L.value > 900 ? 3 : 2; const a = +L.value, b = +H.value, fi = qs('.fill'); fi.style.left = `calc(8px + (100% - 16px)*${a / 1000})`; fi.style.width = `calc((100% - 16px)*${(b - a) / 1000})`;
  const lo = a <= 0 ? -Infinity : val(a), hi = val(b), inR = m => m >= lo && m <= hi; qs('.val output').textContent = a <= 0 ? hi === Infinity ? 'Any amount' : 'Up to ' + usd(hi) : usd(lo) + ' to ' + (hi === Infinity ? 'no max' : usd(hi));
  const q = $('q').value.toLowerCase(), used = Object.keys(S.cf).filter(k => S.cf[k]), words = cur === 'al' ? q.split(',').map(x => x.trim()).filter(Boolean) : q.trim() ? [q.trim()] : [];
  try { if (cur === 'cl') await loadCca(); else if (cur === 'pay') { await loadPay(); if (words.length || S.cf.no) await loadCon(); } else await loadCon(); if (cur === 'al' && $('s5').checked) await loadCca(); }
  catch { if (me === run) { $('none').hidden = false; $('none').textContent = 'Couldn’t load the records. Reload the page to try again.'; $('tT').textContent = 'No records'; } return; }
  if (me !== run) return;
  const hit = t => { if (!words.length) return true; t = t.toLowerCase(); return words.some(k => t.includes(k)); }, A = MS.a.set, cnt = {}, tally = (g, x) => { const k = g + '|' + x; cnt[k] = (cnt[k] || 0) + 1; }, talk = $('hascmt').checked, ok = r => used.every(k => colOK(r, k));
  if (cur === 'pay') {
    const fl = picked('fl'), fw = picked('fw'), nm = picked('nm'), dm = picked('dm'), cat = MS.c.set, kd = MS.kd.set, PK = ['a', 'c', 'no', 'nm', 'dm', 'fl'], pu = used.filter(k => PK.includes(k)), vu = used.filter(k => !PK.includes(k)); hits = [];
    if (!fw.size || fl.size) for (const v of PAY) {
      if (kd.size && !kd.has(v.kd)) continue;
      const base = v.ags.filter(x => (!A.size || A.has(x.a)) && (!cat.size || x.cs.some(y => cat.has(y))) && (!words.length || hit([v.v, x.a, x.mv, ...x.ids.map(i => CON[i].no + ' ' + CON[i].d)].join(' ')))); if (!base.length) continue;
      const okF = x => !fl.size || x.fa.some(f => fl.has(f)), okN = x => !nm.size || nm.has(x.bd), okD = x => !dm.size || dm.has(x.dm);
      if (inR(base.reduce((s, x) => s + x.m, 0))) { new Set(base.filter(x => okN(x) && okD(x)).flatMap(x => x.fa)).forEach(f => tally('fl', f)); new Set(base.filter(x => okF(x) && okD(x)).map(x => x.bd)).forEach(f => tally('nm', f)); new Set(base.filter(x => okF(x) && okN(x)).map(x => x.dm)).forEach(f => tally('dm', f)); }
      const ags = base.filter(x => okF(x) && okN(x) && okD(x) && pu.every(k => k === 'no' ? x.ids.some(i => CON[i].no.toLowerCase().includes(S.cf.no.toLowerCase())) : colOK(x, k))); if (!ags.length) continue;
      const m = ags.reduce((s, x) => s + x.m, 0); if (!inR(m)) continue;
      const one = ags.length === 1 ? ags[0] : null, mt = ags.filter(x => x.s >= META.match_at), sc = mt.map(x => x.s), mn = Math.min(...sc), mx = Math.max(...sc), ds = [...new Set(ags.map(x => x.dm).filter(Boolean))], n = ags.reduce((s, x) => s + x.ids.length, 0);
      const r = { k: 'v', id: v.id, v: v.v, vk: v.vk, kd: v.kd, site: v.site, ags, m, one, a: one ? one.a : many(ags.length, 'agency', 'agencies'), no: n ? many(n, 'contract') : '', c: one ? one.c : [...new Set(ags.flatMap(x => x.cs))].join(', '), fa: [...new Set(ags.flatMap(x => x.fa))],
        nm: one ? one.nm : !mt.length ? 'No contract' : mt.length < ags.length ? `${mt.length} of ${ags.length} matched` : mn === mx ? String(mn) : `${mn} to ${mx}`, ns: mt.length ? mn - (mt.length < ags.length ? 50 : 0) : -1, dm: ds.length === 1 ? ds[0] : ds.length ? 'Mixed' : '', kids: one ? one.kids && venKids : venKids };
      r.fl = r.fa.join(', '); if (vu.every(k => colOK(r, k)) && (!talk || cmts(r))) hits.push(r);
    }
    WIDE.forEach((w, i) => { if (w.n === 6 ? !(w.share >= K.sole / 100) : !(w.ratio >= K.june)) return; if (w.m < K.min || !inR(w.m)) return; tally('fw', FNAME[w.n]); if (!fw.has(FNAME[w.n]) || A.size && !A.has(w.a)) return;
      const t = w.n === 6 ? `${pct(w.share)} of this agency’s ${usd(w.total)} in new contracts was bought without competition (${w.nn} of ${w.nc} contracts).` : `June 2026 spending was ${w.ratio} times this agency’s average month (${usd(w.avg)}).`;
      const r = { k: 'w', id: 'w' + i, v: 'All vendors, agency-wide', a: w.a, m: w.m, fl: FNAME[w.n], fa: [FNAME[w.n]], fx: [[w.n, w.m, t]], w, nm: '', dm: '', no: '', c: '', kd: '' }; if (ok(r) && (!talk || cmts(r))) hits.push(r); });
  } else if (cur === 'con') {
    const act = qs('[name=act]:checked').value === '1', fl = picked('fl'), nm = picked('nm'), dm = picked('dm'), by = MS.b.set;
    hits = CON.filter(r => { if (!inR(r.m) || act && !(r.e >= today || !r.e) || A.size && !A.has(r.a) || by.size && !by.has(r.b) || !hit([r.no, r.v, r.a, r.d, r.pu].join(' ')) || !ok(r) || talk && !cmts(r)) return false;
      const f = !fl.size || r.fa.some(x => fl.has(x)), n = !nm.size || nm.has(r.bd), d = !dm.size || dm.has(r.dm); if (n && d) r.fa.forEach(x => tally('fl', x)); if (f && d) tally('nm', r.bd); if (f && n) tally('dm', r.dm); return f && n && d; });
  } else if (cur === 'al') {
    const on = [1, 2, 3, 4, 5].map(i => $('s' + i).checked), end = plus(+$('mo').value), am = Math.max(1, +$('am').value || 1), by = MS.b.set, out = [];
    const add = (r, g, t, extra) => { if (g.length && inR(r.m) && (!A.size || A.has(r.a)) && (!by.size || by.has(r.b)) && hit(t)) { const x = Object.assign(Object.create(r), extra, { fl: g.join(', ') }); if (ok(x) && (!talk || cmts(r))) out.push(x); } };
    if (on[0] || on[1]) CON.forEach(r => { const g = []; if (on[0] && r.e >= today && r.e <= end) g.push('Ends soon'); if (on[1] && r.am >= am) g.push(r.am + ' amendments'); add(r, g, [r.v, r.a, r.d, r.pu, r.ty].join(' ')); });
    if (on[2] || on[3]) PAY.forEach(v => v.ags.forEach(x => { const g = []; if (on[2] && x.m >= 1e5) g.push('Large payments'); if (on[3] && x.bd === NMF[2]) g.push('No contract found'); if (g.length) add(x, g, [x.v, x.a, x.c].join(' '), { d: 'Payments: ' + x.c, no: '', e: '', b: '' }); }));
    if (on[4]) CCA.forEach(w => add(w, ['Climate award'], [w.v, w.a, w.ap, w.d].join(' '), { d: w.ap + (w.d ? ': ' + w.d : '') }));
    hits = out; const nw = NEW && hits.filter(r => NEW.has(stamp(r))); $('newL').hidden = !NEW; $('newL').querySelector('em').textContent = nw ? nw.length.toLocaleString() : ''; if (nw) { nw.forEach(r => r.fl = 'New · ' + r.fl); if ($('onlyNew').checked) hits = nw; }
  } else {
    const fl = picked('fl'), fy = picked('fy'), ap = MS.ap.set, ac = MS.ac.set;
    hits = CCA.filter(r => { if (!inR(r.m) || A.size && !A.has(r.a) || ap.size && !ap.has(r.ap) || ac.size && !ac.has(r.ac) || !hit([r.v, r.a, r.ap, r.d].join(' ')) || !ok(r) || talk && !cmts(r)) return false; const f = !fl.size || r.fa.some(x => fl.has(x)), y = !fy.size || fy.has(r.fy); if (y) r.fa.forEach(x => tally('fl', x)); if (f) tally('fy', r.fy); return f && y; });
    const by = k => { const g = {}; hits.forEach(r => g[r[k]] = (g[r[k]] || 0) + r.m); const t = Object.entries(g).sort((x, y) => y[1] - x[1]).slice(0, 5), mx = Math.max(1, t[0]?.[1] || 1); return t.map(([n, m]) => `<div><span>${esc(n)}</span><span>${usd(m)}</span></div><i style="width:${Math.max(1, 100 * m / mx)}%"></i>`).join(''); };
    $('went').innerHTML = hits.length ? `<strong>Budget lines</strong>${by('ap')}<p></p><strong>Agencies</strong>${by('a')}` : 'Nothing to show.';
  }
  qa('[data-g]').forEach(x => x.parentNode.querySelector('em').textContent = (cnt[x.dataset.g + '|' + x.value] || 0).toLocaleString());
  const k = S.sort === 'nm' && cur === 'pay' ? 'ns' : S.sort, d = S.dir, N = ['m', 'pd', 'am', 'ns', 'nm'].includes(k);
  hits.sort((x, y) => { let p = x[k] ?? '', r = y[k] ?? ''; if (N) { p = p === '' ? NaN : parseFloat(p); r = r === '' ? NaN : parseFloat(r); if (isNaN(p) || isNaN(r)) return isNaN(p) === isNaN(r) ? y.m - x.m : isNaN(p) ? 1 : -1; return (p - r) * d || y.m - x.m; } if (p === '' || r === '') return p === r ? 0 : p === '' ? 1 : -1; return (p < r ? -1 : p > r ? 1 : 0) * d || y.m - x.m; });
  const tot = hits.reduce((s, r) => s + (r.m || 0), 0); $('cnt').innerHTML = `<b>${hits.length.toLocaleString()}</b> ${S.unit}${hits.length === 1 ? '' : 's'}`;
  $('sum').innerHTML = `${S.sum}: <b>${usd(tot)}</b>` + (cur === 'cl' && tot > 0 ? ` · no emissions cut reported: <b>${Math.round(100 * hits.filter(r => !(r.r.ghg > 0)).reduce((s, r) => s + r.m, 0) / tot)}%</b> of the dollars` : '');
  $('none').hidden = !!hits.length; $('none').textContent = 'No records fit. Try a wider dollar range or clear a filter.';
  $('tw').scrollTop = 0; flat(); sel = vis.length ? 0 : -1; pickd(); last = ''; draw();
}
function flat() { vis = []; const go = (r, lv) => { r.lv = lv; vis.push(r); if (r.kids && open.has(r.id)) r.kids().forEach(x => x.k === 'b' ? vis.push(Object.assign(x, { lv: lv + 1 })) : go(x, lv + 1)); }; hits.forEach(r => go(r, 0)); }

// ---------------------------------------------------------------- grid (only the rows on screen are drawn)
const RH = 30, cols = () => (locked() ? ks : S.order).map(k => S.cols.find(c => c.k === k)), wd = c => locked() ? c.w : S.w[c.k] || c.w;
function cell(r, c) {
  let v = r[c.k] ?? '', k = ''; if (c.k === 'm' || c.k === 'pd') v = v === '' ? '' : usd(v);
  if (c.k === 'nm') k = /^100$/.test(v) ? 'ok' : /^No/.test(v) ? 'no' : 'mid'; else if (c.k === 'dm') k = v === 'One contract' ? 'ok' : v === 'Outside dates' ? 'no' : v ? 'mid' : ''; else if (c.k === 'fl') k = 'fl';
  return `<td class="${c.n ? 'n ' : ''}${k}" title="${esc(v)}">${esc(v)}</td>`;
}
function draw() {
  const tw = $('tw'), a = Math.max(0, Math.floor(tw.scrollTop / RH) - 10), z = Math.min(vis.length, a + Math.ceil(tw.clientHeight / RH) + 22), key = a + '|' + z + '|' + sel + '|' + vis.length; if (key === last) return; last = key;
  const cs = cols(), n = cs.length + 1; let h = `<tr class="sp"><td colspan="${n}" style="height:${a * RH}px"></td></tr>`;
  for (let i = a; i < z; i++) { const r = vis[i]; if (r.k === 'b') { h += `<tr class="bar d${r.lv}"><td colspan="${n}"><div>${r.h}</div></td></tr>`; continue; }
    const o = open.has(r.id); h += `<tr data-i="${i}" class="l${r.lv}${i === sel ? ' on' : ''}"><td class="x" style="padding-left:${r.lv * 12}px">${r.kids ? `<button type="button" tabindex="-1" aria-label="${o ? 'Close' : 'Open'} this row" aria-expanded="${o}">${o ? '▾' : '▸'}</button>` : ''}</td>${cs.map(c => cell(r, c)).join('')}</tr>`; }
  qs('#grid tbody').innerHTML = h + `<tr class="sp"><td colspan="${n}" style="height:${(vis.length - z) * RH}px"></td></tr>`;
}
let raf; $('tw').addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }); addEventListener('resize', () => { last = ''; draw(); });
let drag = null, rz = 0;
function head() {
  const cs = cols(), cg = qs('#grid colgroup'), th = qs('#grid thead'), fit = () => $('grid').style.width = 52 + cs.reduce((a, c) => a + wd(c), 0) + 'px';
  cg.innerHTML = '<col style="width:52px">' + cs.map(c => `<col style="width:${wd(c)}px">`).join(''); fit();
  th.innerHTML = '<tr><th><span class="vh">Open</span></th>' + cs.map(c => `<th scope="col" data-c="${c.k}" tabindex="0" draggable="true" class="${c.n ? 'n' : ''}" title="${esc((window.FieldHelp ? FieldHelp.describe(c.t) : '') || c.t)} Click to sort, drag to move." ${S.sort === c.k ? `aria-sort="${S.dir > 0 ? 'ascending' : 'descending'}"` : ''}><span class="t">${c.t}</span><span class="rz"></span></th>`).join('') + '</tr><tr class="fr"><td></td>' + cs.map(c => `<td class="${c.n ? 'n' : ''}"><input data-k="${c.k}" value="${esc(S.cf[c.k] || '')}" placeholder="${c.k === 'm' || c.k === 'pd' ? 'e.g. >500k' : c.k === 'nm' ? 'e.g. <100' : 'Filter'}" aria-label="Filter ${esc(c.t)}"></td>`).join('') + '</tr>';
  qa('th[data-c]', th).forEach((t, i) => {
    const c = cs[i], go = () => { if (Date.now() - rz < 300) return; S.dir = S.sort === c.k ? -S.dir : c.n ? -1 : 1; S.sort = c.k; head(); apply(); };
    t.onclick = go; t.onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); go(); } }; const g = t.querySelector('.rz'); g.onclick = e => e.stopPropagation();
    g.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); if (locked()) { rz = Date.now(); return sell('Resizing columns is for subscribers.'); } t.draggable = false; g.setPointerCapture(e.pointerId); g.classList.add('on'); const x = e.clientX, w = wd(c);
      g.onpointermove = v => { S.w[c.k] = Math.max(60, w + v.clientX - x); cg.children[i + 1].style.width = S.w[c.k] + 'px'; fit(); };
      g.onpointerup = () => { g.onpointermove = g.onpointerup = null; g.classList.remove('on'); t.draggable = true; rz = Date.now(); put(cur + '_w', S.w); }; };
    t.ondragstart = e => { if (locked()) { e.preventDefault(); return sell('Moving columns is for subscribers.'); } drag = c.k; t.classList.add('drag'); e.dataTransfer.setData('text/plain', c.k); };
    t.ondragend = () => { drag = null; qa('.drag,.over', th).forEach(x => x.classList.remove('drag', 'over')); };
    t.ondragover = e => { if (!drag || drag === c.k) return; e.preventDefault(); qa('.over', th).forEach(x => x.classList.remove('over')); t.classList.add('over'); };
    t.ondrop = e => { e.preventDefault(); if (!drag || drag === c.k) return; S.order = S.order.filter(k => k !== drag); S.order.splice(S.order.indexOf(c.k), 0, drag); put(cur + '_o', S.order); head(); last = ''; draw(); };
  });
}
let ft; qs('#grid thead').addEventListener('input', e => { S.cf[e.target.dataset.k] = e.target.value.trim(); clearTimeout(ft); ft = setTimeout(apply, 220); });

// ---------------------------------------------------------------- selected record
const base = r => r.k === 's' ? r.up : r.k === 'v' && r.one ? r.one : r, who = r => r.k === 'w' ? r.a : r.k === 's' ? r.up.v : r.v;
const under = r => r.k === 'c' ? `Contract ${r.no} · ${r.a}` : r.k === 'w' ? 'Agency-wide' : r.k === 's' ? `Contract ${r.up.no} · ${r.a}` : r.k === 'r' ? r.a : r.k === 'v' ? r.a : r.a;
function pickd() {
  const r = vis[sel]; qa('#tools .b').forEach(b => b.setAttribute('aria-disabled', !r)); $('say').textContent = ''; if (!r) { $('tT').textContent = 'Pick a record'; $('pane').hidden = true; return; }
  $('tT').innerHTML = `${esc(who(r))} <small>${esc(under(r))}</small>`; $('tT').title = who(r);
  $('bG').href = G(`"${who(r)}" ` + (r.k === 'r' ? r.ap : 'Washington')); const n = cmts(r); $('bC').textContent = 'Discussion' + (n ? ` (${n})` : '');
  $('bR').hidden = r.k === 'r' || r.k === 'w' && r.w.n === 7; $('bS').hidden = r.k === 'w' || r.kd === 'Individual (person’s name)' || r.v === HIDDEN;
  talkTo(r, false); if (!$('pane').hidden) pane();
}
function talkTo(r, show) {
  if (!window.Disc) return; const b = base(r), k = threads(b)[0], label = b.k === 'c' ? `Contract ${b.no} · ${b.a}` : b.k === 'r' ? b.v : b.k === 'w' ? b.a : b.v + (b.k === 'v' ? ' · all agencies' : ' · paid by ' + b.a);
  const p = b.k === 'c' && (b.up || b.p?.[0]); Disc.select(k, label, p ? { key: `vendor:${p.a}|${p.vk}`, label: `${p.v} · paid by ${p.a}` } : null, show);
}
function pick(i, dir = 1) { i = Math.max(0, Math.min(vis.length - 1, i)); while (vis[i]?.k === 'b') i += dir; if (!vis[i]) return; sel = i; const tw = $('tw'), y = sel * RH; if (y < tw.scrollTop) tw.scrollTop = y; else if (y + RH + 64 > tw.scrollTop + tw.clientHeight) tw.scrollTop = y + RH + 64 - tw.clientHeight; last = ''; pickd(); draw(); }
async function toggle(i, want) { const r = vis[i]; if (!r?.kids || want === open.has(r.id)) return; open.has(r.id) ? open.delete(r.id) : open.add(r.id); flat(); sel = i; last = ''; pickd(); draw(); if (!CON && open.has(r.id)) { await loadCon().catch(() => {}); flat(); last = ''; draw(); } }
qs('#grid tbody').addEventListener('click', e => { if (e.target.closest('a')) return; const t = e.target.closest('tr[data-i]'); if (!t) return; const i = +t.dataset.i; e.target.closest('.x button') ? toggle(i) : pick(i); $('tw').focus({ preventScroll: true }); });
qs('#grid tbody').addEventListener('dblclick', e => { if (e.target.closest('tr[data-i]') && !e.target.closest('.x')) pane(); });
$('tw').addEventListener('keydown', e => { if (e.target !== $('tw') || sel < 0) return; const st = { ArrowDown: 1, ArrowUp: -1, PageDown: 15, PageUp: -15 }[e.key]; if (st) { e.preventDefault(); pick(sel + st, Math.sign(st)); } else if (e.key === 'ArrowRight') { e.preventDefault(); toggle(sel, true); } else if (e.key === 'ArrowLeft') { e.preventDefault(); toggle(sel, false); } else if (e.key === 'Enter') pane(); });
$('bD').onclick = () => $('pane').hidden ? pane() : $('pane').hidden = true; $('pX').onclick = () => $('pane').hidden = true; document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('dlg').open) $('pane').hidden = true; });
$('bC').onclick = () => { if (window.Disc) talkTo(vis[sel], true); else $('say').textContent = 'Comments couldn’t load. Check your internet connection.'; };
$('bA').onclick = async () => { const r = vis[sel]; if (!CON && cur !== 'cl') await loadCon().catch(() => {}); if (window.AIAsk) AIAsk.ask($('bA'), question(r)); };
$('bS').onclick = () => { const n = who(vis[sel]), t = $('say'), ok = 'The name is copied. Paste it into “Business Name” with Ctrl+V (Cmd+V on a Mac). Try a shorter version if nothing comes up.', no = 'Type the name into “Business Name” on the Secretary of State’s page.'; try { navigator.clipboard.writeText(n).then(() => t.textContent = ok, () => t.textContent = no); } catch { t.textContent = no; } window.open(SOS, '_blank', 'noopener'); };

// ---------------------------------------------------------------- detail
const OURS = /^(None|None given|None reported|Not reported|Type not reported|No end date|Blank|No description given|No match)$/, fact = ([a, b]) => b === '' || b == null ? '' : `<div class="fact"><span>${esc(a)}</span><span${OURS.test(String(b)) ? ' class="ours"' : ''}>${esc(b)}</span></div>`;
const split = q => q ? [['Only one contract open', q[1] ? `${usd(q[0])}, ${many(q[1], 'month')}` : ''], ['Several contracts open', q[3] ? `${usd(q[2])}, ${many(q[3], 'month')}` : ''], ['No contract open', q[5] ? `${usd(q[4])}, ${many(q[5], 'month')}` : '']] : [];
const how = p => p.s >= META.match_at ? p.how + (p.h ? `: ${p.mv}` : '') : p.h === 5 ? 'This agency’s contracts aren’t in the state’s Agency Contracts data, so nothing can match.' : p.mv ? `No name scored ${META.match_at} or more. Closest: ${p.mv} (${p.s})` : 'No name came close';
const flagsHTML = r => (r.fx || []).length ? '<h3>Red flags</h3>' + r.fx.map(x => `<div class="flag"><strong>${esc(CHECKS[x[0]].name)}</strong><br>${esc(x[2])}<details><summary>How this check works</summary><p>${esc(CHECKS[x[0]].about)}</p>${CHECKS[x[0]].why ? `<p>Possible ordinary explanations: ${esc(CHECKS[x[0]].why)}</p>` : ''}</details></div>`).join('') : '';
const conTable = (ids, title) => { if (!ids.length) return ''; if (!CON) return ''; const s = ids.slice(0, 40); return `<h3>${title}</h3><div class="tscroll"><table class="ct"><thead><tr><th>Contract</th><th>Start</th><th>End</th><th class="num">Value</th><th>How bought</th><th>Purpose</th><th>Source</th></tr></thead><tbody>${s.map(i => { const c = CON[i]; return `<tr><td>${esc(c.no)}</td><td>${esc(c.st || '—')}</td><td>${esc(c.e || '—')}</td><td class="num">${usd(c.val)}</td><td>${esc(c.ty || 'Not reported')}</td><td>${esc(c.pu)}${c.ds ? '<br>' + esc(c.ds) : ''}</td><td>${src(c)}</td></tr>`; }).join('')}</tbody></table></div>${ids.length > s.length ? `<p class="small">Showing ${s.length} of ${ids.length}.</p>` : ''}`; };
const src = c => (META.datasets?.[c.fy] ? `<a href="https://data.wa.gov/d/${META.datasets[c.fy]}" target="_blank" rel="noopener">FY${c.fy} data</a>` : '') + (/sole.?source|emergency/i.test(c.ty) ? ` <a href="${esc(G(`"${c.no}" ${c.v} site:wa.gov`))}" target="_blank" rel="noopener">Find filing</a>` : '');
const links = (a, more = '') => `<h3>Links</h3><div class="row">${a ? agLink(a) : ''}${more}</div>`, A1 = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`;
function pane() {
  const r = vis[sel]; if (!r) return; const t = base(r); let h = ''; $('pT').textContent = who(r);
  const site = isUrl(t.site) ? `<p>${A1(t.site, t.site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''))}</p>` : '', prev = window.Disc ? Disc.preview(threads(t), 'x') : '';
  if (t.k === 'a') h = [['Agency', t.a], ['Paid since July 2025', usd(t.m)], [NM, t.s >= META.match_at ? t.s + ' out of 100' : 'No match'], ['How it matched', how(t)], [DM, t.dm], ...split(t.q), ['Spending category', t.c], ['Vendor kind', t.kd ? t.kd + ' (guessed)' : '']].map(fact).join('') + flagsHTML(t) + `<div data-per="${esc(t.a + '|' + t.vk)}"></div>` + conTable(t.ids, `Contracts with ${esc(t.a)}`) + (t.q?.[3] ? '<p class="small">Open Checkbook doesn’t record contract numbers. Money paid while several contracts were open counts under each of them, so don’t add those rows together.</p>' : '') + links(t.a, A1(CB, 'Open Checkbook') + A1(CON_URL, 'State contract data'));
  else if (t.k === 'v') h = [['Paid since July 2025', usd(t.m)], [NM, t.nm], [DM, t.dm], ['Spending category', t.c], ['Vendor kind', t.kd + ' (guessed)']].map(fact).join('') + `<h3>Who paid</h3><div class="tscroll"><table class="ct"><thead><tr><th>Agency</th><th class="num">Amount paid</th><th>${NM}</th><th>${DM}</th></tr></thead><tbody>${t.ags.map(x => `<tr><td>${esc(x.a)}</td><td class="num">${usd(x.m)}</td><td>${esc(x.nm)}</td><td>${esc(x.dm || '—')}</td></tr>`).join('')}</tbody></table></div>` + flagsHTML({ fx: t.ags.flatMap(x => x.fx.map(f => [f[0], f[1], x.a + ': ' + f[2]])) }) + links('', A1(CB, 'Open Checkbook') + A1(CON_URL, 'State contract data'));
  else if (t.k === 'c') h = [['Contract', t.no], ['Agency', t.a], ['Description', t.ds || 'No description given'], ['Purpose', t.pu], ['Contract value', usd(t.val)], ['Start date', t.st || 'Not reported'], ['Contract end', t.e || 'Not reported'], ['How bought', t.ty || 'Not reported'], ['Amendments reported', t.am], ['Paid to vendor', t.p ? usd(t.pd) + ' since July 2025, all contracts' : 'No match'], [NM, t.p ? t.s + ' out of 100' : ''], ['Vendor (as paid in Checkbook)', t.p ? t.p.map(x => x.v).join('; ') : ''], [DM, t.dm], ...(t.q ? split([...t.q, 0, 0]) : [])].map(fact).join('') + flagsHTML(t) + (t.am >= 3 ? `<div data-am="${esc(t.a + '|' + t.no)}"></div>` : '') + links(t.a, src(t) + A1(CB, 'Open Checkbook'));
  else if (t.k === 'w') h = [['Agency', t.a], ['Amount', usd(t.m)], ...(t.w.n === 6 ? Object.entries(t.w.types).map(([a, b]) => [a, usd(b)]) : [])].map(fact).join('') + flagsHTML(t) + links(t.a, A1(t.w.n === 6 ? CON_URL : CB, t.w.n === 6 ? 'State contract data' : 'Open Checkbook'));
  else { const x = t.r, per = /-/.test(x.fy) ? x.fy + ' budget period' : 'FY' + x.fy, M = window.CCA_DATA.meta;
    h = [['Agency that gave the money', t.a], ['Amount', usd(t.m)], ['Budget line', t.ap], ['CCA account', t.ac], ['Fiscal year', t.fy], ['Project description', t.d || 'No description given'], [`Paid by this agency, ${per}`, typeof x.cbag === 'number' ? usd(x.cbag) + ' (all funds)' : ''], [`Paid by any agency, ${per}`, typeof x.cbany === 'number' ? usd(x.cbany) + ' (all funds)' : 'Not in the Checkbook data loaded here'], [`This agency’s CCA awards to them, ${per}`, t.grp ? usd(t.grp) : ''], ['Name found in Checkbook', typeof x.cbany === 'number' ? x.cbname ? 'Yes' : 'No, so a payment under another spelling won’t show' : ''], ['Still in progress', x.cbpart ? 'Payments for this period are still coming in' : ''], ['Emissions cut reported', x.ghg > 0 ? x.ghg.toLocaleString() : 'None reported'], ['Dollars per unit of emissions cut', x.ghg > 0 && x.amt > 0 ? usd(x.amt / x.ghg) : ''], ['Budget line median', t.med ? `${usd(t.med.m)} (${many(t.med.n, 'award')})` : ''], ['Climate resilience', x.cr || 'Blank'], ['Future emissions', x.fg || 'Blank'], ['Energy affordability', x.ea || 'Blank'], ['Overburdened communities', (x.ocb || 'Blank') + (x.ocba ? ', ' + usd(x.ocba) : '')], ['How they benefit', x.ocbb || 'Blank'], ['Tribal support', (x.tr || 'Blank') + (x.tra ? ', ' + usd(x.tra) : '')], ['Tags', x.tags], ['State record number', x.id]].map(fact).join('') + (t.fa.length ? `<h3>Worth a closer look</h3><p>${t.fa.map(esc).join('<br>')}</p><p class="small">Many programs, such as planning, resilience, health and Tribal capacity grants, aren’t designed to cut emissions directly. Recipients can also be spelled differently in Open Checkbook.</p>` : '') + links(t.a, A1(M.dashboard, 'State CCA dashboard') + A1(M.report, 'Ecology report') + A1(CB, 'Open Checkbook')); }
  $('pB').innerHTML = site + prev + h; $('pane').hidden = false; $('pane').scrollTop = 0; if (window.FieldHelp) FieldHelp.apply($('pane'));
  qa('.dprev', $('pB')).forEach(b => b.onclick = () => talkTo(t, true));
  if (t.k === 'a' && t.ids.length && !CON) loadCon().then(() => { if (vis[sel] === r && !$('pane').hidden) pane(); }).catch(() => {}); more(r);
}
async function more(r) {   // amendment lists and contract-by-contract figures load only when needed
  const am = qs('#pB [data-am]'), per = qs('#pB [data-per]'), t = base(r); if (!am && !(per && t.f?.[1])) return; await need('sheet_detail').catch(() => {}); const D = window.SHEET_DETAIL; if (!D || vis[sel] !== r) return;
  if (am) { const w = D.amend[am.dataset.am]; if (w) am.innerHTML = `<h3>Amendments, as the agency reported them</h3><div class="tscroll"><table class="ct"><thead><tr><th>Amendment</th><th>Date</th><th class="num">Reported amount</th><th>Agency’s note</th><th>Data year</th></tr></thead><tbody>${w.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1] || '—')}</td><td class="num">${usd(x[2])}</td><td>${esc(x[3] || '—')}</td><td>FY${x[4]}</td></tr>`).join('')}</tbody></table></div><p class="small">Agencies report amendment amounts differently: some give the new total, some only the amount added, and some $0. They aren’t added up.</p>`; }
  if (per && t.f?.[1]) { const w = D.per[per.dataset.per]; if (w) per.innerHTML = `<h3>Each contract’s dates and what was paid during them</h3><div class="tscroll"><table class="ct"><thead><tr><th>Contract</th><th>Start</th><th>End</th><th class="num">Value</th><th class="num">Paid during its dates</th><th>Overlaps</th></tr></thead><tbody>${w.map(x => `<tr><td>${esc(x[0])}</td><td>${esc(x[1] || '—')}</td><td>${esc(x[2] === 'open' ? 'No end date' : x[2] || '—')}</td><td class="num">${x[3] ? usd(x[3]) : '$0'}</td><td class="num">${usd(x[4])}</td><td>${x[5] ? many(x[5], 'other') : 'None'}</td></tr>`).join('')}</tbody></table></div><p class="small">Contract-type payments only. A $0 value often means the contract has no maximum.</p>`; }
  if (window.FieldHelp) FieldHelp.apply($('pane'));
}

// ---------------------------------------------------------------- question for an AI
const INTRO = 'I’m looking at Washington State spending from the state’s public records. A flag means it’s worth a closer look, not proof of wrongdoing. Help me answer: what did the public get for this money?';
const points = (w, f) => ['What was this vendor or recipient paid to do, based on the ' + w + ' details given?', 'What results, products or services should this money have produced?', 'Where could I check whether that was delivered? For example, agency reports, State Auditor reports, project pages or news coverage.', f ? 'What ordinary reasons could explain the flag?' : 'Does anything here look unusual or worth a closer look, and what ordinary reasons could explain it?', 'What records could I request to find out more?'].map((p, i) => i + 1 + '. ' + p).join('\n');
const line = c => `${c.no} (${c.a}, ${c.st || '?'} to ${c.e || '?'}, ${usd(c.val)}, ${c.ty || 'type not reported'}, ${c.pu}${c.ds ? ', ' + c.ds : ''})`, KV = a => a.filter(x => x[1] !== '' && x[1] != null).map(x => x[0] + ': ' + x[1]).join('\n');
function question(r) {
  const t = base(r), fx = (t.k === 'v' ? t.ags.flatMap(x => x.fx) : t.fx || []), fl = fx.map(x => `Check: ${CHECKS[x[0]].name}\nHow the check works: ${CHECKS[x[0]].about}\nFinding: ${x[2]}`).join('\n');
  if (t.k === 'r') { const x = t.r; return `${INTRO}\n\n${points('award', t.fa.length)}\n\nThis is a Climate Commitment Act award.\n` + KV([['Recipient', x.rec || 'Not named'], ['Agency that gave the money', t.a], ['Budget line', t.ap], ['CCA account', t.ac], ['Fiscal year', t.fy], ['Award amount', usd(t.m)], ['Project description', t.d || 'None in the state’s data'], ['Emissions cut reported', x.ghg > 0 ? x.ghg.toLocaleString() : 'None reported'], ['Climate resilience', x.cr || 'Blank'], ['Energy affordability', x.ea || 'Blank'], ['Overburdened communities', x.ocb || 'Blank'], ['Paid by this agency in the same period, all funds', typeof x.cbag === 'number' ? usd(x.cbag) : ''], ['Flags', t.fl || 'None'], ['State record number', x.id], ['Sources', [window.CCA_DATA.meta.dashboard, window.CCA_DATA.meta.report, CB].join(' , ')]]); }
  if (t.k === 'c') return `${INTRO} This is about one contract.\n\n${points('contract', fx.length)}\n\n` + KV([['Vendor', t.v], ['Agency', t.a], ['Contract number', t.no], ['Start', t.st || 'not reported'], ['End', t.e || 'not reported'], ['Reported value', usd(t.val)], ['How bought', t.ty || 'not reported'], ['Purpose', t.pu], ['Description', t.ds || 'none given'], ['Amendments reported', t.am], ['Paid by this agency to this vendor since July 2025, all contracts', t.p ? usd(t.pd) : 'no payments found'], ['How payment months fit the contract dates', t.dm]]) + (fl ? '\n' + fl : '') + `\nNote: Open Checkbook doesn’t record contract numbers, so payments can’t be tied to one contract for sure.\nSources: ${CON_URL} , ${CB}`;
  if (t.k === 'w') return `${INTRO}\n\n${points('agency', true)}\n\nAgency: ${t.a}\n${fl}\nSources: ${t.w.n === 6 ? CON_URL : CB}`;
  const ps = t.k === 'v' ? t.ags : [t], ids = CON ? ps.flatMap(p => p.ids) : [];
  return `${INTRO} This is about payments to one vendor.\n\n${points('payment and contract', fx.length)}\n\nVendor: ${t.v}\n` + ps.slice(0, 12).map(p => `Paid by ${p.a} since July 2025 (Open Checkbook): ${usd(p.m)}, ${p.c}. Contract match: ${p.s >= META.match_at ? `${p.s} out of 100, ${p.dm.toLowerCase()}` : 'none found'}`).join('\n') + (fl ? '\n' + fl : '') + (ids.length ? '\nContracts on file: ' + ids.slice(0, 8).map(i => line(CON[i])).join('; ') : '\nNo contracts found. It may be a grant, or filed under another spelling.') + `\nSources: ${CB} , ${CON_URL}`;
}

// ---------------------------------------------------------------- public records request (chapter 42.56 RCW)
function request(r, ag) {
  const t = base(r), wide = t.k === 'w', p = t.k === 'v' ? t.ags.find(x => x.a === ag) : t, nos = t.k === 'c' ? [t.no] : !wide && CON ? [...new Set(p.ids.map(i => CON[i].no))].slice(0, 6) : [], items = [];
  if (wide) items.push('The sole source contract filings, including the sole source filing justifications, and the emergency purchase documentation for contracts that started on or after July 1, 2025.');
  else {
    items.push(nos.length ? `Contract${nos.length > 1 ? 's' : ''} ${nos.join(', ')} between ${ag} and ${t.v}, including the statement of work or scope of work, all exhibits and attachments, and all amendments.` : `Any contract, purchase order, interagency agreement or other agreement between ${ag} and ${t.v} under which payments were made on or after July 1, 2025, including the statement of work or scope of work, all exhibits and attachments, and all amendments.`);
    const m = p.f?.[10]?.[3]; if (m?.length) items.push(`Records of purchases ${ag} made from ${t.v} under statewide contract${m.length > 1 ? 's' : ''} ${m.join(', ')} between July 1, 2025 and June 30, 2026, such as purchase orders and invoices.`);
    items.push('If any of these contracts was a sole source or emergency purchase, the sole source filing justification or the emergency purchase documentation.');
  }
  return { s: 'Public records request: ' + (wide ? 'sole source and emergency contracts' : t.v + (nos.length ? ` contract ${nos[0]}${nos.length > 1 ? ' and others' : ''}` : ' contracts')), b: `To the Public Records Officer, ${ag}:\n\nUnder the Public Records Act, chapter 42.56 RCW, I request copies of the following records:\n\n${items.map((x, i) => i + 1 + '. ' + x).join('\n')}\n\nElectronic copies (PDF) sent by email are preferred. If any part of a record is withheld, please name the exemption that applies and release the rest.\n\nThank you,\n[Your name]\n[Your email or mailing address]` };
}
const dialog = (t, h) => { $('dT').textContent = t; $('dB').innerHTML = h; if (!$('dlg').open) $('dlg').showModal(); };
$('dX').onclick = () => $('dlg').close();
$('bR').onclick = async () => {
  const r = vis[sel], t = base(r); if (!CON) await loadCon().catch(() => {}); const ags = t.k === 'v' ? t.ags.map(x => x.a) : [t.a];
  dialog('Request the records', `<p>Statements of work for most contracts aren’t published online, but anyone can ask the agency for a copy under the Public Records Act. “Email the request” opens it in your own email program. Nothing is sent until you send it, so add your name first.</p>${ags.length > 1 ? `<p><label>Agency <select id="rqA">${ags.map(a => `<option>${esc(a)}</option>`).join('')}</select></label></p>` : ''}<div id="rqB"></div>`);
  const show = () => { const a = $('rqA')?.value || ags[0], q = request(r, a), o = X.records?.[a], M = X.records_meta || {};
    $('rqB').innerHTML = `<p>${o ? `Records officer for ${esc(a)}: ${esc(o.officer || o.office)}${o.email ? ', ' + esc(o.email) : ''}` : `No records officer matched for ${esc(a)}. ${A1(M.source || 'https://leg.wa.gov/media/e2za2xis/prolist.htm', 'Find it in the state directory')}`}</p><textarea readonly aria-label="Request text">${esc('Subject: ' + q.s + '\n\n' + q.b)}</textarea><div class="row" style="margin-top:8px">${o?.email ? `<a class="b p" href="mailto:${esc(o.email)}?subject=${encodeURIComponent(q.s)}&body=${encodeURIComponent(q.b)}">Email the request</a>` : ''}${o && isUrl(o.page) ? `<a class="b" href="${esc(o.page)}" target="_blank" rel="noopener">Agency request page</a>` : ''}<button type="button" class="b" id="rqC">Copy the text</button><span id="rqS" role="status"></span></div><p>Records officers come from the Code Reviser’s directory${M.as_of ? ` (as of ${esc(M.as_of)})` : ''}. Agencies must respond within five business days, though the records can take longer.</p>`;
    $('rqC').onclick = () => { const x = $('rqB').querySelector('textarea'), ok = () => $('rqS').textContent = 'Copied.'; try { navigator.clipboard.writeText(x.value).then(ok, () => x.select()); } catch { x.select(); } }; };
  show(); if ($('rqA')) $('rqA').onchange = show;
};

// ---------------------------------------------------------------- subscriptions (test switch on admin.html; no payment is connected)
const sell = t => dialog('Subscribe', `<p>${esc(t || 'A subscription would let you:')}</p><ul><li>Save alerts for the work you sell</li><li>Move and resize columns</li></ul><p>Subscriptions aren’t open yet.</p>`);
$('sub').hidden = !locked(); $('sub').onclick = () => sell();

// ---------------------------------------------------------------- saved alerts (vendor alerts page; kept in this browser)
let AL = [], showAl = () => {}; const stamp = r => { const t = r.k === 'c' ? 'c' + r.a + '|' + r.no : r.k === 'r' ? 'w' + r.r.id : 'p' + r.a + '|' + r.vk; let h = 7; for (let i = 0; i < t.length; i++) h = h * 31 + t.charCodeAt(i) | 0; return h; };
if (cur === 'al') {
  AL = get('alerts', []); if (!Array.isArray(AL)) AL = [];
  const list = v => { $('sv').innerHTML = `<option value="">${AL.length ? 'Pick a saved alert' : 'None saved yet'}</option>` + AL.map((a, i) => `<option value="${i}">${esc(a.name)}</option>`).join(''); $('sv').value = v ?? ''; $('del').hidden = $('sv').value === ''; };
  showAl = () => { NEW = null; $('onlyNew').checked = false; list(); };
  // "New" = fits the alert now but didn't when its list was last saved (a new data build, or a new day)
  const mark = async a => { NEW = null; $('onlyNew').checked = false; await apply(); const now = hits.map(stamp), v = META.built + today; if (a.seen && a.v !== v) { const s = new Set(a.seen); a.fresh = now.filter(x => !s.has(x)); } if (a.v !== v) { a.seen = now.slice(0, 20000); a.v = v; put('alerts', AL); } NEW = new Set(a.fresh || []); await apply(); };
  $('save').onclick = () => { if (locked()) return sell('Saving alerts is for subscribers.'); const q = $('q').value.trim(), ag = [...MS.a.set], a = { name: (q || 'Any work') + (ag.length ? ', ' + (ag.length === 1 ? ag[0] : ag.length + ' agencies') : ''), q, ag, by: [...MS.b.set], on: [1, 2, 3, 4, 5].map(i => $('s' + i).checked), mo: $('mo').value, am: $('am').value, lo: +$('lo').value, hi: +$('hi').value }; AL.push(a); S.cf = {}; head(); list(AL.length - 1); mark(a); };
  $('sv').onchange = e => { e.stopPropagation(); const a = AL[$('sv').value]; $('del').hidden = !a; if (!a) { NEW = null; return apply(); } $('q').value = a.q; MS.a.put(a.ag); MS.b.put(a.by); a.on.forEach((v, i) => $('s' + (i + 1)).checked = v); $('mo').value = a.mo; $('am').value = a.am; $('lo').value = a.lo; $('hi').value = a.hi; $('hascmt').checked = false; S.cf = {}; head(); mark(a); };
  $('del').onclick = () => { AL.splice(+$('sv').value, 1); put('alerts', AL); showAl(); apply(); };
}

// ---------------------------------------------------------------- controls and start
$('clear').onclick = () => { S.cf = {}; $('q').value = ''; $('lo').value = S.lo; $('hi').value = 1000; $('hascmt').checked = false; qa('[data-g]').forEach(x => x.checked = false); for (const m in MS) MS[m].put([]); if (cur === 'al') { [1, 2, 3, 4, 5].forEach(i => $('s' + i).checked = i === 1); $('mo').value = 6; $('am').value = 6; showAl(); } if (cur === 'con') qs('[name=act][value="1"]').checked = true; head(); apply(); };
let qt; $('side').addEventListener('input', e => {
  const t = e.target; if (t.id === 'sv' || t.closest('.opts') || t.closest('.pn') && t.type === 'search') return;
  if (t.dataset.cut) { const c = CUT[cur].find(x => x[0] === t.dataset.cut), v = parseFloat(t.value); if (isNaN(v) || v < c[2] || v > c[3]) return; K[c[0]] = v; put('cut', K); reflag(); reaward(); }
  clearTimeout(qt); qt = setTimeout(apply, ['search', 'range', 'number'].includes(t.type) ? 200 : 0); });
if ($('cut0')) $('cut0').onclick = () => { Object.assign(K, DEF); put('cut', {}); qa('[data-cut]').forEach(x => x.value = K[x.dataset.cut]); reflag(); reaward(); apply(); };
const side = h => { APP.classList.toggle('nof', h); $('ftog').textContent = h ? 'Show filters' : 'Hide filters'; $('ftog').setAttribute('aria-expanded', !h); last = ''; draw(); }; if (innerWidth <= 760) side(true); $('ftog').onclick = () => side(!APP.classList.contains('nof'));
const TH = ['auto', 'light', 'dark']; let tm = get('theme', 'auto'); const theme = () => { tm === 'auto' ? delete document.documentElement.dataset.theme : document.documentElement.dataset.theme = tm; $('theme').textContent = 'Colors: ' + tm[0].toUpperCase() + tm.slice(1); }; theme(); $('theme').onclick = () => { tm = TH[(TH.indexOf(tm) + 1) % 3]; put('theme', tm); theme(); };
if (window.Disc) Disc.init({ onCounts() { if ($('hascmt').checked) apply(); else if (sel >= 0) { const n = cmts(vis[sel]); $('bC').textContent = 'Discussion' + (n ? ` (${n})` : ''); } } });
const U = a => [...new Set(a.filter(Boolean))].sort();
(async () => {
  head(); await need('sheet_extras').catch(() => {}); X = window.SHEET_EXTRAS || {};
  try { if (cur === 'cl') await loadCca(); else await loadPay(); if (cur === 'al' || cur === 'con') await loadCon(); }
  catch { $('none').textContent = 'Couldn’t load the records. Reload the page to try again.'; $('tT').textContent = 'No records'; return; }
  const L = cur === 'cl' ? { a: U(CCA.map(r => r.a)), ap: U(CCA.map(r => r.ap)), ac: U(CCA.map(r => r.ac)) } : cur === 'pay' ? { a: U(PAY.flatMap(v => v.ags.map(x => x.a))), c: U(window.SHEET_PAY.t.cat), kd: U(window.SHEET_PAY.t.kind) } : { a: U(CON.map(r => r.a).concat(cur === 'al' ? PAY.flatMap(v => v.ags.map(x => x.a)) : [])), b: BY };
  qa('.ms[data-m]').forEach(e => multi(e, L[e.dataset.m])); if (cur === 'cl') $('fys').innerHTML = ck('fy', U(CCA.map(r => r.fy))); showAl();
  const u = new URLSearchParams(location.search); if (u.get('v')) { S.cf = { v: u.get('v'), ...(u.get('a') ? { a: u.get('a') } : {}) }; $('lo').value = 0; if (cur === 'con') qs('[name=act][value="0"]').checked = true; head(); }
  const m = qs('[data-asof]'); if (m) m.textContent = cur === 'cl' ? `State data fetched ${window.CCA_DATA.meta.fetched}.` : `Payments through ${ymT(META.through)}. Built ${META.built.slice(0, 10)}.`;
  await apply(); if (cur === 'pay') loadCon().catch(() => {});   // contracts load in the background, ready for the first row that's opened
})();
}
