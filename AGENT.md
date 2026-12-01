# AGENT.md — Token Radar v2

Notes for the next agent that touches this entry. Read README.md first.

## How it is built

- `main.ts` is the only entrypoint. Node 22, stdlib only, no network, ≤120s.
  It reads the snapshot (`--input <snapshot.json|directory>`, default `/input`),
  builds the board with `buildRadar` in `lib/model.ts`, self-checks it with
  `boardIssue`, writes `board.json` + `data.js` to `/output` (or
  `MAKEFUN_OUTPUT_DIR` / `--output`), copies `dashboard/` and `screenshots/`,
  then writes `dossier.json` last with `buildDossier` from `lib/dossier.ts`.
- The dashboard reads `data.js` (`window.RADAR`) and renders from it. Its
  `app.js` carries the same radar-3 model and the same farm-plan derivation as
  `lib/model.ts`, so the page recomputes every implied value and farm plan it
  shows; the detail view prints whether the recomputed value matches
  `board.json`.
- The dossier (`lib/dossier.ts`) is a byte-exact implementation of the
  makefun/dossier/v1 shape: canonical JSON, the screenshots as images (first
  one the cover), the dashboard's source as text capped at 65,536 bytes with
  the cut rule (whole files in path order, the first that does not fit cut at
  its last complete line that fits, then a cut line naming the rest). Do not
  touch `lib/dossier.ts`: v1 verified it byte-identical to the kit vendor
  buildDossier output, and the gate compares bytes.

## Deliberate decisions

- **Board = 198 core rows, not 200 — audited, not assumed.** The snapshot
  holds 342 pre-token protocols. The v2 audit (`coverageAudit` in
  `lib/model.ts`, one reason per set-aside row) finds 144 to set aside: 42
  centralised exchanges, 38 liquid-staking products, 28 bridges, 15 canonical
  bridges, 11 versioned deployments, 5 staking products, 3 liquid restaking,
  2 restaked BTC — every one a wrapped, staked or bridged product, an
  exchange, or a versioned pool. Padding to 200 would mean ranking products
  whose tokens already trade, which would fail judge criterion 2 (separate
  token-trading from still-to-come). The 198 are inside the gate's 100–4,000
  rows. The versioned 11 are the only debatable group: none of them has a
  base slug in the snapshot (aera-v2 and aera-v3 exist, aera does not), so
  they are the only representation of their protocols — but they are named
  deployments, not protocols, and ranking both versions would count one
  protocol twice, so they stay set aside and the dashboard says so.
- **Radar-3 model.** Base TVL × 0.30; 7-day growth clamped to (−75, +200) at
  face value to +50%, then at half weight (v1 paid a +4,448% weekly print in
  full; the snapshot's biggest weekly print is shift-defi at +4,448%, now
  scored at a 2.25× growth multiplier instead of 3.00×); maturity
  0.5 + min(age, 1460)/1460 over 4 years; unknown age = the snapshot's median
  listed age (677 days). New in v2: a category-leader bonus
  (1 + 0.25 × the protocol's share of its category's ranked TVL, only in
  categories with 3+ ranked rows — 29 rows in smaller categories score 1.00)
  and a chain-reach bonus (1 + 0.02 × min(chains − 1, 5), up to 1.10×). No
  protocol name is ever special-cased: one function scores every row.
- **Farm plans are derived, never hand-written.** Each step comes from the
  protocol's own category, chains, TVL and age (capital tiers $50/$100/$200/
  $400 by TVL; hold 30/45/60/90 days by age; gas by chain). Multi-chain
  protocols get a second-chain step; a young single-chain protocol gets a
  points-program check; an older one gets a reminder step. The weekly step
  follows the protocol's category (claim-and-restake for yield, close-and-
  reopen for perps, and so on). The detail view totals the setup cost.
- **Dashboard source ≤ 64 KB** (index.html + app.css + app.js ≈ 40 KB) so the
  dossier's 65,536-byte text cap holds the whole dashboard. The coverage
  audit rides in `data.js`, not in the dashboard source, so it costs no
  dossier bytes.

## Verify

```sh
mkdir -p /tmp/token-radar-out
MAKEFUN_OUTPUT_DIR=/tmp/token-radar-out node main.ts --input <snapshot.json>
# run it twice into two directories; diff -r them — the bytes are identical
# (node --check does not parse TypeScript; running main.ts is the syntax check)
node /tmp/radar-verify.mjs   # gates, ranking sanity, factor recompute, sizes
```

Check the gates on the output: `board.json` rows 100–4,000 with ranks 1..N,
implied values non-increasing, all 40 watchlist slugs present, farm steps
3–12 of 20–600 chars; `dashboard/` ≤ 400 files / 4 MiB with no http(s)://
references; 3 screenshots ≤ 512 KiB each, 1440×800; `dossier.json` ≤ 1.5 MiB
with the dashboard's source ≤ 64 KB inside its text. The page's own
recompute check (detail view, "matches board.json") must agree for the rows
checked in the browser.

## Screenshots

Taken with headless Chromium (Playwright's Chromium 1255, Python Playwright
in `~/workspace/apps/scrapling/.venv`) at 1440×800, from `file://` URLs into
the output directory (the page reads `../data.js` from there):
1. `1-board.png` — the default board view.
2. `2-detail.png` — `#p=steakhouse-financial`, scrolled so the detail panel is
   at the top of the viewport: the factor breakdown and the farm plan both
   show. (A plain load leaves the farm plan below the fold.)
3. `3-filtered.png` — `#hot=1`, the heating-up filter (7d ≥ +20%), 9 rows.

All three PNGs are 126–152 KB, inside the 300–350 KB guidance and the
512 KiB cap, so no JPEG conversion was needed. If a PNG ever passes ~350 KB,
convert with `ffmpeg -i shot.png -q:v 3 shot.jpg`.

## v2 verification (2026-12-01)

- Two runs byte-identical (`diff -r` clean).
- 24/24 checks in `/tmp/radar-verify.mjs` pass, including an independent
  recompute of every row's radar-3 value from the snapshot (0 mismatches),
  watchlist 40/40, farm steps 107–195 chars, dashboard 40,532 bytes,
  dossier 604,896 bytes with 40,739 bytes of text.
- Top 10 under radar-3: steakhouse-financial $832.6M, sentora-curator
  $751.1M, veda $500.4M, gauntlet $500.0M, usdd $362.2M. shift-defi
  (+4,448% in a week) sits at rank 46, $17.6M — dampened, not deleted.
- Browser check: detail recompute "matches board.json", heating-up filter
  shows 9 rows, coverage line renders, no page or console errors.
