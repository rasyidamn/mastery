import { listRoadmaps } from "@/server/queries/roadmaps";

import { RoadmapNavMenu } from "./roadmap-nav-menu";

/** Daftar roadmap di sidebar (server component, dibungkus Suspense di layout). */
export async function RoadmapNav() {
  const roadmaps = await listRoadmaps();
  return (
    <RoadmapNavMenu
      roadmaps={roadmaps.map((r) => ({ id: r.id, title: r.title, done: r.progress.done, total: r.progress.total }))}
    />
  );
}
