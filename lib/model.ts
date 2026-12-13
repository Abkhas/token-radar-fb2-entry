// MERGE-2: the Merging Bracket Formula, round two.
//
// One value model scores every pre-token protocol. Each factor is a bracket (a clamp between a
// floor and a cap) and the factors are merged by multiplication, so no protocol name is ever
// special-cased:
//
//   implied = TVL x multiple x growth x maturity x chains x quality x mirror x odds x scope
//
// multiple is calibrated, not guessed: it is the median market-cap-to-TVL ratio of the snapshot's
// own protocols that already trade a token, per category when the category has enough of them and
// otherwise overall, then bracketed. growth is the seven-day change, bracketed and damped.
// maturity is how long the protocol has run with no token, saturating; a protocol with no listing
// date gets the floor, not the median. chains rewards a protocol that counts TVL on more than one
// chain. quality discounts a row whose figures are missing. mirror discounts a name that marks a
// version or a wrapped or staked product. odds is the snapshot's own base rate that a protocol of
// this TVL records a token: live / (live + pre) in its TVL band, smoothed. scope discounts a row
// the house's own rule sets aside (a CEX, a bridge, a liquid staking product), because an exchange
// is not a launch to farm.
//
// Every coefficient can be ablated: the board is rebuilt with that one coefficient at its neutral
// value and the shift it causes is measured, so the page can say which coefficients carry the
// ranking and which one changes almost nothing.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  mcap_usd: number | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  watchlist: string[];
  protocols: SnapshotProtocol[];
}

export const MODEL_VERSION = 'MERGE-2';

// ---------------------------------------------------------------- coefficients

/** Every number the model turns, in one object, so one can be changed or ablated alone. */
export interface Coefficients {
  /** Floor of the calibrated TVL multiple. */
  mult_floor: number;
  /** Cap of the calibrated TVL multiple. */
  mult_cap: number;
  /** Smallest number of live-token protocols a category needs for its own multiple. */
  calib_min_n: number;
  /** Weight of the seven-day growth bracket. */
  growth_w: number;
  /** Floor of the growth bracket, in percent. */
  growth_floor: number;
  /** Cap of the growth bracket, in percent. */
  growth_cap: number;
  /** Maturity of a protocol listed today or with no listing date. */
  maturity_floor: number;
  /** Days after which maturity stops growing. */
  maturity_days: number;
  /** Weight of each extra chain beyond the first. */
  chain_w: number;
  /** Most extra chains that count. */
  chain_cap: number;
  /** Discount for each missing figure. */
  quality_step: number;
  /** Weight of a name that marks a version or a wrapped or staked product. */
  spin_w: number;
  /** Significant digits the board keeps. */
  sig_digits: number;
  /** How much of the token odds applies: 0 is no weight, 1 is the full base rate. */
  odds_w: number;
  /** Scope of a CEX row. */
  scope_cex: number;
  /** Scope of a bridge or liquid staking row. */
  scope_wrap: number;
}

export const MERGE: Coefficients = {
  mult_floor: 0.03,
  mult_cap: 1,
  calib_min_n: 5,
  growth_w: 0.6,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.55,
  maturity_days: 1095,
  chain_w: 0.04,
  chain_cap: 5,
  quality_step: 0.15,
  spin_w: 0.85,
  sig_digits: 3,
  odds_w: 0.85,
  scope_cex: 0.02,
  scope_wrap: 0.06,
};

/** Each coefficient's neutral value: the value at which it changes nothing. */
export const NEUTRAL: Coefficients = {
  mult_floor: 0,
  mult_cap: 1e9,
  calib_min_n: 1,
  growth_w: 0,
  growth_floor: -100,
  growth_cap: 100,
  maturity_floor: 1,
  maturity_days: 1,
  chain_w: 0,
  chain_cap: 0,
  quality_step: 0,
  spin_w: 1,
  sig_digits: 15,
  odds_w: 0,
  scope_cex: 1,
  scope_wrap: 1,
};

export interface CoefficientInfo {
  id: keyof Coefficients;
  label: string;
  /** What the bracket holds it between, as text. */
  bracket: string;
  what: string;
}

