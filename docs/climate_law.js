/* Charts for climate_law.html. The numbers come from law_data.js, written by law_check.py. */
(function () {
  const $ = id => document.getElementById(id), root = document.documentElement;
  // same themes and saved choice as sheets.js
  const TH = { auto: 'Automatic', light: 'Blue, light', dark: 'Blue, dark', evergreen: 'Evergreen', plum: 'Plum', contrast: 'High contrast' };
  const KEY = 'wws_sheet_theme';
  const read = () => { try { const v = localStorage.getItem(KEY); try { return JSON.parse(v); } catch { return v; } } catch { return null; } };
  const theme = t => { if (!TH[t]) t = 'auto'; if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t; $('theme').value = t; };
  $('theme').innerHTML = Object.entries(TH).map(([k, n]) => `<option value="${k}">${n}</option>`).join('');
  theme(read()); $('theme').onchange = e => { theme(e.target.value); try { localStorage.setItem(KEY, JSON.stringify(e.target.value)); } catch { /* not saved */ } };

  const D = window.LAW_DATA;
  if (!D) { $('asof').textContent = 'Couldn’t load the numbers. Reload the page to try again.'; return; }
  // The law's numbers, in percent
  const MIN = 35, GOAL = 40, TRIBE = 10, ADMIN = 5;
  // State auction proceeds by fiscal year, from Ecology's reports: 25-14-107 page 19, and 26-14-103 page 14 (“almost $1.8 billion”)
  const RAISED = { 2024: 1291962354, 2025: 1038620138, 2026: 1.8e9 };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dash = s => s.replace('-', '–');
  const pct = v => v.toFixed(1) + '%';
  const usd = v => Math.abs(v) >= 1e9 ? `$${(v / 1e9).toFixed(2)} billion` : Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)} million` : '$' + Math.round(v).toLocaleString('en-US');
  const sh = (a, b) => b ? 100 * a / b : 0;
  const now = D.now, N = D.fy[now], NOW = dash(now), res = Object.keys(D.res).length > 0;
  const periods = Object.keys(D.fy).sort(), when = p => p.includes('-') ? `${dash(p)} budget` : `Fiscal year ${p}`;

  /* rows: {name, small, parts: [{v, c, label}], tip, law}; lines: [{at, text, up}] */
  function chart(id, o) {
    const x = v => 100 * Math.max(0, v) / o.max;
    const ln = o.lines.map(l => `<span class="ln" style="left:${x(l.at)}%"></span>`).join('');
    const rows = o.rows.map(r => {
      const sum = r.parts.reduce((t, p) => t + p.v, 0), tip = r.tip;
      return `<div class="nm">${esc(r.name)}${r.small ? `<small>${esc(r.small)}</small>` : ''}</div>` +
        `<div class="tr" tabindex="0" role="img" aria-label="${esc(r.name + '. ' + tip.replace(/\n/g, '. '))}" data-tip="${esc(tip)}">${ln}` +
        `<span class="bar" style="width:${x(sum)}%">${r.parts.filter(p => p.v > 0).map(p => `<i class="${p.c}" style="flex:${p.v} 1 0"></i>`).join('')}<b>${r.end || pct(sum)}</b></span></div>`;
    }).join('');
    $(id).innerHTML = `<figcaption>${o.title}</figcaption><p class="sub">${o.sub}</p>` +
      (o.keys ? `<ul class="keys">${o.keys.map(k => `<li><i class="${k[0]}"></i>${k[1]}</li>`).join('')}</ul>` : '') +
      `<div class="plot">${o.lines.length ? `<div></div><div class="hd">${o.lines.map(l => `<span class="${l.up ? 'up' : ''}" style="left:${x(l.at)}%">${l.text}</span>`).join('')}</div>` : ''}${rows}</div>` +
      `<details><summary>Show the numbers</summary><div><table><thead><tr>${o.th.map((h, i) => `<th${i ? ' class="num"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>` +
      o.td.map(r => `<tr>${r.map((c, i) => `<td${i ? ' class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('') + '</tbody></table></div></details>';
  }
  const full = v => '$' + Math.round(v).toLocaleString('en-US');

  $('asof').textContent = `State spending data fetched ${D.fetched}: ${D.all.n.toLocaleString('en-US')} records, ${usd(D.all.amt)}. Fiscal years run July through June, so fiscal year 2026 ended June 30, 2026.`;

  // Overburdened communities
  chart('f-ocb', {
    title: 'Share of spending that benefits overburdened communities', sub: 'Percent of all climate spending', max: 86,
    lines: [{ at: MIN, text: `Minimum ${MIN}%` }, { at: GOAL, text: `Goal ${GOAL}%`, up: true }],
    rows: [{ name: 'What the law says', parts: [{ v: MIN, c: 'law-row' }], end: `at least ${MIN}%`, tip: `Minimum ${MIN}%, goal ${GOAL}%` }]
      .concat(periods.map(p => { const t = D.fy[p]; return { name: when(p), small: usd(t.amt) + ' spent', parts: [{ v: sh(t.ocb, t.amt), c: 'c1' }], tip: `${pct(sh(t.ocb, t.amt))} of spending\n${usd(t.ocb)} of ${usd(t.amt)}\nMinimum ${MIN}%: ${usd(t.amt * MIN / 100)}` }; })),
    th: ['Period', 'Spent', 'Benefits overburdened communities', 'Share', `${MIN}% would be`],
    td: periods.map(p => { const t = D.fy[p]; return [when(p), full(t.amt), full(t.ocb), pct(sh(t.ocb, t.amt)), full(t.amt * MIN / 100)]; })
  });

  // Agencies
  const ags = Object.entries(D.ag).sort((a, b) => b[1].amt - a[1].amt);
  $('h-ag').textContent = `The biggest-spending agencies, ${when(now).toLowerCase()}`;
  chart('f-ag', {
    title: 'Share benefiting overburdened communities, by agency', sub: 'The ten agencies that spent the most, largest first', max: 118,
    lines: [{ at: MIN, text: `Statewide minimum ${MIN}%` }],
    rows: ags.slice(0, 10).map(([a, t]) => ({ name: a, small: usd(t.amt) + ' spent', parts: [{ v: sh(t.ocb, t.amt), c: 'c1' }], tip: `${pct(sh(t.ocb, t.amt))} of its spending\n${usd(t.ocb)} of ${usd(t.amt)}\nStatewide minimum ${MIN}%` })),
    th: ['Agency', 'Spent', 'Benefits overburdened communities', 'Share'],
    td: ags.map(([a, t]) => [a, full(t.amt), full(t.ocb), pct(sh(t.ocb, t.amt))])
  });

  // Tribal support
  chart('f-tr', {
    title: 'Share of spending with Tribal support', sub: 'Percent of all climate spending', max: 18,
    keys: res ? [['c1', 'Formal Tribal resolution'], ['c2', 'Other support, such as a letter or a grant to a Tribe']].concat(periods.every(p => D.res[p]) ? [] : [['c3', 'Kind of support not stated']]) : null,
    lines: [{ at: TRIBE, text: `Intended minimum ${TRIBE}%` }],
    rows: [{ name: 'What the law says', parts: [{ v: TRIBE, c: 'law-row' }], end: `at least ${TRIBE}%`, tip: `At least ${TRIBE}%, by formal Tribal resolution until July 2027` }]
      .concat(periods.map(p => {
        const t = D.fy[p], r = D.res[p], s = sh(t.tribe, t.amt);
        return { name: when(p), small: usd(t.amt) + ' spent', parts: r ? [{ v: sh(r.formal, t.amt), c: 'c1' }, { v: sh(r.other, t.amt), c: 'c2' }] : [{ v: s, c: res ? 'c3' : 'c1' }],
          tip: r ? `Formal resolution: ${pct(sh(r.formal, t.amt))}, ${usd(r.formal)}\nOther support: ${pct(sh(r.other, t.amt))}, ${usd(r.other)}\nTogether: ${pct(s)}` : `${pct(s)} of spending\n${usd(t.tribe)} of ${usd(t.amt)}\nType of support not stated` };
      })),
    th: ['Period', 'Spent', 'Formal resolution', 'Other support', 'All support', 'Share'],
    td: periods.map(p => { const t = D.fy[p], r = D.res[p]; return [when(p), full(t.amt), r ? full(r.formal) : 'Not stated', r ? full(r.other) : 'Not stated', full(t.tribe), pct(sh(t.tribe, t.amt))]; })
  });

  $('n-split').hidden = !res;

  // 75/25
  const two = p => { const c = (D.acct[p]['26C'] || { amt: 0 }).amt, n = (D.acct[p]['26D'] || { amt: 0 }).amt; return { c, n, t: c + n }; };
  chart('f-split', {
    title: 'Climate Commitment and Natural Climate Solutions accounts', sub: 'Percent of the two accounts together', max: 148, lines: [],
    keys: [['c1', 'Climate Commitment Account'], ['c2', 'Natural Climate Solutions Account']],
    rows: [{ name: 'Deposits the law calls for', parts: [{ v: 75, c: 'c1' }, { v: 25, c: 'c2' }], end: '75 / 25', tip: 'Climate Commitment Account: 75%\nNatural Climate Solutions Account: 25%' }]
      .concat(periods.map(p => { const t = two(p), a = Math.round(sh(t.c, t.t)); return { name: when(p) + ' spending', small: usd(t.t), parts: [{ v: sh(t.c, t.t), c: 'c1' }, { v: sh(t.n, t.t), c: 'c2' }], end: `${a} / ${100 - a}`, tip: `Climate Commitment Account: ${pct(sh(t.c, t.t))}, ${usd(t.c)}\nNatural Climate Solutions Account: ${pct(sh(t.n, t.t))}, ${usd(t.n)}` }; })),
    th: ['Period', 'Climate Commitment Account', 'Natural Climate Solutions Account', 'Shares'],
    td: periods.map(p => { const t = two(p); return [when(p), full(t.c), full(t.n), `${pct(sh(t.c, t.t))} / ${pct(sh(t.n, t.t))}`]; })
  });

  // Summary table: one row per rule, every year judged on its own
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];
  const verdict = (ok, good, bad) => {
    const low = periods.filter(p => !ok(p)), w = low.length === periods.length ? ' every year' : ' in ' + list(low.map(dash));
    return low.length ? `<span class="low">▼ ${bad}${w}</span>` : `<span class="ok">✓ ${good} every year</span>`;
  };
  const years = f => `<ul class="yr">${periods.map(p => `<li>${dash(p)}: <b>${f(p)}</b></li>`).join('')}</ul>`;
  const o = p => sh(D.fy[p].ocb, D.fy[p].amt), tr = p => sh(D.fy[p].tribe, D.fy[p].amt), fo = p => sh(D.res[p].formal, D.fy[p].amt);
  const gap = N.amt * MIN / 100 - N.ocb, rows = [];
  rows.push([`At least ${MIN}% benefits overburdened communities each year, with a goal of ${GOAL}%`,
    years(p => pct(o(p))) + (gap > 0 ? `${NOW} was about ${usd(gap)} short of the minimum.` : ''), verdict(p => o(p) >= MIN, 'Above', 'Below')]);
  if (periods.every(p => D.res[p])) rows.push([`At least ${TRIBE}% formally supported by a Tribal resolution each year (the Legislature’s stated intent)`,
    years(p => pct(fo(p))), verdict(p => fo(p) >= TRIBE, 'Above', 'Below')]);
  rows.push([`At least ${TRIBE}% with any Tribal support (the wording that starts July 2027)`, years(p => pct(tr(p))) + 'Shown for comparison. This wording wasn’t in force in these years.', verdict(p => tr(p) >= TRIBE, 'Above', 'Below')]);
  const cia = p => sh((D.acct[p]['26B'] || { amt: 0 }).amt, RAISED[p]);
  if (periods.every(p => RAISED[p])) rows.push([`No more than ${ADMIN}% of auction money for running the program`,
    years(p => 'at most ' + pct(cia(p))) + 'This counts everything spent from the account that pays for running it, including other uses.',
    periods.every(p => cia(p) <= ADMIN) ? '<span class="ok">✓ Within the limit every year</span>' : '<span class="low">▼ Can’t tell: other uses are included</span>']);
  $('score').innerHTML = rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  const m = D.named[now];
  if (m) $('named').textContent = `Counting only the accounts named in RCW 70A.65.230, the ${NOW} shares are ${pct(sh(m.ocb, m.amt))} for overburdened communities and ${pct(sh(m.tribe, m.amt))} for Tribal support.`;

  // Hover and keyboard details
  const tip = $('tip');
  const show = (e, x, y) => { tip.textContent = e.dataset.tip; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - w - 8)) + 'px'; tip.style.top = (y + h + 22 > innerHeight ? y - h - 12 : y + 14) + 'px'; };
  document.addEventListener('pointermove', e => { const t = e.target.closest && e.target.closest('[data-tip]'); if (t) show(t, e.clientX, e.clientY); else if (!document.activeElement.dataset.tip) tip.hidden = true; });
  document.addEventListener('focusin', e => { if (e.target.dataset.tip) { const r = e.target.getBoundingClientRect(); show(e.target, r.left, r.bottom - 8); } else tip.hidden = true; });
  document.addEventListener('focusout', () => { tip.hidden = true; });
  document.addEventListener('scroll', () => { tip.hidden = true; }, { passive: true });
})();
