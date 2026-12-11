import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChatShell } from "@/components/chat/chat-shell";
import { ChatView } from "@/components/chat/chat-view";
import { SessionHeader } from "@/components/chat/session-header";
import { getAIStatus } from "@/lib/ai";
import { AI_ERROR_CODES, userMessage } from "@/lib/ai/errors";
import { getRoadmap, getNodeRoadmapId } from "@/server/queries/roadmaps";
import { getSessionWithMessages, toMessageDTO } from "@/server/queries/sessions";

export async function generateMetadata({ params }: PageProps<"/sesi/[id]">): Promise<Metadata> {
  const { id } = await params;
  const session = await getSessionWithMessages(id);
  return { title: session?.title ?? "Sesi tidak ditemukan" };
}

export default async function SessionPage({ params, searchParams }: PageProps<"/sesi/[id]">) {
  const [{ id }, { gagal }] = await Promise.all([params, searchParams]);
  const session = await getSessionWithMessages(id);
  if (!session?.nodeId) notFound();
  const roadmapId = await getNodeRoadmapId(session.nodeId);
  const roadmap = roadmapId ? await getRoadmap(roadmapId) : null;
  const node = roadmap?.nodesById[session.nodeId];
  if (!node) notFound();

  const status = getAIStatus("tutor");
  // ?gagal=<kode>: pesan pertama sesi baru gagal dijawab AI (lihat ChatView).
  const errorCode = AI_ERROR_CODES.find((c) => c === gagal);
  const unanswered = session.messages.at(-1)?.role === "user";
  const initialError =
    errorCode && unanswered && status.ok
      ? userMessage(errorCode, { provider: status.provider, model: status.model, timeoutMs: status.timeoutMs })
      : null;

  return (
    <ChatShell header={<SessionHeader
          node={node}
          title={session.title}
          outcomes={node.outcomes}
          sessionId={session.id}
          hasReply={session.messages.some((m) => m.role === "assistant")}
        />}>
      <ChatView
        // key: reset state bila berpindah ke sesi lain
        key={session.id}
        sessionId={session.id}
        nodeId={node.id}
        nodeTitle={node.title}
        initialMessages={session.messages.map((m) => toMessageDTO(m, m.attachments))}
        locked={
          node.access.locked
            ? "Prasyarat node ini belum dikuasai lagi. Riwayat tetap bisa dibaca; ganti ke mode bebas untuk melanjutkan."
            : null
        }
        aiProblem={status.ok ? null : status.errors.join("; ")}
        initialError={initialError}
      />
    </ChatShell>
  );
}