/** The sixteen coefficients, in the order the page lists them. */
export const COEFFICIENTS: CoefficientInfo[] = [
  { id: 'mult_floor', label: 'Multiple floor', bracket: '0 to cap', what: 'Lowest TVL multiple the calibration may produce.' },
  { id: 'mult_cap', label: 'Multiple cap', bracket: 'floor to 10', what: 'Highest TVL multiple the calibration may produce.' },
  { id: 'calib_min_n', label: 'Calibration minimum', bracket: '1 to 144', what: 'Live-token protocols a category needs before its own median is used.' },
  { id: 'growth_w', label: 'Growth weight', bracket: '0 to 1', what: 'How much of the seven-day change moves the score.' },
  { id: 'growth_floor', label: 'Growth floor', bracket: '-100 to +100 %', what: 'The worst seven-day change the bracket counts.' },
  { id: 'growth_cap', label: 'Growth cap', bracket: '-100 to +100 %', what: 'The best seven-day change the bracket counts.' },
  { id: 'maturity_floor', label: 'Maturity floor', bracket: '0 to 1', what: 'The maturity of a protocol listed today or with no date.' },
  { id: 'maturity_days', label: 'Maturity horizon', bracket: '1 to 3650 days', what: 'The age at which maturity stops growing.' },
  { id: 'chain_w', label: 'Chain weight', bracket: '0 to 0.2', what: 'The bonus for each extra chain a protocol counts.' },
  { id: 'chain_cap', label: 'Chain cap', bracket: '0 to 20', what: 'The most extra chains that earn the bonus.' },
  { id: 'quality_step', label: 'Quality step', bracket: '0 to 0.2', what: 'The discount for each figure the snapshot is missing.' },
  { id: 'spin_w', label: 'Mirror weight', bracket: '0 to 1', what: 'The discount for a name that marks a version or a wrapped or staked product.' },
  { id: 'sig_digits', label: 'Significant digits', bracket: '1 to 15', what: 'How precisely the board states its estimate.' },
  { id: 'odds_w', label: 'Odds weight', bracket: '0 to 1', what: 'How much of the TVL band\'s token base rate multiplies the value.' },
  { id: 'scope_cex', label: 'CEX scope', bracket: '0 to 1', what: 'The scope of an exchange: a CEX is not a launch to farm.' },
  { id: 'scope_wrap', label: 'Wrapper scope', bracket: '0 to 1', what: 'The scope of a bridge or a liquid staking product.' },
];

// ---------------------------------------------------------------- helpers

const DAY_MS = 86_400_000;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Nearest-rank quantile of a sorted, non-empty array. */
function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * (sorted.length - 1)))]!;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/** Round to `digits` significant digits, as a positive integer (never below 1). */
export function sigRound(value: number, digits: number): number {
  if (!(value > 0)) return 1;
  const scale = Math.pow(10, Math.floor(Math.log10(value)) - (digits - 1));
  return Math.max(1, Math.round(value / scale) * scale);
}

/** A whole number as grouped digits. */
export function group(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A short dollar label: 5,000,000 as $5M. */
export function shortUsd(n: number): string {
  if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, '') + 'B';
  if (n >= 1e6) return '$' + (n / 1e6).toFixed(0) + 'M';
  if (n >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'K';
  return '$' + Math.round(n);
}

// ---------------------------------------------------------------- calibration

export interface Calibration {
  n: number;
  p25: number;
  median: number;
  p75: number;
}

export interface CategoryCalibration extends Calibration {
  category: string;
  used: boolean;
}

export interface CalibrationTable {
  global: Calibration;
  categories: CategoryCalibration[];
}

/** The market-cap-to-TVL ratio of every live-token protocol that records both figures. */
function calibrationTable(protocols: SnapshotProtocol[]): CalibrationTable {
  const global: number[] = [];
  const byCategory = new Map<string, number[]>();
  for (const p of protocols) {
    if (!isNum(p.mcap_usd) || !(p.tvl_usd > 0)) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    global.push(ratio);
    const key = p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(ratio);
    byCategory.set(key, list);
  }
  global.sort((a, b) => a - b);
  const summary = (list: number[]): Calibration => ({
    n: list.length,
    p25: quantile(list, 0.25),
    median: quantile(list, 0.5),
    p75: quantile(list, 0.75),
  });
  const categories: CategoryCalibration[] = [...byCategory.entries()]
    .map(([category, list]) => ({ category, ...summary(list.sort((a, b) => a - b)), used: false }))
    .sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1));
  return { global: summary(global), categories };
}

