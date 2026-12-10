/** Aturan lampiran gambar di chat. Dipakai di klien (composer) dan server (validasi). */

export const IMAGE_MEDIA_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export type ImageMediaType = (typeof IMAGE_MEDIA_TYPES)[number];

/** Maks. gambar per pesan. */
export const MAX_IMAGES_PER_MESSAGE = 4;
/** Maks. ukuran satu gambar setelah dikecilkan di browser. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** Sisi terpanjang gambar dikecilkan ke ukuran ini sebelum dikirim (model AI juga mengecilkannya). */
export const MAX_IMAGE_DIMENSION = 2000;
/** Gambar dari pesan lama yang ikut dikirim ulang ke AI dibatasi agar permintaan tidak membengkak. */
export const MAX_HISTORY_IMAGES = 8;

export function isImageMediaType(type: string): type is ImageMediaType {
  return (IMAGE_MEDIA_TYPES as readonly string[]).includes(type);
}

/** Jenis gambar dari isi file (magic bytes), bukan dari klaim klien. */
export function detectImageType(bytes: Uint8Array): ImageMediaType | null {
  const at = (i: number, ...sig: number[]) => sig.every((b, k) => bytes[i + k] === b);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return "image/gif";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return null;
}

/** Teks pengganti gambar untuk konteks yang hanya menerima teks. */
export function imagePlaceholder(count: number): string {
  return count > 0 ? `[${count} gambar dilampirkan]` : "";
}
