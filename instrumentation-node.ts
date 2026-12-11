/**
 * Dijalankan sekali saat server Next.js start: validasi konfigurasi env dan tampilkan
 * pesan yang jelas. Server tetap berjalan (roadmap tetap bisa dipakai); chat tutor
 * menampilkan error yang sama di UI.
 */
export async function registerNode() {
  // Produksi (Docker): terapkan migrasi database sebelum menerima permintaan.
  if (process.env.MIGRATE_ON_START === "1" && process.env.DATABASE_URL) {
    const { runMigrations } = await import("./server/migrate");
    try {
      // Neon: migrasi lewat koneksi langsung (DATABASE_URL_UNPOOLED), aplikasi lewat pooler (DATABASE_URL).
      const applied = await runMigrations(process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL);
      console.log(`[Mastery] Migrasi database selesai (${applied}).`);
    } catch (err) {
      console.error("[Mastery] Migrasi database gagal; server dihentikan.", err);
      process.exit(1);
    }
  }

  if (process.env.DATABASE_URL) startReviewTimer(process.env.DATABASE_URL);

  const { AI_TASKS, readAIConfig, PROVIDER_LABELS } = await import("./lib/ai/config");
  const problems: string[] = [];

  if (!process.env.DATABASE_URL?.trim()) problems.push("DATABASE_URL belum diisi");

  const ai = readAIConfig();
  if (!ai.ok) {
    problems.push(...ai.errors);
  } else {
    const { config } = ai;
    const model = config.model ?? "model bawaan CLI";
    const extra = "effort" in config && config.effort ? ` · effort ${config.effort}` : "";
    console.log(`[Mastery] AI aktif: ${PROVIDER_LABELS[config.provider]} (${config.provider}) · ${model}${extra}`);
    for (const task of AI_TASKS) {
      const t = readAIConfig(process.env, task);
      if (!t.ok) continue;
      const tEffort = "effort" in t.config ? t.config.effort : null;
      const baseEffort = "effort" in config ? config.effort : null;
      if (t.config.model === config.model && tEffort === baseEffort) continue;
      console.log(`[Mastery]   · ${task}: ${t.config.model ?? "model bawaan CLI"}${tEffort ? ` · effort ${tEffort}` : ""}`);
    }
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

/**
 * Jadwal mengulang (SPEC §10): node Dikuasai yang jatuh tempo menjadi Perlu diulang, dicek setiap jam.
 * Halaman beranda & review juga menerapkannya saat dibuka, jadi timer ini hanya menjaga status tetap terkini.
 */
function startReviewTimer(url: string) {
  const g = globalThis as unknown as { masteryReviewTimer?: NodeJS.Timeout };
  if (g.masteryReviewTimer) return;
  const run = async () => {
    try {
      const [{ drizzle }, { default: postgres }, schema, { applyDueReviews }] = await Promise.all([
        import("drizzle-orm/postgres-js"),
        import("postgres"),
        import("./server/db/schema"),
        import("./server/review-schedule"),
      ]);
      const client = postgres(url, { max: 1 });
      try {
        const n = await applyDueReviews(drizzle(client, { schema }));
        if (n) console.log(`[Mastery] Jadwal review: ${n} node menjadi Perlu diulang.`);
      } finally {
        await client.end();
      }
    } catch (err) {
      console.error("[Mastery] Gagal menerapkan jadwal review:", err);
    }
  };
  g.masteryReviewTimer = setInterval(run, 60 * 60 * 1000);
  g.masteryReviewTimer.unref();
  void run();
}
