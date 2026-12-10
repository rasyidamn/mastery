/**
 * Isi roadmap contoh. Aman dijalankan berulang: roadmap dengan judul yang sama dilewati.
 *
 *   pnpm db:seed
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { eq } from "drizzle-orm";

import { parseRoadmapJson } from "../lib/roadmap/format";
import * as schema from "../server/db/schema";
import { insertRoadmapFile } from "../server/roadmap-store";
import { connect } from "./db";

const EXAMPLES = ["data/contoh/jaringan-dasar.json"];

async function main() {
  const { db, close } = connect();
  try {
    for (const file of EXAMPLES) {
      const res = parseRoadmapJson(readFileSync(path.join(process.cwd(), file), "utf8"));
      if (!res.ok) throw new Error(`${file} tidak valid:\n${res.errors.join("\n")}`);
      const title = res.data.roadmap.title;
      const [existing] = await db.select({ id: schema.roadmaps.id }).from(schema.roadmaps).where(eq(schema.roadmaps.title, title));
      if (existing) {
        console.log(`Dilewati (sudah ada): ${title}`);
        continue;
      }
      await insertRoadmapFile(db, res.data);
      console.log(`Ditambahkan: ${title}`);
    }
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
