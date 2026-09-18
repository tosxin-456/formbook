# Formbook

A real prediction engine for the Premier League — not a mockup. Scoreline
predictions, FPL points projections, and an auto-picked Team of the Week,
all computed from live data.

## What it does

- **Player search** — find any Premier League player, see their next
  fixture's predicted scoreline and their projected FPL points, broken down
  by appearance, goals, assists, clean sheet, saves, defensive contribution
  and bonus.
- **Fixture predictions** — every upcoming match gets a full scoreline
  probability grid, win/draw/loss odds, BTTS, over/under 2.5, and
  head-to-head history between the two sides.
- **Team of the Week** — the highest predicted-points XI for the next
  gameweek, picked automatically across every valid FPL formation, with a
  captain and vice-captain chosen by the same numbers.
- **Blog** — a written explanation of the model, under `/blog`.

## How predictions are built

1. **Team strength** comes from a Dixon-Coles adjusted Poisson model, fitted
   from ten seasons of Premier League results (`src/data/history.json`,
   sourced from football-data.co.uk) plus this season's already-played
   fixtures pulled live from the official FPL API. Recency is handled with
   an exponential decay (~2.5 year half-life), so recent form dominates
   without discarding the long-run picture entirely.
2. **Head-to-head history** between the two specific teams in a fixture
   nudges the prediction when there's enough of a sample (3+ meetings).
3. **Player points** scale a player's own expected-goals/assists-per-90
   (straight from the FPL API) by how the Dixon-Coles model rates their
   team's attack in that specific fixture, then applies the current FPL
   scoring rules for their position — including clean sheets, saves,
   defensive contribution, and bonus.

Full writeup: [`/blog/methodology`](src/app/blog/methodology/page.tsx).

## Running it

```bash
npm install
npm run dev
```

The historical dataset is already committed at `src/data/history.json`. To
regenerate it from football-data.co.uk (e.g. to add a newer season):

```bash
npm run build:data
```

Everything else — players, fixtures, current-season results — is fetched
live from the official Fantasy Premier League API at request time.
