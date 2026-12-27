// Chooses the Dixon-Coles settings on the 2022-23 season, ahead of every evaluation period.
// Each worker tries one combination: node scripts/tune.ts
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { openDatabase } from "../src/lib/platform/db.ts";
import { buildDataset, loadMatches, type Hyper } from "../src/lib/platform/model/features.ts";
import { outcomes, scoreMatrix } from "../src/lib/platform/model/markets.ts";
import { score3 } from "../src/lib/platform/model/metrics.ts";

if (isMainThread) {
  const grid: Hyper[] = [];
  for (const halfLife of [120, 160, 200, 250]) for (const shotShare of [0.25, 0.4, 0.55]) grid.push({ halfLife, shotShare, eloK: 20 });
  const results: { h: Hyper; logLoss: number; goals: number; n: number }[] = [];
  const queue = [...grid];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let h = queue.shift(); h; h = queue.shift()) {
      const w = new Worker(new URL(import.meta.url), { workerData: h });
      results.push(await new Promise((ok, no) => { w.on("message", ok); w.on("error", no); }));
    }
  }));
  for (const r of results.sort((a, b) => a.logLoss - b.logLoss)) console.log(`half-life ${r.h.halfLife}  shots ${r.h.shotShare}  log loss ${r.logLoss.toFixed(5)}  goal deviance ${r.goals.toFixed(5)}  n ${r.n}`);
} else {
  const h = workerData as Hyper;
  const db = openDatabase();
  const rows = buildDataset(loadMatches(db).filter((m) => m.date >= "2018-07-01" && m.date <= "2023-06-30"), h, "2022-07-01", "2023-06-30").rows.filter((r) => r.y >= 0);
  const s = score3(rows.map((r) => outcomes(scoreMatrix(r.lh, r.la, -0.05))), rows.map((r) => r.y));
  const goals = rows.reduce((t, r) => t + r.lh - r.hg * Math.log(r.lh) + r.la - r.ag * Math.log(r.la), 0) / rows.length;
  parentPort!.postMessage({ h, logLoss: s.logLoss, goals, n: rows.length });
}
