// Launch Radar dashboard: renders window.RADAR (written by main.ts) with no network.
// Row layout (positional, minimal on purpose — the page derives the rest from the fit and the
// stated assumptions, so the dossier's text carries the whole board):
// [rank, slug, name, category, chains, tvl, change7d, ageDays, implied, catResid, catPeers, odds]
(function () {
  var R = window.RADAR;
  var WLSET = {};
  R.watchlist.forEach(function (s) { WLSET[s] = true; });
  function isWatchlist(r) { return !!WLSET[r[1]]; }
  var $ = function (id) { return document.getElementById(id); };

  function fmtUsd(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function fmtInt(n) { return n.toLocaleString('en-US'); }
  function fmtPct(n) { return (n === null || n === undefined) ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%'; }
  function fmtAge(a) { return (a === null || a === undefined) ? 'unknown' : a >= 365 ? (a / 365).toFixed(1) + 'y' : a + 'd'; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  // ---- derivations: the same rules as lib/model.ts, recomputed here from the fit ----
  function fitted(r) { return Math.exp(R.fit.a + R.fit.b * Math.log(Math.max(1, r[5]))); }
  function growthMult(r) {
    var g = (r[6] === null || r[6] === undefined) ? 0 : Math.min(120, Math.max(-60, r[6]));
    return 1 + (g / 100) * (g >= 0 ? 0.5 : 0.8);
  }
  function maturityMult(r) {
    var age = (r[7] === null || r[7] === undefined) ? 365 : r[7];
    return 0.55 + 0.45 * (1 - Math.exp(-age / 730));
  }
  function capitalFor(r) { return r[5] >= 5e9 ? 250 : r[5] >= 1e9 ? 150 : r[5] >= 1e8 ? 100 : 50; }
  function holdFor(r) {
    var a = r[7];
    if (a === null || a === undefined) return 30;
    if (a < 180) return 60;
    if (a < 365) return 45;
    return 30;
  }
  function gasFor(chain) { return R.gas[chain] !== undefined ? R.gas[chain] : 1; }
  function farmTotals(r) {
    var hold = holdFor(r), weeks = Math.max(1, Math.round(hold / 7));
    var gas = gasFor(r[4].length ? r[4][0] : '');
    return { capital: capitalFor(r), hold: hold, gas: gas, cash: gas * (4 + weeks), hours: 50 / 60 + (weeks * 10) / 60 };
  }
  function expected(r) { return Math.max(1, Math.round(r[8] * r[11])); }
  function evPerHour(r) { return (expected(r) * R.verdict.allocation) / farmTotals(r).hours; }
  function verdict(r) {
    var e = evPerHour(r);
    return e >= R.verdict.farm_at ? 'FARM' : e >= R.verdict.consider_at ? 'CONSIDER' : 'WATCH';
  }
  function usd(n) { return n < 1 ? '$' + n.toFixed(2) : '$' + Math.round(n); }

  // ---- header ----
  $('srcLine').textContent = 'Snapshot: ' + R.source + ' · as of ' + R.as_of + ' · floor $' + fmtInt(R.floor_usd) + ' · model ' + R.model_version;
  var counts = [
    [R.counts.protocols, 'protocols scanned'],
    [R.counts.watchlist, 'on the watchlist'],
    [R.counts.board, 'rows ranked'],
    [R.counts.live, 'live tokens shown'],
    [R.verdict.clearing, 'rows clear FARM'],
  ];
  $('counts').innerHTML = counts.map(function (c) { return '<div><b>' + c[0] + '</b><span>' + c[1] + '</span></div>'; }).join('');

  // ---- model tab ----
  $('formula').innerHTML = 'implied = <code>exp(' + R.fit.a + ' + ' + R.fit.b + ' · ln TVL) × category residual × growth × maturity</code>. ' +
    'The fitted curve is refit on every run on this snapshot’s own live-token protocols; the category residual compares each peer’s ratio against the fitted multiple at that peer’s own TVL, so a category is never credited for its peers merely being small.';
  $('fitLine').textContent = 'ln(market cap) = ' + R.fit.a + ' + ' + R.fit.b + ' · ln(TVL), R² ' + R.fit.r2 + ', n = ' + R.fit.n + ' tokenized protocols with a market cap above zero. Bigger protocols trade at lower multiples, so the curve values size sub-linearly.';
  $('catTable').querySelector('tbody').innerHTML = R.categories.map(function (c) {
    return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.peers + '</td><td class="num">' + c.residual.toFixed(2) + '×</td></tr>';
  }).join('');
  $('valTable').querySelector('tbody').innerHTML = R.validation.map(function (v) {
    return '<tr><td>' + esc(v.terms) + '</td><td class="num">×' + v.loo_miss.toFixed(2) + '</td><td class="num">×' + v.wf_miss.toFixed(2) + '</td><td class="num">' + v.wf_n + '</td></tr>';
  }).join('');
  (function () {
    var best = R.validation.slice().sort(function (a, b) { return a.loo_miss - b.loo_miss; })[0];
    var full = R.validation[R.validation.length - 1];
    $('termNote').innerHTML = 'Best on both tests: <b>' + esc(best.terms) + '</b> (leave-one-out ×' + best.loo_miss.toFixed(2) + ', walk-forward ×' + best.wf_miss.toFixed(2) + '). ' +
      'The fitted curve does the heavy lifting — it beats the peer multiple on both tests — and the category residual adds a small further gain on both. Growth and maturity are kept as small bounded tilts because the bounty asks the value to follow from momentum and tenure; they cost +' +
      (full.loo_miss - best.loo_miss).toFixed(2) + ' leave-one-out and +' + (full.wf_miss - best.wf_miss).toFixed(2) + ' walk-forward against the best set, and the table shows it. ' +
      'P25–P75 range: ×' + R.range.lo_factor + ' to ×' + R.range.hi_factor + ' of the point estimate; ' + Math.round(R.range.coverage * 100) + '% of real market caps fall inside it leave-one-out.';
  })();
  $('brierLine').textContent = 'Launch odds, leave-one-out Brier score ' + R.odds_brier.model + ' against the base rate’s ' + R.odds_brier.base + ' (lower is better). The odds beat guessing the base rate: a protocol’s odds come from how often protocols like it — same category, same age band — record a token.';
  $('verdictLine').textContent = 'One active farmer is assumed to capture ' + (R.verdict.allocation * 100) + '% of the implied value; time is valued at $' + R.verdict.time_usd_per_hour + ' an hour; cash is chain gas only (capital is deployed, not spent). FARM at expected value per hour ≥ $' + R.verdict.farm_at + ', CONSIDER at ≥ $' + R.verdict.consider_at + ', else WATCH. ' + R.verdict.clearing + ' of ' + R.counts.board + ' rows clear the FARM bar.';
  $('gasLine').textContent = Object.keys(R.gas).sort().map(function (k) { return k + ' $' + R.gas[k]; }).join(' · ') + '. Other chains: $1. Estimates, not chain data.';

  // ---- live + ledger tabs ----
  $('liveTable').querySelector('tbody').innerHTML = R.live.map(function (r) {
    return '<tr><td>' + esc(r[1]) + '</td><td>' + esc(r[2] || '—') + '</td><td>' + esc(r[3].join(', ')) + '</td><td class="num">' + fmtUsd(r[4]) + '</td><td class="num">' + fmtUsd(r[5]) + '</td><td class="num">' + fmtPct(r[6]) + '</td></tr>';
  }).join('');
  $('ledgerTable').querySelector('tbody').innerHTML = R.ledger.map(function (g) {
    return '<tr><td>' + esc(g.label) + '</td><td class="num">' + g.count + '</td></tr>';
  }).join('');

  // ---- farm plan generator (same rules as lib/model.ts, so the page shows its own logic) ----
  function actionFor(r, capital, chain) {
    var c = (r[3] || '').toLowerCase(), name = r[2];
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + '’s main pool on ' + chain + ' and keep the position open.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0) return 'Deposit $' + capital + ' of USDC into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + ' of the chain’s staking asset through ' + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + ' of the protocol’s yield asset on ' + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    if (c.indexOf('payment') >= 0) return 'Hold $' + capital + ' of USDC in ' + name + ' on ' + chain + ' and make one payment through it.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' and use ' + name + '’s own app once.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function secondActionFor(r, capital, chain) {
    var c = (r[3] || '').toLowerCase(), name = r[2];
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Borrow a small amount against the deposit on ' + name + ' and repay it the same week.';
    if (c.indexOf('dex') >= 0 || c.indexOf('amm') >= 0) return 'Swap $' + Math.round(capital / 2) + ' of USDC through ' + name + '’s pool on ' + chain + '.';
    if (c.indexOf('yield') >= 0 || c.indexOf('farm') >= 0 || c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Claim the vault’s rewards on ' + name + ' and redeposit them into the same vault.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Vote with the staked position on ' + name + ' if a governance vote is open.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Close the hedge on ' + name + ' and open a fresh one half the size.';
    if (c.indexOf('prediction') >= 0) return 'Settle one market position on ' + name + ' and open a second in another market.';
    if (c.indexOf('stable') >= 0) return 'Swap a small amount of the stable asset back to USDC through ' + name + '.';
    if (c.indexOf('rwa') >= 0) return 'Check the yield asset’s backing report on ' + name + ' and top the position up by $' + Math.round(capital / 5) + '.';
    if (c.indexOf('insurance') >= 0) return 'File a test claim inquiry on ' + name + ' so the policy shows as active.';
    if (c.indexOf('payment') >= 0) return 'Send one payment of $' + Math.round(capital / 5) + ' through ' + name + ' on ' + chain + '.';
    if (c.indexOf('chain') >= 0) return 'Run one swap on ' + name + '’s own decentralised exchange on ' + chain + '.';
    return 'Make one more deposit of $' + Math.round(capital / 2) + ' into ' + name + ' on ' + chain + '.';
  }
  function farmSteps(r) {
    var t = farmTotals(r);
    var chain = r[4].length ? r[4][0] : 'its main chain';
    var gas = t.gas, capital = t.capital, hold = t.hold;
    return [
      ['Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', usd(gas) + ' of gas for the first transaction', '5 minutes'],
      [actionFor(r, capital, chain), '$' + capital + ' of capital and about ' + usd(gas) + ' of gas', '15 minutes to set up'],
      [secondActionFor(r, capital, chain), 'about ' + usd(gas) + ' of gas', '10 minutes'],
      ['Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', 'about ' + usd(gas) + ' of gas a week', '10 minutes a week'],
      ['Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'],
      ['Before you withdraw, open the protocol’s own points or rewards page and claim only from the link it publishes.', 'no fee to check, and never pay to claim', '10 minutes'],
      ['Write the wallet, the dates and every transaction in a farm log, then withdraw and bridge back.', 'about ' + usd(gas) + ' of gas to exit', '10 minutes'],
    ];
  }

  // ---- board ----
  var cats = [], chains = [];
  R.rows.forEach(function (r) {
    if (r[3] && cats.indexOf(r[3]) < 0) cats.push(r[3]);
    r[4].forEach(function (ch) { if (chains.indexOf(ch) < 0) chains.push(ch); });
  });
  cats.sort(); chains.sort();
  $('cat').innerHTML += cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');
  $('chain').innerHTML += chains.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  function chainsShort(r) {
    var ch = r[4];
    if (ch.length <= 3) return esc(ch.join(', '));
    return esc(ch.slice(0, 3).join(', ')) + ' +' + (ch.length - 3);
  }
  function rowHtml(r) {
    var wl = isWatchlist(r) ? ' <span class="wl">★WL</span>' : '';
    var v = verdict(r);
    return '<tr data-slug="' + esc(r[1]) + '"><td class="num">' + r[0] + '</td>' +
      '<td><b>' + esc(r[2]) + '</b>' + wl + '<br><span style="color:var(--mut);font-size:12px">' + esc(r[1]) + '</span></td>' +
      '<td>' + esc(r[3] || '—') + '</td><td>' + chainsShort(r) + '</td>' +
      '<td class="num">' + fmtUsd(r[5]) + '</td><td class="num">' + fmtPct(r[6]) + '</td><td class="num">' + fmtAge(r[7]) + '</td>' +
      '<td class="num"><b>' + fmtUsd(r[8]) + '</b></td><td class="num">' + fmtUsd(r[8] * R.range.lo_factor) + '–' + fmtUsd(r[8] * R.range.hi_factor) + '</td>' +
      '<td class="num">' + Math.round(r[11] * 100) + '%</td><td class="num">$' + Math.round(evPerHour(r)).toLocaleString('en-US') + '/h</td>' +
      '<td class="v' + v + '">' + v + '</td></tr>';
  }
  function filtered() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('cat').value, chain = $('chain').value, ver = $('verdict').value;
    var wlOnly = $('wlOnly').checked, sort = $('sort').value;
    var rows = R.rows.filter(function (r) {
      if (q && r[2].toLowerCase().indexOf(q) < 0 && r[1].toLowerCase().indexOf(q) < 0) return false;
      if (cat && r[3] !== cat) return false;
      if (chain && r[4].indexOf(chain) < 0) return false;
      if (ver && verdict(r) !== ver) return false;
      if (wlOnly && !isWatchlist(r)) return false;
      return true;
    });
    var key = { rank: 0, implied: 8, tvl: 5, odds: 11 }[sort];
    rows = rows.slice().sort(function (a, b) {
      if (sort === 'rank') return a[0] - b[0];
      if (sort === 'evh') return evPerHour(b) - evPerHour(a);
      return b[key] - a[key];
    });
    return rows;
  }
  function renderBoard() {
    var rows = filtered();
    $('rows').innerHTML = rows.map(rowHtml).join('');
    $('rowCount').textContent = rows.length + ' of ' + R.rows.length + ' rows shown. ★WL marks the snapshot’s 40-protocol watchlist.';
  }
  ['q', 'cat', 'chain', 'verdict', 'wlOnly', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });

  function showDetail(slug) {
    var r = null;
    R.rows.forEach(function (x) { if (x[1] === slug) r = x; });
    var d = $('detail');
    if (!r) { d.hidden = true; return; }
    var t = farmTotals(r);
    var steps = farmSteps(r);
    var v = verdict(r);
    var thin = r[10] <= 2 ? '<p class="note">Thin peer evidence: only ' + r[10] + ' tokenized protocol(s) in this category, so the residual is shrunk toward 1.0 and clipped — the range above is the honest width of that uncertainty.</p>' : '';
    d.innerHTML =
      '<h3>#' + r[0] + ' — ' + esc(r[2]) + (isWatchlist(r) ? ' <span class="wl">★ on the watchlist</span>' : '') + '</h3>' +
      '<p>' + esc(r[3] || 'No category') + ' · ' + esc(r[4].join(', ')) + ' · TVL ' + fmtUsd(r[5]) + ' · 7d ' + fmtPct(r[6]) + ' · listed ' + fmtAge(r[7]) + ' ago · slug <code>' + esc(r[1]) + '</code></p>' +
      '<div class="grid">' +
      '<div><b>' + fmtUsd(r[8]) + '</b><span>implied value (ranked)</span></div>' +
      '<div><b>' + fmtUsd(r[8] * R.range.lo_factor) + ' – ' + fmtUsd(r[8] * R.range.hi_factor) + '</b><span>P25–P75 range</span></div>' +
      '<div><b>' + fmtUsd(fitted(r)) + '</b><span>fitted value from the curve</span></div>' +
      '<div><b>' + r[9].toFixed(2) + '×</b><span>category residual · ' + r[10] + ' peer' + (r[10] === 1 ? '' : 's') + '</span></div>' +
      '<div><b>' + growthMult(r).toFixed(2) + '×</b><span>growth multiplier</span></div>' +
      '<div><b>' + maturityMult(r).toFixed(2) + '×</b><span>maturity multiplier</span></div>' +
      '<div><b>' + Math.round(r[11] * 100) + '%</b><span>launch odds (peers’ record)</span></div>' +
      '<div><b>' + fmtUsd(expected(r)) + '</b><span>expected value (implied × odds)</span></div>' +
      '</div>' +
      '<h4>Farm verdict: <span class="v' + v + '">' + v + '</span> — $' + Math.round(evPerHour(r)).toLocaleString('en-US') + ' expected per hour</h4>' +
      '<p>Cash cost about $' + t.cash.toFixed(2) + ' of gas · ' + t.hours.toFixed(1) + ' hours · $' + t.capital + ' capital for ' + t.hold + ' days. ' +
      'Expected gain assumes one farmer captures ' + (R.verdict.allocation * 100) + '% of the implied value at the stated odds.</p>' +
      '<h4>Farm plan — seven steps</h4><ol>' +
      steps.map(function (s) { return '<li>' + esc(s[0]) + ' <b>Cost:</b> ' + esc(s[1]) + '. <b>Time:</b> ' + esc(s[2]) + '.</li>'; }).join('') +
      '</ol>' + thin;
    d.hidden = false;
    window.scrollTo(0, d.offsetTop - 8);
  }
  $('rows').addEventListener('click', function (e) {
    var tr = e.target.closest('tr');
    if (tr) showDetail(tr.getAttribute('data-slug'));
  });

  // ---- tabs + hash routing (for the three screenshots) ----
  function showTab(name) {
    document.querySelectorAll('#tabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
    document.querySelectorAll('.tab').forEach(function (s) { s.classList.toggle('on', s.id === 'tab-' + name); });
  }
  $('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (b) showTab(b.getAttribute('data-tab'));
  });
  function applyHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('tab')) showTab(h.get('tab'));
    if (h.get('cat')) { $('cat').value = h.get('cat'); }
    if (h.get('chain')) { $('chain').value = h.get('chain'); }
    if (h.get('verdict')) { $('verdict').value = h.get('verdict'); }
    if (h.get('wl') === '1') { $('wlOnly').checked = true; }
    if (h.get('q')) { $('q').value = h.get('q'); }
    renderBoard();
    if (h.get('detail')) {
      // A detail deep-link shows the protocol's detail view on its own: the board, the
      // header and the tabs stay in the document, hidden for this view only.
      document.body.classList.add('detail-focus');
      showDetail(h.get('detail'));
      window.scrollTo(0, 0);
    }
  }
  window.addEventListener('hashchange', applyHash);
  renderBoard();
  applyHash();
})();
