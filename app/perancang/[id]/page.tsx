import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChatShell } from "@/components/chat/chat-shell";
import { ChatView } from "@/components/chat/chat-view";
import { OutlinePanel } from "@/components/planner/outline-panel";
import { OutlineSheet } from "@/components/planner/outline-sheet";
import { getAIStatus } from "@/lib/ai";
import { AI_ERROR_CODES, userMessage } from "@/lib/ai/errors";
import { getPlanner } from "@/server/queries/planner";
import { toMessageDTO } from "@/server/queries/sessions";

export async function generateMetadata({ params }: PageProps<"/perancang/[id]">): Promise<Metadata> {
  const { id } = await params;
  const planner = await getPlanner(id);
  return { title: planner?.title ?? "Draf tidak ditemukan" };
}

/** Wawancara pembuat roadmap + panel kerangka. */
export default async function PlannerPage({ params, searchParams }: PageProps<"/perancang/[id]">) {
  const [{ id }, { gagal }] = await Promise.all([params, searchParams]);
  const planner = await getPlanner(id);
  if (!planner) notFound();

  const status = getAIStatus("perancang");
  const errorCode = AI_ERROR_CODES.find((c) => c === gagal);
  const unanswered = planner.messages.at(-1)?.role === "user";
  const initialError =
    errorCode && unanswered && status.ok
      ? userMessage(errorCode, { provider: status.provider, model: status.model, timeoutMs: status.timeoutMs })
      : null;

  const panel = (
    <OutlinePanel
      sessionId={planner.id}
      stage={planner.stage}
      outline={planner.outline}
      canOutline={planner.messages.some((m) => m.role === "assistant")}
      roadmapId={planner.roadmapId}
    />
  );

  return (
    <ChatShell
      header={
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Pembuat roadmap</p>
            <h1 className="truncate text-sm font-medium sm:text-base" title={planner.title}>
              {planner.title}
            </h1>
          </div>
          <OutlineSheet>{panel}</OutlineSheet>
        </div>
      }
    >
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <ChatView
            kind="perancang"
            key={planner.id}
            sessionId={planner.id}
            nodeTitle={planner.title}
            initialMessages={planner.messages.map((m) => toMessageDTO(m, m.attachments))}
            aiProblem={status.ok ? null : status.errors.join("; ")}
            initialError={initialError}
          />
        </div>
        <aside className="hidden w-96 shrink-0 overflow-y-auto border-l lg:block" aria-label="Kerangka roadmap">
          {panel}
        </aside>
      </div>
    </ChatShell>
  );
}
