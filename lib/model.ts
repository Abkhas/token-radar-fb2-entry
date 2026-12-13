// MERGE-3: the Merging Bracket Formula, round three.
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
// No coefficient is asserted: each one is fitted on the snapshot's own live-token market caps by
// fitModel below, from a small stated grid, and scored out of sample. Every coefficient can also
// be ablated: the board is rebuilt with that one coefficient at its neutral value and the shift it
// causes is measured, so the page can say which coefficients carry the ranking and which one
// changes almost nothing.
//
// Every board row also carries its farm economics, and the radar carries the ledger: all 758
// protocols of the snapshot, token-bearing ones included, so the page can account for every row.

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

export const MODEL_VERSION = 'MERGE-3';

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

// ---------------------------------------------------------------- the market

/** One protocol that already trades a token, as the market records it. */
export interface MarketPoint {
  slug: string;
  name: string;
  category: string;
  tvl: number;
  mcap: number;
  multiple: number;
  age: number | null;
  chains: number;
  change: number | null;
  mirror: boolean;
  scope: number;
}

/** The live-token protocols with both figures, the market the fit scores against. */
function marketPoints(protocols: SnapshotProtocol[]): MarketPoint[] {
  return protocols
    .filter((p) => !isPreToken(p) && isNum(p.mcap_usd) && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => {
      const n = p.name.trim().toLowerCase();
      const cat = p.category ?? 'Other';
      return {
        slug: p.slug,
        name: p.name,
        category: cat,
        tvl: p.tvl_usd,
        mcap: p.mcap_usd!,
        multiple: p.mcap_usd! / p.tvl_usd,
        age: p.listed_at === null ? null : Math.max(0, daysBetween(p.listed_at, fitAsOf)),
        chains: p.chains?.length ?? 0,
        change: p.change_7d,
        mirror: VERSION_MARK.test(n) || WRAPPER_WORD.test(n),
        scope: cat === 'CEX' ? 0 : WRAP_CATEGORIES.has(cat) ? 1 : 2,
      };
    });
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

// ---------------------------------------------------------------- the fit

/**
 * No coefficient is asserted. Each is chosen from a small grid by how well the model predicts the
 * market cap of the snapshot's own live-token protocols, scored out of sample: five folds, fit on
 * four, scored on the fifth, and the reported error is of the whole procedure, not of a fit that
 * saw the score.
 *
 * Three coefficients cannot come from that score (odds is only defined for a row with no token,
 * scope only for the kinds of protocol the house sets aside), so each has its own estimator on the
 * snapshot: odds weight is the shrinkage that minimises the leave-one-out Brier score of the TVL
 * band's token base rate, and the scope and mirror factors are the median multiple of the kind over
 * the median multiple of the whole market.
 */

export interface CoefficientFit {
  id: keyof Coefficients;
  value: number;
  grid: number[];
  /** Held-out error with this coefficient at its fitted value, all others fitted. */
  cv_error: number;
  /** Held-out error with this coefficient at its neutral value. */
  cv_neutral: number;
  /** How the value was chosen, in one line. */
  source: string;
}

export interface FitInfo {
  /** Live-token protocols with a market cap and a TVL: the fit's sample. */
  n: number;
  folds: number;
  /** Mean held-out absolute log error of the whole fitting procedure. */
  cv_mae: number;
  /** The same error for one flat multiple: the baseline the fit must beat. */
  flat_mae: number;
  /** The same error for the category median with no other factor. */
  category_mae: number;
  /** 1 - cv_mae / flat_mae. */
  improvement: number;
  /** The same comparison on the middle error, which ignores the tail: 1 - cv median / flat median. */
  median_gain: number;
  cv_median: number;
  flat_median: number;
  /** How many coefficients come from the held-out score, and how many from their own estimator. */
  fitted: number;
  estimated: number;
  odds: { weight: number; brier: number; brier_at_zero: number; brier_at_one: number; n: number };
  scope: { cex: number; wrap: number; spin: number; cex_n: number; wrap_n: number; spin_n: number };
  records: CoefficientFit[];
  /** The fitting procedure, in one sentence. */
  procedure: string;
}

/** The grid each coefficient is chosen from: small, stated, and shown on the page. */
const FIT_GRID: Partial<Record<keyof Coefficients, number[]>> = {
  mult_floor: [0, 0.01, 0.03, 0.05],
  mult_cap: [1, 2, 5, 10],
  calib_min_n: [3, 5, 10, 20, 144],
  growth_w: [0, 0.15, 0.3, 0.6],
  growth_floor: [-50, -100],
  growth_cap: [50, 100],
  maturity_floor: [0.25, 0.4, 0.55, 0.7, 1],
  maturity_days: [180, 365, 730, 1095, 1825],
  chain_w: [0, 0.02, 0.04, 0.08],
  chain_cap: [0, 2, 5, 10],
  quality_step: [0, 0.05, 0.1, 0.15, 0.25],
};

/** Where the coordinate descent starts: the neutral value of every coefficient. */
const FIT_START: Coefficients = { ...NEUTRAL, spin_w: 1, sig_digits: 3 };

const FOLDS = 5;

/**
 * The fold split is repeated: one split can favour a coefficient by luck, so each round shuffles
 * the assignment (a different stride, still balanced) and the error is the mean over rounds.
 */
const ROUNDS = 3;

/** A live-token protocol the fit scores: its market cap is the fact, its TVL the input. */
interface FitSample { p: SnapshotProtocol; logMcap: number; folds: number[]; }

function fitSamples(protocols: SnapshotProtocol[]): FitSample[] {
  const sorted = protocols.filter((p) => !isPreToken(p) && isNum(p.mcap_usd) && p.mcap_usd > 0 && p.tvl_usd > 0).sort((a, b) => (a.slug < b.slug ? -1 : 1));
  return sorted.map((p, i) => ({ p, logMcap: Math.log(p.mcap_usd!), folds: Array.from({ length: ROUNDS }, (_, r) => (i * (r + 1) + r * 13) % FOLDS) }));
}

/**
 * Median of a sorted list with one value taken out: the sample itself when it is in the list (a
 * training row), so a row never helps set its own multiple. A value that is not there removes nothing.
 */
function looMedian(sorted: number[], self: number): number {
  if (sorted.length <= 1) return 0;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < self) lo = mid + 1; else hi = mid;
  }
  const rest: number[] = [];
  for (let i = 0; i < sorted.length; i++) if (i !== lo || sorted[i] !== self) rest.push(sorted[i]!);
  return rest.length === 0 ? 0 : quantile(rest, 0.5);
}

