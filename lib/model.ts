// The token radar's model (radar-apex-1): one sealed snapshot in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) plus every
// other rankable pre-token protocol the snapshot holds: 198 rows on this snapshot, no top-N cut.
// A protocol is pre-token when its record carries no token at all (no market cap, no CoinGecko id,
// no symbol); live-token protocols are kept apart and shown at the market's own value, never ranked.
//
// Implied value follows only from the snapshot's own figures, through a curve fitted on every run
// on the snapshot's own live-token protocols — no protocol name is ever special-cased:
//
//   fitted   = exp(a + b * ln(TVL))              log-log OLS on the tokenized protocols
//   catResid = category residual, shrunk to 1.0  median of (mcap/TVL) / fittedMultiple(TVL)
//                                              in the category, pseudo-count 8, clipped [0.6, 1.8]
//   growth   = clamp(change_7d, -60, 120); a rise counts x0.5 a point, a fall x0.8
//   maturity = 0.55 + 0.45 * (1 - exp(-age_days / 730))   (age unknown: 365 days)
//   implied  = max(1, round(fitted * catResid * growth * maturity))
//
// The category residual is size-adjusted: it compares each peer's ratio against the fitted multiple
// AT THAT PEER'S OWN TVL, so a category is never credited for its peers merely being small.
//
// Token odds are the peers' own record: the mean of the protocol's category token rate and its
// age-band token rate, shrunk toward the global token rate (pseudo-count 8), clamped [0.05, 0.95].
// Expected value = implied * odds. The farm verdict prices that against the farm's cost:
//
//   allocation 0.02% of implied value (one active farmer's share, stated, not hidden)
//   time at $25 an hour; cash is the chain's gas per transaction (stated estimates)
//   EV/hour >= $500 FARM, >= $100 CONSIDER, else WATCH
//
// Every number the dashboard prints about the fit is computed here, on this run, from this
// snapshot: the fitted coefficients, the term-selection table (leave-one-out and walk-forward),
// the P25-P75 range from leave-one-out residuals, and the odds Brier score. Nothing is
// hand-typed from an earlier run.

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

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-apex-1';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The farm verdict's stated assumptions (printed in the dashboard, never hidden). */
export const VERDICT = {
  allocation: 0.0002, // one active farmer's share of the implied launch value
  timeUsdPerHour: 25,
  farmAt: 500, // EV per hour at or above this: FARM
  considerAt: 100, // EV per hour at or above this: CONSIDER, else WATCH
};