// ---------------------------------------------------------------- token odds

export interface OddsBand {
  bucket: number;
  label: string;
  live: number;
  pre: number;
  odds: number;
}

/** Quarter-decade TVL band of a protocol: floor(4 x log10(TVL)). */
function bandOf(tvl: number): number {
  return Math.floor(Math.log10(Math.max(tvl, 1)) * 4);
}

/**
 * The share of the snapshot's protocols in each TVL band that record a token, smoothed by one
 * live and one pre-token count so a small band cannot claim certainty. This is a base rate of the
 * snapshot's own population, not a forecast: the page says so.
 */
function oddsBands(protocols: SnapshotProtocol[]): OddsBand[] {
  const counts = new Map<number, { live: number; pre: number }>();
  for (const p of protocols) {
    const b = bandOf(p.tvl_usd);
    const e = counts.get(b) ?? { live: 0, pre: 0 };
    if (isPreToken(p)) e.pre++;
    else e.live++;
    counts.set(b, e);
  }
  return [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, e]) => ({
      bucket,
      label: `${shortUsd(Math.pow(10, bucket / 4))}-${shortUsd(Math.pow(10, (bucket + 1) / 4))}`,
      live: e.live,
      pre: e.pre,
      odds: clamp((e.live + 1) / (e.live + e.pre + 2), 0.05, 0.95),
    }));
}

// ---------------------------------------------------------------- the row

export interface RowFlags {
  /** The snapshot records no seven-day change. */
  no_growth: boolean;
  /** The snapshot records no listing date. */
  no_age: boolean;
  /** The snapshot records no chain. */
  no_chain: boolean;
  /** The name marks a version or a wrapped or staked product. */
  mirror: boolean;
  /** Something the model had to do without. */
  ghost: boolean;
  /** Why the row is a ghost, in words. */
  ghost_reasons: string[];
  /** The protocol's category is CEX. */
  cex: boolean;
  /** The category is one the house's watchlist rule sets aside (bridge, staking). */
  wrap: boolean;
  /** The protocol whose name this one extends, if any. */
  fork_of: string | null;
  fork_of_slug: string | null;
  fork_of_live: boolean;
}

export interface RowFactors {
  multiple: number;
  growth: number;
  maturity: number;
  chains: number;
  quality: number;
  mirror: number;
  odds: number;
  scope: number;
}

export interface Row {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  implied_value_usd: number;
  /** The value before the token odds: what it would be worth if a token issued. */
  value_if_issued_usd: number;
  low_usd: number;
  high_usd: number;
  /** The TVL band's base rate that a protocol records a token. */
  odds: number;
  /** The band the odds come from, as text. */
  odds_band: string;
  watch: boolean;
  flags: RowFlags;
  factors: RowFactors;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
}

export interface ModelInfo {
  version: string;
  formula: string;
  coefficients: Coefficients;
  coefficient_rows: (CoefficientInfo & { value: number; neutral: number; ablation_shift: number; ablation_moved: number; ablation_top20: number })[];
  calibration: CalibrationTable;
  calibration_used: number;
  odds_bands: OddsBand[];
  odds_median: number;
}

export interface Stats {
  top10_share: number;
  ghost_rows: number;
  watch_ghosts: number;
  fork_rows: number;
  mirror_rows: number;
  cex_rows: number;
  wrap_rows: number;
  above_floor_pre: number;
  watchlist_size: number;
  median_implied: number;
  p90_implied: number;
  total_implied: number;
}