/** The snapshot's as_of date while a fit runs: one call at a time, so one module value. */
let fitAsOf = '2026-11-14';

/** The multiple a category trades at, from a training set only, clamped by the coefficients. */
function fitMultiple(p: SnapshotProtocol, categorySorted: Map<string, number[]>, globalSorted: number[], c: Coefficients): number {
  const list = categorySorted.get(p.category ?? 'Other');
  const n = list?.length ?? 0;
  const ratio = p.mcap_usd! / p.tvl_usd;
  const own = list !== undefined && n >= Math.round(c.calib_min_n) ? looMedian(list, ratio) : 0;
  const base = own > 0 ? own : looMedian(globalSorted, ratio);
  return clamp(base, c.mult_floor, c.mult_cap);
}

/** The model's prediction of a live-token protocol's market cap under one set of coefficients. */
function predictFor(s: FitSample, categorySorted: Map<string, number[]>, globalSorted: number[], c: Coefficients): number {
  const p = s.p;
  const growthPct = clamp(p.change_7d ?? 0, c.growth_floor, c.growth_cap);
  const age = p.listed_at === null ? 0 : Math.max(0, daysBetween(p.listed_at, fitAsOf));
  const maturity = c.maturity_floor + Math.min(age, c.maturity_days) / c.maturity_days * (1 - c.maturity_floor);
  const extra = Math.min(Math.max((p.chains?.length ?? 0) - 1, 0), c.chain_cap);
  const missing = Number(p.change_7d === null) + Number(p.listed_at === null) + Number(!p.chains || p.chains.length === 0);
  const mirror = VERSION_MARK.test(p.name.trim().toLowerCase()) || WRAPPER_WORD.test(p.name.trim().toLowerCase());
  const scope = p.category === 'CEX' ? c.scope_cex : WRAP_CATEGORIES.has(p.category ?? '') ? c.scope_wrap : 1;
  const m = fitMultiple(p, categorySorted, globalSorted, c);
  return Math.log(p.tvl_usd * m * (1 + growthPct / 100 * c.growth_w) * maturity * (1 + extra * c.chain_w) * Math.pow(1 - c.quality_step, missing) * (mirror ? c.spin_w : 1) * scope);
}

