// Command line for the data platform: node scripts/platform.ts <setup|refresh|sync|cups|detail|squads|scores|backfill|rate|train|predict> [source] [n]
import { existsSync } from "node:fs";
import { openDatabase } from "../src/lib/platform/db.ts";
import { predictUpcoming } from "../src/lib/platform/model/predict.ts";
import { saveClubRatings } from "../src/lib/platform/model/clubRatings.ts";
import { trainAndEvaluate } from "../src/lib/platform/model/train.ts";
import { saveSeasonModel } from "../src/lib/platform/scoring/season.ts";
import { saveScores } from "../src/lib/platform/scoring/data.ts";
import { linkPlayers } from "../src/lib/platform/scoring/identity.ts";
import { syncAll, syncSource } from "../src/lib/platform/sync.ts";

process.env.FORMBOOK_CLI = "1";
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const [command, a, b] = process.argv.slice(2);
const db = openDatabase();
const started = Date.now();
const rate = () => { const r = saveClubRatings(db); console.log(`club ratings: ${r.matches} European matches since ${r.from}, ${(100 * r.accuracy).toFixed(1)}% called right (home side every time: ${(100 * r.baseAccuracy).toFixed(1)}%), log loss ${r.logLoss.toFixed(4)} against ${r.baseLogLoss.toFixed(4)}`); };

switch (command) {
  case "sync":
    if (a) process.exitCode = (await syncSource(db, a, "latest", b ? Number(b) : undefined)) ? 0 : 1;
    else await syncAll(db);
    break;
  case "detail":
    process.exitCode = (await syncSource(db, "statsbomb", "detail", a ? Number(a) : undefined)) ? 0 : 1;
    break;
  case "cups":
    process.exitCode = (await syncSource(db, "wikipedia", "cups")) ? 0 : 1;
    break;
  case "squads":
    process.exitCode = (await syncSource(db, "api-football", "squads")) ? 0 : 1;
    break;
  case "scores": {
    const l = linkPlayers(db), s = saveScores(db), t = saveSeasonModel(db);
    if (t) console.log(`season estimate trained on ${t.players} players; match with the full score in unseen leagues: ${Object.entries(t.match).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}; where more is counted: ${Object.entries(t.full.match).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`);
    console.log(`${l.people} people; ${l.linked} records joined to a squad player, ${l.alone} on their own, ${l.unsure} left apart because the evidence was thin`);
    console.log(`${s.saved} scores saved across ${s.pools} competitions, weights version ${s.model}`);
    break;
  }
  case "backfill":
    process.exitCode = (await syncSource(db, "football-data-uk", "backfill", a ? Number(a) : undefined)) ? 0 : 1;
    break;
  case "train": {
    const r = trainAndEvaluate(db, (m) => console.log(m));
    for (const m of r.models) console.log(`${m.label.padEnd(24)} log loss ${m.test.logLoss.toFixed(4)}  brier ${m.test.brier.toFixed(4)}  accuracy ${(100 * m.test.accuracy).toFixed(1)}%  weight ${m.weight ?? "-"}`);
    break;
  }
  case "predict":
    { const r = predictUpcoming(db); console.log(`${r.considered} matches considered, ${r.added} new predictions saved`); }
    break;
  case "rate":
    rate();
    break;
  case "refresh": // what a scheduled job should run
    await syncAll(db);
    rate();
    { const r = predictUpcoming(db); console.log(`${r.considered} matches considered, ${r.added} new predictions saved`); }
    break;
  case "setup":
    await syncSource(db, "football-data-uk", "backfill");
    await syncAll(db);
    await syncSource(db, "engsoccerdata");
    rate();
    await syncSource(db, "statsbomb", "latest", 85);
    trainAndEvaluate(db, (m) => console.log(m));
    { const r = predictUpcoming(db); console.log(`${r.considered} matches considered, ${r.added} new predictions saved`); }
    break;
  default:
    console.error("Usage: node scripts/platform.ts <setup|refresh|sync|cups|detail|squads|scores|backfill|rate|train|predict> [source] [n]");
    process.exitCode = 1;
}
console.log(`done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
db.close();
