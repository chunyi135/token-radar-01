// Token Radar v2 (radar-3 model): the snapshot in, the ranked board out.
//
// The board ranks the protocols that record no token and are not a wrapped, staked
// or bridged product of a token that already trades. A protocol is pre-token when
// DefiLlama records no market cap, no CoinGecko id and no symbol for it; the
// watchlist's own rule then sets aside the wrapped, staked and bridged shapes
// (Bridge, Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC,
// versioned pools, exchange-prefixed names and names carrying wrapped or staked).
// WBTC is Bitcoin on Ethereum and Binance staked ETH is ETH in a staking product:
// neither is a protocol waiting on a launch of its own, so neither is ranked.
//
// Implied value follows only from the snapshot's own figures (radar-3):
//
//   base        = tvl_usd x 0.30
//   growth      = clamp(change_7d, -75, 200) per cent
//   growthMult  = 1 + (min(growth, 50) + max(growth - 50, 0) / 2) / 100
//                 (growth counts at face value to +50%, then at half weight:
//                 a one-week spike is a print, not a track record)
//   ageMult     = 0.5 + min(age_days, 1460) / 1460 x 1.0
//   leaderMult  = 1 + 0.25 x categoryShare, in categories with 3+ ranked rows
//                 (categoryShare = tvl / the ranked TVL of its category:
//                 the category's largest pre-token protocol is the likeliest
//                 launch in it; a category with fewer than 3 ranked rows has
//                 no leader to name, so it scores 1.00)
//   chainsMult  = 1 + 0.02 x min(chains - 1, 5)
//                 (a protocol live on more chains has a wider distribution
//                 for a future token)
//   implied     = max(1, round(base x growthMult x ageMult x leaderMult x chainsMult))
//
// Age is the days since DefiLlama first listed the protocol: how long it has run
// with no token. A protocol with no listed date uses the median age of the
// protocols that do have one, taken from this snapshot. No protocol name is ever
// special-cased: one function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  growth_knee: number;
  growth_tail_weight: number;
  age_floor: number;
  age_range: number;
  age_days: number;
  leader_bonus: number;
  leader_min_peers: number;
  chains_bonus: number;
  chains_cap: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.3,
  growth_weight: 1.0,
  growth_floor: -75,
  growth_cap: 200,
  growth_knee: 50,
  growth_tail_weight: 0.5,
  age_floor: 0.5,
  age_range: 1.0,
  age_days: 1460,
  leader_bonus: 0.25,
  leader_min_peers: 3,
  chains_bonus: 0.02,
  chains_cap: 5,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    base_value_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    age_multiplier: number;
    category_share: number;
    category_peers: number;
    leader_multiplier: number;
    chains_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  base_value_usd: number;
  growth_multiplier: number;
  age_multiplier: number;
  category_share: number;
  category_peers: number;
  leader_multiplier: number;
  chains_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** The coverage audit the dashboard shows: the snapshot's protocols, ranked or set aside. */
