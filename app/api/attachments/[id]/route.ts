import { isImageMediaType } from "@/lib/attachments";
import { getAttachment } from "@/server/queries/sessions";

/** GET /api/attachments/<id>: gambar lampiran pesan chat. */
export async function GET(_request: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  const { id } = await ctx.params;
  const file = await getAttachment(id);
  if (!file || !isImageMediaType(file.mediaType)) {
    return new Response("Lampiran tidak ditemukan.", { status: 404 });
  }
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mediaType,
      "Content-Length": String(file.data.length),
      // Isi lampiran tidak pernah berubah (ID baru untuk tiap gambar).
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
