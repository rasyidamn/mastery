import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Server mandiri untuk image Docker (lihat Dockerfile & DEPLOY.md).
  output: "standalone",
  // Izinkan dev server dibuka dari perangkat lain (LAN atau Tailscale 100.x.x.x).
  // `*` = tepat satu bagian IP, mis. 192.168.*.* cocok dengan 192.168.50.130.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "100.*.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  // Indikator dev Next.js dipindah agar tidak menutupi tombol tema di footer sidebar.
  devIndicators: { position: "bottom-right" },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