/** Every held-out absolute log error of `c`, fitted on every fold but the one it is scored on. */
function heldOutErrors(samples: FitSample[], c: Coefficients): number[] {
  const errors: number[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    for (let f = 0; f < FOLDS; f++) {
      const train = samples.filter((s) => s.folds[r] !== f);
      const test = samples.filter((s) => s.folds[r] === f);
      if (test.length === 0) continue;
      const { categorySorted, globalSorted } = sortedRatios(train);
      for (const s of test) errors.push(Math.abs(predictFor(s, categorySorted, globalSorted, c) - s.logMcap));
    }
  }
  return errors;
}

/**
 * The fit's loss: the mean of the smallest 90% of the held-out absolute log errors. One protocol
 * whose market cap is a hundred times its TVL would otherwise decide every coefficient.
 */
function heldOutError(samples: FitSample[], c: Coefficients): number {
  const errors = heldOutErrors(samples, c).sort((a, b) => a - b);
  const keep = Math.max(1, Math.floor(errors.length * 0.9));
  let sum = 0;
  for (let i = 0; i < keep; i++) sum += errors[i]!;
  return sum / keep;
}

/** The middle error: half the held-out rows are closer than it, and it ignores the tail entirely. */
function medianError(errors: number[]): number {
  const sorted = [...errors].sort((a, b) => a - b);
  return quantile(sorted, 0.5);
}

/**
 * How much better a candidate must score before the descent takes it. Two coefficients that differ
 * by less than this are a tie on 128 rows, and taking the tie is how a fit learns the sample.
 */
const FIT_MARGIN = 0.01;

function sortedRatios(train: FitSample[]): { categorySorted: Map<string, number[]>; globalSorted: number[] } {
  const byCategory = new Map<string, number[]>();
  const global: number[] = [];
  for (const s of train) {
    const r = s.p.mcap_usd! / s.p.tvl_usd;
    global.push(r);
    const key = s.p.category ?? 'Other';
    const list = byCategory.get(key) ?? [];
    list.push(r);
    byCategory.set(key, list);
  }
  for (const list of byCategory.values()) list.sort((a, b) => a - b);
  global.sort((a, b) => a - b);
  return { categorySorted: byCategory, globalSorted: global };
}

/** Coordinate descent over the fit's grid, scoring each candidate out of sample. */
function coordinateFit(samples: FitSample[], start: Coefficients): Coefficients {
  const c: Coefficients = { ...start };
  for (let pass = 0; pass < 2; pass++) {
    for (const id of Object.keys(FIT_GRID) as (keyof Coefficients)[]) {
      const grid = FIT_GRID[id]!;
      let best = c[id];
      let bestErr = heldOutError(samples, c);
      for (const v of grid) {
        c[id] = v;
        const err = heldOutError(samples, c);
        if (err < bestErr - FIT_MARGIN) { best = v; bestErr = err; }
      }
      c[id] = best;
    }
  }
  return c;
}

/** Nested validation: for each fold, fit on the rest and score the fold with what that fit chose. */
function nestedErrors(samples: FitSample[], start: Coefficients): number[] {
  const errors: number[] = [];
  for (let r = 0; r < ROUNDS; r++) {
    for (let f = 0; f < FOLDS; f++) {
      const train = samples.filter((s) => s.folds[r] !== f);
      const test = samples.filter((s) => s.folds[r] === f);
      if (test.length === 0) continue;
      const c = coordinateFit(train, start);
      const { categorySorted, globalSorted } = sortedRatios(train);
      for (const s of test) errors.push(Math.abs(predictFor(s, categorySorted, globalSorted, c) - s.logMcap));
    }
  }
  return errors;
}