export interface Coverage {
  snapshot_protocols: number;
  pre_token: number;
  ranked: number;
  watchlist_size: number;
  live_size: number;
  excluded: { reason: string; count: number }[];
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  /** The age, in days, a protocol with no listed date is scored with: the median age of the snapshot's listed protocols. */
  unknown_age_days: number;
  watchlist_size: number;
  board_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  coverage: Coverage;
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median age, in days, of the protocols that carry a listed date; 365 when none do. */
export function medianAge(snapshot: Snapshot): number {
  const ages = snapshot.protocols
    .map((p) => ageDays(snapshot.as_of, p.listed_at))
    .filter((a): a is number => a !== null)
    .sort((a, b) => a - b);
  if (ages.length === 0) return 365;
  return ages[Math.floor(ages.length / 2)]!;
}

/** The per-category totals of the ranked set: TVL and row count, for the leader share. */
export interface CategoryStats {
  total_tvl: number;
  peers: number;
}

/** Ranked rows grouped by category: the totals the leader multiplier reads. */
export function categoryStats(rows: SnapshotProtocol[]): Map<string, CategoryStats> {
  const m = new Map<string, CategoryStats>();
  for (const p of rows) {
    const key = p.category ?? '(uncategorised)';
    const s = m.get(key) ?? { total_tvl: 0, peers: 0 };
    s.total_tvl += p.tvl_usd;
    s.peers += 1;
    m.set(key, s);
  }
  return m;
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  unknownAge: number,
  stats?: CategoryStats,
): {
  implied: number;
  base: number;
  growthPct: number;
  growthMult: number;
  ageMult: number;
  age: number | null;
  categoryShare: number;
  leaderMult: number;
  chainsMult: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  // Growth counts at face value to the knee, then at half weight: a one-week
  // spike past +50% is a print, not a track record (the snapshot's biggest
  // weekly print is over +4,000%, and radar-2 paid it in full).
  const belowKnee = Math.min(growthPct, model.growth_knee);
  const aboveKnee = Math.max(growthPct - model.growth_knee, 0) * model.growth_tail_weight;
  const growthMult = 1 + ((belowKnee + aboveKnee) / 100) * model.growth_weight;
  const ageForModel = age ?? unknownAge;
  const ageMult =
    model.age_floor + (Math.min(Math.max(ageForModel, 0), model.age_days) / model.age_days) * model.age_range;
  // The category leader: the largest pre-token protocol in a category with
  // three or more ranked rows is the likeliest launch in it. A category with
  // fewer ranked rows has no leader to name.
  const categoryShare =
    stats !== undefined && stats.peers >= model.leader_min_peers && stats.total_tvl > 0
      ? protocol.tvl_usd / stats.total_tvl
      : 0;
  const leaderMult = 1 + model.leader_bonus * categoryShare;
  const chainsMult = 1 + model.chains_bonus * Math.min(Math.max(protocol.chains.length - 1, 0), model.chains_cap);
  const base = protocol.tvl_usd * model.base_multiple;
  const implied = Math.max(1, Math.round(base * growthMult * ageMult * leaderMult * chainsMult));
  return { implied, base, growthPct, growthMult, ageMult, age, categoryShare, leaderMult, chainsMult };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** One reason a pre-token protocol is set aside, or null when the board ranks it.
 * The first reason that applies is the one shown, in this order: a centralised
 * exchange first, then the wrapped, staked or bridged categories, then a
 * versioned deployment, then an exchange's product, then a staking product.
 * Over the snapshot's pre-token protocols the counts add up to every row the
 * board leaves out, and the dashboard shows them. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category === 'CEX') return 'centralised exchange';
  if (p.category === 'Liquid Staking') return 'liquid staking';
  if (p.category === 'Liquid Restaking') return 'liquid restaking';
  if (p.category === 'Restaked BTC') return 'restaked BTC';
  if (p.category === 'Bridge') return 'bridge';
  if (p.category === 'Canonical Bridge') return 'canonical bridge';
  if (VERSIONED.test(p.name)) return 'versioned deployment';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange product';
  if (WRAPPED_WORD.test(p.name)) return 'staking product';
  return null;
}
/** A name beginning with an exchange's name is that exchange's product, not a launch. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
/** A name carrying a whole word wrapped, staked or staking names a product of a token that trades. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a
 * versioned pool, and not a wrapped, staked or bridged product of a token that
 * already trades. This is the watchlist's own rule, applied to the whole board. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** The coverage audit: every pre-token protocol is ranked or set aside with one reason. */