export interface Radar {
  as_of: string;
  floor_usd: number;
  model_version: string;
  model: ModelInfo;
  board_size: number;
  watchlist_size: number;
  early_size: number;
  live_size: number;
  below_floor_size: number;
  above_floor_size: number;
  rows: Row[];
  live: LiveRow[];
  stats: Stats;
}

// ---------------------------------------------------------------- scoring

interface Context {
  asOf: string;
  floor: number;
  watchlist: Set<string>;
  calib: CalibrationTable;
  odds: Map<number, OddsBand>;
  coeffs: Coefficients;
}

const VERSION_MARK = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPER_WORD = /\b(wrapped|staked|staking)\b/i;

/** Categories the house's watchlist rule sets aside: a bridge or a staking product of a token. */
const WRAP_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

interface ProtoFlags {
  mirror: boolean;
  fork_of: string | null;
  fork_of_slug: string | null;
  fork_of_live: boolean;
}

/** Mirror and fork facts for every protocol: computed once, from names alone. */
function protoFlags(protocols: SnapshotProtocol[]): Map<string, ProtoFlags> {
  const out = new Map<string, ProtoFlags>();
  const norm = protocols.map((p) => ({ p, n: p.name.trim().toLowerCase() }));
  const preSet = new Set(protocols.filter((p) => isPreToken(p)).map((p) => p.slug));
  for (const { p } of norm) {
    out.set(p.slug, { mirror: false, fork_of: null, fork_of_slug: null, fork_of_live: false });
  }
  for (const { p, n } of norm) {
    const f = out.get(p.slug)!;
    f.mirror = VERSION_MARK.test(n) || WRAPPER_WORD.test(n);
    let best: { name: string; slug: string } | null = null;
    for (const o of norm) {
      if (o.p.slug === p.slug) continue;
      if (n.startsWith(o.n + ' ') && (best === null || o.n.length > best.name.length)) best = { name: o.p.name, slug: o.p.slug };
    }
    if (best !== null) {
      f.fork_of = best.name;
      f.fork_of_slug = best.slug;
      f.fork_of_live = !preSet.has(best.slug);
    }
  }
  return out;
}

