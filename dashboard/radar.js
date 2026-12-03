// Token Radar dashboard — reads window.RADAR (written by main.ts as data.js),
// renders the board, the live-token view, filters, sorting and the detail view.
// No network: every byte it shows comes from data.js beside the page.

(function () {
  'use strict';

  var data = window.RADAR;
  var tbody = document.getElementById('rows');
  var countEl = document.getElementById('count');
  var captionEl = document.getElementById('caption');
  var qEl = document.getElementById('q');
  var catEl = document.getElementById('cat');
  var chainEl = document.getElementById('chain');
  var tabPre = document.getElementById('tab-pre');
  var tabLive = document.getElementById('tab-live');
  var detailEl = document.getElementById('detail');

  if (!data || !Array.isArray(data.rows)) {
    tbody.innerHTML = '<tr><td class="empty" colspan="7">No radar data found. The page reads data.js beside it.</td></tr>';
    return;
  }

  var state = { tab: 'pre', q: '', cat: '', chain: '', sort: 'rank', dir: 1 };
  var maxImplied = 0;
  var maxMcap = 0;
  data.rows.forEach(function (r) { if (r.implied_value_usd > maxImplied) maxImplied = r.implied_value_usd; });
  data.live.forEach(function (r) { if (r.mcap_usd > maxMcap) maxMcap = r.mcap_usd; });

  /** Money as the board shows it: $2.75B, $499.1M, $43.6M. */
  function fmtMoney(v) {
    if (v === null || v === undefined || isNaN(v)) return '—';
    if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (v >= 1e6) return '$' + (v / 1e6).toFixed(1) + 'M';
    if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(v);
  }

  /** Seven-day change in per cent, with its sign; null when unreported. */
  function fmtPct(v) {
    if (v === null || v === undefined || isNaN(v)) return { text: '—', cls: '' };
    var sign = v > 0 ? '+' : '';
    return { text: sign + v.toFixed(2) + '%', cls: v > 0 ? 'up' : v < 0 ? 'down' : '' };
  }

  /** Age in days as the board shows it: 45d, or 1.5y past a year. */
  function fmtAge(days) {
    if (days === null || days === undefined || isNaN(days)) return '—';
    if (days < 365) return days + 'd';
    return (days / 365).toFixed(1) + 'y';
  }

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function chainLabel(row) {
    var chains = row.chains || [];
    return chains.slice(0, 2).join(', ');
  }

  function fillSelect(el, values) {
    var seen = {};
    values.forEach(function (v) { if (v) seen[v] = true; });
    Object.keys(seen).sort().forEach(function (v) {
      var opt = document.createElement('option');
      opt.value = v;
      opt.textContent = v;
      el.appendChild(opt);
    });
  }

  fillSelect(catEl, data.rows.concat(data.live).map(function (r) { return r.category; }));
  var allChains = [];
  data.rows.concat(data.live).forEach(function (r) { (r.chains || []).forEach(function (c) { allChains.push(c); }); });
  fillSelect(chainEl, allChains);

  document.getElementById('meta').textContent =
    'Snapshot ' + data.as_of + ' · DeFiLlama protocol index · radar-2 model';
  var watchlistCovered = data.rows.filter(function (r) { return r.is_watchlist; }).length;
  document.getElementById('stat-watchlist').textContent = watchlistCovered + ' / ' + data.watchlist_size;
  document.getElementById('stat-rows').textContent = String(data.rows.length);
  document.getElementById('stat-early').textContent = String(data.early_size);
  document.getElementById('stat-live').textContent = String(data.live_size);

  function currentList() {
    var list = state.tab === 'pre' ? data.rows.slice() : data.live.slice();
    var q = state.q.trim().toLowerCase();
    if (q) {
      list = list.filter(function (r) {
        var hay = (r.name + ' ' + (r.category || '') + ' ' + (r.chains || []).join(' ')).toLowerCase();
        return hay.indexOf(q) !== -1;
      });
    }
    if (state.cat) list = list.filter(function (r) { return r.category === state.cat; });
    if (state.chain) list = list.filter(function (r) { return (r.chains || []).indexOf(state.chain) !== -1; });
    var key = state.sort;
    var dir = state.dir;
    list.sort(function (a, b) {
      var av = key === 'implied_value_usd' && state.tab === 'live' ? a.mcap_usd : a[key];
      var bv = key === 'implied_value_usd' && state.tab === 'live' ? b.mcap_usd : b[key];
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;
      if (typeof av === 'string') return dir * (av < bv ? -1 : av > bv ? 1 : 0);
      return dir * (av - bv);
    });
    return list;
  }

  function rowHtml(r) {
    var pct = fmtPct(r.change_7d);
    var value = state.tab === 'pre' ? r.implied_value_usd : r.mcap_usd;
    var max = state.tab === 'pre' ? maxImplied : maxMcap;
    var bar = max > 0 ? Math.max(2, Math.round((value / max) * 100)) : 0;
    var rankCell = state.tab === 'pre' ? String(r.rank) : '—';
    var tokenCell = state.tab === 'pre'
      ? '<span class="token"><i></i>no token</span>'
      : '<span class="token live"><i></i>live token</span>';
    return '<tr data-slug="' + esc(r.slug) + '" data-tab="' + state.tab + '">' +
      '<td class="rank">' + rankCell + '</td>' +
      '<td><div class="name">' + esc(r.name) + '</div>' +
      '<div class="sub">' + esc(r.category || 'Uncategorised') + ' on ' + esc(chainLabel(r)) + '</div></td>' +
      '<td class="num">' + fmtMoney(r.tvl_usd) + '</td>' +
      '<td class="num ' + pct.cls + '">' + pct.text + '</td>' +
      '<td class="num">' + fmtAge(r.age_days) + '</td>' +
      '<td class="num"><span class="bar"><i style="width:' + bar + '%"></i></span>' + fmtMoney(value) + '</td>' +
      '<td>' + tokenCell + '</td></tr>';
  }

  function render() {
    var list = currentList();
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td class="empty" colspan="7">No protocols match these filters.</td></tr>';
    } else {
      tbody.innerHTML = list.map(rowHtml).join('');
    }
    countEl.textContent = list.length + ' rows shown';
    captionEl.textContent = state.tab === 'pre'
      ? 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.'
      : 'Protocols whose token already trades, largest market cap first. They are set aside from the ranking.';
    document.querySelectorAll('th.sortable').forEach(function (th) {
      var base = th.getAttribute('data-label') || th.textContent.replace(/ [↑↓]$/, '');
      th.setAttribute('data-label', base);
      th.textContent = base + (th.getAttribute('data-sort') === state.sort ? (state.dir === 1 ? ' ↑' : ' ↓') : '');
    });
    var impliedTh = document.querySelector('th[data-sort="implied_value_usd"]');
    if (impliedTh) {
      var label = state.tab === 'pre' ? 'Implied value' : 'Market cap';
      impliedTh.setAttribute('data-label', label);
      impliedTh.textContent = label + (state.sort === 'implied_value_usd' ? (state.dir === 1 ? ' ↑' : ' ↓') : '');
    }
  }

  function factRow(dt, dd) {
    return '<div><dt>' + esc(dt) + '</dt><dd>' + esc(dd) + '</dd></div>';
  }

  function openDetail(slug, tab) {
    var row = null;
    if (tab === 'pre') {
      for (var i = 0; i < data.rows.length; i++) if (data.rows[i].slug === slug) row = data.rows[i];
    } else {
      for (var j = 0; j < data.live.length; j++) if (data.live[j].slug === slug) row = data.live[j];
    }
    if (!row) return;
    var facts = document.getElementById('d-facts');
    var note = document.getElementById('d-note');
    var stepsEl = document.getElementById('d-steps');
    var stepsTitle = document.getElementById('d-steps-title');
    if (tab === 'pre') {
      document.getElementById('d-rank').textContent = 'RANK ' + row.rank + ' OF ' + data.rows.length;
      document.getElementById('d-name').textContent = row.name;
      document.getElementById('d-sub').textContent =
        (row.category || 'Uncategorised') + ' on ' + (row.chains || []).join(', ');
      facts.innerHTML =
        factRow('TVL', fmtMoney(row.tvl_usd)) +
        factRow('Seven-day growth', fmtPct(row.change_7d).text) +
        factRow('Age with no token', fmtAge(row.age_days)) +
        factRow('Chains', String((row.chains || []).length)) +
        factRow('Growth multiplier', row.growth_factor.toFixed(4)) +
        factRow('Maturity multiplier', row.maturity_factor.toFixed(4)) +
        factRow('Breadth multiplier', String(Number(row.breadth_factor.toFixed(2)))) +
        factRow('Implied value', fmtMoney(row.implied_value_usd));
      note.textContent = 'Model radar-2: the same function scores every protocol. The page recomputes this row as ' +
        fmtMoney(row.implied_value_usd) + ', the same number board.json carries. This is an estimate, not a price.';
      stepsTitle.hidden = false;
      stepsEl.hidden = false;
      stepsEl.innerHTML = (row.farm_steps || []).map(function (step) {
        var at = step.indexOf(' Cost: ');
        if (at === -1) return '<li><p>' + esc(step) + '</p></li>';
        return '<li><p>' + esc(step.slice(0, at)) + '</p><p class="cost">' +
          esc(step.slice(at + 1)) + '</p></li>';
      }).join('');
    } else {
      document.getElementById('d-rank').textContent = 'LIVE TOKEN · SET ASIDE';
      document.getElementById('d-name').textContent = row.name;
      document.getElementById('d-sub').textContent =
        (row.category || 'Uncategorised') + ' on ' + (row.chains || []).join(', ');
      facts.innerHTML =
        factRow('TVL', fmtMoney(row.tvl_usd)) +
        factRow('Market cap', fmtMoney(row.mcap_usd)) +
        factRow('Seven-day growth', fmtPct(row.change_7d).text) +
        factRow('Age', fmtAge(row.age_days)) +
        factRow('Chains', String((row.chains || []).length));
      note.textContent = 'This protocol already records a token, so it is set aside from the ranking and carries no farm plan. Its market cap is the market’s own price for a token that trades.';
      stepsTitle.hidden = true;
      stepsEl.hidden = true;
      stepsEl.innerHTML = '';
    }
    detailEl.hidden = false;
  }

  tbody.addEventListener('click', function (ev) {
    var tr = ev.target.closest('tr[data-slug]');
    if (tr) openDetail(tr.getAttribute('data-slug'), tr.getAttribute('data-tab'));
  });

  document.getElementById('d-close').addEventListener('click', function () { detailEl.hidden = true; });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') detailEl.hidden = true; });

  qEl.addEventListener('input', function () { state.q = qEl.value; render(); });
  catEl.addEventListener('change', function () { state.cat = catEl.value; render(); });
  chainEl.addEventListener('change', function () { state.chain = chainEl.value; render(); });

  function setTab(tab) {
    state.tab = tab;
    // Pre-token rows rank by implied value; live rows have no rank, so the
    // live tab sorts by market cap instead (the same column, relabelled).
    state.sort = tab === 'pre' ? 'rank' : 'implied_value_usd';
    state.dir = tab === 'pre' ? 1 : -1;
    tabPre.classList.toggle('on', tab === 'pre');
    tabLive.classList.toggle('on', tab === 'live');
    render();
  }
  tabPre.addEventListener('click', function () { setTab('pre'); });
  tabLive.addEventListener('click', function () { setTab('live'); });

  document.querySelectorAll('th.sortable').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sort === key) {
        state.dir = -state.dir;
      } else {
        state.sort = key;
        state.dir = key === 'name' ? 1 : -1;
      }
      render();
    });
  });

  render();
})();
