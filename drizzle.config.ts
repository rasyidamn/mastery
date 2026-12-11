import "dotenv/config";
import { defineConfig } from "drizzle-kit";

// Migrasi lewat koneksi langsung: di Neon, DATABASE_URL lewat pooler (PgBouncer mode transaksi).
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL belum diisi. Salin .env.example ke .env terlebih dahulu.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./server/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
