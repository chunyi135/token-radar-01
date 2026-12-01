# AGENT.md — Token Radar v1

Notes for the next agent that touches this entry. Read README.md first.

## How it is built

- `main.ts` is the only entrypoint. Node 22, stdlib only, no network, ≤120s.
  It reads the snapshot (`--input <snapshot.json|directory>`, default `/input`),
  builds the board with `buildRadar` in `lib/model.ts`, self-checks it with
  `boardIssue`, writes `board.json` + `data.js` to `/output` (or
  `MAKEFUN_OUTPUT_DIR` / `--output`), copies `dashboard/` and `screenshots/`,
  then writes `dossier.json` last with `buildDossier` from `lib/dossier.ts`.
- The dashboard reads `data.js` (`window.RADAR`) and renders from it. Its
  `app.js` carries the same radar-2 model and the same farm-plan derivation as
  `lib/model.ts`, so the page recomputes every implied value and farm plan it
  shows; the detail view prints whether the recomputed value matches
  `board.json`.
- The dossier (`lib/dossier.ts`) is a byte-exact implementation of the
  makefun/dossier/v1 shape: canonical JSON, the screenshots as images (first
  one the cover), the dashboard's source as text capped at 65,536 bytes with
  the cut rule (whole files in path order, the first that does not fit cut at
  its last complete line that fits, then a cut line naming the rest).

## Deliberate decisions

- **Board = 198 core rows, not 200.** The snapshot holds 342 pre-token
  protocols. After removing CEXs, versioned pools, and the wrapped / staked /
  bridged products (plus Bridge, Canonical Bridge, Liquid Staking, Liquid
  Restaking, Restaked BTC categories and exchange-prefixed names), 198 remain.
  Padding to 200 would mean ranking products whose tokens already trade, which
  would fail judge criterion 2 (separate token-trading from still-to-come).
  The 198 are inside the gate's 100–4,000 rows; the 2-row shortfall against
  the 200–400 guidance is a conscious trade, not an accident.
- **Radar-2 model.** Base TVL × 0.30; 7-day growth clamped to (−75, +200) at
  full weight (the starter used × 0.5 and a (−60, +120) clamp); maturity
  0.5 + min(age, 1460)/1460 × 1.0 over 4 years (the starter used 0.6 + 0.4 over
  3 years); unknown age = the snapshot's median listed age (677 days, vs the
  starter's 365). Under radar-2 the top rows are still dominated by extended
  rows (binance-staked-eth $2,655.6M, wbtc $2,045.9M) — that is exactly why
  the board is core-only.
- **Farm plans are derived, never hand-written.** Each step comes from the
  protocol's own category, chains, TVL and age (capital tiers $50/$100/$200/
  $400 by TVL; hold 30/45/60/90 days by age; gas by chain). Multi-chain
  protocols get a second-chain step; single-chain protocols get a reminder
  step instead.
- **Dashboard source ≤ 64 KB** (index.html + app.css + app.js ≈ 33 KB) so the
  dossier's 65,536-byte text cap holds the whole dashboard.

## Verify

```sh
mkdir -p /tmp/token-radar-out
MAKEFUN_OUTPUT_DIR=/tmp/token-radar-out node main.ts --input <snapshot.json>
# run it twice; diff -r the two output directories — the bytes are identical
node --check main.ts && node --check lib/model.ts && node --check lib/dossier.ts
```

Check the gates on the output: `board.json` rows 100–4,000 with ranks 1..N,
implied values non-increasing, all 40 watchlist slugs present, farm steps
3–12 of 20–600 chars; `dashboard/` ≤ 400 files / 4 MiB with no http(s)://
references; 3 screenshots ≤ 512 KiB each, 1440×800; `dossier.json` ≤ 1.5 MiB
with the dashboard's source ≤ 64 KB inside its text.

## Screenshots

Taken with headless Chromium (Playwright's Chromium 1255) at 1440×800,
`--virtual-time-budget=5000`, from `file://` URLs into `/output`:
1. `1-board.jpg` — the default board view.
2. `2-detail.jpg` — `#p=steakhouse-financial`, the rank-1 core protocol.
3. `3-filtered.jpg` — `#category=<the largest category>`, a filtered board.

PNG → JPEG with `ffmpeg -i shot.png -q:v 3 shot.jpg` when a PNG is over ~350 KB.