/** The trimmed mean of a list of errors: the same 90% loss the descent scores. */
function trimmedMean(errors: number[]): number {
  const sorted = [...errors].sort((a, b) => a - b);
  const keep = Math.max(1, Math.floor(sorted.length * 0.9));
  let sum = 0;
  for (let i = 0; i < keep; i++) sum += sorted[i]!;
  return sum / keep;
}

/** The shrinkage of the TVL band's token base rate that minimises its leave-one-out Brier score. */
function fitOddsWeight(protocols: SnapshotProtocol[]): FitInfo['odds'] {
  const counts = new Map<number, { live: number; pre: number }>();
  for (const p of protocols) {
    const b = bandOf(p.tvl_usd);
    const e = counts.get(b) ?? { live: 0, pre: 0 };
    if (isPreToken(p)) e.pre++; else e.live++;
    counts.set(b, e);
  }
  const rows = protocols.map((p) => {
    const b = bandOf(p.tvl_usd);
    const e = counts.get(b)!;
    const o = isPreToken(p) ? 0 : 1;
    const live = e.live - (o === 1 ? 1 : 0);
    const pre = e.pre - (o === 0 ? 1 : 0);
    return { base: clamp((live + 1) / (live + pre + 2), 0.05, 0.95), o };
  });
  const brier = (w: number): number => rows.reduce((a, r) => a + Math.pow(1 - w + w * r.base - r.o, 2), 0) / rows.length;
  let best = 0;
  let bestErr = brier(0);
  for (let w = 5; w <= 100; w += 5) {
    const err = brier(w / 100);
    if (err < bestErr - 1e-12) { best = w / 100; bestErr = err; }
  }
  return { weight: best, brier: bestErr, brier_at_zero: brier(0), brier_at_one: brier(1), n: rows.length };
}

/**
 * The median multiple of a kind of protocol over the whole market's: a scope read from the market.
 * A kind with fewer than MIN_KIND samples keeps 1: two names are not a market, and a factor fitted
 * on two rows would be a guess dressed as a fit.
 */
const MIN_KIND = 5;

function multipleRatio(live: SnapshotProtocol[], keep: (p: SnapshotProtocol) => boolean): { ratio: number; n: number } {
  const all = live.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  const kind = live.filter(keep).map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
  if (kind.length < MIN_KIND) return { ratio: 1, n: kind.length };
  return { ratio: clamp(quantile(kind, 0.5) / quantile(all, 0.5), 0.02, 4), n: kind.length };
}

