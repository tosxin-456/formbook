# Formbook

Football match predictions across 38 leagues, with the reasons, the doubts and the track record shown. Search any two clubs for their full head to head, ratings and player match-ups, browse every past result by date, and see the best players in each position. Also Premier League fantasy points, a player comparison across leagues, and shot maps.

Predictions are estimates. The bookmakers' average is still more accurate than this model, and betting on the gaps between them lost money in testing. The Track record page has the figures.

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run data:setup    # first time only: imports results, trains the models, predicts
npm run dev
```

`data:setup` downloads about thirty years of results and takes several minutes. Without it the app still runs, using the original Premier League model.

| Command | What it does |
| --- | --- |
| `npm run data:refresh` | New results, fixtures, odds and injuries, then predicts again. Run it daily. |
| `npm run data:train` | Retrains and re-tests every model. Worth doing every few months. |
| `npm run data:predict` | Predicts again from stored data. |
| `node scripts/platform.ts sync statsbomb 1900` | Full player and shot import (about 540 MB of downloads). Safe to stop and resume. |
| `node scripts/platform.ts detail` | Counts passes, duels, pressures and the rest for StatsBomb matches already stored. New imports do this themselves. |
| `node scripts/platform.ts scores` | Matches players across sources, then saves position scores for the current weights and trains the season estimate. Run it after any player import. |
| `node scripts/platform.ts squads` | Whole-squad season totals from API-Football. Needs a key and has not been run against a real account. Stops before the day's allowance is spent; run it again to carry on. |
| `node scripts/platform.ts sync wikipedia` | Squads for every top flight. Slow on purpose, about two hours the first time. Safe to stop and resume; a club you open is fetched on the spot. |
| `node scripts/platform.ts rate` | Rates every club on one scale. `data:refresh` does this too. |
| `npm test` | Tests for imports, normalisation, leakage and the models. |

You can also start imports from the Data centre page.

## Pages

- **Matches**: every predicted fixture, and past results by date, team, league or season. **Scanner** finds the clear calls.
- **Match page**: result, scorelines, goals, halves, reasons, model disagreements, odds.
- **Team v team**: any two clubs. Every meeting, attack and defence ratings, an estimate if they played now, and each player against their opposite number, by position or shirt.
- **Top by position**: opens on the season's best in every position, taken from players in the Champions League. It uses an estimate from our own model, and says so. Other lists cover one league, all of Europe, or older fully counted competitions, and can be ordered by any recorded figure. Search any player to see his main rank.
- **Player rankings**: opens on every fully counted competition together. A score out of 100 for each position, with the parts, percentiles, trust and what's missing. Lists for young, improved, underrated, defending, creating, finishing and more. Each player has a report. Weights can be changed on **How scores are weighted**.
- **Player data coverage** (in the Data centre): what each source holds, leaves out and allows.
- **Compare players**: up to four, from any league or season in the data. Player cards, a shape chart, head-to-head bars and a map of every player.
- **Compare matches**: tick matches in any list.
- **Players** and **Team of the week**: Premier League fantasy points.
- **Shot maps**, **Track record**, **Data centre**, **How it works**.

## Keys

None are required. Copy `.env.example` to `.env.local` to add any. StatsBomb's open data, which every position score rests on, is free for research and **non-commercial use only**. The three keyed integrations are written to the providers' documentation but have not been run against real accounts.

## Hosting

`npm run deploy` packs the database (about 290 MB down to 41 MB) and publishes the app with it to Vercel. Most pages are made during that build and then cost the host nothing: upcoming matches and their head to heads, every "Top by position" list, the main rankings and the leading players' reports. Player and club searches run in the visitor's browser. Anything else, such as an old match or an unusual mix of filters, needs a server once and is then kept until the next deployment. `src/app/robots.ts` keeps crawlers off those pages, and links don't load in advance. The live site is a snapshot: run `npm run data:refresh`, then deploy again, to update it.

The data is never committed, because its providers' terms don't allow it to be passed on. That is also why pushing to GitHub doesn't deploy (`vercel.json` turns it off): a build from the repository alone would have no data. Imports and weight changes only work where the real database lives.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## License

The code is under the [MIT License](LICENSE). The licence does not cover match and player data, which stays under each provider's own terms (StatsBomb's open data is for non-commercial use only), or the flags and photos in `public/`.
