/**
 * Dijalankan sekali saat server Next.js start. Isinya khusus Node.js (database, timer, process.exit),
 * jadi diimpor kondisional supaya tidak ikut dikompilasi untuk Edge Runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation-node");
    await registerNode();
  }
}
