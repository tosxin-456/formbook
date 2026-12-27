"use client";

import { Percent, Scale, Target } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { SeasonBacktest, BacktestFixture } from "@/lib/prediction/backtest";
import { TrendChart } from "@/components/charts/TrendChart";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { AWAY_COLOR, HOME_COLOR } from "@/components/charts/theme";

function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}

function resultLabel(r: "H" | "D" | "A", home: string, away: string): string {
  if (r === "H") return `${home} win`;
  if (r === "A") return `${away} win`;
  return "Draw";
}

function scorelineResult(home: number, away: number): "H" | "D" | "A" {
  return home > away ? "H" : home === away ? "D" : "A";
}

export function BacktestExplorer({ initialSeasons }: { initialSeasons: string[] }) {
  const [seasons] = useState(initialSeasons);
  const [season, setSeason] = useState(initialSeasons[0] ?? "");
  const [gw, setGw] = useState(1);
  const [data, setData] = useState<SeasonBacktest | null>(null);
  const [failedSeason, setFailedSeason] = useState<string | null>(null);

  // Old results stay on screen while the next season loads; "loading" is simply "what's shown isn't the season asked for".
  const loading = data?.season !== season && failedSeason !== season;

  useEffect(() => {
    if (!season) return;
    let cancelled = false;
    fetch(`/api/backtest/${encodeURIComponent(season)}`)
      .then((r) => {
        if (!r.ok) throw new Error(`Backtest request failed (${r.status})`);
        return r.json();
      })
      .then((d: SeasonBacktest) => {
        if (cancelled) return;
        setData(d);
        const gws = Object.keys(d.gameweeks)
          .map(Number)
          .sort((a, b) => a - b);
        setGw(gws[0] ?? 1);
      })
      .catch(() => {
        if (!cancelled) setFailedSeason(season);
      });
    return () => {
      cancelled = true;
    };
  }, [season]);

  const gameweeks = useMemo(() => {
    if (!data) return [];
    return Object.keys(data.gameweeks)
      .map(Number)
      .sort((a, b) => a - b);
  }, [data]);

  const fixtures: BacktestFixture[] = data?.gameweeks[gw] ?? [];

  // Model vs the laziest possible forecaster ("always pick the home win"), running gameweek by gameweek.
  const trend = useMemo(() => {
    if (!data) return null;
    let correct = 0;
    let homeWins = 0;
    let total = 0;
    const labels: string[] = [];
    const model: number[] = [];
    const baseline: number[] = [];
    const weekly: number[] = [];
    for (const g of gameweeks) {
      let weekCorrect = 0;
      for (const f of data.gameweeks[g]) {
        total++;
        if (f.correctResult) {
          correct++;
          weekCorrect++;
        }
        if (f.result === "H") homeWins++;
      }
      labels.push(`GW${g}`);
      model.push(Math.round((correct / total) * 1000) / 10);
      baseline.push(Math.round((homeWins / total) * 1000) / 10);
      weekly.push(Math.round((weekCorrect / data.gameweeks[g].length) * 100));
    }
    return { labels, model, baseline, weekly, baselineFinal: baseline[baseline.length - 1] ?? 0 };
  }, [data, gameweeks]);

  // Calibration: bucket every probability the model issued, then compare what it said with how often it happened.
  const calibration = useMemo(() => {
    if (!data) return null;
    const bins = Array.from({ length: 10 }, () => ({ said: 0, hit: 0, n: 0 }));
    for (const g of gameweeks) {
      for (const f of data.gameweeks[g]) {
        const outcomes: [number, boolean][] = [
          [f.predicted.homeWin, f.result === "H"],
          [f.predicted.draw, f.result === "D"],
          [f.predicted.awayWin, f.result === "A"],
        ];
        for (const [p, happened] of outcomes) {
          const b = bins[Math.min(9, Math.floor(p * 10))];
          b.said += p;
          b.hit += happened ? 1 : 0;
          b.n++;
        }
      }
    }
    const used = bins.map((b, i) => ({ ...b, i })).filter((b) => b.n >= 10);
    return {
      categories: used.map((b) => `${b.i * 10}–${b.i * 10 + 10}%`),
      said: used.map((b) => Math.round((b.said / b.n) * 100)),
      happened: used.map((b) => Math.round((b.hit / b.n) * 100)),
    };
  }, [data, gameweeks]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={season}
          onChange={(e) => setSeason(e.target.value)}
          className="rounded-md border border-panel-border bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
        >
          {seasons.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        {gameweeks.length > 0 && (
          <select
            value={gw}
            onChange={(e) => setGw(Number(e.target.value))}
            className="rounded-md border border-panel-border bg-panel px-3 py-2 text-sm outline-none focus:border-accent"
          >
            {gameweeks.map((g) => (
              <option key={g} value={g}>
                Gameweek {g}
              </option>
            ))}
          </select>
        )}

        {loading && <span className="font-mono text-xs text-foreground-muted">loading…</span>}
        {failedSeason === season && !data?.gameweeks && (
          <span className="font-mono text-xs text-danger">couldn&apos;t load {season}</span>
        )}
      </div>

      {data && (
        <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-2xl sm:grid-cols-4">
          <AccuracyStat label="Result correct" value={pct(data.accuracy.resultAccuracy)} />
          <AccuracyStat label="Exact score" value={pct(data.accuracy.exactScoreAccuracy)} />
          <AccuracyStat label="Avg. confidence" value={pct(data.accuracy.avgProbOfActualResult)} />
          <AccuracyStat label="Always-home baseline" value={trend ? `${Math.round(trend.baselineFinal)}%` : "Not available"} muted />
        </div>
      )}

      {trend && trend.labels.length > 1 && (
        <div className="mt-6 space-y-4">
          <ChartPanel
            icon={Scale} title="Model vs always picking the home win"
            subtitle="Running % of results called correctly, gameweek by gameweek. The model has to beat the lazy baseline to be worth anything."
          >
            <TrendChart
              labels={trend.labels}
              series={[
                { name: "Formbook model", color: HOME_COLOR, values: trend.model },
                { name: "Always pick home", color: AWAY_COLOR, values: trend.baseline },
              ]}
              suffix="%"
              decimals={1}
              ariaLabel="Cumulative result accuracy of the model compared with always predicting a home win"
            />
          </ChartPanel>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartPanel icon={Target} title="Accuracy each gameweek" subtitle="Share of that gameweek's results the model called correctly.">
              <ColumnChart
                categories={trend.labels.map((l) => l.replace("GW", ""))}
                series={[{ name: "Correct", color: HOME_COLOR, values: trend.weekly }]}
                unit="%"
                yMax={100}
                reference={{ value: trend.baselineFinal, label: "always-home" }}
                showValues={false}
                ariaLabel="Result accuracy for each gameweek"
              />
            </ChartPanel>

            {calibration && calibration.categories.length > 1 && (
              <ChartPanel
                icon={Percent} title="Can you trust the percentages?"
                subtitle="Every probability the model issued, grouped. When it says 30%, that outcome should happen about 30% of the time."
              >
                <ColumnChart
                  categories={calibration.categories}
                  series={[
                    { name: "Model said", color: AWAY_COLOR, values: calibration.said },
                    { name: "Actually happened", color: HOME_COLOR, values: calibration.happened },
                  ]}
                  unit="%"
                  yMax={100}
                  showValues={false}
                  ariaLabel="Predicted probability against observed frequency"
                />
              </ChartPanel>
            )}
          </div>
        </div>
      )}
      {data && (
        <p className="mt-2 text-xs text-foreground-muted">
          Across all {data.accuracy.fixturesCount} fixtures in {season}. &quot;Avg. confidence&quot; is the
          average probability the model put on whatever actually happened. A coin-flip model averages
          33%; a perfect one averages 100%.
        </p>
      )}

      <div className="mt-8 space-y-3">
        {fixtures.map((f) => (
          <FixtureRow key={f.fixtureId} f={f} />
        ))}
      </div>
    </div>
  );
}

function AccuracyStat({ label, value, muted = false }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className="panel p-3 text-center">
      <p className={`font-mono text-xl font-bold ${muted ? "text-foreground-muted" : "text-accent"}`}>{value}</p>
      <p className="mt-1 text-[0.65rem] text-foreground-muted">{label}</p>
    </div>
  );
}

