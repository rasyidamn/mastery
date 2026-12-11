import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ChatShell } from "@/components/chat/chat-shell";
import { ChatView } from "@/components/chat/chat-view";
import { SessionHeader } from "@/components/chat/session-header";
import { getAIStatus } from "@/lib/ai";
import { tutorSuggestions } from "@/lib/tutor-suggestions";
import { getNodeRoadmapId, getRoadmap } from "@/server/queries/roadmaps";

async function load(id: string) {
  const roadmapId = await getNodeRoadmapId(id);
  const roadmap = roadmapId ? await getRoadmap(roadmapId) : null;
  return roadmap?.nodesById[id] ?? null;
}

export async function generateMetadata({ params }: PageProps<"/node/[id]/belajar">): Promise<Metadata> {
  const { id } = await params;
  const node = await load(id);
  return { title: node ? `Belajar: ${node.title}` : "Node tidak ditemukan" };
}

/** Sesi belajar baru. Sesi baru tersimpan saat pesan pertama dikirim (URL lalu menjadi /sesi/<id>). */
export default async function NewSessionPage({ params }: PageProps<"/node/[id]/belajar">) {
  const { id } = await params;
  const node = await load(id);
  if (!node) notFound();
  const status = getAIStatus("tutor");

  return (
    <ChatShell header={<SessionHeader node={node} title="Sesi baru" outcomes={node.outcomes} />}>
      <ChatView
        key={`baru-${node.id}`}
        sessionId={null}
        nodeId={node.id}
        nodeTitle={node.title}
        initialMessages={[]}
        suggestions={tutorSuggestions(node.title, node.outcomes[0]?.statement)}
        locked={node.access.locked ? "Kuasai dulu prasyaratnya, atau ganti roadmap ke mode bebas." : null}
        aiProblem={status.ok ? null : status.errors.join("; ")}
      />
    </ChatShell>
  );
}
