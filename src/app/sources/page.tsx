import { ChartPanel } from "@/components/charts/ChartPanel";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { TrendChart } from "@/components/charts/TrendChart";
import { AWAY_COLOR, HOME_COLOR } from "@/components/charts/theme";
import { getSeasonSummaries } from "@/lib/prediction/insights";

export const metadata = { title: "Data & sources — Formbook" };

const LIVE_SOURCES = [
  {
    name: "Official Fantasy Premier League API",
    role: "Live players, prices, form, minutes, and each player's underlying xG/xA per 90 — the backbone of every player-points prediction.",
  },
  {
    name: "football-data.co.uk",
    role: "Ten seasons of Premier League results, shots, and shots on target — the base the Dixon-Coles team-strength ratings are trained on.",
  },
  {
    name: "vaastav/Fantasy-Premier-League (GitHub)",
    role: "An open-source archive of past FPL seasons with exact gameweek numbers, used to power the Backtest page against real historical fixtures.",
  },
];

const INSPIRATION = [
  "Fantasy Football Scout",
  "FPL Review",
  "FPL.team",
  "FPL Form",
  "FPL Central",
  "FPL Vault",
  "LiveFPL",
  "FPL Gameweek",
  "Fantasy Football Fix",
  "Fantasy Football Hub",
  "Understat",
  "FBref",
  "Sofascore",
  "FotMob",
  "WhoScored",
  "Transfermarkt",
  "FootyStats",
  "Soccerway",
  "Flashscore",
  "365Scores",
  "The Analyst",
  "FPL Optimized",
  "Fantasy Football Pundit",
  "Premier Fantasy Tools",
  "FPL Data",
  "FPL Statistics",
  "FPL Rotation Planner",
  "FPL Dashboard",
  "FPL Guru",
  "FPL Discovery",
  "FPL Bot",
];

export default function SourcesPage() {
  const seasons = getSeasonSummaries();
  const seasonLabels = seasons.map((s) => s.season.slice(2));
  const totalMatches = seasons.reduce((sum, s) => sum + s.matches, 0);

  return (
    <main className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Data &amp; sources</h1>
      <p className="mt-3 text-sm text-foreground-muted">
        Formbook only claims to use what it actually fetches. Here&apos;s the honest split between what
        powers a live prediction, and what this site&apos;s idea of &quot;good FPL scouting&quot; is
        borrowed from.
      </p>

      <h2 className="mt-10 font-display text-xl font-semibold">What the model learns from</h2>
      <p className="mt-2 text-sm text-foreground-muted">
        {totalMatches.toLocaleString()} Premier League matches across {seasons.length} seasons, plus every result from
        the current season as it&apos;s played. Older matches count for less, on a ~2.5 year half-life.
      </p>
      <div className="mt-4 space-y-4">
        <ChartPanel
          title="How much each season still counts"
          subtitle="Average weight of a match from that season in today's ratings — 100% would mean it was played today."
        >
          <ColumnChart
            categories={seasonLabels}
            series={[{ name: "Weight", color: HOME_COLOR, values: seasons.map((s) => s.weight * 100) }]}
            unit="%"
            yMax={100}
            highlightIndex={seasons.length - 1}
            ariaLabel="Recency weight of each historical season in the model"
          />
          <p className="mt-2 font-mono text-[0.65rem] text-foreground-muted">Seasons shown by the year they start, e.g. 16 = 2016-17.</p>
        </ChartPanel>
        <ChartPanel title="Goals per match, season by season" subtitle="Home and away scoring in the training data — home advantage is the gap between the lines.">
          <TrendChart
            labels={seasonLabels}
            series={[
              { name: "Home goals", color: HOME_COLOR, values: seasons.map((s) => Math.round(s.homeGoals * 100) / 100) },
              { name: "Away goals", color: AWAY_COLOR, values: seasons.map((s) => Math.round(s.awayGoals * 100) / 100) },
            ]}
            decimals={2}
            ariaLabel="Average home and away goals per match by season"
          />
        </ChartPanel>
      </div>

      <h2 className="mt-10 font-display text-xl font-semibold">What actually feeds a prediction</h2>
      <div className="mt-4 space-y-3">
        {LIVE_SOURCES.map((s) => (
          <div key={s.name} className="panel p-4">
            <p className="font-semibold">{s.name}</p>
            <p className="mt-1 text-sm text-foreground-muted">{s.role}</p>
          </div>
        ))}
      </div>

      <h2 className="mt-10 font-display text-xl font-semibold">Sites this project is inspired by</h2>
      <p className="mt-2 text-sm text-foreground-muted">
        None of these are scraped or called by Formbook — most don&apos;t offer a public API, and several
        are paid, subscriber-run scouting sites that deserve to keep it that way. They&apos;re listed here
        because they&apos;re the reference points for what a serious FPL scouting tool looks like, and
        Formbook&apos;s feature set (scoreline probabilities, underlying xG, a data-built Team of the
        Week) is shaped by what makes those sites useful.
      </p>
      <ul className="mt-4 flex flex-wrap gap-2">
        {INSPIRATION.map((name) => (
          <li
            key={name}
            className="rounded-full border border-panel-border bg-panel px-3 py-1 text-xs text-foreground-muted"
          >
            {name}
          </li>
        ))}
      </ul>

      <h2 className="mt-10 font-display text-xl font-semibold">Not currently used</h2>
      <p className="mt-2 text-sm text-foreground-muted">
        StatsBomb Open Data (limited competition/season coverage, doesn&apos;t include the Premier League
        seasons this model needs) and FIFA+ (match footage, not structured data) were both considered and
        left out for now.
      </p>
    </main>
  );
}
