(function () {
 'use strict';

 var DATA = window.RADAR;
 if (!DATA) return;
 var M = DATA.model;
 var CO = M.coefficients;
 var PAGE_SIZE = 12;
 var FACTORS = ['multiple', 'odds', 'scope'];

 var main = document.getElementById('app');
 var snapshotEl = document.getElementById('snapshot');
 var state = { view: 'board', q: '', cat: 'all', scope: 'farm', sort: 'implied', dir: -1, page: 1, selected: null, lq: '', lscope: 'all', lpage: 1, fpage: 1 };

 function fmtUsd(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  var a = Math.abs(n);
  if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (n / 1e6).toFixed(a >= 1e8 ? 1 : 2) + 'M';
  if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
  return '$' + Math.round(n);
 }
 function fmtFull(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
 }
 function fmtPct(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
 }
 function fmtAge(days) {
  if (days === null || days === undefined) return 'unknown';
  if (days >= 365) return (days / 365).toFixed(1) + 'y';
  return Math.max(0, Math.round(days)) + 'd';
 }
 function fmtRatio(n) {
  if (n === null || n === undefined || !isFinite(n)) return 'n/a';
  if (n >= 10) return n.toFixed(1);
  if (n >= 1) return n.toFixed(2);
  if (n >= 0.01) return n.toFixed(3);
  return n.toExponential(1);
 }
 function fmtOdds(o) { return Math.round(o * 100) + '%'; }
 function fmtCoef(n) { return Math.abs(n) >= 1 ? String(Number(n.toFixed(2))) : String(Number(n.toPrecision(2))); }
 function fmtShare(s) {
  if (!(s > 0)) return 'n/a';
  var pct = s * 100;
  return (pct >= 0.01 ? pct.toFixed(2) : pct.toPrecision(2)) + '%';
 }

 function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

 function sigRound(value, digits) {
  if (!(value > 0)) return 1;
  var scale = Math.pow(10, Math.floor(Math.log10(value)) - (digits - 1));
  return Math.max(1, Math.round(value / scale) * scale);
 }
 function sameAt(a, b, digits) {
  return a !== 0 && b !== 0 && a.toPrecision(digits) === b.toPrecision(digits);
 }

 function el(tag, attrs) {
  var node = document.createElement(tag);
  if (attrs) {
   Object.keys(attrs).forEach(function (k) {
    if (k === 'class') node.className = attrs[k];
    else if (k === 'text') node.textContent = attrs[k];
    else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
   });
  }
  for (var i = 2; i < arguments.length; i++) {
   var child = arguments[i];
   if (child === null || child === undefined) continue;
   if (Array.isArray(child)) {
    child.forEach(function (c) {
     if (c === null || c === undefined) return;
     node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
   } else if (typeof child === 'string' || typeof child === 'number') {
    node.appendChild(document.createTextNode(String(child)));
   } else {
    node.appendChild(child);
   }
  }
  return node;
 }

 function categoryCalibration(cat) {
  for (var i = 0; i < M.calibration.categories.length; i++) {
   var c = M.calibration.categories[i];
   if (c.category === cat) return c;
  }
  return null;
 }
 function multipleFor(cat) {
  var c = categoryCalibration(cat);
  var base = c !== null && c.n >= CO.calib_min_n ? c.median : M.calibration.global.median;
  return clamp(base, CO.mult_floor, CO.mult_cap);
 }
 function recompute(row) {
  var f = {
   multiple: multipleFor(row.category),
   odds: 1 - CO.odds_w + CO.odds_w * row.odds,
   scope: row.flags.cex ? CO.scope_cex : row.flags.wrap ? CO.scope_wrap : 1
  };
  var raw = row.tvl_usd * f.multiple * f.odds * f.scope;
  return { f: f, raw: raw, implied: sigRound(raw, CO.sig_digits) };
}

 function readHash() {
  var hash = window.location.hash.replace(/^#/, '');
  if (!hash) return;
  var p = new URLSearchParams(hash);
  if (p.get('view')) state.view = p.get('view');
  if (p.get('q')) state.q = p.get('q');
  if (p.get('cat')) state.cat = p.get('cat');
  if (p.get('scope')) state.scope = p.get('scope');
  if (p.get('sort')) state.sort = p.get('sort');
  if (p.get('dir')) state.dir = Number(p.get('dir')) || -1;
  if (p.get('page')) state.page = Math.max(1, Number(p.get('page')) || 1);
  if (p.get('lq')) state.lq = p.get('lq');
  if (p.get('lscope')) state.lscope = p.get('lscope');
  if (p.get('lpage')) state.lpage = Math.max(1, Number(p.get('lpage')) || 1);
  if (p.get('fpage')) state.fpage = Math.max(1, Number(p.get('fpage')) || 1);
  if (p.get('p')) state.selected = p.get('p');
 }
 function writeHash() {
  var p = new URLSearchParams();
  if (state.view !== 'board') p.set('view', state.view);
  if (state.q) p.set('q', state.q);
  if (state.cat !== 'all') p.set('cat', state.cat);
  if (state.scope !== 'all') p.set('scope', state.scope);
  if (state.sort !== 'implied') p.set('sort', state.sort);
  if (state.dir !== -1) p.set('dir', String(state.dir));
  if (state.page > 1) p.set('page', String(state.page));
  if (state.lq) p.set('lq', state.lq);
  if (state.lscope !== 'all') p.set('lscope', state.lscope);
  if (state.lpage > 1) p.set('lpage', String(state.lpage));
  if (state.fpage > 1) p.set('fpage', String(state.fpage));
  if (state.selected) p.set('p', state.selected);
  var next = p.toString();
  window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
 }
 function go(patch) {
  Object.keys(patch).forEach(function (k) { state[k] = patch[k]; });
  if (!('page' in patch)) state.page = 1;
  writeHash();
  render();
 }

 function filteredRows() {
  var q = state.q.trim().toLowerCase();
  return DATA.rows.filter(function (r) {
   if (r.flags.pegged && (state.scope === 'farm' || state.scope === 'clean')) return false;
   if (state.scope === 'watch' && !r.watch) return false;
   if (state.scope === 'farm' && (r.flags.cex || r.flags.wrap || r.flags.ghost)) return false;
   if (state.scope === 'clean' && (r.flags.ghost || r.flags.fork_of || r.flags.mirror || r.flags.cex || r.flags.wrap)) return false;
   if (state.cat !== 'all' && r.category !== state.cat) return false;
   if (!q) return true;
   var hay = [r.name, r.slug, r.category, (r.chains || []).join(' '), r.flags.fork_of || ''].join(' ').toLowerCase();
   return hay.indexOf(q) >= 0;
  });
 }
 function sortedRows(list) {
  var key = state.sort;
  return list.slice().sort(function (a, b) {
   var av, bv;
   if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
   else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
   else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
   else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
   else if (key === 'odds') { av = a.odds; bv = b.odds; }
   else { av = a.implied_value_usd; bv = b.implied_value_usd; }
   if (av < bv) return -state.dir;
   if (av > bv) return state.dir;
   return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
 }
 function rowFor(slug) {
  for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) return DATA.rows[i];
  return null;
 }

 function badges(row) {
  var out = [];
  if (row.watch) out.push(el('span', { class: 'badge watch', text: 'watchlist' }));
  if (row.flags.fork_of) out.push(el('span', { class: 'badge fork', text: 'fork name' }));
  if (row.flags.mirror) out.push(el('span', { class: 'badge mirror', text: 'mirror name' }));
  if (row.flags.cex) out.push(el('span', { class: 'badge cex', text: 'CEX' }));
  if (row.flags.wrap) out.push(el('span', { class: 'badge wrap', text: 'bridge/stake' }));
  if (row.flags.ghost) out.push(el('span', { class: 'badge ghost', text: 'ghost' }));
  if (row.flags.pegged) out.push(el('span', { class: 'badge mirror', text: 'pegged' }));
  if (out.length === 0) out.push(el('span', { class: 'badge clean', text: 'clean' }));
  return el('div', { class: 'badges' }, out);
 }

 function valueBar(row, max) {
  var lo = Math.min(row.low_usd, row.implied_value_usd);
  var hi = Math.max(row.high_usd, row.implied_value_usd);
  var w = function (v) { return Math.max(0, Math.min(100, v / max * 100)); };
  return el('div', { class: 'value' },
   el('div', { class: 'bar', 'aria-hidden': 'true' },
    el('span', { class: 'track' }),
    el('span', { class: 'band', style: 'left:' + w(lo) + '%;width:' + Math.max(2, w(hi) - w(lo)) + '%' }),
    el('span', { class: 'dot', style: 'left:' + w(row.implied_value_usd) + '%' })
   ),
   el('span', { class: 'money', text: fmtUsd(row.implied_value_usd) })
  );
 }

 function sortHeader(key, label, right) {
  return el('th', { scope: 'col', class: right ? 'r' : null },
   el('button', {
    type: 'button',
    onclick: function () {
     if (state.sort === key) state.dir = -state.dir;
     else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
     writeHash(); render();
    }
   },
    label,
    state.sort === key ? el('span', { class: 'dir', 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
   )
  );
 }

 function formulaStrip(compact) {
  var kids = [el('span', { class: 'f', text: 'implied' }), ' = ', el('span', { class: 'f', text: 'TVL' })];
  FACTORS.forEach(function (f) {
   kids.push(el('span', { class: 'op', text: 'x' }), el('span', { class: 'f', text: f }));
  });
  kids.push(el('span', { class: 'note', text:
   'multiple = bracket(median mcap/TVL of live-token protocols)' +
   ' · odds = ' + (1 - CO.odds_w).toFixed(2) + ' + ' + CO.odds_w + ' x the TVL band base rate' +
   ' · scope = ' + fmtCoef(CO.scope_cex) + ' for a CEX, ' + fmtCoef(CO.scope_wrap) + ' for a bridge or staking product, else 1' }));
  return el('div', { class: 'formula' + (compact ? ' compact' : '') }, kids);
 }

 function planList(row, grid) {
  return el('ol', { class: 'plan' + (grid ? ' grid3' : '') }, row.farm_steps.map(function (s) {
   var at = s.indexOf(' Cost: ');
   var action = at >= 0 ? s.slice(0, at) : s;
   var tail = at >= 0 ? s.slice(at + 1) : '';
   var timeAt = tail.indexOf(' Time: ');
   var cost = timeAt >= 0 ? tail.slice(0, timeAt) : tail;
   var time = timeAt >= 0 ? tail.slice(timeAt + 1) : '';
   return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: cost + (time ? ' - ' + time : '') }));
  }));
 }

 function statCard(label, value, note, cls) {
  return el('div', { class: 'stat' + (cls ? ' ' + cls : '') },
   el('span', { text: label }), el('b', { text: value }), el('small', { text: note })
  );
 }
 function fitStrip() {
  var F = M.fit;
  var g = M.calibration.global;
  var L = DATA.ledger;
  var item = function (label, value, note) {
   return el('div', null, el('span', { text: label }), el('b', { text: value }), el('small', { text: note }));
  };
  return el('section', { class: 'fitstrip', 'aria-label': 'The fit' },
   item('Fitted', M.coefficient_rows.length + ' coefficients', F.fitted + ' grid, ' + F.estimated + ' estimated'),
   item('Validated', F.cv_mae.toFixed(2), 'vs ' + F.flat_mae.toFixed(2) + ' flat: +' + (F.improvement * 100).toFixed(1) + '%, median +' + (F.median_gain * 100).toFixed(1) + '%, ' + F.folds + ' folds'),
   item('Calibrated', fmtRatio(g.median) + 'x', 'median mcap/TVL, n=' + g.n + ' live rows: ' + fmtRatio(g.p25) + ' - ' + fmtRatio(g.p75)),
   item('Ledger', (L.pre + L.live) + ' protocols', L.pre + ' ranked + ' + L.live + ' live-token')
  );
 }

 function econCell(label, value) {
  return el('div', null, el('span', { text: label }), el('b', { text: value }));
 }
 function fmtNet(n) {
  var a = Math.abs(n);
  var s = a >= 1000 ? Math.round(a).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',') : a.toFixed(2);
  return (n >= 0 ? '+$' : '-$') + s;
 }
 function farmCell(r) {
  var e = r.economics;
  return el('td', { class: 'farm-cell' },
   el('b', { class: 'verdict ' + e.verdict.toLowerCase(), text: e.verdict }),
   el('span', { text: '$' + e.capital_usd + ' - ' + e.days + 'd - ' + fmtNet(e.net_per_hour_usd) + '/h' })
  );
 }

 // The farm desk: the plan as a day-by-day schedule, with sliders and an export.
 function deskCost(cap, days) {
  var gas = (cap >= 150 ? 8 : 4) + 6 + Math.round(days / 7) * 2;
  var fees = Math.max(2, Math.round(cap * 0.01));
  var opp = Math.round(cap * 0.04 * days / 365 * 100) / 100;
  return { gas: gas, fees: fees, opp: opp, total: cap + gas + fees + opp };
 }
 function deskDays(st) {
  var cap = st.capital, days = st.days, c = deskCost(cap, days), out = [];
  function add(day, what, cost, min) { out.push({ day: day, what: what, cost: cost, min: min }); }
  add(0, 'Open a fresh wallet for this farm alone and keep the seed phrase offline.', 3, 5);
  add(0, 'Read the docs and the points page: what counts as activity.', 0, 15);
  add(0, 'Fund the wallet with the gas token and ' + fmtFull(cap) + ' of USDC.', cap, 20);
  add(1, 'First position through the app: deposit, borrow, stake or swap.', cap >= 150 ? 8 : 4, 15);
  for (var d = 7; d < days; d += 7) add(d, 'Qualifying action: one deposit, borrow, swap or vote.', 2, 10);
  if (days > 30) add(30, 'Second position: borrow against the first or swap again, with ' + fmtFull(Math.max(25, Math.round(cap / 2))) + ' more capital.', 3, 15);
  for (var k = 30; k < days; k += 30) add(k, 'Checkpoint: if TVL holds and the points page is live, add to $1k, then $5k, then $25k.', 0, 15);
  add(days, 'Exit or unwind if TVL fell 30% or a token listed; claim only from the rewards page the protocol publishes.', c.fees, 10);
  add(days, 'What the capital could have earned elsewhere at 4% a year over the hold.', c.opp, 0);
  return out;
 }
 function farmDesk(row) {
  var st = { capital: row.economics.capital_usd, days: row.economics.days, bps: 1 };
  var cells = el('div', { class: 'calib' });
  var body = el('tbody');
  var pre = el('pre', { class: 'csv' });
  function figures() {
   var c = deskCost(st.capital, st.days), share = st.bps / 10000;
   var net = Math.round((row.implied_value_usd * share - c.total) * 100) / 100;
   return { c: c, net: net, verdict: net >= c.total * 10 ? 'Launch' : net >= c.total ? 'Watch' : 'Skip' };
  }
  // The schedule with the wallet's cash after each row: the farm wallet starts with the capital
  // and the fees, each row spends its cost, and the exit returns the capital plus the net.
  function schedule() {
   var f = figures(), cash = st.capital + f.c.gas + f.c.fees;
   return deskDays(st).map(function (r) {
    if (r.cost !== f.c.opp) cash -= r.cost;
    if (r.day === st.days && r.what.indexOf('Exit or unwind') === 0) cash += st.capital + f.net;
    return { day: r.day, what: r.what, cost: r.cost, min: r.min, cash: Math.round(cash * 100) / 100 };
   });
  }
  function csv() {
   var f = figures();
   var lines = ['# Farm desk - ' + row.name + ' (' + row.slug + ')', '# implied_usd,' + Math.round(row.implied_value_usd), '# capital_usd,' + st.capital, '# hold_days,' + st.days, '# share_bps,' + st.bps, '# cost_usd,' + f.c.total, '# net_usd,' + f.net, '# verdict,' + f.verdict, 'day,what,cost_usd,cash_usd,minutes'];
   schedule().forEach(function (r) { lines.push([r.day, '"' + r.what.replace(/"/g, '""') + '"', r.cost, r.cash, r.min].join(',')); });
   return lines.join('\n');
  }
  function render() {
   var f = figures();
   cells.textContent = '';
   [['Capital', fmtFull(st.capital)], ['Gas', fmtFull(f.c.gas)], ['Fees', fmtFull(f.c.fees)], ['Opportunity at 4%', fmtFull(f.c.opp)], ['Cost', fmtFull(f.c.total)], ['Break-even share', fmtShare(f.c.total / row.implied_value_usd)], ['Net at ' + (st.bps / 100) + '%', fmtNet(f.net)], ['Net per hour', fmtNet(f.net / (st.days * 24)) + '/h'], ['Verdict', f.verdict]].forEach(function (p) { cells.appendChild(econCell(p[0], p[1])); });
   body.textContent = '';
   schedule().forEach(function (r) {
    body.appendChild(el('tr', null, el('td', { class: 'n', text: 'day ' + r.day }), el('td', { text: r.what }), el('td', { class: 'n ' + (r.cost ? 'neg' : 'dim'), text: r.cost ? fmtNet(-r.cost) : '-' }), el('td', { class: 'n', text: fmtFull(r.cash) }), el('td', { class: 'n dim', text: r.min ? r.min + 'm' : '-' })));
   });
   pre.textContent = csv();
  }
  function slider(label, min, max, step, key, unit) {
   var out = el('b', { text: st[key] + unit });
   var input = el('input', { type: 'range', min: min, max: max, step: step, value: st[key], 'aria-label': label, oninput: function (ev) { st[key] = Number(ev.target.value); out.textContent = st[key] + unit; render(); } });
   return el('label', { class: 'slider' }, el('span', { text: label }), input, out);
  }
  var download = el('a', { class: 'btn', href: '#', text: 'Export CSV', onclick: function (ev) {
   ev.preventDefault();
   var a = document.createElement('a');
   a.href = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }));
   a.download = 'farm-desk-' + row.slug + '.csv';
   document.body.appendChild(a); a.click(); document.body.removeChild(a);
  } });
  render();
  return el('div', null,
   el('div', { class: 'sliders' }, slider('Capital', 50, 1000, 50, 'capital', ' USD'), slider('Hold', 7, 180, 1, 'days', ' days'), slider('Share', 1, 100, 1, 'bps', ' bp')),
   cells,
   el('div', { class: 'table-wrap' }, el('table', { class: 'factors' },
    el('thead', null, el('tr', null, el('th', { text: 'Day' }), el('th', { text: 'What happens' }), el('th', { class: 'r', text: 'Cost' }), el('th', { class: 'r', text: 'Cash' }), el('th', { class: 'r', text: 'Time' }))), body)),
   el('div', { class: 'export' }, download, el('span', { class: 'why', text: 'the same rows as the table, cash column included, with the sliders at their values' })),
   el('h3', { class: 'csv-head', text: 'The export, line by line' }),
   pre,
   el('details', null, el('summary', { text: 'The nine steps in full' }), planList(row, false))
  );
 }

 function boardView() {
  var list = sortedRows(filteredRows());
  var pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  var page = Math.min(state.page, pages);
  var slice = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  var max = DATA.rows[0].implied_value_usd || 1;

  var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category; }))).sort();
  var search = el('input', { type: 'search', id: 'q', placeholder: 'Name, category, chain or fork parent', value: state.q, 'aria-label': 'Search the board' });
  search.addEventListener('input', function () { state.q = search.value; state.page = 1; writeHash(); render(); });
  var select = el('select', { id: 'cat', 'aria-label': 'Filter by category' },
   el('option', { value: 'all', text: 'All categories' }),
   categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.cat ? 'selected' : null }); })
  );
  select.addEventListener('change', function () { state.cat = select.value; state.page = 1; writeHash(); render(); });
  function scopeButton(id, label) {
   return el('button', {
    type: 'button', 'aria-pressed': state.scope === id ? 'true' : 'false', text: label,
    onclick: function () { state.scope = id; state.page = 1; writeHash(); render(); }
   });
  }

  var tbody = el('tbody');
  slice.forEach(function (r) {
   tbody.appendChild(el('tr', {
    class: r.rank <= 12 ? 'top10' : null,
    tabindex: '0',
    onclick: function () { go({ view: 'board', selected: r.slug }); },
    onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go({ view: 'board', selected: r.slug }); } }
   },
    el('td', { class: 'rank' }, el('b', { text: String(r.rank) })),
    el('td', null, el('div', { class: 'name' },
     el('b', { text: r.name }),
     el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + ((r.chains && r.chains.length) ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
    )),
    el('td', { class: 'num r', text: fmtUsd(r.tvl_usd) }),
    el('td', { class: 'num r ' + (r.change_7d === null ? 'dim' : r.change_7d >= 0 ? 'pos' : 'neg'), text: r.change_7d === null ? 'n/a' : fmtPct(r.change_7d) }),
    el('td', { class: 'num r ' + (r.age_days === null ? 'dim' : ''), text: fmtAge(r.age_days) }),
    el('td', { class: 'num r', title: 'TVL band ' + r.odds_band + ' base rate ' + r.odds.toFixed(3), text: fmtOdds(r.odds) }),
    el('td', null, valueBar(r, max)),
    farmCell(r),
    el('td', null, badges(r))
   ));
  });
  if (slice.length === 0) {
   tbody.appendChild(el('tr', null, el('td', { colspan: '9' },
    el('div', { class: 'panel-pad' },
     el('h2', { text: 'No protocol matches that filter' }),
     el('p', { class: 'prose', text: 'Clear the search or pick another category to see the board again.' }),
     el('button', { class: 'back', type: 'button', text: 'Clear filters', onclick: function () { go({ q: '', cat: 'all', scope: 'all' }); }, style: 'margin-top:10px' })
    )
   )));
  }

  var pager = pagerFor(page, pages, list.length, function (n) { state.page = n; writeHash(); render(); });
  var watchOn = DATA.rows.filter(function (r) { return r.watch; }).length;

  var first = slice[0];
  return el('div', null,
   el('section', { class: 'lede' },
    el('div', null,
     el('h1', null, DATA.board_size + ' pre-token protocols, ', el('em', { text: 'one model' })),
     el('p', null, 'Every protocol the snapshot records with no token (', el('code', { text: 'gecko_id' }), ' and ', el('code', { text: 'symbol' }), ' both null), scored by ', M.version, ': a TVL multiple calibrated on the protocols that trade, merged with brackets for odds and scope. Growth, age, chains, missing figures and mirror names are shown, but the fit gave them weight 0.')
    ),
    el('div', { class: 'claim' }, 'ESTIMATE, NOT A PRICE', el('br'), el('b', { text: watchOn + ' / ' + DATA.watchlist_size }), ' watchlist ranked')
   ),
   el('section', { class: 'stats', 'aria-label': 'Headline numbers' },
    statCard('Watchlist', watchOn + ' / ' + DATA.watchlist_size, 'of the list, all ranked', 'key'),
    statCard('Early rows', String(DATA.early_size), 'outside the watchlist'),
    statCard('Ghost rows', String(DATA.stats.ghost_rows), DATA.stats.watch_ghosts + ' on the watchlist, ' + DATA.stats.pegged_rows + ' pegged', 'warn'),
    statCard('Scoped down', String(DATA.stats.cex_rows + DATA.stats.wrap_rows), DATA.stats.cex_rows + ' CEX + ' + DATA.stats.wrap_rows + ' wrapped', 'warn'),
    statCard('Top-10 share', Math.round(DATA.stats.top10_share * 100) + '%', 'of the board\'s value'),
    statCard('Farm verdicts', DATA.stats.farm_launch + ' Launch', DATA.stats.farm_watch + ' watch - ' + DATA.stats.farm_skip + ' skip', 'key')
   ),
   fitStrip(),
   formulaStrip(true),
   el('div', { class: 'controls' },
    el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
    el('div', { class: 'field' }, el('label', { for: 'cat', text: 'Category' }), select),
    el('div', { class: 'field' }, el('span', { class: 'of', text: 'Scope' }), el('div', { class: 'seg' }, scopeButton('all', 'All'), scopeButton('watch', 'Watchlist'), scopeButton('farm', 'Launchable'), scopeButton('clean', 'Clean'))),
    el('span', { class: 'count', text: list.length + ' rows - ' + PAGE_SIZE + ' a page' })
   ),
   el('div', { class: 'panel' },
    el('div', { class: 'table-wrap' },
     el('table', null,
      el('thead', null, el('tr', null,
       sortHeader('implied', 'Rank'),
       sortHeader('name', 'Protocol'),
       sortHeader('tvl', 'TVL', true),
       sortHeader('growth', '7d', true),
       sortHeader('age', 'Age', true),
       sortHeader('odds', 'Odds', true),
       sortHeader('implied', 'Implied value', true),
       el('th', { scope: 'col', class: 'r', text: 'Farm / h' }),
       el('th', { scope: 'col', text: 'Marks' })
      )),
      tbody
     )
    ),
    pager
   ),
  );
 }
 function farmView() {
  var pages = Math.max(1, Math.ceil(DATA.rows.length / 6));
  var page = Math.min(state.fpage, pages);
  var cards = DATA.rows.slice((page - 1) * 6, page * 6).map(function (r) {
   var e = r.economics;
   return el('section', { class: 'panel panel-pad' },
    el('div', { class: 'farmhead' },
     el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: '#' + r.rank + ' - ' + r.category + ' - ' + (r.watch ? 'watchlist' : 'early') })),
     el('b', { class: 'verdict ' + e.verdict.toLowerCase(), text: e.verdict })
    ),
    el('div', { class: 'calib' },
     econCell('Capital', fmtFull(e.capital_usd)), econCell('Gas', fmtFull(e.gas_usd)), econCell('Fees', fmtFull(e.fees_usd)),
     econCell('Opportunity at 4%', fmtFull(e.opportunity_usd)),
     econCell('Cost', fmtFull(e.capital_usd + e.gas_usd + e.fees_usd + e.opportunity_usd)),
     econCell('Break-even share', fmtShare(e.breakeven_share)), econCell('Net at 0.01%', fmtNet(e.net_usd)),
     econCell('Net per hour', fmtNet(e.net_per_hour_usd) + '/h'), econCell('Hold', e.days + ' days')
    ),
    planList(r, true)
   );
  });
  return el('div', null,
   el('section', { class: 'lede' },
    el('div', null, el('h1', null, 'Farm desk: ', el('em', { text: 'one plan per row' })), el('p', null, 'Every board row with the steps to farm it, what each costs and how long it takes, and the economics the verdict comes from.')),
    el('div', { class: 'claim' }, 'PLAN PER ROW', el('br'), el('b', { text: DATA.rows.length + ' rows' }))
   ),
   el('div', { class: 'stack' }, cards),
   pagerFor(page, pages, DATA.rows.length, function (n) { state.fpage = n; writeHash(); render(); })
  );
 }

 function ledgerView() {
  var L = DATA.ledger;
  var at = {};
  L.columns.forEach(function (c, i) { at[c] = i; });
  var q = state.lq.trim().toLowerCase();
  var rows = L.rows.filter(function (r) {
   var hasToken = r[at.listed] !== null || r[at.mcap] !== null;
   if (state.lscope === 'pre' && r[at.rank] === null) return false;
   if (state.lscope === 'live' && r[at.rank] !== null) return false;
   if (state.lscope === 'mcap' && r[at.mcap] === null) return false;
   if (state.lscope === 'watch' && !r[at.watch]) return false;
   if (!q) return true;
   var hay = [r[at.name], r[at.slug], r[at.category], (r[at.chains] || []).join(' ')].join(' ').toLowerCase();
   return hay.indexOf(q) >= 0;
  });
  var pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  var page = Math.min(state.lpage, pages);
  var slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  var search = el('input', { type: 'search', id: 'lq', placeholder: 'Name, slug, category or chain', value: state.lq, 'aria-label': 'Search the ledger' });
  search.addEventListener('input', function () { state.lq = search.value; state.lpage = 1; writeHash(); render(); });
  function scopeButton(id, label) {
   return el('button', {
    type: 'button', 'aria-pressed': state.lscope === id ? 'true' : 'false', text: label,
    onclick: function () { state.lscope = id; state.lpage = 1; writeHash(); render(); }
   });
  }

  var tbody = el('tbody');
  slice.forEach(function (r) {
   var pre = r[at.rank] !== null;
   tbody.appendChild(el('tr', { onclick: function () { if (pre) go({ view: 'board', selected: r[at.slug] }); } },
    el('td', { class: 'rank' }, el('b', { text: pre ? String(r[at.rank]) : '-' })),
    el('td', null, el('div', { class: 'name' },
     el('b', { text: r[at.name] }),
     r[at.watch] ? el('span', { class: 'badge watch', text: 'watchlist' }) : null,
     r[at.pegged] ? el('span', { class: 'badge mirror', text: 'pegged' }) : null
    )),
    el('td', { class: 'dim', text: r[at.category] }),
    el('td', { class: 'dim', text: (r[at.chains] || []).slice(0, 2).join(', ') }),
    el('td', { class: 'num r', text: fmtUsd(r[at.tvl]) }),
    el('td', { class: 'num r ' + (r[at.chg7d] === null ? 'dim' : r[at.chg7d] >= 0 ? 'pos' : 'neg'), text: r[at.chg7d] === null ? 'n/a' : fmtPct(r[at.chg7d]) }),
    el('td', { class: 'num r', text: r[at.mcap] === null ? '-' : fmtUsd(r[at.mcap]) }),
    el('td', { class: 'num r', text: r[at.multiple] === null ? '-' : fmtRatio(r[at.multiple]) }),
    el('td', { class: 'num r' }, pre ? el('b', { text: fmtUsd(r[at.implied]) }) : el('span', { class: 'dim', text: 'trades' }))
   ));
  });

  return el('div', null,
   el('section', { class: 'lede' },
    el('div', null,
     el('h1', null, 'Ledger: all ', el('em', { text: L.pre + L.live + ' protocols' })),
     el('p', null, 'Every protocol the snapshot records, one row each, so a reader can check the board against the market: the ', L.pre, ' pre-token rows carry a rank and an implied value, the ', L.live, ' live-token rows a market cap and multiple. ', M.calibration.global.n, ' live rows have both and calibrate the multiple; the ', DATA.watchlist_size, ' watchlist slugs are all here and ranked, the pegged ones marked.')
    ),
    el('div', { class: 'claim' }, 'SNAPSHOT ' + DATA.as_of, el('br'), el('b', { text: L.pre + ' pre-token + ' + L.live + ' live' }))
   ),
   el('div', { class: 'controls' },
    el('div', { class: 'field' }, el('label', { for: 'lq', text: 'Search' }), search),
    el('div', { class: 'field' }, el('span', { class: 'of', text: 'Scope' }), el('div', { class: 'seg' }, scopeButton('all', 'All'), scopeButton('pre', 'Pre-token'), scopeButton('live', 'Live-token'), scopeButton('mcap', 'Market cap'), scopeButton('watch', 'Watchlist'))),
    el('span', { class: 'count', text: rows.length + ' rows - ' + PAGE_SIZE + ' a page' })
   ),
   el('div', { class: 'panel' },
    el('div', { class: 'table-wrap' },
     el('table', null,
      el('thead', null, el('tr', null,
       el('th', { text: 'Rank' }), el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'Chains' }),
       el('th', { class: 'r', text: 'TVL' }), el('th', { class: 'r', text: '7d' }), el('th', { class: 'r', text: 'Market cap' }), el('th', { class: 'r', text: 'mcap/TVL' }), el('th', { class: 'r', text: 'Implied' })
      )),
      tbody
     )
    ),
    pagerFor(page, pages, rows.length, function (n) { state.lpage = n; writeHash(); render(); })
   )
  );
 }

 function pagerFor(page, pages, total, setPage) {
  function button(n) {
   return el('button', { type: 'button', 'aria-current': n === page ? 'page' : null, text: String(n), onclick: function () { setPage(n); } });
  }
  return el('div', { class: 'pager' },
   el('span', { class: 'of', text: (page - 1) * PAGE_SIZE + 1 + '-' + Math.min(page * PAGE_SIZE, total) + ' of ' + total }),
   el('div', { class: 'pages' },
    el('button', { type: 'button', text: '<', disabled: page <= 1 ? 'disabled' : null, onclick: function () { setPage(page - 1); } }),
    pageWindow(page, pages).map(function (n) {
     if (n === null) return el('span', { class: 'of', text: '...' });
     return button(n);
    }),
    el('button', { type: 'button', text: '>', disabled: page >= pages ? 'disabled' : null, onclick: function () { setPage(page + 1); } })
   )
  );
 }

 function pageWindow(page, pages) {
  var out = [];
  var push = function (n) { if (out.indexOf(n) < 0) out.push(n); };
  push(1);
  for (var n = page - 2; n <= page + 2; n++) if (n > 1 && n < pages) push(n);
  if (pages > 1) push(pages);
  out.sort(function (a, b) { return a - b; });
  var withGaps = [];
  out.forEach(function (n, i) {
   if (i > 0 && n - out[i - 1] > 1) withGaps.push(null);
   withGaps.push(n);
  });
  return withGaps;
 }

 function detailView() {
  var row = rowFor(state.selected);
  if (!row) { state.selected = null; return boardView(); }
  var r = recompute(row);
  var f = r.f;
  var cat = categoryCalibration(row.category);
  var used = cat !== null && cat.n >= CO.calib_min_n ? cat : null;
  var ref = used !== null ? used : M.calibration.global;
  var proofSame = sameAt(r.implied, row.implied_value_usd, CO.sig_digits);
  var issueSame = sameAt(sigRound(r.raw / f.odds, CO.sig_digits), row.value_if_issued_usd, CO.sig_digits);

  function factorRow(label, sym, value, bracket, note) {
   return el('tr', null,
    el('td', { text: label }),
    el('td', { class: 'sym', text: sym }),
    el('td', { class: 'n' }, el('b', { text: value })),
    el('td', { class: 'n dim', text: bracket }),
    el('td', { class: 'n dim', text: note })
   );
  }

  var notes = [];
  if (row.watch) notes.push(el('li', null, el('b', { text: 'On the watchlist. ' }), 'The house rule kept it: above the floor, no token recorded, not a wrapped or staked product of one that trades.'));
  if (row.flags.pegged) notes.push(el('li', null, el('b', { text: 'Pegged name. ' }), 'The name is a fiat coin, so its TVL is a stable asset\'s own supply, not a launch to farm: it is kept in the ledger, marked on the board and left out of the farm scope.'));
  if (row.flags.ghost) notes.push(el('li', null, el('b', { text: 'Ghost. ' }), 'The model had to do without: ' + row.flags.ghost_reasons.join(', ') + '. It is ranked on what the snapshot does show, and the missing figures are listed below.'));
  if (row.flags.fork_of) notes.push(el('li', null, el('b', { text: 'Fork name. ' }), 'It extends "', row.flags.fork_of, '"', row.flags.fork_of_live ? ', whose token already trades.' : ', another protocol with no token recorded.', ' Read both before farming: the TVL may be one product under two names.'));
  if (row.flags.mirror) notes.push(el('li', null, el('b', { text: 'Mirror name. ' }), 'The name marks a version or a wrapped or staked product, so its TVL may belong to a token that already trades. The fit priced no discount for it: mirror names carry weight 0.'));
  if (row.flags.cex) notes.push(el('li', null, el('b', { text: 'CEX. ' }), 'An exchange is not a launch to farm: its scope is ' + fmtCoef(CO.scope_cex) + ', so it is ranked down, not hidden.'));
  if (row.flags.wrap) notes.push(el('li', null, el('b', { text: 'Bridge or staking product. ' }), 'Its TVL may belong to a token that already trades: scope ' + fmtCoef(CO.scope_wrap) + '.'));
  notes.push(el('li', null, el('b', { text: 'Token odds. ' }), 'The TVL band ' + row.odds_band + ' records ' + fmtOdds(row.odds) + ' of its protocols with a token, smoothed by one live and one pre-token count. It is a base rate of the snapshot\'s own population, not a forecast.'));
  if (!row.watch) notes.push(el('li', null, el('b', { text: 'Early radar. ' }), 'Not on the watchlist (below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor, or the rule set it aside). The watchlist is a floor, not a ceiling: it is ranked by the same model.'));
  if (row.flags.fork_of_live === false && row.flags.fork_of) notes.push(el('li', null, el('b', { text: 'Fork parent. ' }), 'Its parent records no token either, so the pair may be one product under two names: read both before farming.'));
  notes.push(el('li', null, el('b', { text: 'Figures. ' }), 'TVL ' + fmtFull(row.tvl_usd) + ', 7d ' + fmtPct(row.change_7d) + ', age ' + fmtAge(row.age_days) + ', chains ' + ((row.chains || []).join(', ') || 'none recorded') + '.'));

  return el('div', null,
   el('div', { class: 'detail-head' },
    el('a', { class: 'back', href: '#', onclick: function (e) { e.preventDefault(); go({ selected: null }); } }, '< Board'),
    el('div', { class: 'detail-title' },
     el('span', { class: 'eyebrow', text: (row.category || 'Other') + ' - ' + ((row.chains && row.chains.length) ? row.chains.join(', ') : 'unnamed chain') }),
     el('h1', { text: row.name }),
     el('p', { class: 'sub', text: 'Slug ' + row.slug + ' - ' + (row.flags.ghost ? 'ghost row' : 'complete row') + ' - ' + (row.flags.fork_of ? 'fork name of ' + row.flags.fork_of : 'own name') }),
     badges(row)
    ),
    el('div', { class: 'rank-chip' },
     el('span', { text: 'Rank' }),
     el('b', { text: row.rank + ' / ' + DATA.board_size }),
     el('small', { text: 'of ' + DATA.watchlist_size + ' watchlist + ' + DATA.early_size + ' early' })
    )
   ),
   el('div', { class: 'grid' },
    el('section', { class: 'panel panel-pad' },
     el('h2', null, 'Implied value ', el('b', { text: M.version })),
     el('div', { class: 'big-value' },
      el('b', { text: fmtUsd(row.implied_value_usd) }),
      el('span', null, 'median estimate', el('br'), 'not a price')
     ),
     el('div', { class: 'range-line' },
      'Range ', el('b', { text: fmtUsd(row.low_usd) + ' - ' + fmtUsd(row.high_usd) }),
      el('span', { class: 'why', text: 'the ' + (used !== null ? row.category : 'whole market') + ' p25-p75 market multiple around the estimate (n=' + ref.n + ', median ' + fmtRatio(ref.median) + ')' })
     ),
     el('div', { class: 'range-line' },
      'If a token issued: ', el('b', { text: fmtUsd(row.value_if_issued_usd) }), ' - token odds ', el('b', { text: fmtOdds(row.odds) }),
      el('span', { class: 'why', text: 'the value before the odds bracket, and the band ' + row.odds_band + ' base rate it comes from' })
     ),
     el('div', { class: 'proof' + (proofSame && issueSame ? '' : ' bad') },
      'Page proof: ', fmtFull(row.tvl_usd), ' x ' + fmtRatio(f.multiple) + ' x ' + f.odds.toFixed(3) + ' x ' + f.scope.toFixed(3) + ' = ' + fmtFull(r.implied),
      el('br'),
      proofSame && issueSame
       ? el('b', { text: 'Same number the board carries (' + fmtFull(row.implied_value_usd) + '), and the same value if issued (' + fmtFull(row.value_if_issued_usd) + '): the page and board.json are one arithmetic.' })
       : el('b', { text: 'Differs from the board (' + fmtFull(row.implied_value_usd) + '): the data would be stale.' })
     ),
     el('h3', { text: 'The factors, bracketed and merged' }),
     el('div', { class: 'table-wrap' },
      el('table', { class: 'factors' },
       el('thead', null, el('tr', null,
        el('th', { text: 'Factor' }), el('th', { text: 'Symbol' }), el('th', { class: 'r', text: 'This row' }), el('th', { class: 'r', text: 'Bracket' }), el('th', { class: 'r', text: 'Ledger' })
       )),
       el('tbody', null,
        factorRow('TVL', 'TVL', fmtUsd(row.tvl_usd), 'snapshot', 'input'),
        factorRow('Calibrated multiple', 'm', fmtRatio(f.multiple), CO.mult_floor + ' - ' + CO.mult_cap, used !== null ? row.category + ' n=' + used.n : 'all n=' + M.calibration.global.n),
        factorRow('Token odds', 'O', f.odds.toFixed(3), (1 - CO.odds_w).toFixed(2) + ' - 1', row.odds_band + ' at ' + row.odds.toFixed(3)),
        factorRow('Scope', 'S', f.scope.toFixed(3), fmtCoef(CO.scope_cex) + ' - 1', row.flags.cex ? 'CEX' : row.flags.wrap ? 'bridge/stake' : 'full'),
        el('tr', { class: 'total' },
         el('td', { colspan: '2', text: 'Implied value = TVL x m x O x S' }), el('td', { class: 'n' }, el('b', { text: fmtUsd(row.implied_value_usd) })), el('td', { class: 'n dim', text: '1 - 1e14' }), el('td', { class: 'n dim', text: 'gate cap' })
        )
       )
      )
     ),
     el('p', { class: 'prose', text: 'The median market-cap-to-TVL ratio of the live-token protocols: n=' + ref.n + ', p25 ' + fmtRatio(ref.p25) + ', p75 ' + fmtRatio(ref.p75) + '. Per category at ' + CO.calib_min_n + ' or more samples, else overall.' })
    ),
    el('div', null,
     el('section', { class: 'panel panel-pad' },
      el('h2', null, 'Farm desk ', el('b', { text: 'day by day' })),
      el('p', { class: 'prose', text: 'The sliders move the schedule, costs and verdict together. Launch: net returns ten times the cost; Watch: it returns it; Skip: it does not. Per hour is net over the hold. Defaults are the row economics: $' + row.economics.capital_usd + ' of capital, ' + row.economics.days + ' days, 0.01% share.' }),
      farmDesk(row)
     ),
     el('section', { class: 'panel panel-pad', style: 'margin-top:14px' },
      el('h2', { text: 'Flags and notes' }),
      el('ul', { class: 'notes' }, notes)
     )
    )
   )
  );
 }

 function modelView() {
  var g = M.calibration.global;
  var used = M.calibration.categories.filter(function (c) { return c.n >= CO.calib_min_n; });
  var strongest = M.coefficient_rows.slice().sort(function (a, b) { return b.ablation_shift - a.ablation_shift; });

  var coeffBody = el('tbody');
  M.coefficient_rows.forEach(function (c) {
   coeffBody.appendChild(el('tr', { class: c.ablation_shift >= 0.05 ? 'hl' : null },
    el('td', null, el('b', { text: c.label })),
    el('td', { class: 'sym', text: c.id }),
    el('td', { class: 'n' }, el('b', { text: fmtCoef(c.value) })),
    el('td', { class: 'n dim', text: c.bracket }),
    el('td', { class: 'n' }, el('span', { class: 'meter' }, el('i', { style: 'width:' + Math.max(1, Math.min(100, c.ablation_shift * 100)) + '%' })), ' ' + (c.ablation_shift * 100).toFixed(1) + '%'),
    el('td', { class: 'n', text: Math.round(c.ablation_moved * 100) + '%' }),
    el('td', { class: 'n', text: c.ablation_top20 + '/20' })
   ));
  });

  var F = M.fit;
  var fitBody = el('tbody');
  F.records.forEach(function (r) {
   var gain = r.cv_neutral - r.cv_error;
   fitBody.appendChild(el('tr', { class: gain > 0.001 ? 'hl' : null },
    el('td', null, el('b', { text: r.id })),
    el('td', { class: 'n', text: fmtCoef(r.value) }),
    el('td', { class: 'n dim', text: r.grid.length ? r.grid.map(fmtCoef).join(' ') : 'estimator' }),
    el('td', { class: 'n', text: r.cv_error.toFixed(3) }),
    el('td', { class: 'n ' + (gain > 0.001 ? 'pos' : gain < -0.001 ? 'neg' : 'dim'), text: (gain > 0 ? '+' : '') + gain.toFixed(3) }),
    el('td', { class: 'why', text: r.source })
   ));
  });

  var bandChips = M.odds_bands.map(function (b) {
   return el('span', { class: 'chip', title: b.live + ' live and ' + b.pre + ' pre-token protocols in this band' },
    b.label + ' ', el('b', { text: fmtOdds(b.odds) }));
  });

  return el('div', null,
   el('section', { class: 'lede' },
    el('div', null,
     el('h1', null, M.version + ': the ', el('em', { text: 'Merging Bracket Formula' })),
     el('p', { text: 'Every factor is a bracket: a value held between a floor and a cap. The brackets are merged by multiplication, so each one can be read alone, changed alone and ablated alone.' })
    ),
    el('div', { class: 'claim' }, M.coefficient_rows.length + ' COEFFICIENTS', el('br'), el('b', { text: used.length + ' categories calibrated' }))
   ),
   el('section', { class: 'panel panel-pad' },
    el('h2', null, 'The formula'),
    formulaStrip(false)
   ),
   el('section', { class: 'panel panel-pad', style: 'margin-top:14px' },
    el('h2', null, 'The fit ', el('b', { text: 'how each coefficient was chosen' })),
    el('div', { class: 'calib' },
     econCell('Sample', 'n=' + F.n),
     econCell('Folds', String(F.folds)),
     econCell('Held-out error', F.cv_mae.toFixed(4)),
     econCell('One flat multiple', F.flat_mae.toFixed(4)),
     econCell('Category medians', F.category_mae.toFixed(4)),
     econCell('Better than flat', (F.improvement * 100).toFixed(1) + '%'),
     econCell('Median gain', (F.median_gain * 100).toFixed(1) + '%'),
     econCell('Improvement 90%', (F.improvement_lo * 100).toFixed(1) + ' to ' + (F.improvement_hi * 100).toFixed(1) + '%'),
     econCell('Rows won', Math.round(F.paired_wins * 100) + '%'),
     econCell('Fold wins', F.fold_wins + ' / ' + F.fold_scores.length),
     econCell('Fold error', F.fold_min.toFixed(2) + ' / ' + F.fold_median.toFixed(2) + ' / ' + F.fold_max.toFixed(2)),
     econCell('Shuffled labels', F.null_mae.toFixed(2) + ' (' + (F.null_gain * 100).toFixed(0) + '% below)'),
     econCell('Second shuffle', F.null_mae_2.toFixed(2)),
     econCell('Coefficients', F.fitted + ' grid + ' + F.estimated + ' estimated + ' + (M.coefficient_rows.length - F.fitted - F.estimated) + ' stated')
    ),
    el('div', { class: 'folds' }, F.fold_scores.map(function (s, i) {
     var d = s.cv - s.flat;
     return el('span', { class: 'chip ' + (d < 0 ? 'win' : 'loss'), title: 'fold ' + (i + 1) + ': ' + s.n + ' rows held out, error ' + s.cv.toFixed(3) + ' against a flat multiple\'s ' + s.flat.toFixed(3), text: (d < 0 ? '-' : '+') + Math.abs(d).toFixed(2) });
    })),
    el('p', { class: 'prose', text: F.procedure }),
    el('div', { class: 'table-wrap', style: 'margin-top:10px' },
     el('table', { class: 'tight' },
      el('thead', null, el('tr', null,
       el('th', { text: 'Coefficient' }), el('th', { class: 'r', text: 'Value' }), el('th', { class: 'r', text: 'Grid' }), el('th', { class: 'r', text: 'Held-out' }), el('th', { class: 'r', text: 'vs neutral' }), el('th', { text: 'How it was chosen' })
      )),
      fitBody
     )
    ),
    el('p', { class: 'prose', text: 'Held-out is one split\'s error at the fitted values; vs neutral subtracts the same split with the coefficient neutral. Fold error is the smallest, middle and largest of the 15 folds, each against a flat multiple on the same rows; the chips are one per fold. Improvement 90% resamples held-out rows in pairs; rows won is the share the fit beats the flat multiple on. Shuffled labels reruns the procedure on shuffled caps, so the gap below it is what the fit reads.' })
   ),
   el('div', { class: 'cols', style: 'margin-top:14px' },
    el('section', { class: 'panel panel-pad' },
     el('h2', null, 'Coefficients ', el('b', { text: String(M.coefficient_rows.length) })),
     el('p', { class: 'prose', text: 'Ablation is measured: the board is rebuilt with the coefficient at its neutral value. Median shift is the median change per row, Moved the share of rows that changed, Top-20 how many of the top twenty stayed.' }),
     el('div', { class: 'table-wrap' },
      el('table', { class: 'tight' },
       el('thead', null, el('tr', null,
        el('th', { text: 'Coefficient' }), el('th', { text: 'Id' }), el('th', { class: 'r', text: 'Value' }), el('th', { class: 'r', text: 'Bracket' }), el('th', { class: 'r', text: 'Median shift' }), el('th', { class: 'r', text: 'Moved' }), el('th', { class: 'r', text: 'Top-20' })
       )),
       coeffBody
      )
     ),
     el('p', { class: 'prose' },
      'Strongest bracket: ', el('b', { text: strongest[0].label }),
      ' (' + (strongest[0].ablation_shift * 100).toFixed(1) + '% median shift). Weakest: ', el('b', { text: strongest[strongest.length - 1].label }),
      ' (' + (strongest[strongest.length - 1].ablation_shift * 100).toFixed(1) + '%). A coefficient that moves nothing is a coefficient the snapshot cannot test.'
     )
    ),
    el('div', null,
     el('section', { class: 'panel panel-pad' },
      el('h2', null, 'Calibration ', el('b', { text: 'from the snapshot' })),
      el('div', { class: 'calib' },
       el('div', null, el('span', { text: 'Live-token protocols' }), el('b', { text: 'n=' + g.n })),
       el('div', null, el('span', { text: 'p25 multiple' }), el('b', { text: fmtRatio(g.p25) })),
       el('div', null, el('span', { text: 'Median' }), el('b', { text: fmtRatio(g.median) })),
       el('div', null, el('span', { text: 'p75 multiple' }), el('b', { text: fmtRatio(g.p75) }))
      ),
      el('p', { class: 'prose', text: 'The multiple is the median market cap over TVL of the ' + g.n + ' live-token protocols that record both. The spread is wide (' + fmtRatio(g.p25) + ' to ' + fmtRatio(g.p75) + '): an estimate carries a range.' }),
      el('p', { class: 'prose', text: used.length + ' categories have ' + CO.calib_min_n + ' or more live-token protocols and get their own median; a smaller one falls back to the whole market: one sample is not a market.' })
     ),
     el('section', { class: 'panel panel-pad', style: 'margin-top:14px' },
      el('h2', null, 'Token odds ', el('b', { text: 'by TVL band' })),
      el('p', { class: 'prose', text: 'The share of the snapshot\'s protocols in each TVL band that record a token, smoothed by one live and one pre-token count. Board median: ' + fmtOdds(M.odds_median) + '.' }),
      el('div', { class: 'chips' }, bandChips)
     )
    )
   )
  );
 }

 function render() {
  main.textContent = '';
  snapshotEl.textContent = 'snapshot ' + DATA.as_of + ' - floor $' + Math.round(DATA.floor_usd / 1e6) + 'M';
  var view = state.selected ? detailView() : state.view === 'model' ? modelView() : state.view === 'ledger' ? ledgerView() : state.view === 'farm' ? farmView() : boardView();
  main.appendChild(el('div', null, view));
  document.querySelectorAll('[data-nav]').forEach(function (a) {
   var on = a.getAttribute('data-nav') === (state.selected ? 'board' : state.view);
   if (on) a.setAttribute('aria-current', 'page');
   else a.removeAttribute('aria-current');
  });
  document.getElementById('foot-proof').textContent = 'board ' + DATA.board_size + ' rows - every row recomputable on its page';
  document.title = (state.selected ? rowFor(state.selected).name : state.view.charAt(0).toUpperCase() + state.view.slice(1)) + ' - Token Radar ' + M.version;
 }

 readHash();
 if (state.view !== 'board' && state.view !== 'model' && state.view !== 'ledger' && state.view !== 'farm') state.view = 'board';
 render();
 window.addEventListener('hashchange', function () {
  state = { view: 'board', q: '', cat: 'all', scope: 'farm', sort: 'implied', dir: -1, page: 1, selected: null, lq: '', lscope: 'all', lpage: 1, fpage: 1 };
  readHash();
  render();
 });
})();