export function coverageAudit(snapshot: Snapshot): Coverage {
  const pre = snapshot.protocols.filter(isPreToken);
  const counts = new Map<string, number>();
  let ranked = 0;
  for (const p of pre) {
    const reason = exclusionReason(p);
    if (reason === null) ranked += 1;
    else counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return {
    snapshot_protocols: snapshot.protocols.length,
    pre_token: pre.length,
    ranked,
    watchlist_size: snapshot.watchlist.length,
    live_size: liveRows(snapshot).length,
    excluded: [...counts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
  };
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const unknownAge = medianAge(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const rankable = snapshot.protocols.filter(isRankable);
  const stats = categoryStats(rankable);
  const scored = rankable.map((p) => {
    const v = impliedValue(p, snapshot.as_of, model, unknownAge, stats.get(p.category ?? '(uncategorised)'));
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    watchlist: watchlist.has(s.p.slug),
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      base_value_usd: Math.round(s.base),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      age_multiplier: round4(s.ageMult),
      category_share: round4(s.categoryShare),
      category_peers: stats.get(s.p.category ?? '(uncategorised)')!.peers,
      leader_multiplier: round4(s.leaderMult),
      chains_multiplier: round4(s.chainsMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 400;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 30;
}

/** What one transaction costs on a chain, in dollars, from the chain's usual gas. */
function gasFor(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 8;
  if (c === 'solana' || c === 'polygon') return 0.05;
  if (c === 'base') return 0.1;
  if (c === 'arbitrum') return 0.25;
  if (c === 'optimism') return 0.15;
  if (c === 'binance' || c === 'bnb chain') return 0.3;
  if (c === 'avalanche') return 0.5;
  if (c === 'bitcoin') return 3;
  return 2;
}

/** A gas figure as dollars and cents. */
function fmtGas(gas: number): string {
  return gas >= 1 ? `$${gas}` : `$${gas.toFixed(2)}`;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('liquidity manager'))
    return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm'))
    return `Deposit $${capital} of USDC into ${name}'s highest-yield vault on ${chain} and keep the position open.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options'))
    return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital'))
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable') || c.includes('algo-stable') || c.includes('dual-token'))
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('staking') || c.includes('restak'))
    return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('launchpad')) return `Commit $${capital} to the next ${name} launch on ${chain} and hold the allocation.`;
  if (c.includes('nft')) return `List or buy one NFT through ${name} on ${chain} with $${capital} of capital.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain}.`;
  if (c.includes('governance')) return `Lock $${capital} in ${name} governance on ${chain} and vote once.`;
  if (c.includes('ai') || c.includes('decentralized ai'))
    return `Spend $${capital} on ${name}'s agent or model calls on ${chain} and keep the usage receipt.`;
  if (c.includes('privacy')) return `Run $${capital} through ${name}'s private pool on ${chain} and keep the receipt.`;
  if (c.includes('token locker')) return `Lock $${capital} of tokens in ${name} on ${chain} for the longest term you can.`;
  if (c.includes('index')) return `Buy $${capital} of the ${name} index on ${chain} and hold it.`;
  if (c.includes('synthetic')) return `Mint $${capital} of the synthetic asset on ${name} and hold it.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The one action to repeat each week, in the words of the protocol's own category. */
function weeklyActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Repay a small part of the borrow, then supply it back, so the position shows fresh activity.`;
  if (c.includes('dex') || c.includes('liquidity manager'))
    return `Swap a small amount through the pool, then add it back as liquidity.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm'))
    return `Claim any rewards that accrued, then deposit them back into the vault.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options'))
    return `Close the hedge and open a fresh one at the same size.`;
  if (c.includes('prediction')) return `Settle the last market and place one new position.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('onchain capital'))
    return `Check the vault's new allocations and add a small top-up.`;
  if (c.includes('stable') || c.includes('algo-stable') || c.includes('dual-token'))
    return `Swap a small amount into the stable asset and hold it.`;
  if (c.includes('rwa')) return `Check the yield asset's new issuance and add a small top-up.`;
  if (c.includes('insurance')) return `Check the policy's renewal date and top up the cover if it lapses.`;
  if (c.includes('staking') || c.includes('restak')) return `Claim the staking rewards and restake them.`;
  if (c.includes('launchpad')) return `Check the next launch's window and keep the allocation funded.`;
  if (c.includes('governance')) return `Vote on the newest proposal, then check the next one.`;
  return `Make one qualifying action, such as a deposit, a swap or a vote.`;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is
 * derived from the protocol's own record (category, chains, TVL, age), never from a
 * hand-written list of names. A protocol on more than one chain gets a second-chain
 * step; a young single-chain protocol gets a points-program check instead, and an
 * older one gets a reminder step. The weekly step follows the protocol's category.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const gas = gasFor(chain);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const third: FarmStep =
    p.chains.length > 1
      ? {
          text: `Repeat the deposit on ${p.chains[1]} so the activity shows on more than one chain ${p.name} runs on.`,
          cost: `$${capital} more capital and about ${fmtGas(gasFor(p.chains[1]!))} of gas on ${p.chains[1]}`,
          time: '10 minutes',
        }
      : age !== null && age < 180
        ? {
            text: `Open ${p.name}'s own docs and check whether it runs a points program; write down which actions it counts.`,
            cost: 'nothing',
            time: '10 minutes',
          }
        : {
            text: `Set a calendar reminder for ${p.name}'s next points epoch or snapshot date, so you act before it closes.`,
            cost: 'nothing',
            time: '2 minutes',
          };
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about ${fmtGas(gas)} of gas on ${chain}`,
      time: '15 minutes to set up',
    },
    third,
    {
      text: weeklyActionFor(p, capital, chain),
      cost: `about ${fmtGas(gas)} of gas a week on ${chain}`,
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open ${p.name}'s own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    watchlist: row.watchlist,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_value_usd: row.model.base_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    age_multiplier: row.model.age_multiplier,
    category_share: row.model.category_share,
    category_peers: row.model.category_peers,
    leader_multiplier: row.model.leader_multiplier,
    chains_multiplier: row.model.chains_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    unknown_age_days: medianAge(snapshot),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
    coverage: coverageAudit(snapshot),
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0)
    throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string'))
    throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows`;
  const slugs = new Set(board.map((r) => r.slug));
  if (slugs.size !== board.length) return 'the board repeats a slug';
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000)
      return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
