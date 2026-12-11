"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";

export function RoadmapNavMenu({ roadmaps }: { roadmaps: { id: string; title: string; done: number; total: number }[] }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();

  if (!roadmaps.length) {
    return <p className="px-2 py-1 text-xs text-sidebar-foreground/60">Belum ada roadmap.</p>;
  }

  return (
    <SidebarMenu>
      {roadmaps.map((r) => (
        <SidebarMenuItem key={r.id}>
          <SidebarMenuButton asChild size="sm" isActive={pathname === `/roadmap/${r.id}`} title={r.title} className="pr-12">
            <Link href={`/roadmap/${r.id}`} onClick={() => setOpenMobile(false)}>
              <span className="truncate">{r.title}</span>
            </Link>
          </SidebarMenuButton>
          {/* Lencana diletakkan absolut di kanan; pr-12 di tombol menyisakan tempat untuknya. */}
          <SidebarMenuBadge className="tabular-nums">
            {r.done}/{r.total}
          </SidebarMenuBadge>
        </SidebarMenuItem>
      ))}
    </SidebarMenu>
  );
}
