import { z } from "zod";

/**
 * Validasi environment variable sisi server.
 * Bagian AI ditambahkan di tahap 2 (chat tutor).
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z
    .string({ error: "DATABASE_URL belum diisi" })
    .min(1, "DATABASE_URL belum diisi")
    .url("DATABASE_URL harus berupa URL, contoh: postgres://user:pass@localhost:5434/db"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export class EnvError extends Error {
  constructor(public readonly issues: string[]) {
    super(
      `Konfigurasi environment tidak valid:\n${issues.map((i) => `  - ${i}`).join("\n")}\n` +
        `Periksa file .env (lihat .env.example).`,
    );
    this.name = "EnvError";
  }
}

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new EnvError(
      parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`),
    );
  }
  cached = parsed.data;
  return cached;
}
