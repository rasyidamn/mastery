import type { z } from "zod";

import { AIError, type AIErrorContext, userMessage } from "./errors";

/**
 * Ambil objek JSON dari jawaban teks AI (boleh dibungkus ```json … ``` atau ada teks di sekitarnya),
 * lalu validasi dengan skema Zod. Melempar AIError("invalid_output") bila gagal.
 */
export function parseJsonFromText<T>(text: string, schema: z.ZodType<T>, ctx: AIErrorContext): T {
  const candidates: string[] = [];
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1]);
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) candidates.push(text.slice(start, end + 1));

  let lastProblem = "Tidak ada objek JSON di jawaban AI";
  for (const candidate of candidates) {
    let data: unknown;
    try {
      data = JSON.parse(candidate);
    } catch (e) {
      lastProblem = `JSON tidak valid: ${(e as Error).message}`;
      continue;
    }
    const parsed = schema.safeParse(data);
    if (parsed.success) return parsed.data;
    lastProblem = `JSON tidak sesuai skema: ${parsed.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ")}`;
  }
  throw new AIError("invalid_output", userMessage("invalid_output", ctx), lastProblem);
}
