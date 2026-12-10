"use client";

import { ChartColumn, ClipboardCheck, FileUp, GraduationCap, House, NotebookText, RotateCcw, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";

const NAV_ITEMS = [
  { href: "/", label: "Beranda", icon: House, exact: true },
  { href: "/review", label: "Review", icon: RotateCcw, exact: true },
  { href: "/catatan", label: "Catatan", icon: NotebookText, exact: true },
  { href: "/bukti", label: "Riwayat uji", icon: ClipboardCheck, exact: true },
  { href: "/pemakaian", label: "Pemakaian", icon: ChartColumn, exact: true },
  { href: "/roadmap/impor", label: "Impor roadmap", icon: FileUp, exact: true },
] as const;

function NavItems({ pathname }: { pathname: string | null }) {
  const { setOpenMobile } = useSidebar();
  return (
    <SidebarMenu>
      {NAV_ITEMS.map((item) => {
        const active =
          pathname !== null &&
          ("exact" in item && item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`));
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton asChild isActive={active}>
              <Link href={item.href} onClick={() => setOpenMobile(false)}>
                <item.icon />
                <span>{item.label}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function ActiveNavItems() {
  return <NavItems pathname={usePathname()} />;
}

export function AppSidebar({ footer, roadmaps }: { footer?: ReactNode; roadmaps?: ReactNode }) {
  const { setOpenMobile } = useSidebar();
  return (
    <Sidebar>
      <SidebarHeader className="gap-3">
        <Link href="/" className="flex items-center gap-2.5 px-2 pt-1.5" onClick={() => setOpenMobile(false)}>
          <span className="flex size-8 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/70 text-primary-foreground shadow-sm">
            <GraduationCap className="size-4" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-semibold tracking-tight">Mastery</span>
            <span className="text-xs text-muted-foreground">Belajar berbasis roadmap</span>
          </span>
        </Link>
        <Button asChild variant="outline" className="h-9 justify-start gap-2 rounded-lg bg-background shadow-xs">
          <Link href="/roadmap/baru" onClick={() => setOpenMobile(false)}>
            <Sparkles />
            Roadmap baru
          </Link>
        </Button>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            {/* usePathname butuh Suspense; fallback = menu tanpa penanda aktif */}
            <Suspense fallback={<NavItems pathname={null} />}>
              <ActiveNavItems />
            </Suspense>
          </SidebarGroupContent>
        </SidebarGroup>
        {roadmaps ? (
          <SidebarGroup>
            <SidebarGroupLabel>Roadmap</SidebarGroupLabel>
            <SidebarGroupContent>{roadmaps}</SidebarGroupContent>
          </SidebarGroup>
        ) : null}
      </SidebarContent>
      <SidebarFooter>
        <div className="flex items-end gap-1">
          <div className="min-w-0 flex-1">{footer}</div>
          <ThemeToggle />
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
