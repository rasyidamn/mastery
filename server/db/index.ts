import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

import { serverEnv } from "@/lib/env";
import * as schema from "./schema";

// Simpan koneksi di globalThis agar hot-reload saat development
// tidak membuka pool koneksi baru setiap kali file berubah.
const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
};

const client =
  globalForDb.pgClient ??
  postgres(serverEnv().DATABASE_URL, {
    max: 10,
    // Neon mematikan compute yang menganggur (scale to zero) dan memutus koneksinya. Koneksi menganggur
    // ditutup sendiri lebih dulu, supaya query pertama setelah jeda tidak jatuh di koneksi yang sudah mati.
    idle_timeout: 20,
    max_lifetime: 60 * 30,
    connect_timeout: 15,
  });

if (process.env.NODE_ENV !== "production") globalForDb.pgClient = client;

export const db = drizzle(client, { schema });
export { schema };
