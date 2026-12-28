# Architecture

```
sources -> normalise -> SQLite -> features -> models -> predictions -> pages
```

Everything lives in `src/lib/platform`. It has no dependencies beyond Node: SQLite is `node:sqlite`, and the models are written in TypeScript. Relative imports keep their `.ts` ending so Node can run the same files from the command line.

| File | Job |
| --- | --- |
| `registry.ts` | The leagues, the sources, and which source wins a disagreement |
| `http.ts` | Requests with retries, spacing, caching and quota tracking |
| `sources/*.ts` | One adapter per provider (`keyed.ts` holds the three that need keys) |
| `normalise.ts` | Club names, positions, dates |
| `store.ts` | All writes, including matching, duplicates and conflicts |
| `migrations.ts` | Database schema. Add a migration; never edit an old one |
| `model/features.ts` | Replays matches in date order and records what was known beforehand |
| `model/train.ts` | Trains, tunes, blends and tests |
| `model/predict.ts` | Predicts upcoming matches |
| `model/clubRatings.ts` | Attack and defence for every club on one scale |
| `squadRoles.ts` | Reads positions and pairs opposite numbers |
| `queries.ts`, `players.ts`, `duel.ts`, `best.ts`, `teamSearch.ts` | All reads for pages |
| `jobs.ts` | Starts imports from the data centre |

## Rules the code keeps

- **No leakage.** A match's features are read before its result updates any rating. `tests/model.test.ts` checks this.
- **Predictions are append-only.** Database triggers reject edits and deletes. A new model adds rows next to the old ones. Live scoring uses the last prediction made before kickoff.
- **Provenance.** Each value keeps its source. When two sources disagree on a result, the higher-ranked one is kept and the other is logged as a conflict.
- **Expected goals stay with their provider.** Figures from different providers are never averaged or mixed.
- **Missing means null.** A blank is shown as "Not recorded", never as zero.

## Training

| Seasons | Use |
| --- | --- |
| 2011-07 to 2022-06 | Train |
| 2022-23 | Tune, and decide which feature groups stay |
| 2023-24 | Set each model's weight, and test the goal-level correction |
| 2024-07 onwards | Test only |

Base models: Dixon-Coles goals, Elo, logistic regression, random forest, gradient boosting. The combination is a weighted log pool. Scorelines come from the goals model, adjusted to agree with the combined result percentages. Odds are never an input.

## Player comparison

`players.ts` builds one list per period, never mixing providers within a league:

- This season: Fantasy Premier League for England, OpenLigaDB scorers for Germany, and API-Football or football-data.org for others if a key is set.
- 2015-16 and tournaments: StatsBomb event data, counted the same way for every league.

The screen is four files in `src/components/players`: `PlayerCompare` holds the picks and the address, `PlayerPicker` is the search window, `CompareCharts` draws the shape and the bars, and `PlayerMap` draws everyone at once. Player colours are fixed by slot and always shown with a number, because colour alone isn't enough for four people.

Percentiles compare players in the same position, period and provider with enough minutes. Rates are not adjusted for league strength, and the page says so.

## Club against club

- **Ratings** (`model/clubRatings.ts`) replay every league and European match in date order. European ties are what link the countries, so clubs from leagues that never meet get no forecast against each other. Settings were tuned on matches to 2018 and tested on later ones; `club_rating_report` keeps the test result the page quotes. They are separate from the match model.
- **European results** come from openfootball (2011 on) and engsoccerdata (1955 to 2010). Penalty shoot-outs count as draws, with the winner kept in `fixtures.ending`.
- **Renamed clubs** can be stored under two ids. `clubs.ts` maps old to current; anything that counts meetings must go through `clubIds`.
- **Squads** come from Wikipedia: shirt, position, caps and photos from the club and player pages, and this season's league games and goals from the club's season page, or from each player's career table when the club has no standard one. `sources/wikipediaTitles.ts` says which page belongs to which club; add newly promoted clubs there. Requests go one at a time and wait when told to. Text is CC BY-SA and each photo has its own licence, so the credit links must stay.
- `placeSquad` gives each player one position, so nobody is listed twice.

## Top by position

`best.ts` builds the lists. Four bases, never mixed inside one list:

- **Overall** (the default): regulars from clubs in this season's Champions League, by the season estimate below.
- **Record**: Wikipedia's league games and goals for one league or all of Europe, led by the season estimate. Leagues outside Europe have no estimate, because no results on record put their clubs on the same scale.
- **Premier League feed**: led by the fuller estimate, with every counted figure as another order.
- **Event data**: led by the full position score.

A player needs two-thirds of the club's league games to be listed, counted as starts where a source has them. A missing figure leaves a player out and is never read as nought.

## Season estimate