/** A protocol records no token when both the coin id and the symbol are null. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

function multipleFor(category: string, ctx: Context): number {
  const cat = ctx.calib.categories.find((c) => c.category === category);
  const base = cat !== undefined && cat.n >= ctx.coeffs.calib_min_n ? cat.median : ctx.calib.global.median;
  return clamp(base, ctx.coeffs.mult_floor, ctx.coeffs.mult_cap);
}

function oddsFor(tvl: number, ctx: Context): number {
  return ctx.odds.get(bandOf(tvl))!.odds;
}

function scopeFor(flags: RowFlags, ctx: Context): number {
  if (flags.cex) return ctx.coeffs.scope_cex;
  if (flags.wrap) return ctx.coeffs.scope_wrap;
  return 1;
}

function factorsOf(p: SnapshotProtocol, flags: RowFlags, ctx: Context, coeffs: Coefficients): RowFactors {
  const c = coeffs;
  const growthPct = clamp(p.change_7d ?? 0, c.growth_floor, c.growth_cap);
  // A protocol with no listing date gets the floor: the model never assumes an age it cannot show.
  const age = p.listed_at === null ? 0 : Math.max(0, daysBetween(p.listed_at, ctx.asOf));
  const maturity = c.maturity_floor + Math.min(age, c.maturity_days) / c.maturity_days * (1 - c.maturity_floor);
  const extraChains = Math.min(Math.max((p.chains?.length ?? 0) - 1, 0), c.chain_cap);
  const missing = Number(flags.no_growth) + Number(flags.no_age) + Number(flags.no_chain);
  const base = oddsFor(p.tvl_usd, ctx);
  return {
    multiple: multipleFor(p.category ?? 'Other', ctx),
    growth: 1 + growthPct / 100 * c.growth_w,
    maturity,
    chains: 1 + extraChains * c.chain_w,
    quality: Math.pow(1 - c.quality_step, missing),
    mirror: flags.mirror ? c.spin_w : 1,
    odds: 1 - c.odds_w + c.odds_w * base,
    scope: scopeFor(flags, ctx),
  };
}

function rawValue(f: RowFactors, tvl: number): number {
  return tvl * f.multiple * f.growth * f.maturity * f.chains * f.quality * f.mirror * f.odds * f.scope;
}

interface Scored {
  p: SnapshotProtocol;
  flags: RowFlags;
  factors: RowFactors;
  implied: number;
  raw: number;
  age: number | null;
}

/** Score and rank every pre-token protocol under one set of coefficients. */
function scoreAll(snapshot: Snapshot, flags: Map<string, ProtoFlags>, calib: CalibrationTable, bands: OddsBand[], coeffs: Coefficients): Scored[] {
  const pre = snapshot.protocols.filter(isPreToken);
  const ctx: Context = {
    asOf: snapshot.as_of,
    floor: snapshot.floor_usd,
    watchlist: new Set(snapshot.watchlist),
    calib,
    odds: new Map(bands.map((b) => [b.bucket, b])),
    coeffs,
  };
  const scored: Scored[] = pre.map((p) => {
    const f = flags.get(p.slug)!;
    const reasons: string[] = [];
    const cat = p.category ?? 'Other';
    const rowFlags: RowFlags = {
      no_growth: p.change_7d === null,
      no_age: p.listed_at === null,
      no_chain: !p.chains || p.chains.length === 0,
      mirror: f.mirror,
      ghost: false,
      ghost_reasons: reasons,
      cex: cat === 'CEX',
      wrap: WRAP_CATEGORIES.has(cat),
      fork_of: f.fork_of,
      fork_of_slug: f.fork_of_slug,
      fork_of_live: f.fork_of_live,
    };
    if (rowFlags.no_growth) reasons.push('no seven-day change');
    if (rowFlags.no_age) reasons.push('no listing date');
    if (rowFlags.no_chain) reasons.push('no chain');
    if (!(p.tvl_usd > 0)) reasons.push('no TVL');
    rowFlags.ghost = reasons.length > 0;
    const factors = factorsOf(p, rowFlags, ctx, coeffs);
    const raw = rawValue(factors, p.tvl_usd);
    const implied = sigRound(raw, coeffs.sig_digits);
    const age = p.listed_at === null ? null : Math.max(0, daysBetween(p.listed_at, snapshot.as_of));
    return { p, flags: rowFlags, factors, implied, raw, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored;
}

// ---------------------------------------------------------------- farm plans

function capitalFor(tvl: number): number {
  if (tvl >= 5e9) return 250;
  if (tvl >= 1e9) return 150;
  if (tvl >= 1e8) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 45;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function actionFor(p: SnapshotProtocol, capital: number): string {
  const c = (p.category ?? '').toLowerCase();
  const chain = p.chains && p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * Nine concrete steps with a cost and a time each, 20 to 600 characters: the setup, the first
 * position, the weekly action, the second position, the hold, the route to a $25k size, the claim
 * rules and the journal.
 */
function farmPlan(p: SnapshotProtocol, age: number | null): string[] {
  const capital = capitalFor(p.tvl_usd);
  const hold = holdDaysFor(age);
  const chain = p.chains && p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const gas = capital >= 150 ? 8 : 4;
  const name = p.name;
  const steps = [
    `Open a fresh wallet that holds only the funds for this farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.`,
    `Read ${name}'s own docs and points page before you deposit: the snapshot records no token for it today, and the page says what counts as activity. Cost: nothing. Time: 15 minutes.`,
    `Fund the wallet with the ${chain} gas token and $${capital} of USDC. Cost: $${capital} plus a bridge fee if the funds are elsewhere. Time: 20 minutes.`,
    `${actionFor(p, capital)} Cost: $${capital} of capital and about $${gas} of gas. Time: 15 minutes to set up.`,
    `Make one qualifying action a week on ${chain}, such as a deposit, a borrow, a swap or a vote. Cost: about $2 of gas a week. Time: 10 minutes a week.`,
    `After 30 days add a second position on the same chain, a borrow against the first deposit or a swap through the same app. Cost: $${Math.max(25, Math.round(capital / 2))} more and $3 of gas. Time: 15 minutes.`,
    `Hold the position at least ${hold} days so the activity falls in more than one snapshot. Cost: the $${capital} stays in the position. Time: ${hold} days.`,
    `Route to $25k: at each 30-day checkpoint, if TVL holds and the points page is live, add to $1k, then $5k, then $25k; stop at $25k. Cost: up to $25k. Time: 3 to 9 months.`,
    `Claim only from the rewards page ${name} publishes itself, never pay to claim, and log every date and fee; unwind if TVL falls 30% or a token lists. Cost: no fee to check. Time: 10 minutes a month.`,
  ];
  return steps.map((s) => (s.length > 600 ? `${s.slice(0, 596)}...` : s));
}

// ---------------------------------------------------------------- the radar

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const flags = protoFlags(snapshot.protocols);
  const calib = calibrationTable(snapshot.protocols);
  const bands = oddsBands(snapshot.protocols);
  const bandMap = new Map(bands.map((b) => [b.bucket, b]));
  const pre = snapshot.protocols.filter(isPreToken);
  const live = snapshot.protocols.filter((p) => !isPreToken(p));
  const watch = new Set(snapshot.watchlist);
  const scored = scoreAll(snapshot, flags, calib, bands, MERGE);

  // Ablation: rebuild the board with one coefficient at its neutral value, then measure the shift.
  const full = new Map(scored.map((s) => [s.p.slug, s.implied]));
  const top20 = new Set(scored.slice(0, 20).map((s) => s.p.slug));
  const ablation = new Map<keyof Coefficients, { shift: number; moved: number; top20: number }>();
  for (const info of COEFFICIENTS) {
    const ablated = scoreAll(snapshot, flags, calib, bands, { ...MERGE, [info.id]: NEUTRAL[info.id] });
    const shifts: number[] = [];
    for (const s of ablated) {
      const before = full.get(s.p.slug)!;
      shifts.push(Math.abs(s.implied - before) / before);
    }
    const moved = shifts.filter((x) => x > 0.005).length / shifts.length;
    shifts.sort((a, b) => a - b);
    const kept = ablated.slice(0, 20).filter((s) => top20.has(s.p.slug)).length;
    ablation.set(info.id, { shift: quantile(shifts, 0.5), moved, top20: kept });
  }

  const rows: Row[] = scored.map((s, i) => {
    const f = s.factors;
    const cat = calib.categories.find((c) => c.category === (s.p.category ?? 'Other'));
    const used = cat !== undefined && cat.n >= MERGE.calib_min_n ? cat : null;
    const p25 = used !== null ? used.p25 : calib.global.p25;
    const p75 = used !== null ? used.p75 : calib.global.p75;
    const med = used !== null ? used.median : calib.global.median;
    const band = bandMap.get(bandOf(s.p.tvl_usd))!;
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category ?? 'Other',
      chains: s.p.chains ?? [],
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      age_days: s.age,
      implied_value_usd: s.implied,
      value_if_issued_usd: sigRound(s.raw / f.odds, MERGE.sig_digits),
      low_usd: sigRound(s.implied * (p25 / med), MERGE.sig_digits),
      high_usd: sigRound(s.implied * (p75 / med), MERGE.sig_digits),
      odds: band.odds,
      odds_band: band.label,
      watch: watch.has(s.p.slug),
      flags: s.flags,
      factors: f,
      farm_steps: farmPlan(s.p, s.age),
    };
  });

  const total = rows.reduce((a, r) => a + r.implied_value_usd, 0);
  const top10 = rows.slice(0, 10).reduce((a, r) => a + r.implied_value_usd, 0);
  const sorted = rows.map((r) => r.implied_value_usd).sort((a, b) => a - b);
  const stats: Stats = {
    top10_share: total > 0 ? top10 / total : 0,
    ghost_rows: rows.filter((r) => r.flags.ghost).length,
    watch_ghosts: rows.filter((r) => r.flags.ghost && r.watch).length,
    fork_rows: rows.filter((r) => r.flags.fork_of_slug !== null).length,
    mirror_rows: rows.filter((r) => r.flags.mirror).length,
    cex_rows: rows.filter((r) => r.flags.cex).length,
    wrap_rows: rows.filter((r) => r.flags.wrap).length,
    above_floor_pre: pre.filter((p) => p.tvl_usd >= snapshot.floor_usd).length,
    watchlist_size: snapshot.watchlist.length,
    median_implied: quantile(sorted, 0.5),
    p90_implied: quantile(sorted, 0.9),
    total_implied: total,
  };

  const model: ModelInfo = {
    version: MODEL_VERSION,
    formula: 'implied = TVL x multiple x growth x maturity x chains x quality x mirror x odds x scope, each factor bracketed and merged by multiplication, then rounded to 3 significant digits.',
    coefficients: { ...MERGE },
    coefficient_rows: COEFFICIENTS.map((c) => ({
      ...c,
      value: MERGE[c.id],
      neutral: NEUTRAL[c.id],
      ablation_shift: ablation.get(c.id)!.shift,
      ablation_moved: ablation.get(c.id)!.moved,
      ablation_top20: ablation.get(c.id)!.top20,
    })),
    calibration: calib,
    calibration_used: calib.categories.filter((c) => c.n >= MERGE.calib_min_n).length,
    odds_bands: bands,
    odds_median: quantile(rows.map((r) => r.odds).sort((a, b) => a - b), 0.5),
  };

  const liveRows: LiveRow[] = live
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category ?? 'Other',
      chains: p.chains ?? [],
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
    }))
    .sort((a, b) => (b.mcap_usd ?? -1) - (a.mcap_usd ?? -1) || (a.slug < b.slug ? -1 : 1));

  const radar: Radar = {
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model,
    board_size: rows.length,
    watchlist_size: snapshot.watchlist.length,
    early_size: rows.length - watch.size,
    live_size: liveRows.length,
    below_floor_size: pre.filter((p) => p.tvl_usd < snapshot.floor_usd).length,
    above_floor_size: pre.filter((p) => p.tvl_usd >= snapshot.floor_usd).length,
    rows,
    live: liveRows,
    stats,
  };
  return { board: rows, radar };
}

