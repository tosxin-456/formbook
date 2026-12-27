// Runs the command line from the data centre. Jobs are separate processes, so a long import never blocks a page.
import { spawn } from "node:child_process";
import { SOURCES } from "./registry.ts";
import { isReady } from "./sync.ts";

export interface JobStatus { running: { command: string; startedAt: string } | null; last: { command: string; ok: boolean; finishedAt: string; tail: string } | null }
// Held on globalThis so a hot reload in development doesn't forget a running job.
const store = globalThis as unknown as { formbookJobs?: JobStatus };
const jobs = (store.formbookJobs ??= { running: null, last: null });
export const jobStatus = (): JobStatus => jobs;

const COMMANDS = ["refresh", "sync", "backfill", "predict", "scores"];

/** Who may start a job: anyone on this computer in development; elsewhere only with the admin token. */
export function permission(request: Request): { ok: boolean; reason?: string } {
  if (process.env.VERCEL) return { ok: false, reason: "This host can't write to its own disk, so imports have to run where the database lives." };
  const token = process.env.ADMIN_TOKEN;
  if (token) return request.headers.get("x-admin-token") === token ? { ok: true } : { ok: false, reason: "Enter the admin token to start imports." };
  if (process.env.NODE_ENV === "production") return { ok: false, reason: "Set ADMIN_TOKEN on the server to allow imports from this page." };
  const host = (request.headers.get("host") ?? "").replace(/:\d+$/, "");
  return ["localhost", "127.0.0.1", "[::1]"].includes(host) ? { ok: true } : { ok: false, reason: "Imports can only be started from this computer unless ADMIN_TOKEN is set." };
}

export function startJob(command: string, source?: string): { error?: string } {
  if (!COMMANDS.includes(command)) return { error: "Unknown job." };
  if (jobs.running) return { error: "Another job is still running. Wait for it to finish." };
  const args = ["scripts/platform.ts", command];
  if (command === "sync" && source) {
    const s = SOURCES.find((x) => x.id === source);
    if (!s || s.access === "blocked") return { error: "That source isn't connected." };
    if (!isReady(source)) return { error: `Add ${s.envKey} to .env.local, then restart the app.` };
    args.push(source);
  }
  const label = `${command}${source ? ` ${SOURCES.find((x) => x.id === source)?.name}` : ""}`;
  const child = spawn(process.execPath, args, { cwd: /* turbopackIgnore: true */ process.cwd(), env: { ...process.env, NODE_NO_WARNINGS: "1" }, windowsHide: true });
  let tail = "";
  const keep = (b: Buffer) => { tail = (tail + b.toString()).slice(-4000); };
  child.stdout.on("data", keep); child.stderr.on("data", keep);
  jobs.running = { command: label, startedAt: new Date().toISOString() };
  const end = (ok: boolean) => { if (!jobs.running) return; jobs.running = null; jobs.last = { command: label, ok, finishedAt: new Date().toISOString(), tail: tail.trim() }; };
  child.on("error", (e) => { tail += e.message; end(false); });
  child.on("close", (code) => end(code === 0));
  return {};
}
