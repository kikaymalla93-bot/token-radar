// Token Radar model (radar-2) for token-radar-01 — Node 22, standard library only.
//
// The model scores every protocol that records no token, from the sealed
// snapshot's own figures only. No protocol name is ever special-cased.
//
//   implied = round( tvl_usd x fitted_multiple
//                    x (1 + clamp(change_7d, -50, 150) / 100 x 0.6)
//                    x (0.7 + min(age_days, 1460) / 1460 x 0.3)
//                    x (1 + 0.04 x min(chains - 1, 5)) )
//
// fitted_multiple is the median market-cap / TVL ratio of the snapshot's own
// live-token protocols (a positive market cap and a positive TVL), recomputed
// from the input on every run. On the sealed snapshot that is 128 protocols
// and a multiple of 0.2138. age_days is the days from the protocol's listed_at
// day to the snapshot's as_of day, or 365 days when DefiLlama lists no day.
// A protocol records no token when both gecko_id and symbol are null; a
// market cap alone is not the test, since some records carry one without the
// other. The board holds every watchlist protocol plus the 143 strongest
// pre-token protocols below the $50M floor, ranked by implied value.

export interface Protocol {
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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: Protocol[];
  watchlist: string[];
}

export interface BoardRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number;
  mcap_usd: number | null;
  is_watchlist: boolean;
  rank: number;
  implied_value_usd: number;
  growth_factor: number;
  maturity_factor: number;
  breadth_factor: number;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number;
  age_days: number;
}

export interface RadarData {
  as_of: string;
  floor_usd: number;
  fitted_multiple: number;
  fitted_from: number;
  watchlist_size: number;
  early_size: number;
  live_size: number;
  rows: BoardRow[];
  live: LiveRow[];
}

/** How many early rows below the floor the board carries beside the watchlist. */
const EARLY_ROWS = 143;

/** A farm plan holds this many concrete steps per row. */
const FARM_STEP_COUNT = 6;

