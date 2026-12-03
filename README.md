[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/kikaymalla93-bot/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/kikaymalla93-bot/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# Token Radar — pre-token protocols ranked by implied value

A static dashboard for the make.fun bounty **"Build the best token launch
radar"** (`token-radar-01`). It reads a sealed DefiLlama snapshot of 758
protocols, finds the ones that record no token, and ranks them by what a
token launch would be worth if the protocol's record stayed as it is — with
a concrete farm plan for every row.

## The model (radar-2)

Implied value is computed from the snapshot's own figures only — no protocol
name is ever special-cased:

```
implied = round( tvl_usd x fitted_multiple
                 x (1 + clamp(change_7d, -50, 150) / 100 x 0.6)
                 x (0.7 + min(age_days, 1460) / 1460 x 0.3)
                 x (1 + 0.04 x min(chains - 1, 5)) )
```

- **fitted_multiple** is not a guess: it is the median market-cap / TVL ratio
  of the snapshot's own live-token protocols (128 of them, median 0.2138 on
  the sealed snapshot), recomputed from the input on every run. A protocol's
  TVL is priced the way the market already prices live tokens.
- **growth** is the protocol's 7-day TVL change, clamped so one wild week
  cannot dominate the board.
- **maturity** is how long the protocol has run with no token on record
  (days since first listed; 365 days when unlisted).
- **breadth** rewards protocols live on more than one chain, capped at 5
  extra chains.

The board covers all 40 watchlist protocols plus the 260 largest pre-token
protocols below the $50M floor — 300 rows. Protocols whose token already
trades are kept apart in a Live view with their market caps, never mixed
into the ranking.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../kit/input/snapshot.json
```

`main.ts` (Node 22, standard library only) writes `board.json`, `data.js`,
copies `dashboard/` and `screenshots/`, and writes `dossier.json` with the
vendored `vendor/makefun-board.ts`. Serve `out/` with any static server;
the page makes no network request — every byte it shows is local.

## Files

- `main.ts` — entrypoint: snapshot in, board + dashboard + dossier out.
- `lib/model.ts` — the fitted value model, the farm plans, the board builder.
- `vendor/makefun-board.ts` — make.fun's dossier library, verbatim from the kit.
- `dashboard/` — the static page: `index.html`, `radar.css`, `radar.js`.
- `screenshots/` — the board, a detail view, and a filtered view.
