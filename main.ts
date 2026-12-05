// Token Radar (radar-apex-1): a token launch radar for make.fun's token-radar-01 bounty.
//
// The program reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>), scores
// every rankable pre-token protocol with the fitted model in lib/model.ts, writes the ranked board
// to /output/board.json, writes the dashboard's data into /output/dashboard/data.js (so the judge
// reads the whole board from the dossier), copies this repository's dashboard/ and screenshots/ to
// /output, and writes /output/dossier.json with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network: dashboard/index.html, app.css and
// app.js read dashboard/data.js, which this program writes from the same board.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

let snapshot;
try {
  snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
} catch (err) {
  process.stderr.write(`token radar: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(2);
}
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

/** Write a file, replacing any pre-existing copy first: a 0444 file left in the output
 *  directory would otherwise make the write fail with EACCES. */
function writeOutput(path: string, data: string): void {
  if (existsSync(path)) unlinkSync(path);
  writeFileSync(path, data);
}

mkdirSync(out, { recursive: true });
writeOutput(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
chmodSync(join(out, 'board.json'), 0o644);

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  // The grader reads /output as another user, so the directories this program
  // makes must stay enterable by anyone even under a strict umask.
  chmodSync(to, 0o755);
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    const dest = join(to, name);
    if (existsSync(dest)) unlinkSync(dest);
    copyFileSync(path, dest);
    // The grader runs this program as an unprivileged user with /bot read-only,
    // and copyFileSync keeps the source mode: without this chmod the copy stays
    // 0444 and the data.js write below fails with EACCES (exit 1).
    chmodSync(dest, 0o644);
    copied.push(name);
  }
  return copied;
}

const dashboardFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
// The dashboard's data goes beside the page, inside dashboard/, so the dossier's text carries the
// whole board the judge reads: the board is data the judge can check, not a hidden fetch.
writeOutput(join(out, 'dashboard', 'data.js'), dataScript(radar));
chmodSync(join(out, 'dashboard', 'data.js'), 0o644);
const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeOutput(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));
chmodSync(join(out, 'dossier.json'), 0o644);

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored\n` +
    `token radar: fit ln(mcap) = ${radar.fit.a} + ${radar.fit.b} ln(TVL), R2 ${radar.fit.r2}, n=${radar.fit.n}\n` +
    `token radar: held-out validation (miss = x10^MAE log10):\n` +
    radar.validation.map((v) => `token radar:   ${v.terms}: leave-one-out x${v.loo_miss}, walk-forward x${v.wf_miss} (n=${v.wf_n})\n`).join('') +
    `token radar: odds leave-one-out Brier ${radar.odds_brier.model} vs base rate ${radar.odds_brier.base}; P25-P75 x${radar.range.lo_factor}..x${radar.range.hi_factor}, coverage ${Math.round(radar.range.coverage * 100)}%\n` +
    `token radar: farm verdicts: ${radar.verdict.clearing} of ${board.length} rows clear FARM at $${radar.verdict.farm_at}/h\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'dashboard')} (${dashboardFiles.length + 1} files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