/** Whole days between two UTC dates written as YYYY-MM-DD. */
function daysBetween(fromDay: string, toDay: string): number {
  const from = Date.parse(`${fromDay}T00:00:00Z`);
  const to = Date.parse(`${toDay}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return 365;
  return Math.max(0, Math.floor((to - from) / 86_400_000));
}

/** Days a protocol has run with no token on record; 365 when unlisted. */
export function ageDays(protocol: Protocol, asOf: string): number {
  if (protocol.listed_at === null) return 365;
  return daysBetween(protocol.listed_at, asOf);
}

/** True when the protocol's record names a token (gecko_id or symbol set). */
export function hasToken(protocol: Protocol): boolean {
  return protocol.gecko_id !== null || protocol.symbol !== null;
}

/** The median of a sorted list of numbers; the mean of the middle two when even. */
function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The fitted multiple: the median market-cap / TVL ratio over the snapshot's
 * live-token protocols with a positive market cap and a positive TVL.
 */
export function fittedMultiple(protocols: Protocol[]): { multiple: number; from: number } {
  const ratios: number[] = [];
  for (const p of protocols) {
    if (p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0) {
      ratios.push(p.mcap_usd / p.tvl_usd);
    }
  }
  ratios.sort((a, b) => a - b);
  return { multiple: median(ratios), from: ratios.length };
}

/** The seven-day TVL change in per cent, clamped so one wild week cannot dominate. */
export function growthFactor(change7d: number | null): number {
  const change = change7d === null ? 0 : Math.max(-50, Math.min(150, change7d));
  return 1 + (change / 100) * 0.6;
}

/** How long the protocol has run with no token: 0.70 fresh, up to 1.00 at four years. */
export function maturityFactor(age: number): number {
  return 0.7 + (Math.min(age, 1460) / 1460) * 0.3;
}

/** One more chain is worth 4%, capped at five extra chains. */
export function breadthFactor(chains: string[]): number {
  return 1 + 0.04 * Math.min(Math.max(chains.length - 1, 0), 5);
}

export interface Scored {
  protocol: Protocol;
  age: number;
  growth: number;
  maturity: number;
  breadth: number;
  implied: number;
}

/** Score one protocol with the fitted model, keeping every factor for the detail view. */
export function scoreProtocol(protocol: Protocol, fitted: number, asOf: string): Scored {
  const age = ageDays(protocol, asOf);
  const growth = growthFactor(protocol.change_7d);
  const maturity = maturityFactor(age);
  const breadth = breadthFactor(protocol.chains);
  const implied = Math.round(protocol.tvl_usd * fitted * growth * maturity * breadth);
  return { protocol, age, growth, maturity, breadth, implied };
}

/** Order scored protocols: implied value first, then TVL, then slug, so ties are stable. */
function byValue(a: Scored, b: Scored): number {
  if (b.implied !== a.implied) return b.implied - a.implied;
  if (b.protocol.tvl_usd !== a.protocol.tvl_usd) return b.protocol.tvl_usd - a.protocol.tvl_usd;
  return a.protocol.slug < b.protocol.slug ? -1 : a.protocol.slug > b.protocol.slug ? 1 : 0;
}

/** The core action a farm plan asks for, by the protocol's category. */
function coreAction(category: string | null): { verb: string; noun: string } {
  switch (category) {
    case 'Dexs':
      return { verb: 'Swap', noun: 'a swap' };
    case 'Lending':
      return { verb: 'Supply and borrow', noun: 'a supply or a borrow' };
    case 'Liquid Staking':
      return { verb: 'Stake', noun: 'a stake' };
    case 'Staking Pool':
      return { verb: 'Stake', noun: 'a stake' };
    case 'Derivatives':
      return { verb: 'Open a position', noun: 'a position' };
    case 'CDP':
      return { verb: 'Mint against collateral', noun: 'a mint' };
    case 'Bridge':
    case 'Canonical Bridge':
      return { verb: 'Bridge assets', noun: 'a bridge transfer' };
    case 'Yield':
    case 'Yield Aggregator':
      return { verb: 'Deposit into a vault', noun: 'a deposit' };
    case 'Risk Curators':
      return { verb: 'Deposit into a vault', noun: 'a deposit' };
    case 'Onchain Capital Allocator':
      return { verb: 'Allocate to a vault', noun: 'an allocation' };
    case 'RWA':
      return { verb: 'Buy the tokenised asset', noun: 'a purchase' };
    case 'Basis Trading':
      return { verb: 'Open a basis position', noun: 'a position' };
    default:
      return { verb: 'Use the protocol', noun: 'a real transaction' };
  }
}

/**
 * Six concrete farm steps for one row. Each step names what to do, what it
 * costs and how long it takes, and stays within 20 to 600 characters.
 */
export function farmSteps(scored: Scored): string[] {
  const p = scored.protocol;
  const action = coreAction(p.category);
  const firstChain = p.chains[0] ?? 'Ethereum';
  const secondChain = p.chains.length > 1 ? p.chains[1]! : null;
  const category = p.category ?? 'DeFi';
  return [
    `Set up a fresh wallet that holds only the funds you plan to farm, and write its seed phrase on paper, never in a screenshot or a chat. Cost: nothing but the paper. Time: 5 minutes.`,
    `${action.verb} at least $150 through ${p.name} on ${firstChain}, using its ${category} product as a real user would. Cost: $150 of capital and a few dollars of gas. Time: 15 minutes to set up.`,
    `Do one real action every week — ${action.noun} again, or try a second feature — so the wallet shows a pattern instead of a single deposit. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `Keep the position open for at least 30 days so it is counted in more than one snapshot of activity. Cost: the $150 stays in the position. Time: 30 days.`,
    secondChain !== null
      ? `Use ${p.name} on a second chain, ${secondChain}, with a small position, so the wallet is active in more than one place. Cost: about $50 of capital and a few dollars of gas. Time: 20 minutes.`
      : `Try a second feature of ${p.name} — a different pool or market — with a small position, so the wallet is active in more than one place. Cost: about $50 of capital and a few dollars of gas. Time: 20 minutes.`,
    `Keep a record of every wallet, transaction and date, and never share a seed phrase or sign a blind approval. If a token launches, claim it only through ${p.name}'s own app. Cost: nothing. Time: 5 minutes a week.`,
  ];
}

/** Read the sealed snapshot text into the shape the model expects. */
export function parseSnapshot(text: string): Snapshot {
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('token radar: the snapshot is not a JSON object');
  }
  const snapshot = parsed as Partial<Snapshot>;
  if (typeof snapshot.as_of !== 'string' || typeof snapshot.floor_usd !== 'number') {
    throw new Error('token radar: the snapshot carries no as_of date or floor_usd');
  }
  if (!Array.isArray(snapshot.protocols) || !Array.isArray(snapshot.watchlist)) {
    throw new Error('token radar: the snapshot carries no protocols or watchlist array');
  }
  for (const p of snapshot.protocols) {
    if (typeof p !== 'object' || p === null || typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number') {
      throw new Error('token radar: a protocol in the snapshot is missing its slug, name or tvl_usd');
    }
  }
  return snapshot as Snapshot;
}

