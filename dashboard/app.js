/* Token Radar's dashboard: no framework, no network. It reads window.RADAR (data.js,
 * written by main.ts from the same board as board.json) and renders the board, the
 * detail view, the live-token list and the model. Every row's implied value and
 * farm plan is recomputed here from the same snapshot figures, so the page, its
 * code and board.json can be checked against each other. */
(() => {
  'use strict';
  const DATA = window.RADAR;
  const app = document.getElementById('app');

  if (!DATA || !Array.isArray(DATA.rows)) {
    app.innerHTML = '<p class="panel" style="padding:20px">Token Radar could not load its data (data.js is missing or empty).</p>';
    return;
  }

  const MODEL = DATA.model || { base_multiple: 0.3, growth_weight: 1, growth_floor: -75, growth_cap: 200, growth_knee: 50, growth_tail_weight: 0.5, age_floor: 0.5, age_range: 1, age_days: 1460, leader_bonus: 0.25, leader_min_peers: 3, chains_bonus: 0.02, chains_cap: 5 };
  const UNKNOWN_AGE = typeof DATA.unknown_age_days === 'number' ? DATA.unknown_age_days : 365;
  const bySlug = new Map(DATA.rows.map((r) => [r.slug, r]));

  // The category totals of the ranked set, for the leader share: the same sums
  // lib/model.ts builds, recomputed here from the same rows.
  const categoryTotals = new Map();
  for (const r of DATA.rows) {
    const key = r.category || '(uncategorised)';
    const s = categoryTotals.get(key) || { total: 0, peers: 0 };
    s.total += r.tvl_usd;
    s.peers += 1;
    categoryTotals.set(key, s);
  }

  // ---------------------------------------------------------------- formatting

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtUsd = (n) => {
    if (n == null || !Number.isFinite(n)) return '—';
    if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
    return `$${Math.round(n)}`;
  };
  const fmtPct = (n) => (n == null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`);
  const fmtAge = (d) => {
    if (d == null) return 'unknown';
    if (d < 30) return `${d}d`;
    if (d < 365) return `${Math.floor(d / 30)} mo`;
    const y = Math.floor(d / 365);
    const m = Math.floor((d % 365) / 30);
    return `${y} yr${m > 0 ? ` ${m} mo` : ''}`;
  };
  const fmtMult = (n) => `${n.toFixed(2)}×`;

  // ---------------------------------------------------------------- the radar-3 model, as in lib/model.ts

  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function impliedOf(row) {
    const growth = clamp(row.change_7d == null ? 0 : row.change_7d, MODEL.growth_floor, MODEL.growth_cap);
    // Growth at face value to the knee, then at half weight: a one-week spike
    // past +50% is a print, not a track record.
    const belowKnee = Math.min(growth, MODEL.growth_knee);
    const aboveKnee = Math.max(growth - MODEL.growth_knee, 0) * MODEL.growth_tail_weight;
    const growthMult = 1 + ((belowKnee + aboveKnee) / 100) * MODEL.growth_weight;
    const age = row.age_days == null ? UNKNOWN_AGE : row.age_days;
    const ageMult = MODEL.age_floor + (Math.min(Math.max(age, 0), MODEL.age_days) / MODEL.age_days) * MODEL.age_range;
    // The category leader: the largest pre-token protocol in a category with
    // three or more ranked rows is the likeliest launch in it.
    const stats = categoryTotals.get(row.category || '(uncategorised)');
    const share = stats && stats.peers >= MODEL.leader_min_peers && stats.total > 0 ? row.tvl_usd / stats.total : 0;
    const leaderMult = 1 + MODEL.leader_bonus * share;
    const chainsMult = 1 + MODEL.chains_bonus * Math.min(Math.max(row.chains.length - 1, 0), MODEL.chains_cap);
    return {
      implied: Math.max(1, Math.round(row.tvl_usd * MODEL.base_multiple * growthMult * ageMult * leaderMult * chainsMult)),
      base: row.tvl_usd * MODEL.base_multiple,
      growth,
      growthMult,
      age,
      ageMult,
      share,
      leaderMult,
      chainsMult,
    };
  }
  const gasFor = (chain) => {
    const c = (chain || '').toLowerCase();
    if (c === 'ethereum') return 8;
    if (c === 'solana' || c === 'polygon') return 0.05;
    if (c === 'base') return 0.1;
    if (c === 'arbitrum') return 0.25;
    if (c === 'optimism') return 0.15;
    if (c === 'binance' || c === 'bnb chain') return 0.3;
    if (c === 'avalanche') return 0.5;
    if (c === 'bitcoin') return 3;
    return 2;
  };
  const fmtGas = (g) => (g >= 1 ? `$${g}` : `$${g.toFixed(2)}`);
  const capitalFor = (row) => {
    if (row.tvl_usd >= 5e9) return 400;
    if (row.tvl_usd >= 1e9) return 200;
    if (row.tvl_usd >= 1e8) return 100;
    return 50;
  };
  const holdDaysFor = (age) => (age == null ? 45 : age < 180 ? 90 : age < 365 ? 60 : 30);
  function actionFor(row, capital, chain) {
    const c = (row.category || '').toLowerCase();
    const name = row.name;
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
    if (c.includes('dex') || c.includes('liquidity manager')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Deposit $${capital} of USDC into ${name}'s highest-yield vault on ${chain} and keep the position open.`;
    if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
    if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
    if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
    if (c.includes('stable') || c.includes('algo-stable') || c.includes('dual-token')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
    if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
    if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
    if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
    if (c.includes('launchpad')) return `Commit $${capital} to the next ${name} launch on ${chain} and hold the allocation.`;
    if (c.includes('nft')) return `List or buy one NFT through ${name} on ${chain} with $${capital} of capital.`;
    if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain}.`;
    if (c.includes('governance')) return `Lock $${capital} in ${name} governance on ${chain} and vote once.`;
    if (c.includes('ai') || c.includes('decentralized ai')) return `Spend $${capital} on ${name}'s agent or model calls on ${chain} and keep the usage receipt.`;
    if (c.includes('privacy')) return `Run $${capital} through ${name}'s private pool on ${chain} and keep the receipt.`;
    if (c.includes('token locker')) return `Lock $${capital} of tokens in ${name} on ${chain} for the longest term you can.`;
    if (c.includes('index')) return `Buy $${capital} of the ${name} index on ${chain} and hold it.`;
    if (c.includes('synthetic')) return `Mint $${capital} of the synthetic asset on ${name} and hold it.`;
    return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
  }
  function weeklyActionFor(row, capital, chain) {
    const c = (row.category || '').toLowerCase();
    if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'Repay a small part of the borrow, then supply it back, so the position shows fresh activity.';
    if (c.includes('dex') || c.includes('liquidity manager')) return 'Swap a small amount through the pool, then add it back as liquidity.';
    if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return 'Claim any rewards that accrued, then deposit them back into the vault.';
    if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options')) return 'Close the hedge and open a fresh one at the same size.';
    if (c.includes('prediction')) return 'Settle the last market and place one new position.';
    if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital')) return `Check the vault's new allocations and add a small top-up.`;
    if (c.includes('stable') || c.includes('algo-stable') || c.includes('dual-token')) return 'Swap a small amount into the stable asset and hold it.';
    if (c.includes('rwa')) return `Check the yield asset's new issuance and add a small top-up.`;
    if (c.includes('insurance')) return `Check the policy's renewal date and top up the cover if it lapses.`;
    if (c.includes('staking') || c.includes('restak')) return 'Claim the staking rewards and restake them.';
    if (c.includes('launchpad')) return `Check the next launch's window and keep the allocation funded.`;
    if (c.includes('governance')) return 'Vote on the newest proposal, then check the next one.';
    return 'Make one qualifying action, such as a deposit, a swap or a vote.';
  }
  function farmSteps(row) {
    const chain = row.chains.length > 0 ? row.chains[0] : 'its main chain';
    const gas = gasFor(chain);
    const capital = capitalFor(row);
    const hold = holdDaysFor(row.age_days);
    const third = row.chains.length > 1
      ? { text: `Repeat the deposit on ${row.chains[1]} so the activity shows on more than one chain ${row.name} runs on.`, cost: `$${capital} more capital and about ${fmtGas(gasFor(row.chains[1]))} of gas on ${row.chains[1]}`, time: '10 minutes' }
      : row.age_days != null && row.age_days < 180
        ? { text: `Open ${row.name}'s own docs and check whether it runs a points program; write down which actions it counts.`, cost: 'nothing', time: '10 minutes' }
        : { text: `Set a calendar reminder for ${row.name}'s next points epoch or snapshot date, so you act before it closes.`, cost: 'nothing', time: '2 minutes' };
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(row, capital, chain), cost: `$${capital} of capital and about ${fmtGas(gas)} of gas on ${chain}`, time: '15 minutes to set up' },
      third,
      { text: weeklyActionFor(row, capital, chain), cost: `about ${fmtGas(gas)} of gas a week on ${chain}`, time: '10 minutes a week' },
      { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
      { text: `Before you withdraw, open ${row.name}'s own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' },
    ].map((s) => `${s.text} Cost: ${s.cost}. Time: ${s.time}.`);
  }

  // ---------------------------------------------------------------- state in the hash

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    return {
      q: p.get('q') || '',
      category: p.get('category') || '',
      chain: p.get('chain') || '',
      watchlistOnly: p.get('wl') === '1',
      hotOnly: p.get('hot') === '1',
      tab: p.get('tab') === 'live' ? 'live' : 'pre-token',
      sort: p.get('sort') || 'implied',
      dir: p.get('dir') === 'asc' ? 'asc' : 'desc',
      selected: p.get('p') || null,
    };
  }
  let state = readHash();
  function writeHash() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.chain) p.set('chain', state.chain);
    if (state.watchlistOnly) p.set('wl', '1');
    if (state.hotOnly) p.set('hot', '1');
    if (state.tab === 'live') p.set('tab', 'live');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== 'desc') p.set('dir', state.dir);
    if (state.selected) p.set('p', state.selected);
    const next = `#${p.toString()}`;
    if (location.hash !== next) history.replaceState(null, '', next || location.pathname);
  }

  // ---------------------------------------------------------------- rows

  const categories = [...new Set(DATA.rows.map((r) => r.category).filter(Boolean))].sort();
  const chains = [...new Set(DATA.rows.flatMap((r) => r.chains))].sort();
  const maxImplied = Math.max(...DATA.rows.map((r) => r.implied_value_usd), 1);

  function filteredRows() {
    let rows = DATA.rows;
    if (state.q) {
      const q = state.q.toLowerCase();
      rows = rows.filter((r) => `${r.name} ${r.slug} ${r.category || ''}`.toLowerCase().includes(q));
    }
    if (state.category) rows = rows.filter((r) => r.category === state.category);
    if (state.chain) rows = rows.filter((r) => r.chains.includes(state.chain));
    if (state.watchlistOnly) rows = rows.filter((r) => r.watchlist);
    if (state.hotOnly) rows = rows.filter((r) => (r.change_7d ?? -Infinity) >= 20);
    const dir = state.dir === 'asc' ? 1 : -1;
    const key = state.sort;
    const by = {
      implied: (r) => r.implied_value_usd,
      tvl: (r) => r.tvl_usd,
      growth: (r) => (r.change_7d == null ? -Infinity : r.change_7d),
      age: (r) => (r.age_days == null ? -1 : r.age_days),
      name: (r) => r.name.toLowerCase(),
      rank: (r) => r.rank,
    }[key] || ((r) => r.implied_value_usd);
    return [...rows].sort((a, b) => {
      const va = by(a);
      const vb = by(b);
      if (va < vb) return -1 * dir;
      if (va > vb) return 1 * dir;
      return a.slug < b.slug ? -1 : 1;
    });
  }

  // ---------------------------------------------------------------- views

  function sortButton(label, key, isNum) {
    const active = state.sort === key;
    const arrow = active ? (state.dir === 'desc' ? ' ▼' : ' ▲') : '';
    return `<button data-sort="${key}" aria-sort="${active ? (state.dir === 'desc' ? 'descending' : 'ascending') : 'none'}" title="Sort by ${label}">${esc(label)}${arrow}</button>`;
  }

  function boardTable(rows) {
    const head = `<thead><tr>
      <th>${sortButton('Rank', 'rank')}</th>
      <th>${sortButton('Protocol', 'name')}</th>
      <th class="num">${sortButton('TVL', 'tvl')}</th>
      <th class="num">${sortButton('7d', 'growth')}</th>
      <th class="num">${sortButton('Age', 'age')}</th>
      <th class="num">${sortButton('Implied value', 'implied')}</th>
      <th>Status</th>
    </tr></thead>`;
    const body = rows.map((r) => {
      const pct = r.change_7d;
      const cls = pct == null ? '' : pct > 0 ? 'pos' : pct < 0 ? 'neg' : '';
      const pctText = pct == null ? '—' : fmtPct(pct);
      const pctClass = pct == null ? 'num' : `num ${cls}`;
      const width = Math.max(2, Math.round((r.implied_value_usd / maxImplied) * 100));
      return `<tr data-slug="${esc(r.slug)}" data-selected="${state.selected === r.slug}" tabindex="0">
        <td class="num">${r.rank}</td>
        <td class="name"><b>${esc(r.name)}</b><span class="sub">${esc(r.category || 'uncategorised')} · ${esc(r.chains.join(', ') || 'no chain listed')}</span></td>
        <td class="num">${fmtUsd(r.tvl_usd)}</td>
        <td class="${pctClass}">${pctText}</td>
        <td class="num">${fmtAge(r.age_days)}</td>
        <td class="num"><span class="implied"><span class="bar" aria-hidden="true"><i style="width:${width}%"></i></span><b>${fmtUsd(r.implied_value_usd)}</b></span></td>
        <td>${r.watchlist ? '<span class="badge watch">Watchlist</span> ' : ''}<span class="badge pre">No token</span></td>
      </tr>`;
    }).join('');
    return `<div class="table-wrap"><table id="board">
      <caption>${rows.length} of ${DATA.rows.length} pre-token protocols, sorted by ${state.sort === 'implied' ? 'implied value' : state.sort} (${state.dir === 'desc' ? 'highest first' : 'lowest first'}). Select a row for its detail and farm plan.</caption>
      ${head}<tbody>${body}</tbody>
    </table></div>`;
  }

  function liveTable() {
    const rows = [...(DATA.live || [])].sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0));
    const body = rows.map((r, i) => `<tr data-selected="false" tabindex="0">
      <td class="num">${i + 1}</td>
      <td class="name"><b>${esc(r.name)}</b><span class="sub">${esc(r.category || 'uncategorised')} · ${esc(r.chains.join(', ') || 'no chain listed')}</span></td>
      <td class="num">${fmtUsd(r.mcap_usd)}</td>
      <td class="num">${fmtUsd(r.tvl_usd)}</td>
      <td class="num ${r.change_7d == null ? '' : r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : ''}">${fmtPct(r.change_7d)}</td>
      <td><span class="badge live">Token trading</span></td>
    </tr>`).join('');
    return `<div class="table-wrap"><table>
      <caption>The ${rows.length} largest live-token protocols in the snapshot, by market cap. These already trade, so they are not ranked for a launch.</caption>
      <thead><tr><th>#</th><th>Protocol</th><th class="num">Market cap</th><th class="num">TVL</th><th class="num">7d</th><th>Status</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
  }

  function detailSection(row) {
    const m = impliedOf(row);
    const recomputed = m.implied === row.implied_value_usd;
    const steps = farmSteps(row);
    const chain0 = row.chains.length > 0 ? row.chains[0] : 'its main chain';
    const setupGas = gasFor(chain0);
    const capital = capitalFor(row);
    const hold = holdDaysFor(row.age_days);
    const leaderNote = m.share > 0
      ? `${(m.share * 100).toFixed(1)}% of ${row.category || 'its category'} · ${row.category_peers || ''} ranked`
      : 'fewer than 3 ranked in category — no leader bonus';
    const stepHtml = steps.map((s) => {
      const match = s.match(/^(.+?) Cost: (.+?)\. Time: (.+?)\.$/);
      if (!match) return `<li>${esc(s)}</li>`;
      return `<li><b>${esc(match[1])}</b><span class="cost">Cost: ${esc(match[2])}. Time: ${esc(match[3])}.</span></li>`;
    }).join('');
    return `<section class="panel detail" aria-label="${esc(row.name)} detail">
      <div class="detail-head">
        <div>
          <span class="rankline">Rank ${row.rank} of ${DATA.rows.length} · ${row.watchlist ? 'Watchlist' : 'Outside the watchlist'}</span>
          <h2>${esc(row.name)}</h2>
          <span class="sub">${esc(row.category || 'uncategorised')} · ${esc(row.chains.join(', ') || 'no chain listed')} · snapshot ${esc(DATA.as_of)}</span>
          <p style="margin:8px 0 0"><span class="badge pre">No token yet</span></p>
        </div>
        <button class="close" data-action="close-detail" type="button">← Back to the board</button>
      </div>
      <div class="detail-section">
        <h3>Why this value</h3>
        <div class="equation">
          <div><span>TVL</span><b>${fmtUsd(row.tvl_usd)}</b></div>
          <div><span>7-day change</span><b class="${row.change_7d == null ? '' : row.change_7d > 0 ? 'pos' : row.change_7d < 0 ? 'neg' : ''}">${fmtPct(row.change_7d)}</b></div>
          <div><span>Age (time with no token)</span><b>${row.age_days == null ? `unknown — scored at the snapshot median, ${UNKNOWN_AGE} days` : fmtAge(row.age_days)}</b></div>
          <div><span>Base value (TVL × 0.30)</span><b>${fmtUsd(m.base)}</b></div>
          <div><span>Growth multiplier</span><b>${fmtMult(m.growthMult)}</b></div>
          <div><span>Age multiplier</span><b>${fmtMult(m.ageMult)}</b></div>
          <div><span>Leader multiplier · ${esc(leaderNote)}</span><b>${fmtMult(m.leaderMult)}</b></div>
          <div><span>Chains multiplier · ${row.chains.length} chain${row.chains.length === 1 ? '' : 's'}</span><b>${fmtMult(m.chainsMult)}</b></div>
          <div><span>Implied value</span><b class="total">${fmtUsd(row.implied_value_usd)}</b></div>
        </div>
        <p class="note ${recomputed ? 'match-ok' : 'match-bad'}">Recomputed from the snapshot figures above: <b>${fmtUsd(m.implied)}</b> — ${recomputed ? 'matches board.json.' : 'does not match board.json; the board is wrong.'}</p>
      </div>
      <div class="detail-section">
        <h3>Farm plan: seven steps</h3>
        <p class="farm-cost">Setup: <b>$${capital} of capital</b> + about ${fmtGas(setupGas)} of gas · upkeep about ${fmtGas(setupGas)} a week · hold at least ${hold} days.</p>
        <ol class="steps">${stepHtml}</ol>
        <p class="note">A plan is a start, not a promise: this protocol's own page decides whether it runs a points program. Never pay to claim, and check the protocol's own announcement before you send money.</p>
      </div>
    </section>`;
  }

  // The coverage line: how the snapshot's protocols become this board, with one
  // reason for every pre-token protocol set aside.
  function coverageHtml() {
    const c = DATA.coverage;
    if (!c) return '';
    const plural = {
      'centralised exchange': 'centralised exchanges',
      'liquid staking': 'liquid-staking products',
      'liquid restaking': 'liquid-restaking products',
      'restaked BTC': 'restaked-BTC products',
      bridge: 'bridges',
      'canonical bridge': 'canonical bridges',
      'versioned deployment': 'versioned deployments',
      'exchange product': 'exchange products',
      'staking product': 'staking products',
    };
    const setAside = c.excluded.map((e) => `${e.count} ${plural[e.reason] || e.reason}`).join(', ');
    return `<div class="coverage"><b>Coverage:</b> ${c.snapshot_protocols} protocols in the snapshot → ${c.pre_token} record no token → <b>${c.ranked} ranked</b>. ${c.pre_token - c.ranked} set aside, one reason each: ${esc(setAside)}. The ${c.live_size} largest live-token protocols are on the Live tab.</div>`;
  }

  function render() {
    const wlCount = DATA.rows.filter((r) => r.watchlist).length;
    const rows = state.tab === 'pre-token' ? filteredRows() : [];
    const selected = state.selected ? bySlug.get(state.selected) || null : null;
    const model = DATA.model;
    const formula = `growth = clamp(change_7d, ${model.growth_floor}, ${model.growth_cap})
implied_value = max(1, round(
  tvl_usd × ${model.base_multiple}
        × (1 + (min(growth, ${model.growth_knee}) + max(growth - ${model.growth_knee}, 0) × ${model.growth_tail_weight}) / 100)
        × (${model.age_floor} + min(age_days, ${model.age_days}) / ${model.age_days} × ${model.age_range})
        × (1 + ${model.leader_bonus} × category_share)
        × (1 + ${model.chains_bonus} × min(chains - 1, ${model.chains_cap}))))`;
    const cov = DATA.coverage;
    const coverageNote = cov
      ? ` Of the ${cov.pre_token} protocols that record no token, ${cov.ranked} are ranked and ${cov.pre_token - cov.ranked} are set aside with one reason each (see the coverage line above). Versioned deployments are set aside because the deployment is named, not the protocol: ranking both versions would count one protocol twice.`
      : '';
    app.innerHTML = `<div class="shell">
      <header class="top">
        <div class="brand"><span class="mark" aria-hidden="true"></span><span class="brand-name">Token Radar</span></div>
        <div class="top-meta"><span>Snapshot ${esc(DATA.as_of)}</span><span>Source: ${esc(DATA.source)}</span><span>Model ${esc(DATA.model_version)}</span></div>
      </header>
      <div class="lede">
        <h1>Which protocols are still to launch a token — and what would one be worth?</h1>
        <p><b>${DATA.rows.length} protocols</b> in the snapshot record no token. They are ranked below by implied value: <b>TVL × 7-day growth × time running with no token</b>, with a bonus for leading its category and for running on more chains. The ${DATA.live.length} largest protocols whose tokens already trade are set aside on the Live tab, so this board never ranks a token that already exists.</p>
        <div class="facts">
          <div class="fact"><span>Watchlist covered</span><b>${wlCount} <small>of ${DATA.watchlist_size}</small></b></div>
          <div class="fact"><span>Board rows</span><b>${DATA.rows.length} <small>pre-token</small></b></div>
          <div class="fact"><span>Live, set aside</span><b>${DATA.live.length} <small>token trading</small></b></div>
          <div class="fact"><span>TVL floor</span><b>${fmtUsd(DATA.floor_usd)}</b></div>
        </div>
        ${coverageHtml()}
      </div>
      <div class="controls" role="search">
        <div class="tabs">
          <button type="button" data-tab="pre-token" aria-pressed="${state.tab === 'pre-token'}">Pre-token</button>
          <button type="button" data-tab="live" aria-pressed="${state.tab === 'live'}">Live</button>
        </div>
        <div class="field"><label for="q">Search</label><input id="q" type="search" placeholder="Name, slug or category" value="${esc(state.q)}"></div>
        <div class="field"><label for="category">Category</label><select id="category">
          <option value="">All categories</option>
          ${categories.map((c) => `<option value="${esc(c)}" ${state.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select></div>
        <div class="field"><label for="chain">Chain</label><select id="chain">
          <option value="">All chains</option>
          ${chains.map((c) => `<option value="${esc(c)}" ${state.chain === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select></div>
        <label class="check"><input id="wl" type="checkbox" ${state.watchlistOnly ? 'checked' : ''}> Watchlist only</label>
        <label class="check"><input id="hot" type="checkbox" ${state.hotOnly ? 'checked' : ''}> Heating up (7d ≥ +20%)</label>
        <span class="count" id="count">${state.tab === 'pre-token' ? `${rows.length} shown` : `${DATA.live.length} shown`}</span>
      </div>
      ${selected ? detailSection(selected) : state.selected ? `<section class="panel empty"><h2>No protocol “${esc(state.selected)}” on this board</h2><p>The slug may have been left out because its token trades, or because it is wrapped, staked or bridged.</p><button class="button" data-action="close-detail" type="button">Back to the board</button></section>` : ''}
      <section class="panel" aria-label="${state.tab === 'pre-token' ? 'Pre-token board' : 'Live tokens'}">
        ${state.tab === 'pre-token'
          ? rows.length === 0
            ? `<div class="empty"><h2>Nothing matches</h2><p>Try a different search or clear a filter.</p><button class="button" data-action="clear" type="button">Clear filters</button></div>`
            : boardTable(rows)
          : liveTable()}
      </section>
      ${state.tab === 'pre-token' ? `<section class="panel model">
        <h2>How the value is scored</h2>
        <p>Every figure is from the snapshot itself: the TVL a protocol holds, its 7-day TVL change, how long it has run without a token, its share of its category's ranked TVL, and how many chains it runs on. No protocol is named in the model — a name never changes a score. A protocol with no listing date is scored at the snapshot's median listed age, ${UNKNOWN_AGE} days. Growth past +${model.growth_knee}% in a week counts at half weight: a one-week spike is a print, not a track record. The category-leader bonus only applies where a category has ${model.leader_min_peers} or more ranked rows.</p>
        <pre class="formula">${esc(formula)}</pre>
        <p style="margin-top:12px">Wrapped, staked and bridged products are not on this board: a wrapped token is a token that already trades, so ranking it would answer the wrong question. Their underlying tokens are listed on the Live tab instead.${coverageNote}</p>
      </section>` : ''}
      <footer class="foot">
        <p>Source: ${esc(DATA.source)} (DefiLlama), snapshot ${esc(DATA.as_of)}, floor ${fmtUsd(DATA.floor_usd)} TVL. Implied value is this entry's own estimate from the snapshot — it is not a price, a prediction or a promise, and it is not investment advice.</p>
        <p>Token Radar v2, model ${esc(DATA.model_version)}. The page's data lives in data.js; no network is used.</p>
      </footer>
    </div>`;
    app.setAttribute('aria-busy', 'false');
    bind();
  }

  // ---------------------------------------------------------------- events

  function bind() {
    const q = document.getElementById('q');
    if (q) q.addEventListener('input', () => { state.q = q.value; state.selected = null; writeHash(); render(); });
    const cat = document.getElementById('category');
    if (cat) cat.addEventListener('change', () => { state.category = cat.value; state.selected = null; writeHash(); render(); });
    const chain = document.getElementById('chain');
    if (chain) chain.addEventListener('change', () => { state.chain = chain.value; state.selected = null; writeHash(); render(); });
    const wl = document.getElementById('wl');
    if (wl) wl.addEventListener('change', () => { state.watchlistOnly = wl.checked; state.selected = null; writeHash(); render(); });
    const hot = document.getElementById('hot');
    if (hot) hot.addEventListener('change', () => { state.hotOnly = hot.checked; state.selected = null; writeHash(); render(); });
    app.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      state.tab = b.getAttribute('data-tab');
      state.selected = null;
      writeHash();
      render();
    }));
    app.querySelectorAll('th button[data-sort]').forEach((b) => b.addEventListener('click', () => {
      const key = b.getAttribute('data-sort');
      if (state.sort === key) state.dir = state.dir === 'desc' ? 'asc' : 'desc';
      else { state.sort = key; state.dir = key === 'name' ? 'asc' : 'desc'; }
      writeHash();
      render();
    }));
    app.querySelectorAll('tbody tr[data-slug]').forEach((tr) => {
      const open = () => {
        state.selected = tr.getAttribute('data-slug');
        writeHash();
        render();
        const d = app.querySelector('.detail');
        if (d) d.scrollIntoView({ block: 'start' });
      };
      tr.addEventListener('click', open);
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    app.querySelectorAll('[data-action="close-detail"]').forEach((b) => b.addEventListener('click', () => {
      state.selected = null;
      writeHash();
      render();
    }));
    app.querySelectorAll('[data-action="clear"]').forEach((b) => b.addEventListener('click', () => {
      state.q = ''; state.category = ''; state.chain = ''; state.watchlistOnly = false; state.hotOnly = false; state.selected = null;
      writeHash();
      render();
    }));
    const input = document.getElementById('q');
    if (input && state.q) input.focus();
  }

  window.addEventListener('hashchange', () => {
    state = readHash();
    render();
  });

  render();
})();