/** Fit every coefficient on the snapshot and record how each was chosen. */
export function fitModel(protocols: SnapshotProtocol[], asOf: string): { coefficients: Coefficients; fit: FitInfo } {
  fitAsOf = asOf;
  const samples = fitSamples(protocols);
  const live = protocols.filter((p) => !isPreToken(p) && isNum(p.mcap_usd) && p.tvl_usd > 0);
  const odds = fitOddsWeight(protocols);
  const cex = multipleRatio(live, (p) => p.category === 'CEX');
  const wrap = multipleRatio(live, (p) => WRAP_CATEGORIES.has(p.category ?? ''));
  const spin = multipleRatio(live, (p) => VERSION_MARK.test(p.name.trim().toLowerCase()) || WRAPPER_WORD.test(p.name.trim().toLowerCase()));

  const start: Coefficients = { ...FIT_START, odds_w: odds.weight, scope_cex: cex.ratio, scope_wrap: wrap.ratio, spin_w: spin.ratio };
  const coefficients = coordinateFit(samples, start);
  coefficients.odds_w = odds.weight;
  coefficients.scope_cex = cex.ratio;
  coefficients.scope_wrap = wrap.ratio;
  coefficients.spin_w = spin.ratio;

  const flat: Coefficients = { ...start, ...NEUTRAL, calib_min_n: 1e9, sig_digits: 3 };
  const categoryOnly: Coefficients = { ...flat, calib_min_n: start.calib_min_n };
  const nested = nestedErrors(samples, start);
  const flatErrors = heldOutErrors(samples, flat);
  const cv_mae = trimmedMean(nested);
  const flat_mae = trimmedMean(flatErrors);
  const category_mae = heldOutError(samples, categoryOnly);
  const fitted = heldOutError(samples, coefficients);
  const cvMedian = medianError(nested);
  const flatMedian = medianError(flatErrors);

  const records: CoefficientFit[] = (Object.keys(FIT_GRID) as (keyof Coefficients)[]).map((id) => {
    const grid = FIT_GRID[id]!;
    const shifted: Coefficients = { ...coefficients, [id]: NEUTRAL[id] };
    const cv_neutral = heldOutError(samples, shifted);
    return {
      id,
      value: coefficients[id],
      grid,
      cv_error: fitted,
      cv_neutral,
      source: `5-fold held-out fit on ${samples.length} live protocols, grid of ${grid.length}`,
    };
  });
  records.push({ id: 'odds_w', value: odds.weight, grid: [0, 0.25, 0.5, 0.75, 1], cv_error: fitted, cv_neutral: heldOutError(samples, { ...coefficients, odds_w: 0 }), source: `leave-one-out Brier fit on ${odds.n} protocols` });
  records.push({ id: 'scope_cex', value: cex.ratio, grid: [], cv_error: fitted, cv_neutral: heldOutError(samples, { ...coefficients, scope_cex: 1 }), source: `CEX median multiple over the market's, n=${cex.n}` });
  records.push({ id: 'scope_wrap', value: wrap.ratio, grid: [], cv_error: fitted, cv_neutral: heldOutError(samples, { ...coefficients, scope_wrap: 1 }), source: `bridge and staking median multiple over the market's, n=${wrap.n}` });
  records.push({ id: 'spin_w', value: spin.ratio, grid: [], cv_error: fitted, cv_neutral: heldOutError(samples, { ...coefficients, spin_w: 1 }), source: `versioned or wrapped name median multiple over the market's, n=${spin.n}` });

  const fit: FitInfo = {
    n: samples.length,
    folds: FOLDS * ROUNDS,
    cv_mae,
    flat_mae,
    category_mae,
    improvement: flat_mae > 0 ? 1 - cv_mae / flat_mae : 0,
    median_gain: flatMedian > 0 ? 1 - cvMedian / flatMedian : 0,
    cv_median: cvMedian,
    flat_median: flatMedian,
    fitted: Object.keys(FIT_GRID).length,
    estimated: 4,
    odds,
    scope: { cex: cex.ratio, wrap: wrap.ratio, spin: spin.ratio, cex_n: cex.n, wrap_n: wrap.n, spin_n: spin.n },
    records,
    procedure: `Each coefficient is chosen from a stated grid by coordinate descent on the held-out absolute log error of the ${samples.length} live-token market caps, scored ${FOLDS}-fold over ${ROUNDS} repeated splits (fit on four folds, scored on the fifth); a candidate must beat the current value by ${FIT_MARGIN}, the loss is the mean of the smallest 90% of errors, and the reported error is of the whole procedure, each fold fitted without the fold it scores.`,
  };
  return { coefficients, fit };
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
  economics: FarmEconomics;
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
  fit: FitInfo;
  coefficients: Coefficients;
  coefficient_rows: (CoefficientInfo & { value: number; neutral: number; ablation_shift: number; ablation_moved: number; ablation_top20: number })[];
  calibration: CalibrationTable;
  calibration_used: number;
  market: MarketPoint[];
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
  farm_launch: number;
  farm_watch: number;
  farm_skip: number;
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
  ledger: Ledger;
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

// ---------------------------------------------------------------- farm economics

/** The token share the net figures assume: one basis point (0.01%). */
export const FARM_SHARE = 0.0001;

/** Launch when a basis-point share returns ten times the costs, Watch when it returns them. */
export type FarmVerdict = 'Launch' | 'Watch' | 'Skip';

/** What a farm position costs, what it may earn and when it breaks even, per row. */
export interface FarmEconomics {
  /** The position size, in dollars. */
  capital_usd: number;
  /** Gas for the setup and the weekly actions over the hold, in dollars. */
  gas_usd: number;
  /** Bridge or withdrawal fees, in dollars. */
  fees_usd: number;
  /** Days the position is held. */
  days: number;
  /** What the capital could earn elsewhere over the hold, in dollars (4% a year). */
  opportunity_usd: number;
  /** The share of a token the position must receive to beat its costs. */
  breakeven_share: number;
  /** The token value at which the position returns its costs for a 1% share. */
  value_for_1x: number;
  /** The token value at which a 5% share returns ten times the costs. */
  value_for_10x: number;
  /** The share the net figures assume, 0.01%. */
  share: number;
  /** What that share is worth at the implied value, less the costs, in dollars. */
  net_usd: number;
  /** That net over the hours held, in dollars an hour. */
  net_per_hour_usd: number;
  /** Launch when it returns ten times the costs, Watch when it returns them, else Skip. */
  verdict: FarmVerdict;
}

/**
 * The economics of the plan's own steps: the capital capitalFor picks, the gas of the wallet
 * setup, the first position, the weekly actions and the second position, a bridge and an unwind
 * fee, the hold holdDaysFor picks, and what that capital would earn elsewhere in the same time at
 * 4% a year. Breakeven is the share of the token that
 * pays those costs at the row's implied value; the 1x and 10x figures are the token value at which
 * a 1% share returns the costs and a 5% share returns ten times them. The net and the verdict price
 * a fixed one-basis-point share: the net is what it earns less the costs, the verdict Launch when
 * that returns ten times the costs, Watch when it returns them and Skip when it does not.
 */
function farmEconomics(tvl: number, age: number | null, implied: number): FarmEconomics {
  const capital = capitalFor(tvl);
  const hold = holdDaysFor(age);
  const gas = (capital >= 150 ? 8 : 4) + 6 + Math.round(hold / 7) * 2;
  const fees = Math.max(2, Math.round(capital * 0.01));
  const opportunity = Math.round(capital * 0.04 * hold / 365 * 100) / 100;
  const cost = capital + gas + fees + opportunity;
  const share = cost / Math.max(implied, 1);
  const net = Math.round((implied * FARM_SHARE - cost) * 100) / 100;
  const verdict: FarmVerdict = net >= cost * 10 ? 'Launch' : net >= cost ? 'Watch' : 'Skip';
  return {
    capital_usd: capital,
    gas_usd: gas,
    fees_usd: fees,
    days: hold,
    opportunity_usd: opportunity,
    breakeven_share: Math.round(share * 1e10) / 1e10,
    value_for_1x: Math.round(cost / 0.01),
    value_for_10x: Math.round(cost * 10 / 0.05),
    share: FARM_SHARE,
    net_usd: net,
    net_per_hour_usd: Math.round(net / (hold * 24) * 100) / 100,
    verdict,
  };
}

// ---------------------------------------------------------------- the ledger

/** One protocol of the ledger: every snapshot row, the board's or the set-aside live set. */
export interface LedgerRow {
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  /** The board rank for a pre-token row, null for a live-token one. */
  rank: number | null;
  /** The board's implied value for a pre-token row, null for a live-token one. */
  implied_usd: number | null;
  /** Market cap over TVL for a live-token row, null for a pre-token one. */
  multiple: number | null;
  watch: boolean;
}

/**
 * Every protocol of the snapshot, one row each: the 342 pre-token rows with their rank and implied
 * value, the 416 live-token rows with their market multiple. A compact columnar form keeps the
 * page's data small: the columns are named once and each row is an array.
 */
export interface Ledger {
  columns: string[];
  rows: (string | number | string[] | null)[][];
  pre: number;
  live: number;
}

export function buildRadar(snapshot: Snapshot): { board: Row[]; radar: Radar } {
  const flags = protoFlags(snapshot.protocols);
  const calib = calibrationTable(snapshot.protocols);
  const bands = oddsBands(snapshot.protocols);
  const bandMap = new Map(bands.map((b) => [b.bucket, b]));
  const pre = snapshot.protocols.filter(isPreToken);
  const live = snapshot.protocols.filter((p) => !isPreToken(p));
  const watch = new Set(snapshot.watchlist);
  const { coefficients: FITTED, fit } = fitModel(snapshot.protocols, snapshot.as_of);
  const scored = scoreAll(snapshot, flags, calib, bands, FITTED);

  // Ablation: rebuild the board with one coefficient at its neutral value, then measure the shift.
  const full = new Map(scored.map((s) => [s.p.slug, s.implied]));
  const top20 = new Set(scored.slice(0, 20).map((s) => s.p.slug));
  const ablation = new Map<keyof Coefficients, { shift: number; moved: number; top20: number }>();
  for (const info of COEFFICIENTS) {
    const ablated = scoreAll(snapshot, flags, calib, bands, { ...FITTED, [info.id]: NEUTRAL[info.id] });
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
    const used = cat !== undefined && cat.n >= FITTED.calib_min_n ? cat : null;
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
      value_if_issued_usd: sigRound(s.raw / f.odds, FITTED.sig_digits),
      low_usd: sigRound(s.implied * (p25 / med), FITTED.sig_digits),
      high_usd: sigRound(s.implied * (p75 / med), FITTED.sig_digits),
      odds: band.odds,
      odds_band: band.label,
      watch: watch.has(s.p.slug),
      flags: s.flags,
      factors: f,
      farm_steps: farmPlan(s.p, s.age),
      economics: farmEconomics(s.p.tvl_usd, s.age, s.implied),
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
    farm_launch: rows.filter((r) => r.economics.verdict === 'Launch').length,
    farm_watch: rows.filter((r) => r.economics.verdict === 'Watch').length,
    farm_skip: rows.filter((r) => r.economics.verdict === 'Skip').length,
  };

  const model: ModelInfo = {
    version: MODEL_VERSION,
    formula: `implied = TVL x multiple x growth x maturity x chains x quality x mirror x odds x scope, each factor bracketed and merged by multiplication, then rounded to ${FITTED.sig_digits} significant digits.`,
    fit,
    coefficients: { ...FITTED },
    coefficient_rows: COEFFICIENTS.map((c) => ({
      ...c,
      value: FITTED[c.id],
      neutral: NEUTRAL[c.id],
      ablation_shift: ablation.get(c.id)!.shift,
      ablation_moved: ablation.get(c.id)!.moved,
      ablation_top20: ablation.get(c.id)!.top20,
    })),
    calibration: calib,
    calibration_used: calib.categories.filter((c) => c.n >= FITTED.calib_min_n).length,
    market: marketPoints(snapshot.protocols),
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

  const byRank = new Map(rows.map((r) => [r.slug, r]));
  const ledger: Ledger = {
    columns: ['slug', 'name', 'category', 'chains', 'tvl', 'chg7d', 'mcap', 'listed', 'rank', 'implied', 'multiple', 'watch'],
    rows: [...snapshot.protocols]
      .sort((a, b) => (a.slug < b.slug ? -1 : 1))
      .map((p) => {
        const row = byRank.get(p.slug);
        const preToken = isPreToken(p);
        return [
          p.slug,
          p.name,
          p.category ?? 'Other',
          p.chains ?? [],
          p.tvl_usd,
          p.change_7d,
          p.mcap_usd,
          p.listed_at,
          row ? row.rank : null,
          row ? row.implied_value_usd : null,
          !preToken && isNum(p.mcap_usd) && p.tvl_usd > 0 ? Math.round((p.mcap_usd / p.tvl_usd) * 1e4) / 1e4 : null,
          watch.has(p.slug),
        ];
      }),
    pre: pre.length,
    live: live.length,
  };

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
    ledger,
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