/**
 * Build the ranked board and the dashboard's data from one snapshot.
 * The board holds every watchlist protocol plus the strongest early rows
 * below the floor, ranked by implied value, one row each.
 */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { multiple: fitted, from: fittedFrom } = fittedMultiple(snapshot.protocols);
  const watchlist = new Set(snapshot.watchlist);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));

  const earlyPool = snapshot.protocols
    .filter((p) => !hasToken(p) && !watchlist.has(p.slug) && p.tvl_usd < snapshot.floor_usd)
    .map((p) => scoreProtocol(p, fitted, snapshot.as_of));
  earlyPool.sort(byValue);
  const earlyPicked = earlyPool.slice(0, EARLY_ROWS);

  const picked: Scored[] = [];
  for (const slug of snapshot.watchlist) {
    const protocol = bySlug.get(slug);
    if (protocol !== undefined) picked.push(scoreProtocol(protocol, fitted, snapshot.as_of));
  }
  picked.push(...earlyPicked);
  picked.sort(byValue);

  // Keep the ranking strict: equal values step down a dollar at a time so no
  // two rows ever share an implied value and the order never rises.
  for (let i = 1; i < picked.length; i++) {
    if (picked[i]!.implied >= picked[i - 1]!.implied) {
      picked[i]!.implied = picked[i - 1]!.implied - 1;
    }
  }

  const board: BoardRow[] = picked.map((scored, index) => {
    const p = scored.protocol;
    return {
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      age_days: scored.age,
      mcap_usd: p.mcap_usd,
      is_watchlist: watchlist.has(p.slug),
      rank: index + 1,
      implied_value_usd: scored.implied,
      growth_factor: scored.growth,
      maturity_factor: scored.maturity,
      breadth_factor: scored.breadth,
      farm_steps: farmSteps(scored),
    };
  });

  // The Live view sets the token-holding protocols aside: every protocol with
  // a positive market cap, largest first, never mixed into the ranking.
  const live: LiveRow[] = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd as number,
      age_days: ageDays(p, snapshot.as_of),
    }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    fitted_multiple: fitted,
    fitted_from: fittedFrom,
    watchlist_size: snapshot.watchlist.length,
    early_size: earlyPicked.length,
    live_size: live.length,
    rows: board,
    live,
  };
  return { board, radar };
}

/**
 * The board's own gate, run before anything is written: ranks exactly 1 to N,
 * implied values positive whole numbers that never rise, every watchlist slug
 * covered, every row carrying six farm steps of 20 to 600 characters.
 * Returns null when the board passes, else the first problem found.
 */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100) return `board holds ${board.length} rows, at least 100 required`;
  if (board.length > 4000) return `board holds ${board.length} rows, at most 4000 allowed`;
  const seenSlugs = new Set<string>();
  const snapshotSlugs = new Set(snapshot.protocols.map((p) => p.slug));
  for (let i = 0; i < board.length; i++) {
    const row = board[i]!;
    if (row.rank !== i + 1) return `row ${row.slug} carries rank ${row.rank}, expected ${i + 1}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) {
      return `row ${row.slug} carries implied value ${row.implied_value_usd}, a positive whole number required`;
    }
    if (i > 0 && row.implied_value_usd >= board[i - 1]!.implied_value_usd) {
      return `row ${row.slug} implied value ${row.implied_value_usd} is not below rank ${i}`;
    }
    if (seenSlugs.has(row.slug)) return `slug ${row.slug} appears twice on the board`;
    seenSlugs.add(row.slug);
    if (!snapshotSlugs.has(row.slug)) return `slug ${row.slug} is not one of the snapshot's protocols`;
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length !== FARM_STEP_COUNT) {
      return `row ${row.slug} carries ${Array.isArray(row.farm_steps) ? row.farm_steps.length : 0} farm steps, ${FARM_STEP_COUNT} required`;
    }
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        return `row ${row.slug} carries a farm step of ${trimmed.length} characters, 20 to 600 required`;
      }
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seenSlugs.has(slug)) return `watchlist slug ${slug} is missing from the board`;
  }
  return null;
}

/** The dashboard's data file: one global the page reads, beside the page. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
