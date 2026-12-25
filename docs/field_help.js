/* Plain-language descriptions of the field names shown in "See detail".
   FieldHelp.apply(root) finds the field names (fact labels and table headings)
   inside root, underlines the ones with a description, and shows the
   description in a small box when the mouse points at the name or it gets
   keyboard focus. The filter headings in the left menu use the same box: sheets.js
   gives them data-fh (the text) and data-beside (show it next to the menu). */
(function () {
  var D = {
    // ---- the spreadsheet pages: columns and match fields
    'Name match': 'How alike the vendor’s name is on the payment and on the contract, out of 100, within one agency. 100 is the same name; 90 to 99.9 is a close spelling worth checking; below 90 counts as no contract found.',
    'Date match': 'Whether one contract, several, or none were open in the months paid. Checkbook gives monthly totals without contract numbers, so money in a shared month can’t be tied to one contract.',
    'How it matched': 'Why the payment’s vendor and the contract’s vendor were treated as the same: same name, a name cut short at 32 letters, a trade name or a close spelling.',
    'Only one contract open': 'Paid in months when exactly one of this agency’s contracts with this vendor was open.',
    'Several contracts open': 'Paid in months when more than one of this agency’s contracts with this vendor was open. The records don’t say which contract the money was for.',
    'No contract open': 'Paid in months when none of this agency’s contracts with this vendor was open.',
    'Paid since Jul 2025': 'What Open Checkbook shows this vendor was paid since July 2025, in every spending category.',
    'Red flags': 'Checks this record set off. A flag means worth a closer look, not proof of wrongdoing.',
    'What it’s for': 'The agency’s description of the work, or its spending category when no description was given.',
    'Payments': 'How these payments line up with this contract’s dates.',
    'Months paid': 'How many months had a payment. Open Checkbook gives one total per month.',
    // ---- vendor payments: the flag's facts
    'Total paid, 2025–27': 'What Open Checkbook shows this agency paid this vendor since July 2025 (the 2025–27 budget period), counting the payment types this check looks at.',
    'Reported contract value': 'The total value of this agency’s contracts with this vendor, as the agency reported them in the Agency Contracts data on data.wa.gov.',
    'Over by': 'How much the payments exceed the reported contract value.',
    'Contract numbers': 'The contract numbers the agency reported for this vendor.',
    'Last contract ended': 'The end date of the last of this agency’s reported contracts with this vendor.',
    'Paid after end': 'Money paid to this vendor in months after that last contract ended.',
    'First month flagged': 'The first month with a payment after the last contract ended.',
    'Latest month flagged': 'The most recent month with a payment after the last contract ended.',
    'Main spending type': 'The Open Checkbook spending category with the most money paid to this vendor.',
    'Matching contracts found': 'Contracts between this agency and this vendor found in the Agency Contracts data, matched by name.',
    'Non-competitive share': 'The share of this agency’s counted contract dollars that weren’t competitively bid, such as sole source and emergency contracts.',
    'Non-competitive dollars': 'The value of this agency’s contracts that weren’t competitively bid.',
    'All counted contracts': 'The total value of all of this agency’s contracts counted by this check.',
    'June 2026': 'What this agency paid all vendors in June 2026, the last month of the fiscal year.',
    'Average month, Jul 2025–May 2026': 'This agency’s average monthly payments to all vendors from July 2025 to May 2026.',
    'June vs. average': 'How many times bigger June’s payments were than the average month.',
    'First payment': 'The first month this vendor shows up in Open Checkbook payments.',
    'Paid since': 'Total paid to this vendor from that first payment on.',
    'Payments in 2023–25': 'Payments to this vendor in the previous budget period, July 2023 to June 2025.',
    'Paying agencies': 'The state agencies that paid this vendor.',
    'Vendor share': 'This vendor’s share of everything this agency paid in this spending category in fiscal year 2026.',
    'Paid to vendor': 'What this agency paid this vendor in this spending category in fiscal year 2026.',
    'Category total': 'What this agency paid all vendors in this spending category in fiscal year 2026.',
    'Payees in category': 'How many vendors this agency paid in this spending category.',
    'Master contracts': 'Statewide master contracts the vendor reported sales under. Agencies can buy from these without a separate bid.',
    'Difference': 'The gap between the sales the vendor reported and the payments Open Checkbook shows.',
    'Contract': 'The contract number the agency reported.',
    'Amendments reported': 'How many amendments (changes) the agency reported for this contract.',
    'Largest reported value': 'The largest contract value reported in the original contract or any amendment.',
    'Contract dates': 'The contract’s start and end dates as the agency reported them.',
    'How bought': 'How the agency says it bought this: for example competitive bid, sole source, emergency, direct buy or an interagency agreement.',
    'Purpose': 'The agency’s category for the contract and its short description of the work.',
    'Purpose given': 'The only description of the work the agency gave.',
    'Value': 'The contract’s value as the agency reported it.',
    'Description': 'The agency’s description of the work. “None given” means the field was left empty.',
    'Paid since July 2025': 'Everything Open Checkbook shows this agency paid this vendor since July 2025.',
    'Flags': 'The automatic checks this record matched. A flag means it’s worth a closer look, not that anything is wrong.',
    // ---- vendor payments: other record fields
    'Agency': 'The state agency.',
    'Vendor (as paid in Checkbook)': 'The vendor’s name as it appears in Open Checkbook payments.',
    'Name used for matching': 'A simplified version of the name, used to match the vendor across payments and contracts.',
    'Vendor kind': 'Our guess at what kind of payee this is, based on its name (company, nonprofit, government, person and so on).',
    'Checkbook spending categories': 'The Open Checkbook spending categories this vendor was paid under.',
    'Spending category': 'The Open Checkbook spending category.',
    'Amount paid': 'What Open Checkbook shows was paid.',
    'Contract value': 'The contract’s value as the agency reported it.',
    'Paid over contract value': 'How much the payments exceed the reported contract value.',
    'Number of contracts or amendments': 'How many contracts or amendments were counted.',
    'Contract end': 'The contract’s end date as reported.',
    'Non-competitive contracts': 'How many contracts weren’t competitively bid.',
    'Share': 'The share described by this check.',
    'June 2026 spending': 'What this agency paid all vendors in June 2026.',
    'First payment month': 'The first month this vendor shows up in Open Checkbook payments.',
    'Agencies that paid': 'The state agencies that paid this vendor.',
    'Category total for this agency': 'What this agency paid all vendors in this spending category.',
    'Vendors paid in this category': 'How many vendors this agency paid in this spending category.',
    'Master-contract sales reported': 'Sales the vendor reported to the state under statewide master contracts.',
    'Reported minus paid': 'Reported sales minus Open Checkbook payments. Negative means more was paid than reported.',
    'Contract number': 'The contract number the agency reported.',
    'Start date': 'The contract’s start date as reported.',
    'Contract type': 'How the agency says it bought this.',
    // ---- vendor payments: table headings
    'Month': 'The month the payments were recorded.',
    'Paid': 'Total paid that month.',
    'Main category': 'The Open Checkbook spending category with the most money from this agency to this vendor.',
    'Contracts on file with this agency': 'Contracts between this agency and this vendor in the Agency Contracts data, fiscal years 2019–2026.',
    'Amendment': 'The original contract or amendment number.',
    'Date': 'The date the agency gave for the original contract or amendment.',
    'Reported amount': 'The amount the agency reported. Some agencies give the new total, some only the change, some $0.',
    'Agency’s note': 'The agency’s explanation for the amendment.',
    'Data year': 'The fiscal year of the Agency Contracts data this row came from.',
    'Start': 'The contract’s start date as reported.',
    'End': 'The contract’s end date as reported.',
    'Paid during its dates': 'Contract-type payments made between the contract’s start and end dates.',
    'Paid minus value': 'Payments during the contract’s dates minus its reported value. Positive means paid more than the value.',
    'Overlaps': 'How many other contracts were active at the same time. Payments in shared months count under each of them.',
    'Source': 'The data.wa.gov dataset the contract came from.',
    // ---- climate awards
    'Recipient': 'Who received the money, as the agency reported it.',
    'Fiscal year': 'The state fiscal year (July to June) or two-year budget period the award is reported in.',
    'Agency that gave the money': 'The state agency that awarded the money.',
    'Budget line': 'The line in the state budget (appropriation) that paid for the award.',
    'CCA account': 'The Climate Commitment Act account the money came from. These accounts are funded by the state’s carbon market.',
    'Amount': 'The award amount the agency reported.',
    'Award amount': 'The award amount the agency reported.',
    'Name found in Checkbook': 'Whether the recipient’s name was found in Open Checkbook payments.',
    'Still in progress': 'Payments for this period are still coming in, so the comparison isn’t final.',
    'Open Checkbook': 'Comparison with Open Checkbook payments.',
    'Emissions cut reported': 'Greenhouse gas reductions the agency reported for this award, in metric tons of carbon dioxide equivalent (MTCO2e).',
    'Dollars per unit of emissions cut': 'The award amount divided by the reported emissions cut: dollars per metric ton.',
    'Budget line median': 'The middle (median) dollars per metric ton for awards in the same budget line that report a cut.',
    'Climate resilience': 'The agency’s answer to “Is this a climate resilience project?” “Data Not Collected” means it wasn’t asked or answered.',
    'Future emissions': 'The agency’s yes or no on whether the project involves research, development or demonstration that could cut emissions in the future.',
    'Energy affordability': 'The agency’s answer to whether the project could reduce energy costs (energy burden) for households.',
    'Overburdened communities': 'Whether the agency says the award gives direct benefits to vulnerable people in overburdened communities (places with high pollution and health burdens), and how much of it. The amount is the agency’s own figure.',
    'How they benefit': 'The agency’s explanation of how overburdened communities benefit.',
    'Tribal support': 'Whether the award is supported by a Tribe, and the amount. The amount is the agency’s own figure.',
    'Tags': 'The state’s project tags, such as Emissions Reduction or Climate Resilience.',
    'State record number': 'The record’s number in the state’s CCA dashboard data.'
  };
  var RX = [
    [/^Paid by this agency/, 'What Open Checkbook shows this agency paid this recipient in the same fiscal year or budget period, from every fund, not just climate money.'],
    [/^Paid by any agency/, 'What Open Checkbook shows any state agency paid this recipient in the same period, from every fund.'],
    [/^This agency’s CCA awards to them/, 'All of this agency’s Climate Commitment Act awards to this recipient in the same period, added up.'],
    [/^Paid in Open Checkbook, FY/, 'What Open Checkbook shows the state paid this vendor in that fiscal year.'],
    [/^Sales reported, FY/, 'Sales the vendor reported to the state under statewide master contracts in that fiscal year.']
  ];
  function find(label) {
    label = String(label || '').replace(/\s+/g, ' ').trim();
    if (D[label]) return D[label];
    for (var i = 0; i < RX.length; i++) if (RX[i][0].test(label)) return RX[i][1];
    return '';
  }
  var tip, on = null, keys = false;   // on = the name whose box is showing, keys = it got there by keyboard
  function show(el) {
    on = el;
    if (!tip) { tip = document.createElement('div'); tip.className = 'fh-tip'; tip.id = 'fh-tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.textContent = el.getAttribute('data-fh'); tip.classList.toggle('beside', el.hasAttribute('data-beside'));
    tip.style.display = 'block';
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    var x = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)), y = r.bottom + 6;
    if (y + h > window.innerHeight - 8) y = r.top - h - 6;
    if (el.hasAttribute('data-beside')) {   // a filter heading: put the box next to the menu, so it doesn't cover the choices
      var right = (el.closest('#side') || el).getBoundingClientRect().right + 8;
      if (right + w <= window.innerWidth - 8) { x = right; y = r.top; }
      y = Math.max(8, Math.min(y, window.innerHeight - h - 8));
    }
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    el.setAttribute('aria-describedby', 'fh-tip');
  }
  function hide(el) { on = null; if (tip) tip.style.display = 'none'; if (el) el.removeAttribute('aria-describedby'); }
  document.addEventListener('mouseover', function (e) { var el = e.target.closest && e.target.closest('[data-fh]'); if (el && el.getAttribute('data-fh')) { keys = false; show(el); } });
  document.addEventListener('mouseout', function (e) { var el = e.target.closest && e.target.closest('[data-fh]'); if (el && !el.contains(e.relatedTarget)) hide(el); });
  // the name itself, or the one inside a drop-down heading reached with the keyboard
  function named(t) { return !t.matches ? null : t.matches('[data-fh]') ? t : t.matches('.ms>button:focus-visible') ? t.querySelector('[data-fh]') : null; }
  document.addEventListener('focusin', function (e) { var el = named(e.target); if (el && el.getAttribute('data-fh')) { keys = true; show(el); } });
  document.addEventListener('focusout', function (e) { if (on && e.target.contains(on)) hide(on); });
  window.addEventListener('scroll', function () { if (on) { if (keys) show(on); else hide(on); } }, { passive: true, capture: true });
  window.FieldHelp = {
    describe: find,
    apply: function (root) {
      Array.prototype.forEach.call((root || document).querySelectorAll('.ev .fact > span:first-child, .ev table.ct th'), function (el) {
        if (el.hasAttribute('data-fh')) return;
        var d = find(el.textContent);
        if (!d) return;
        el.setAttribute('data-fh', d); el.setAttribute('tabindex', '0'); el.classList.add('fh');
      });
    }
  };
})();
