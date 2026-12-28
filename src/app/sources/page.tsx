import { BookOpen, BrainCircuit, CircleOff, EyeOff, Globe, Goal, History, Hourglass } from "lucide-react";
import Link from "@/components/layout/Link";
import { getReport } from "@/lib/platform/queries";
import { SOURCES } from "@/lib/platform/registry";
import { ChartPanel } from "@/components/charts/ChartPanel";
import { ColumnChart } from "@/components/charts/ColumnChart";
import { TrendChart } from "@/components/charts/TrendChart";
import { AWAY_COLOR, HOME_COLOR } from "@/components/charts/theme";
import { getSeasonSummaries } from "@/lib/prediction/insights";

export const dynamic = "force-static";
export const metadata = { title: "Data & sources | Formbook" };

export default function SourcesPage() {
  const seasons = getSeasonSummaries();
  const seasonLabels = seasons.map((s) => s.season.slice(2));

  const report = getReport(), sources = SOURCES.filter((x) => x.access === "open");
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold">How the model works</h1>
      <div className="mt-4 max-w-prose space-y-6 text-[0.95rem] leading-relaxed">
        <section><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><BrainCircuit size={19} aria-hidden="true" /></span>From results to percentages</h2>
          <p className="mt-2">Every match since 1993 in 22 European divisions, and since 2012 in 16 more leagues, is replayed in date order. After each one the teams&apos; ratings move: an Elo rating for overall strength, and separate attack and defence ratings fitted to goals and shots. A result loses half its weight after about six months.</p>
          <p className="mt-3">For a new match, five models read those ratings along with recent form, shots, finishing and past meetings. Their answers are combined, with more say going to the ones that did best on a season none of them had trained on{report && ", and none at all to those that added nothing"}. A separate goals model gives each side&apos;s expected goals, which become the scoreline grid, over and under, both teams to score and the half-time figures.</p></section>
        <section><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><EyeOff size={19} aria-hidden="true" /></span>No peeking</h2>
          <p className="mt-2">A match is only ever described by what was known the day before. Models are trained on older seasons, tuned on the next, weighted on the one after that, and scored on seasons they have never touched. The results are on the <Link className="link" href="/performance">track record</Link> page, including where the model loses.</p></section>
        <section><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><BookOpen size={19} aria-hidden="true" /></span>What the words mean</h2>
          <dl className="mt-2 space-y-2">
            <div><dt className="inline font-bold">Expected goals (xG): </dt><dd className="inline">how many goals a side&apos;s chances are worth. Before a match, it&apos;s how many the model expects.</dd></div>
            <div><dt className="inline font-bold">Likely range: </dt><dd className="inline">where the percentage would land in 8 of 10 simulations if the team ratings are a little off.</dd></div>
            <div><dt className="inline font-bold">Data confidence: </dt><dd className="inline">how much history and shot data there is and how far the models agree. It isn&apos;t the chance of being right.</dd></div>
            <div><dt className="inline font-bold">Error score: </dt><dd className="inline">log loss. It punishes confident mistakes, so lower is better.</dd></div>
          </dl></section>
        <section><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><CircleOff size={19} aria-hidden="true" /></span>What it leaves out</h2>
          <p className="mt-2">Injuries, suspensions and line-ups are shown where a source has them but don&apos;t change the percentages, because there is no past record to test their effect on. Bookmaker prices are used only as a yardstick, never as an input.</p></section>
        <section><h2 className="flex items-center gap-3 font-display text-xl font-bold"><span className="icon-tile"><Globe size={19} aria-hidden="true" /></span>Sources and licences</h2>
          <ul className="mt-2 space-y-2">{sources.map((x) => <li key={x.id}><a className="link" href={x.website} target="_blank" rel="noopener noreferrer">{x.name}</a>: {x.category.toLowerCase()}. {x.terms}</li>)}</ul>
          <p className="mt-3">Status, gaps and the sources that were ruled out are in the <Link className="link" href="/data">data centre</Link>. The original gameweek archive comes from <a className="link" href="https://github.com/vaastav/Fantasy-Premier-League" target="_blank" rel="noopener noreferrer">vaastav/Fantasy-Premier-League</a>. Front-page photo: Anfield Road Stand by FYI2023, public domain, via <a className="link" href="https://commons.wikimedia.org/wiki/File:Anfield_Road_Stand_in_May_2024.jpg" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>. Club crests belong to the clubs.</p></section>
      </div>
      <h2 className="flex items-center gap-3 mt-10 font-display text-xl font-bold"><span className="icon-tile"><History size={19} aria-hidden="true" /></span>The original Premier League model</h2>
      <p className="mt-1 max-w-prose text-sm text-foreground-muted">Still used for player saves, and as a stand-in when the database isn&apos;t there.</p>
      <div className="mt-4 space-y-4">
        <ChartPanel
          icon={Hourglass} title="How much each season still counts"
          subtitle="Average weight of a match from that season in today's ratings. 100% would mean it was played today."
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
        <ChartPanel icon={Goal} title="Goals per match, season by season" subtitle="Home and away scoring in the training data. Home advantage is the gap between the lines.">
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

    </main>
  );
}