// ---------------------------------------------------------------- the gate's shape

/** The gate's checks on a board, as one message, or null when the board passes them. */
export function boardIssue(board: Row[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `${board.length} rows: the gate holds 100 to 4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const names = new Set<string>();
  for (const row of board) {
    if (!slugs.has(row.slug)) return `${row.slug} is not a protocol of the snapshot`;
    if (names.has(row.slug)) return `${row.slug} appears twice`;
    names.add(row.slug);
    if (!row.name || row.name.trim() === '') return `${row.slug} has no name`;
    if (!Number.isInteger(row.rank) || row.rank < 1) return `${row.slug} has rank ${row.rank}`;
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd < 1 || row.implied_value_usd > 1e14) return `${row.slug} has implied value ${row.implied_value_usd}`;
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug} has ${row.farm_steps?.length} farm steps`;
    for (const step of row.farm_steps) {
      const n = typeof step === 'string' ? step.trim().length : 0;
      if (n < 20 || n > 600) return `${row.slug} has a farm step of ${n} characters`;
    }
  }
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `ranks are not exactly 1 to ${board.length}`;
  for (const slug of snapshot.watchlist) if (!names.has(slug)) return `the watchlist's ${slug} is not on the board`;
  const byRank = [...board].sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i]!.implied_value_usd > byRank[i - 1]!.implied_value_usd) return `implied value rises at rank ${byRank[i]!.rank}`;
  }
  if (board.length >= 2 && new Set(board.map((r) => r.implied_value_usd)).size === 1) return 'every row has the same implied value';
  return null;
}

/** data.js: the page's data, one assignment. */
export function dataScript(radar: Radar): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}

/** Parse and validate a snapshot file. */
export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Partial<Snapshot>;
  if (typeof raw.as_of !== 'string' || typeof raw.floor_usd !== 'number' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot: expected as_of, floor_usd, protocols and watchlist');
  }
  return raw as Snapshot;
}
