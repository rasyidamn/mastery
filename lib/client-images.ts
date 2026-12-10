"use client";

import {
  isImageMediaType,
  MAX_IMAGE_BYTES,
  MAX_IMAGE_DIMENSION,
  type ImageMediaType,
} from "@/lib/attachments";

/** Gambar yang sudah disiapkan di composer, belum terkirim. */
export type PendingImage = {
  id: string;
  mediaType: ImageMediaType;
  blob: Blob;
  /** blob: URL untuk pratinjau; dilepas (revoke) saat tidak dipakai lagi. */
  previewUrl: string;
};

export class ImageError extends Error {}

const MB = 1024 * 1024;

// Bukan crypto.randomUUID(): fungsi itu tidak ada di http:// selain localhost (dibuka dari PC lain via IP).
let seq = 0;
const nextId = () => `img-${Date.now().toString(36)}-${(seq++).toString(36)}`;

function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Siapkan gambar dari tempel / seret / pilih file. Gambar besar dikecilkan
 * (sisi terpanjang ≤ MAX_IMAGE_DIMENSION) agar ringan dikirim; GIF dibiarkan apa adanya.
 */
export async function prepareImage(file: File): Promise<PendingImage> {
  if (!isImageMediaType(file.type)) {
    throw new ImageError("Hanya gambar PNG, JPEG, WebP, atau GIF yang didukung.");
  }

  let blob: Blob = file;
  let mediaType: ImageMediaType = file.type;

  if (mediaType !== "image/gif") {
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new ImageError("Gambar tidak bisa dibaca.");
    });
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height));
    if (scale < 1 || file.size > MAX_IMAGE_BYTES) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Format asli dulu (PNG menjaga teks screenshot tetap tajam); bila masih terlalu besar, JPEG.
      let out = await encode(canvas, mediaType, 0.9);
      if (!out || out.size > MAX_IMAGE_BYTES) {
        out = await encode(canvas, "image/jpeg", 0.85);
        mediaType = "image/jpeg";
      }
      if (out) blob = out;
    }
    bitmap.close();
  }

  if (blob.size > MAX_IMAGE_BYTES) {
    throw new ImageError(`Gambar terlalu besar (maks. ${MAX_IMAGE_BYTES / MB} MB).`);
  }
  return { id: nextId(), mediaType, blob, previewUrl: URL.createObjectURL(blob) };
}

/** Blob → base64 tanpa awalan data: URL. */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).slice(String(reader.result).indexOf(",") + 1));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** File gambar dari clipboard / drag-drop / input file. */
export function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
}
