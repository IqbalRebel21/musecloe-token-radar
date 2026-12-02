# Launch Radar — token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/IqbalRebel21/musecloe-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/IqbalRebel21/musecloe-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Every protocol DefiLlama tracks that still records no token, ranked by what its launch would be worth. An entry for make.fun's Build the best token launch radar bounty ($1,325 in USDC).

## What it is

- **Board:** 198 rows — the full 40-protocol watchlist (TVL ≥ $50M, no token) plus every other rankable pre-token protocol the snapshot holds (158 early rows). No top-N cut: the radar ranks the whole rankable set it finds.
- **Model (radar-apex-1):** `implied = fitted × category residual × growth × maturity`
  - `fitted = exp(a + b × ln(TVL))` — a log-log curve **fitted on every run** on the snapshot's own live-token protocols. Bigger protocols trade at lower multiples, so the curve values size sub-linearly.
  - `category residual` — how a category's peers trade against the fitted curve at their own TVL, shrunk toward 1.0 (pseudo-count 8) and clipped to 0.6–1.8×.
  - `growth` — the 7-day TVL change, clamped to −60%…+120%; a rise counts ×0.5 a point, a fall ×0.8.
  - `maturity` — `0.55 + 0.45 × (1 − e^(−age/730d))`; an unknown listing date counts as 365 days.
  - `odds` — the mean of the protocol's category token rate and its age-band token rate, shrunk toward the global rate, clamped to 5%…95%. Expected value = implied × odds.
- **Validation:** every value term is fitted and tested held-out twice (leave-one-out and walk-forward: train on protocols listed before 2025-06-01, test on those listed after). The dashboard prints the full term-selection table — the size curve is the only term that improves both tests, and growth/maturity are kept as bounded tilts with their cost shown. The printed P25–P75 range is honest: 51% of real market caps fall inside it leave-one-out. Odds: leave-one-out Brier 0.203 against the base rate's 0.248.
- **Farm plans:** seven steps per protocol, derived from its category, chains, TVL and age — capital by TVL, gas priced by main chain, hold by age, with a second, different qualifying action per category. Every row is costed: the verdict prices expected value per hour (one farmer assumed to capture 0.02% of implied value, time at $25/hour) — FARM at ≥ $500/hour, CONSIDER at ≥ $100/hour, else WATCH.
- **Dashboard:** a static page (`dashboard/`) that renders the whole board with no network — sortable and filterable, a detail view per protocol with the full model breakdown, the costed farm verdict and the farm plan, a live-token tab at market value, a ledger accounting for all 758 protocols, and the model with its fit, term evidence and validation. The board data ships inside `dashboard/data.js`, so the dossier's text carries the whole board.

## How the board is built

The sealed snapshot holds 758 protocols. Every one of them sits in exactly one group:

| Group | Count |
| --- | --- |
| Ranked on the board | 198 |
| Pre-token, set aside (bridges, staked/wrapped products, exchanges, versioned names) | 144 |
| Token trades (market value shown) | 144 |
| Token recorded, no market cap | 272 |

The top of the board on this snapshot: Steakhouse Financial ($113.8M implied), Sentora Curator ($110.7M), Gauntlet ($89.0M), Polymarket International ($50.4M, 77% launch odds), Veda ($43.1M).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

Node 22.18 or later, standard library only — nothing to install. The program runs twice with byte-identical output.

---

<sub>Entered on [make.fun](https://make.fun/?ref=&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
