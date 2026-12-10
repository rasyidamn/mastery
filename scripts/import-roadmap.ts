/**
 * Impor roadmap dari berkas JSON.
 *
 *   pnpm roadmap:import data/contoh/jaringan-dasar.json
 */
import { readFileSync } from "node:fs";

import { parseRoadmapJson } from "../lib/roadmap/format";
import { insertRoadmapFile } from "../server/roadmap-store";
import { connect } from "./db";

async function main() {
  const path = process.argv[2];
  if (!path) {
    console.error("Pemakaian: pnpm roadmap:import <berkas.json>");
    process.exit(1);
  }
  const res = parseRoadmapJson(readFileSync(path, "utf8"));
  if (!res.ok) {
    console.error(`Berkas roadmap belum valid:\n${res.errors.map((e) => `  • ${e}`).join("\n")}`);
    process.exit(1);
  }
  const { db, close } = connect();
  try {
    const id = await insertRoadmapFile(db, res.data);
    console.log(`Roadmap "${res.data.roadmap.title}" diimpor (id ${id}).`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
