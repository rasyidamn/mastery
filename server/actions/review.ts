"use server";

import { revalidatePath } from "next/cache";

import type { ActionResult } from "@/lib/action-result";
import { answerReview, prepareReviewQuestions, type ReviewResult } from "@/server/review-service";

// Aplikasi dipakai satu orang lewat Tailscale (SPEC §12), jadi tidak ada cek login di sini.

export async function prepareReviewAction(): Promise<ActionResult<{ created: number }>> {
  const r = await prepareReviewQuestions();
  revalidatePath("/", "layout");
  return r;
}

export async function answerReviewAction(itemId: string, answer: string | null): Promise<ActionResult<ReviewResult>> {
  const r = await answerReview({ itemId, answer });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
