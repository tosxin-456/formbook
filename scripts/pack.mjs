// Packs a clean copy of the database for a deployment: data/formbook.db to data/formbook.db.zst.
import { createReadStream, createWriteStream, rmSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { constants, createZstdCompress } from "node:zlib";

const copy = "data/pack.tmp", out = "data/formbook.db.zst";
rmSync(copy, { force: true });
const db = new DatabaseSync("data/formbook.db", { readOnly: true });
db.exec(`VACUUM INTO '${copy}'`); // a consistent copy, even while an import is running
db.close();
await pipeline(createReadStream(copy), createZstdCompress({ params: { [constants.ZSTD_c_compressionLevel]: 12 } }), createWriteStream(out));
rmSync(copy);
const mb = statSync(out).size / 1e6;
console.log(`Packed to ${mb.toFixed(1)} MB`);
if (mb > 95) { console.error("Vercel's free plan takes files up to 100 MB. Trim the database first."); process.exit(1); }