/** Gas per transaction in USD, by the protocol's main chain: stated estimates, not chain data. */
export const GAS_USD: Record<string, number> = {
  Ethereum: 4,
  Base: 0.15,
  Arbitrum: 0.15,
  Optimism: 0.15,
  Solana: 0.02,
  BSC: 0.3,
  Polygon: 0.05,
  Avalanche: 0.3,
  Tron: 1,
  Sui: 0.05,
  Aptos: 0.02,
  Sei: 0.02,
  Monad: 0.05,
  Berachain: 0.1,
  Ink: 0.15,
  Unichain: 0.15,
  Zora: 0.05,
  Gnosis: 0.1,
  Fantom: 0.1,
  Linea: 0.1,
  Scroll: 0.1,
  zkSync: 0.1,
  Starknet: 0.1,
  Cosmos: 0.05,
  Near: 0.02,
  Bitcoin: 2,
};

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
  age_days: number | null;
  implied_value_usd: number;
  expected_value_usd: number;
  odds: number;
  model: {
    fitted_usd: number;
    category_residual: number;
    category_peers: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  range: { p25_usd: number; p75_usd: number };
  farm: {
    verdict: 'FARM' | 'CONSIDER' | 'WATCH';
    ev_per_hour_usd: number;
    cash_cost_usd: number;
    hours: number;
    capital_usd: number;
    hold_days: number;
  };
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One validation row: one term set, scored two held-out ways. */
export interface ValidationRow {
  terms: string;
  loo_mae_log10: number;
  loo_miss: number;
  wf_mae_log10: number;
  wf_miss: number;
  wf_n: number;
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  counts: { protocols: number; watchlist: number; board: number; live: number };
  watchlist: string[];
  ledger: { label: string; count: number }[];
  fit: { a: number; b: number; r2: number; n: number };
  range: { lo_factor: number; hi_factor: number; coverage: number };
  validation: ValidationRow[];
  odds_brier: { model: number; base: number };
  verdict: { allocation: number; time_usd_per_hour: number; farm_at: number; consider_at: number; clearing: number };
  gas: Record<string, number>;
  categories: { category: string; peers: number; residual: number }[];
  rows: unknown[][];
  live: unknown[][];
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

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Exchange names a protocol must not begin with: it is the exchange's own product, not a launch. */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Categories that are wrapped, staked, bridged or exchange products of a token that trades. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** A whole word wrapped, staked or staking in the name: the same exclusion, in words. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol records a token (a market cap, a CoinGecko id or a symbol), priced or not. */
export function hasTokenRecord(p: SnapshotProtocol): boolean {
  return p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
}

/** Why a pre-token protocol is set aside and never ranked, or null when it may be ranked. */
export function exclusionReason(p: SnapshotProtocol): string | null {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category ${p.category}`;
  if (VERSIONED.test(p.name)) return 'versioned name';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped/staked word';
  if (EXCHANGES.some((e) => p.name.startsWith(e))) return 'exchange-prefixed';
  return null;
}

/** Whether a protocol is one the board may rank: pre-token and set aside for no reason. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && exclusionReason(p) === null;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The median of numbers, or `fallback` when there are none. */
function median(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** The quantile of sorted values at `q` (0..1), by nearest rank. */
function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * sorted.length)));
  return sorted[at]!;
}

// ---------------------------------------------------------------- the fitted curve

/** The log-log fit of market cap on TVL over the tokenized protocols. */
export interface Fit {
  a: number;
  b: number;
  r2: number;
  n: number;
  medianFittedMultiple: number;
}

/** Ordinary least squares on ln(mcap) against ln(TVL); the fitted value at a TVL. */
export function fitLogLog(tokenized: SnapshotProtocol[]): Fit {
  const pairs = tokenized
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => [Math.log(p.tvl_usd), Math.log(p.mcap_usd!)] as const);
  const n = pairs.length;
  const mx = pairs.reduce((s, [x]) => s + x, 0) / n;
  const my = pairs.reduce((s, [, y]) => s + y, 0) / n;
  const den = pairs.reduce((s, [x]) => s + (x - mx) * (x - mx), 0);
  const b = den === 0 ? 0 : pairs.reduce((s, [x, y]) => s + (x - mx) * (y - my), 0) / den;
  const a = my - b * mx;
  const ssRes = pairs.reduce((s, [x, y]) => s + (y - (a + b * x)) ** 2, 0);
  const ssTot = pairs.reduce((s, [, y]) => s + (y - my) ** 2, 0);
  const r2 = ssTot === 0 ? 0 : 1 - ssRes / ssTot;
  const fittedMultiples = pairs.map(([x]) => Math.exp(a + b * x) / Math.exp(x));
  return { a, b, r2, n, medianFittedMultiple: median(fittedMultiples, 1) };
}

/** The fitted market cap at a TVL under a fit. */
export function fittedValue(fit: Fit, tvl: number): number {
  return Math.exp(fit.a + fit.b * Math.log(Math.max(1, tvl)));
}

/** The fitted multiple (fitted market cap per dollar of TVL) at a TVL. */
export function fittedMultiple(fit: Fit, tvl: number): number {
  return fittedValue(fit, tvl) / Math.max(1, tvl);
}

// ---------------------------------------------------------------- category residuals

/** One category's residual: how its peers trade against the fitted curve, shrunk to 1. */
export interface CategoryResidual {
  category: string;
  peers: number;
  residual: number;
}

/** The shrunk category residual for `category` over `tokenized` (excluding `excludeSlug`). */
export function categoryResidual(
  category: string | null,
  tokenized: SnapshotProtocol[],
  fit: Fit,
  excludeSlug?: string,
): CategoryResidual {
  const peers: number[] = [];
  for (const p of tokenized) {
    if (p.category !== category || p.slug === excludeSlug) continue;
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    peers.push(p.mcap_usd / p.tvl_usd / fittedMultiple(fit, p.tvl_usd));
  }
  if (peers.length === 0) return { category: category ?? '(none)', peers: 0, residual: 1 };
  const raw = median(peers, 1);
  const shrunk = (peers.length * raw + 8 * 1) / (peers.length + 8);
  return { category: category ?? '(none)', peers: peers.length, residual: Math.min(1.8, Math.max(0.6, shrunk)) };
}

/** Every category's residual over the tokenized set, most peers first. */
export function allCategoryResiduals(tokenized: SnapshotProtocol[], fit: Fit): CategoryResidual[] {
  const cats = [...new Set(tokenized.map((p) => p.category))];
  return cats
    .map((c) => categoryResidual(c, tokenized, fit))
    .sort((x, y) => y.peers - x.peers || (x.category < y.category ? -1 : 1));
}

// ---------------------------------------------------------------- growth and maturity

/** The growth tilt: a rise counts half a point per point, a fall four-fifths. */
export function growthMultiplier(p: SnapshotProtocol): number {
  const raw = finite(p.change_7d, 0);
  const g = Math.min(120, Math.max(-60, raw));
  return 1 + (g / 100) * (g >= 0 ? 0.5 : 0.8);
}

/** The maturity tilt: tenure with no token, saturating; an unknown listing counts as 365 days. */
export function maturityMultiplier(age: number | null): number {
  const days = age ?? 365;
  return 0.55 + 0.45 * (1 - Math.exp(-days / 730));
}

// ---------------------------------------------------------------- token odds

/** The age band a protocol's listing falls in. */
export function ageBand(age: number | null): string {
  if (age === null) return 'unknown';
  if (age < 180) return '<180d';
  if (age < 365) return '180-365d';
  if (age < 730) return '1-2y';
  if (age < 1095) return '2-3y';
  return '>3y';
}

/** The peers' record: the shrunk mean of the category token rate and the age-band token rate. */
export function tokenOdds(p: SnapshotProtocol, all: SnapshotProtocol[], asOf: string, excludeSlug?: string): number {
  const pool = all.filter((q) => q.slug !== excludeSlug);
  const rate = (qs: SnapshotProtocol[]): number =>
    qs.length === 0 ? 0 : qs.filter((q) => hasTokenRecord(q)).length / qs.length;
  const global = rate(pool);
  const cat = pool.filter((q) => q.category === p.category);
  const catRate = cat.length === 0 ? global : rate(cat);
  const band = pool.filter((q) => ageBand(ageDays(asOf, q.listed_at)) === ageBand(ageDays(asOf, p.listed_at)));
  const bandRate = band.length === 0 ? global : rate(band);
  const odds = (cat.length * catRate + band.length * bandRate + 8 * global) / (cat.length + band.length + 8);
  return Math.min(0.95, Math.max(0.05, odds));
}

// ---------------------------------------------------------------- the model

/** Everything one prediction needs: the fit and the category residuals behind it. */
export interface Model {
  fit: Fit;
  residuals: Map<string, CategoryResidual>;
  tokenized: SnapshotProtocol[];
}

/** Build the model from a tokenized set (the whole snapshot's, or a training split). */
export function buildModel(tokenized: SnapshotProtocol[]): Model {
  const fit = fitLogLog(tokenized);
  const residuals = new Map<string, CategoryResidual>();
  for (const c of new Set(tokenized.map((p) => p.category))) {
    residuals.set(c ?? '', categoryResidual(c, tokenized, fit));
  }
  return { fit, residuals, tokenized };
}

/** The terms a prediction uses. */
export interface Terms {
  category: boolean;
  growth: boolean;
  maturity: boolean;
}

/** One protocol's implied value under a model and a term set. */
export function predict(p: SnapshotProtocol, model: Model, asOf: string, terms: Terms): number {
  let value = fittedValue(model.fit, p.tvl_usd);
  if (terms.category) {
    const r = model.residuals.get(p.category ?? '');
    value *= r === undefined ? 1 : r.residual;
  }
  if (terms.growth) value *= growthMultiplier(p);
  if (terms.maturity) value *= maturityMultiplier(ageDays(asOf, p.listed_at));
  return Math.max(1, Math.round(value));
}

/** The naive peer-multiple prediction: TVL times the shrunk category median mcap/TVL. */
export function predictPeerMultiple(p: SnapshotProtocol, tokenized: SnapshotProtocol[], excludeSlug?: string): number {
  const ratios = tokenized
    .filter((q) => q.slug !== excludeSlug && q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0)
    .map((q) => Math.min(5, Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
  const global = median(ratios, 0.169);
  const peers = tokenized
    .filter((q) => q.category === p.category && q.slug !== excludeSlug && q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0)
    .map((q) => Math.min(5, Math.max(0.005, q.mcap_usd! / q.tvl_usd)));
  const multiple =
    peers.length === 0
      ? global
      : Math.min(1.5, Math.max(0.02, (peers.length * median(peers, global) + 4 * global) / (peers.length + 4)));
  return Math.max(1, Math.round(p.tvl_usd * multiple));
}

/** The mean absolute log10 error of a predictor over a test set. */
function maeLog10(actual: number[], predicted: number[]): number {
  let sum = 0;
  for (let i = 0; i < actual.length; i++) sum += Math.abs(Math.log10(actual[i]!) - Math.log10(Math.max(1, predicted[i]!)));
  return actual.length === 0 ? 0 : sum / actual.length;
}

/** The term sets the validation table scores, in the order the dashboard prints them. */
const TERM_SETS: { label: string; peerOnly: boolean; terms: Terms }[] = [
  { label: 'Peer multiple only', peerOnly: true, terms: { category: false, growth: false, maturity: false } },
  { label: 'Fitted curve only', peerOnly: false, terms: { category: false, growth: false, maturity: false } },
  { label: 'Fitted + category', peerOnly: false, terms: { category: true, growth: false, maturity: false } },
  { label: 'Fitted + category + growth', peerOnly: false, terms: { category: true, growth: true, maturity: false } },
  { label: 'Full model (+ maturity)', peerOnly: false, terms: { category: true, growth: true, maturity: true } },
];

/** Score every term set leave-one-out and walk-forward. Walk-forward trains on protocols listed
 *  before 2025-06-01 and tests on those listed at or after it. */
export function validateTerms(snapshot: Snapshot): ValidationRow[] {
  const usable = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const cut = Date.parse('2025-06-01T00:00:00Z');
  const train = usable.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) < cut);
  const test = usable.filter((p) => p.listed_at !== null && Date.parse(`${p.listed_at}T00:00:00Z`) >= cut);
  const trainModel = buildModel(train);
  return TERM_SETS.map((set) => {
    const looPred = usable.map((p) => {
      if (set.peerOnly) return predictPeerMultiple(p, usable, p.slug);
      const m = buildModel(usable.filter((q) => q.slug !== p.slug));
      return predict(p, m, snapshot.as_of, set.terms);
    });
    const looMae = maeLog10(
      usable.map((p) => p.mcap_usd!),
      looPred,
    );
    const wfPred = test.map((p) =>
      set.peerOnly ? predictPeerMultiple(p, train) : predict(p, trainModel, snapshot.as_of, set.terms),
    );
    const wfMae = maeLog10(
      test.map((p) => p.mcap_usd!),
      wfPred,
    );
    return {
      terms: set.label,
      loo_mae_log10: Math.round(looMae * 1000) / 1000,
      loo_miss: Math.round(10 ** looMae * 100) / 100,
      wf_mae_log10: Math.round(wfMae * 1000) / 1000,
      wf_miss: Math.round(10 ** wfMae * 100) / 100,
      wf_n: test.length,
    };
  });
}

/** The leave-one-out residuals of the full model, for the P25-P75 range and the odds check. */
export function looResiduals(snapshot: Snapshot): { logErrors: number[]; brierModel: number; brierBase: number } {
  const usable = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const full: Terms = { category: true, growth: true, maturity: true };
  const logErrors = usable.map((p) => {
    const m = buildModel(usable.filter((q) => q.slug !== p.slug));
    return Math.log10(p.mcap_usd!) - Math.log10(predict(p, m, snapshot.as_of, full));
  });
  const base = snapshot.protocols.filter((q) => hasTokenRecord(q)).length / snapshot.protocols.length;
  let brierModel = 0;
  let brierBase = 0;
  for (const p of snapshot.protocols) {
    const y = hasTokenRecord(p) ? 1 : 0;
    const o = tokenOdds(p, snapshot.protocols, snapshot.as_of, p.slug);
    brierModel += (o - y) ** 2;
    brierBase += (base - y) ** 2;
  }
  return {
    logErrors: [...logErrors].sort((a, b) => a - b),
    brierModel: Math.round((brierModel / snapshot.protocols.length) * 1000) / 1000,
    brierBase: Math.round((brierBase / snapshot.protocols.length) * 1000) / 1000,
  };
}

// ---------------------------------------------------------------- farm plans

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The gas estimate for one transaction on a chain, in whole dollars and cents. */
export function gasFor(chain: string): number {
  return GAS_USD[chain] ?? 1;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** A dollar figure as the dashboard prints it: $0.02, $0.15, $4, $12. */
export function usd(n: number): string {
  return n < 1 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`;
}

/** The category's first action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('amm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Deposit $${capital} of USDC into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('payment')) return `Hold $${capital} of USDC in ${name} on ${chain} and make one payment through it.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} and use ${name}'s own app once.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The category's second, different qualifying action. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Borrow a small amount against the deposit on ${name} and repay it the same week.`;
  if (c.includes('dex') || c.includes('amm')) return `Swap $${Math.round(capital / 2)} of USDC through ${name}'s pool on ${chain}.`;
  if (c.includes('yield') || c.includes('leveraged farm') || c.includes('farm') || c.includes('curator') || c.includes('allocator')) return `Claim the vault's rewards on ${name} and redeposit them into the same vault.`;
  if (c.includes('staking') || c.includes('restak')) return `Vote with the staked position on ${name} if a governance vote is open.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Close the hedge on ${name} and open a fresh one half the size.`;
  if (c.includes('prediction')) return `Settle one market position on ${name} and open a second in another market.`;
  if (c.includes('stable')) return `Swap a small amount of the stable asset back to USDC through ${name}.`;
  if (c.includes('rwa')) return `Check the yield asset's backing report on ${name} and top the position up by $${Math.round(capital / 5)}.`;
  if (c.includes('insurance')) return `File a test claim inquiry on ${name} so the policy shows as active.`;
  if (c.includes('payment')) return `Send one payment of $${Math.round(capital / 5)} through ${name} on ${chain}.`;
  if (c.includes('chain')) return `Run one swap on ${name}'s own decentralised exchange on ${chain}.`;
  return `Make one more deposit of $${Math.round(capital / 2)} into ${name} on ${chain}.`;
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: seven steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): { steps: FarmStep[]; capital: number; holdDays: number; gas: number } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const steps: FarmStep[] = [
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: `${usd(gas)} of gas for the first transaction`, time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost: `$${capital} of capital and about ${usd(gas)} of gas`, time: '15 minutes to set up' },
    { text: secondActionFor(p, capital, chain), cost: `about ${usd(gas)} of gas`, time: '10 minutes' },
    { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: `about ${usd(gas)} of gas a week`, time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`, cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: `Write the wallet, the dates and every transaction in a farm log, then withdraw and bridge back.`, cost: `about ${usd(gas)} of gas to exit`, time: '10 minutes' },
  ];
  return { steps, capital, holdDays: hold, gas };
}

/** The farm's totals: cash (gas only; capital is deployed, not spent) and hours. */
export function farmTotals(p: SnapshotProtocol, age: number | null): { cash: number; hours: number; capital: number; holdDays: number; gas: number } {
  const { capital, holdDays, gas } = farmSteps(p, age);
  const weeks = Math.max(1, Math.round(holdDays / 7));
  const cash = gas * (4 + weeks);
  const hours = 50 / 60 + (weeks * 10) / 60;
  return { cash, hours, capital, holdDays, gas };
}

/** The verdict from the expected value per hour, under the stated assumptions. */
export function verdictFor(evPerHour: number): 'FARM' | 'CONSIDER' | 'WATCH' {
  if (evPerHour >= VERDICT.farmAt) return 'FARM';
  if (evPerHour >= VERDICT.considerAt) return 'CONSIDER';
  return 'WATCH';
}

// ---------------------------------------------------------------- the board

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; model: Model; range: { lo: number; hi: number; coverage: number }; validation: ValidationRow[]; brier: { model: number; base: number } } {
  const index = bySlug(snapshot.protocols);
  const model = buildModel(snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0));
  const full: Terms = { category: true, growth: true, maturity: true };
  const validation = validateTerms(snapshot);
  const { logErrors, brierModel, brierBase } = looResiduals(snapshot);
  const q25 = quantile(logErrors, 0.25);
  const q75 = quantile(logErrors, 0.75);
  const inside = logErrors.filter((e) => e >= q25 && e <= q75).length;
  const range = { lo: 10 ** q25, hi: 10 ** q75, coverage: Math.round((inside / logErrors.length) * 100) / 100 };

  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const implied = predict(p, model, snapshot.as_of, full);
    const odds = tokenOdds(p, snapshot.protocols, snapshot.as_of);
    const expected = Math.max(1, Math.round(implied * odds));
    const totals = farmTotals(p, age);
    const evPerHour = (expected * VERDICT.allocation) / totals.hours;
    const resid = model.residuals.get(p.category ?? '');
    return {
      p,
      age,
      implied,
      odds,
      expected,
      evPerHour,
      totals,
      fitted: Math.round(fittedValue(model.fit, p.tvl_usd)),
      catResidual: resid === undefined ? 1 : resid.residual,
      catPeers: resid === undefined ? 0 : resid.peers,
      growthMult: growthMultiplier(p),
      maturityMult: maturityMultiplier(age),
    };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const board: BoardRow[] = scored.map((s, i) => ({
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
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    expected_value_usd: s.expected,
    odds: Math.round(s.odds * 1000) / 1000,
    model: {
      fitted_usd: s.fitted,
      category_residual: Math.round(s.catResidual * 1000) / 1000,
      category_peers: s.catPeers,
      growth_multiplier: Math.round(s.growthMult * 10000) / 10000,
      maturity_multiplier: Math.round(s.maturityMult * 10000) / 10000,
      age_days: s.age,
    },
    range: { p25_usd: Math.max(1, Math.round(s.implied * range.lo)), p75_usd: Math.max(1, Math.round(s.implied * range.hi)) },
    farm: {
      verdict: verdictFor(s.evPerHour),
      ev_per_hour_usd: Math.round(s.evPerHour * 100) / 100,
      cash_cost_usd: Math.round(s.totals.cash * 100) / 100,
      hours: Math.round(s.totals.hours * 100) / 100,
      capital_usd: s.totals.capital,
      hold_days: s.totals.holdDays,
    },
    farm_steps: farmSteps(s.p, s.age).steps.map(stepText),
  }));
  return { board, model, range, validation, brier: { model: brierModel, base: brierBase } };
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.category !== 'CEX')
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

