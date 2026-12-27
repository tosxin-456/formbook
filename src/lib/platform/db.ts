import { DatabaseSync } from "node:sqlite";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { zstdDecompressSync } from "node:zlib";
import { MIGRATIONS } from "./migrations.ts";

export type Db = DatabaseSync;

/**
 * Vercel's disk is read-only, so a deployment carries a packed copy (scripts/pack.mjs) that each new server unpacks once.
 * Anything written there is lost when that server stops.
 */
function unpacked(): string | null {
  const packed = path.join(process.cwd(), "data", "formbook.db.zst"), file = path.join(os.tmpdir(), "formbook.db");
  if (existsSync(/* turbopackIgnore: true */ file)) return file;
  if (!existsSync(packed)) return null;
  const part = `${file}.${process.pid}`;
  writeFileSync(/* turbopackIgnore: true */ part, zstdDecompressSync(readFileSync(packed)));
  renameSync(/* turbopackIgnore: true */ part, file); // so no one ever opens half a file
  return file;
}

export function databasePath(): string {
  return process.env.FORMBOOK_DB ?? (process.env.VERCEL ? unpacked() : null) ?? path.join(/* turbopackIgnore: true */ process.cwd(), "data", "formbook.db");
}

export function databaseExists(): boolean {
  return existsSync(/* turbopackIgnore: true */ databasePath());
}

/** Applies every migration the file hasn't seen yet. Each one runs in its own transaction. */
export function migrate(db: Db): void {
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = user_version; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

export function openDatabase(file = databasePath()): Db {
  if (file !== ":memory:") mkdirSync(/* turbopackIgnore: true */ path.dirname(file), { recursive: true });
  const db = new DatabaseSync(/* turbopackIgnore: true */ file);
  db.exec("PRAGMA busy_timeout = 15000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;");
  migrate(db);
  return db;
}

export function transaction<T>(db: Db, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = fn();
    db.exec("COMMIT");
    return out;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

let shared: Db | null = null;

/** One connection per server process, or null when no data has been imported yet. */
export function getDb(): Db | null {
  if (shared) return shared;
  if (!databaseExists()) return null;
  shared = openDatabase();
  return shared;
}
