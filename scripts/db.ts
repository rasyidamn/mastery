/** Koneksi database untuk script CLI (tanpa "server-only"). */
import "dotenv/config";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import * as schema from "../server/db/schema";

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL belum diisi. Salin .env.example ke .env terlebih dahulu.");
  const client = postgres(url, { max: 1 });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}
