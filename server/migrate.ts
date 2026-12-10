import path from "node:path";

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

/** Terapkan migrasi dari folder `drizzle/` (dipakai saat start di produksi). Aman dijalankan berulang. */
export async function runMigrations(url: string): Promise<string> {
  const client = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const folder = path.join(process.cwd(), "drizzle");
    await migrate(drizzle(client), { migrationsFolder: folder });
    const [row] = await client`select count(*)::int as n from drizzle.__drizzle_migrations`;
    return `${row.n} migrasi tercatat`;
  } finally {
    await client.end();
  }
}