`scoring/season.ts` predicts the full position score from the little that is recorded now. It learns from 2015-16, when both exist, with a light ridge regression for each position. Inputs: goals per game (each goal scaled by how strong the defences are), share of games played, and the club's attack and defence ratings. Where a feed also counts tackles, clearances, recoveries, expected assists and assists (saves and goals conceded for goalkeepers), a second set of weights uses those too, measured against others in the same position because sources define them differently.

Each league was left out in turn and predicted from the other three. Correlation with the full score:

| | GK | CB | FB | DM | CM | AM | W | ST |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Goals, games and club | 0.24 | 0.39 | 0.45 | 0.52 | 0.61 | 0.52 | 0.56 | 0.81 |
| With the fuller feed | 0.54 | 0.55 | 0.79 | 0.61 | 0.78 | 0.74 | 0.80 | 0.84 |

Limits: it has only been tested inside 2015-16, attacking midfielders rest on 31 players, and for goalkeepers and centre-backs the simple version mostly reflects the club. `node scripts/platform.ts scores` trains it and adds a row to `season_models`; earlier rows stay. Estimates themselves are worked out live and aren't stored.

## Position scores

Everything is in `src/lib/platform/scoring`.

| File | Job |
| --- | --- |
| `events.ts` | Counts one match from StatsBomb events into `player_event`. Every definition is here. |
| `metrics.ts` | What each figure means, the default weights, which figures belong to which position, and what nobody records. |
| `engine.ts` | Pure scoring rules. |
| `data.ts` | Player pools, filters, lists, reports, saved scores. |
| `identity.ts` | Which records are the same person. |
| `compare.ts`, `coverage.ts`, `find.ts` | Comparison, the coverage page, search. |

How a score is made:

1. Counts become rates per 90 minutes or success rates. Tackles, interceptions, clearances, blocks, recoveries and pressures are scaled match by match by `0.5 / (1 - own share of passes)`.
2. Each rate is mixed with the position's average: `(minutes x own + k x average) / (minutes + k)`. `k` is learnt per figure from how well it repeats between two halves of 2015-16.
3. The result becomes a percentile among players in the same position and competition. Left and right are ranked together. Mistakes, fouls and losses are turned round.
4. The score is the weighted average. No score is given below 70% of the weight, or with fewer than 15 players.

Known limits, all shown in the app:

- First-half and second-half scores for the same 2015-16 players correlate at 0.50 to 0.74 for most outfield positions (`REPEATS`), at 0.06 for goalkeepers, and there were too few attacking midfielders to test. Goalkeepers are capped at low trust. These numbers were measured by hand with the default weights: measure again if the defaults change.
- Scores correlate with a team's share of the ball (about 0.5 to 0.7 outfield). Part of that is better players at better teams, part is opportunity.
- Nothing is adjusted for the strength of the competition.
- Weights are a judgement. `score_models` keeps every version and `player_scores` the scores each one gave; neither is ever overwritten by a new version.
- This season has no event data, so there are estimates and figures but no full scores.

Two records are joined only when the name agrees and so does something else: date of birth, club and season, or country with part of the pitch and a plausible age. Ties are left apart. `player_links.evidence` says why for each one.

## Adding a source

1. Check it is documented and its terms allow the use.
2. Add it to `SOURCES`, and to both lists in `DEFAULT_PRIORITY`.
3. Write an adapter in `sources/` that uses `http.ts` to fetch and `Store` to write.
4. Register it in `sync.ts`.
5. Run it. Until a sync succeeds the data centre shows it as never synced.

## Security

- Keys are read from the environment on the server only.
- `POST /api/players/weights` follows the same rules as the sync endpoint below and checks every weight before saving.
- `POST /api/data/sync` accepts a fixed list of commands. In development it answers only on localhost; in production it needs `ADMIN_TOKEN`. Cross-site requests are refused.

## Look

Colours and shared classes are in `src/app/globals.css`; pages use the names (`panel`, `flood`, `ink`), not hex values. Text on a bright fill uses `ink`. Headings use Protest Strike and everything else Parkinsans, both set in `layout.tsx`. Icons come from `lucide-react`.

## Keeping the host's CPU use low

- **Addresses:** a view with its own path can be made ahead of time; one behind a question mark can't. `src/lib/paths.ts` builds every such address. Don't write them by hand.
- **Ready-made pages:** each page's `generateStaticParams` lists what the build makes. Pages use `force-static`, so anything not listed is saved after its first visit. Unknown addresses must call `notFound()`.
- **Dates:** the home page, matches, scanner and fantasy pages are remade at most once a day.
- **Filters:** match and result filters read the address in the browser, inside a `Suspense` boundary.
- **Search:** `/api/players/names/[letters]` and `/api/teams` are files made by the build. `scoring/match.ts` and `teamMatch.ts` search them in the browser, so neither may import the database.
- **What still needs a server:** `/players/rankings/custom`, both comparison pages and the results search. The host keeps each answer until the next deployment (`src/lib/api.ts` and `next.config.ts`).
- **Links:** use `@/components/layout/Link`, not `next/link`. It doesn't load pages in advance.
