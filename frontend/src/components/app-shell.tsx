"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BarChart3,
  Camera,
  FileSearch,
  History,
  LayoutDashboard,
  Network,
  RefreshCw,
  Sparkles,
  Wifi,
  WifiOff,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { checkBackendHealth } from "@/lib/api/nemroad";
import type { BackendHealthStatus } from "@/types/nemroad";

const NAV_ITEMS = [
  {
    title: "Overview",
    href: "/advance",
    icon: LayoutDashboard,
    subtitle: "Ringkasan sistem & riwayat terkini",
  },
  {
    title: "AI Detection",
    href: "/advance/detect",
    icon: Camera,
    subtitle: "Unggah foto atau capture kamera",
  },
  {
    title: "Detection Results",
    href: "/advance/results",
    icon: FileSearch,
    subtitle: "Inspeksi bounding box & kelas",
  },
  {
    title: "Clustering Analysis",
    href: "/advance/clustering",
    icon: Network,
    subtitle: "Pola kerusakan K-Means & PCA",
  },
  {
    title: "Analytics",
    href: "/advance/analytics",
    icon: BarChart3,
    subtitle: "Metrik evaluasi YOLO & dataset",
  },
  {
    title: "History",
    href: "/advance/history",
    icon: History,
    subtitle: "Daftar analisis tersimpan",
  },
];

export function RoadMarkLogo() {
  return (
    <svg
      viewBox="0 0 28 28"
      className="size-7 shrink-0"
      aria-hidden="true"
      fill="none"
    >
      <rect width="28" height="28" rx="6" fill="#141A24" />
      <path d="M9.5 23L12 5H16L18.5 23H9.5Z" fill="#2A3342" />
      <path
        d="M14 7.5V10.5M14 13.5V16.5M14 19.5V22"
        stroke="#D97706"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <rect
        x="4.5"
        y="8"
        width="19"
        height="12"
        rx="2"
        stroke="#F59E0B"
        strokeWidth="1.2"
        strokeDasharray="3 2"
      />
    </svg>
  );
}

function SidebarNavLinks({ activePathname }: { activePathname: string | null }) {
  return (
    <SidebarMenu>
      {NAV_ITEMS.map((item) => {
        const isActive =
          activePathname !== null &&
          (item.href === "/advance"
            ? activePathname === "/advance"
            : activePathname.startsWith(item.href));
        const Icon = item.icon;
        return (
          <SidebarMenuItem key={item.href}>
            <SidebarMenuButton
              isActive={isActive}
              tooltip={item.title}
              render={<Link href={item.href} />}
            >
              <Icon />
              <span>{item.title}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        );
      })}
    </SidebarMenu>
  );
}

function SidebarNavMenu() {
  const pathname = usePathname();
  return <SidebarNavLinks activePathname={pathname} />;
}

function HeaderNavTitle() {
  const pathname = usePathname();
  const activeNav =
    NAV_ITEMS.find((item) =>
      item.href === "/advance"
        ? pathname === "/advance"
        : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-w-0 flex-col">
      <span className="truncate text-sm font-semibold text-foreground md:text-base">
        {activeNav.title}
      </span>
      <span className="hidden truncate text-xs text-muted-foreground sm:block">
        {activeNav.subtitle}
      </span>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = React.useState<BackendHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = React.useState(false);

  const runHealthCheck = React.useCallback((signal?: AbortSignal) => {
    checkBackendHealth(signal).then(setHealth).catch(() => {});
  }, []);

  const handleManualHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      const next = await checkBackendHealth();
      setHealth(next);
    } finally {
      setCheckingHealth(false);
    }
  };

  React.useEffect(() => {
    const controller = new AbortController();
    runHealthCheck(controller.signal);

    const onFocus = () => runHealthCheck(controller.signal);
    window.addEventListener("focus", onFocus);
    const interval = window.setInterval(() => runHealthCheck(controller.signal), 12000);

    return () => {
      controller.abort();
      window.removeEventListener("focus", onFocus);
      window.clearInterval(interval);
    };
  }, [runHealthCheck]);

  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader className="px-3 py-3.5">
          <Link
            href="/advance"
            className="flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RoadMarkLogo />
            <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
              <span className="truncate text-sm font-bold tracking-tight text-foreground">
                NEMROAD
              </span>
              <span className="truncate text-[11px] text-muted-foreground">
                Advance Workbench
              </span>
            </div>
          </Link>
        </SidebarHeader>

        <Separator />

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Modul Inspeksi</SidebarGroupLabel>
            <SidebarGroupContent>
              <React.Suspense
                fallback={<SidebarNavLinks activePathname={null} />}
              >
                <SidebarNavMenu />
              </React.Suspense>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter className="p-3 group-data-[collapsible=icon]:hidden">
          <div className="flex flex-col gap-2 rounded-lg border bg-muted/50 p-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-foreground">AI Engine</span>
              <div className="flex items-center gap-1">
                {health?.connected ? (
                  <Badge variant="secondary" className="gap-1">
                    <Wifi className="size-3" />
                    Terhubung
                  </Badge>
                ) : (
                  <Badge variant="outline" className="gap-1 text-muted-foreground">
                    <WifiOff className="size-3" />
                    Preview FE
                  </Badge>
                )}
                <button
                  type="button"
                  onClick={handleManualHealthCheck}
                  title="Cek ulang koneksi FastAPI"
                  aria-label="Cek ulang koneksi FastAPI"
                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RefreshCw
                    className={checkingHealth ? "size-3 animate-spin" : "size-3"}
                  />
                </button>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {health?.connected
                ? "FastAPI siap menjalankan inferensi YOLO & K-Means."
                : "Backend FastAPI belum aktif. Fitur input gambar, kamera, dan kanvas UI tetap siap diuji."}
            </p>
          </div>
        </SidebarFooter>

        <SidebarRail />
      </Sidebar>

      <SidebarInset className="min-w-0 overflow-x-clip">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b bg-card/95 px-4 backdrop-blur-sm md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <SidebarTrigger />
            <Separator orientation="vertical" className="h-5" />
            <React.Suspense
              fallback={
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-foreground md:text-base">
                    NEMROAD
                  </span>
                  <span className="hidden truncate text-xs text-muted-foreground sm:block">
                    Workbench Deteksi & Clustering Kerusakan Jalan
                  </span>
                </div>
              }
            >
              <HeaderNavTitle />
            </React.Suspense>
          </div>

          <div className="flex items-center gap-2">
            <Badge
              variant="outline"
              className="hidden gap-1.5 font-mono text-[11px] md:inline-flex"
            >
              <Activity className="size-3 text-amber-600" />
              <span>RDD2022 Multi-Country (4 Kelas)</span>
            </Badge>
            <Button
              variant="outline"
              size="sm"
              render={<Link href="/" />}
              nativeButton={false}
            >
              <Sparkles className="size-3.5" />
              Mode Sederhana
            </Button>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 md:p-6">
          <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
            {children}
          </div>
        </main>
      </SidebarInset>
    </SidebarProvider>
  );
}
