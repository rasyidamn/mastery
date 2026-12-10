/**
 * Dijalankan sekali saat server Next.js start: validasi konfigurasi env dan tampilkan
 * pesan yang jelas. Server tetap berjalan (roadmap tetap bisa dipakai); chat tutor
 * menampilkan error yang sama di UI.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  // Produksi (Docker): terapkan migrasi database sebelum menerima permintaan.
  if (process.env.MIGRATE_ON_START === "1" && process.env.DATABASE_URL) {
    const { runMigrations } = await import("./server/migrate");
    try {
      const applied = await runMigrations(process.env.DATABASE_URL);
      console.log(`[Mastery] Migrasi database selesai (${applied}).`);
    } catch (err) {
      console.error("[Mastery] Migrasi database gagal; server dihentikan.", err);
      process.exit(1);
    }
  }

  const { readAIConfig, PROVIDER_LABELS } = await import("./lib/ai/config");
  const problems: string[] = [];

  if (!process.env.DATABASE_URL?.trim()) problems.push("DATABASE_URL belum diisi");

  const ai = readAIConfig();
  if (!ai.ok) {
    problems.push(...ai.errors);
  } else {
    const { config } = ai;
    const model = config.model ?? "model bawaan CLI";
    const extra = config.provider === "anthropic" ? ` · effort ${config.effort}` : "";
    console.log(`[Mastery] AI aktif: ${PROVIDER_LABELS[config.provider]} (${config.provider}) · ${model}${extra}`);
    if (config.provider === "claude-cli" && process.env.NODE_ENV === "production") {
      console.warn("[Mastery] Peringatan: claude-cli hanya untuk testing lokal, bukan untuk produksi.");
    }
  }

  if (problems.length) {
    console.error(
      [
        "",
        "┌─ [Mastery] Konfigurasi environment bermasalah ─────────────",
        ...problems.map((p) => `│  • ${p}`),
        "│  Periksa file .env (contoh lengkap ada di .env.example).",
        "└────────────────────────────────────────────────────────────",
        "",
      ].join("\n"),
    );
  }
}