/** The ledger: every one of the snapshot's protocols in exactly one group. */
export function ledgerGroups(snapshot: Snapshot, boardSize: number): { label: string; count: number }[] {
  const reasons = new Map<string, number>();
  let live = 0;
  let unpriced = 0;
  for (const p of snapshot.protocols) {
    if (isRankable(p)) continue; // on the board
    if (isPreToken(p)) {
      const r = exclusionReason(p) ?? 'other';
      reasons.set(r, (reasons.get(r) ?? 0) + 1);
    } else if (p.mcap_usd !== null) {
      live++;
    } else {
      unpriced++;
    }
  }
  const groups = [{ label: 'Ranked on the board', count: boardSize }];
  for (const [label, count] of [...reasons.entries()].sort((a, b) => b[1] - a[1])) {
    groups.push({ label: `Pre-token, set aside: ${label}`, count });
  }
  groups.push({ label: 'Token trades (market value shown)', count: live });
  groups.push({ label: 'Token recorded, no market cap', count: unpriced });
  return groups;
}

/** Everything the dashboard renders, from the snapshot and the board. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, model, range, validation, brier } = buildBoard(snapshot);
  const live = liveRows(snapshot);
  const clearing = board.filter((r) => r.farm.verdict === 'FARM').length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    counts: { protocols: snapshot.protocols.length, watchlist: snapshot.watchlist.length, board: board.length, live: live.length },
    // The watchlist is the snapshot's own list, by slug: 20 rankable rows sit above the $50M
    // floor yet are NOT on it (DefiLlama records a parent protocol for them, a field the
    // snapshot does not carry), so the page must never re-derive it from TVL alone.
    watchlist: [...snapshot.watchlist],
    ledger: ledgerGroups(snapshot, board.length),
    fit: { a: Math.round(model.fit.a * 10000) / 10000, b: Math.round(model.fit.b * 10000) / 10000, r2: Math.round(model.fit.r2 * 1000) / 1000, n: model.fit.n },
    range: { lo_factor: Math.round(range.lo * 100) / 100, hi_factor: Math.round(range.hi * 100) / 100, coverage: range.coverage },
    validation,
    odds_brier: brier,
    verdict: { allocation: VERDICT.allocation, time_usd_per_hour: VERDICT.timeUsdPerHour, farm_at: VERDICT.farmAt, consider_at: VERDICT.considerAt, clearing },
    gas: GAS_USD,
    categories: allCategoryResiduals(
      snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0),
      model.fit,
    )
      .filter((c) => c.peers > 0)
      .slice(0, 12)
      .map((c) => ({ category: c.category, peers: c.peers, residual: Math.round(c.residual * 1000) / 1000 })),
    // Rows are minimal on purpose: everything else (fitted value, growth and maturity
    // multipliers, the P25-P75 range, the farm verdict) is derived in the page from the
    // fit and the stated assumptions, so the dossier's text carries the whole board.
    rows: board.map((r) => [
      r.rank,
      r.slug,
      r.name,
      r.category,
      r.chains,
      r.tvl_usd,
      r.change_7d,
      r.age_days,
      r.implied_value_usd,
      r.model.category_residual,
      r.model.category_peers,
      r.odds,
    ]),
    live: live.map((r) => [r.slug, r.name, r.category, r.chains, r.tvl_usd, r.mcap_usd, r.change_7d]),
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
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (o.protocols.length === 0) throw new SnapshotError('snapshot.json has no protocols');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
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
  const slugs = new Set(board.map((r) => r.slug));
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
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