function FixtureRow({ f }: { f: BacktestFixture }) {
  const kickoff = new Date(f.kickoff).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <div className={`panel flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between ${f.correctResult ? "border-accent/30" : "border-danger/30"}`}>
      <div className="flex-1">
        <p className="font-mono text-[0.65rem] text-foreground-muted">{kickoff}</p>
        <p className="font-display text-sm font-semibold sm:text-base">
          {f.home} <span className="text-foreground-muted">vs</span> {f.away}
        </p>
      </div>

      <div className="flex items-center gap-6">
        <div className="text-center">
          <p className="text-[0.65rem] text-foreground-muted">Predicted</p>
          <p className="font-mono text-lg font-bold">
            {f.predicted.mostLikelyScore.home}-{f.predicted.mostLikelyScore.away}
          </p>
          <p
            className="text-[0.65rem] text-foreground-muted"
            title={`Model's pick by probability: ${resultLabel(f.predictedResult, f.home, f.away)} (H ${pct(
              f.predicted.homeWin
            )} / D ${pct(f.predicted.draw)} / A ${pct(f.predicted.awayWin)})`}
          >
            {resultLabel(scorelineResult(f.predicted.mostLikelyScore.home, f.predicted.mostLikelyScore.away), f.home, f.away)}
          </p>
        </div>

        <div className="text-center">
          <p className="text-[0.65rem] text-foreground-muted">Actual</p>
          <p className="font-mono text-lg font-bold">
            {f.actual.hg}-{f.actual.ag}
          </p>
          <p className="text-[0.65rem] text-foreground-muted">{resultLabel(f.result, f.home, f.away)}</p>
        </div>

        <div className="flex flex-col items-center gap-1">
          <span
            title="Graded by which outcome the model gave the highest probability to, not just the headline scoreline above."
            className={`rounded-full px-2.5 py-1 text-[0.65rem] font-semibold ${
              f.exactScore
                ? "bg-accent/20 text-accent"
                : f.correctResult
                ? "bg-secondary/20 text-secondary"
                : "bg-danger/20 text-danger"
            }`}
          >
            {f.exactScore ? "Exact score" : f.correctResult ? "Favoured the right side" : "Missed"}
          </span>
          <span className="font-mono text-[0.6rem] text-foreground-muted">{pct(f.probAssignedToActual)} conf.</span>
        </div>
      </div>
    </div>
  );
}
