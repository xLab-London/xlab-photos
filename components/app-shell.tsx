"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  CalendarDays,
  FolderOpen,
  Images,
  LayoutDashboard,
  ListChecks,
  Loader,
  LogOut,
  Menu,
  Settings,
  Star,
  Upload,
  Users,
  Trash2,
  Import,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useT } from "@/components/use-t";
import { useData } from "@/components/data-provider";
import { useAuth } from "@/components/auth/auth-provider";
import { signOutAction } from "@/lib/actions/users";

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  badge?: "review";
  adminOnly?: boolean;
}

const NAV_GROUPS: { items: NavItem[] }[] = [
  {
    items: [{ href: "/", label: "Home", icon: LayoutDashboard }],
  },
  {
    items: [
      { href: "/photos", label: "Files", icon: Images },
      { href: "/events", label: "Events", icon: CalendarDays },
      { href: "/collections", label: "Albums", icon: FolderOpen },
      { href: "/favourites", label: "Favourites", icon: Star },
    ],
  },
  {
    items: [
      { href: "/upload", label: "Upload", icon: Upload, adminOnly: true },
      { href: "/import", label: "Import", icon: Import, adminOnly: true },
      { href: "/trash", label: "Trash", icon: Trash2, adminOnly: true },
    ],
  },
  {
    items: [
      {
        href: "/review",
        label: "Review",
        icon: ListChecks,
        badge: "review",
        adminOnly: true,
      },
      {
        href: "/processing",
        label: "Processing",
        icon: Loader,
        adminOnly: true,
      },
      { href: "/activity", label: "Activity", icon: Activity, adminOnly: true },
    ],
  },
  {
    items: [
      { href: "/users", label: "Users", icon: Users, adminOnly: true },
      { href: "/settings", label: "Settings", icon: Settings, adminOnly: true },
    ],
  },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const t = useT();
  const { reviewCount, preferences } = useData();
  const { isAdmin, profile, edition, workspaceRole } = useAuth();

  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <nav className="flex flex-1 flex-col gap-6 px-3 py-4">
      {NAV_GROUPS.map((group, gi) => {
        const items = group.items.filter(
          (item) =>
            (edition === "cloud" || item.href !== "/users") &&
            (item.href !== "/events" || preferences.eventsEnabled) &&
            (!item.adminOnly || isAdmin),
        );
        if (items.length === 0) return null;
        return (
          <div key={gi} className="flex flex-col gap-0.5">
            {items.map((item) => {
              const active = isActive(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  className={cn(
                    "group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-sidebar-accent text-sidebar-accent-foreground"
                      : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                  )}
                >
                  <Icon
                    className={cn("size-4 shrink-0", active && "text-brand")}
                  />
                  <span className="flex-1">{t(item.label)}</span>
                  {item.badge === "review" && reviewCount > 0 && (
                    <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold leading-none text-brand-foreground">
                      {reviewCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        );
      })}

      <div className="mt-auto space-y-2 border-t border-sidebar-border pt-3">
        <div className="px-3 text-[11px] text-muted-foreground">
          <div className="truncate font-medium text-foreground">
            {profile.email}
          </div>
          {edition === "cloud" && (
            <div className="capitalize">
              {t(
                workspaceRole === "owner"
                  ? "Owner"
                  : workspaceRole === "admin"
                    ? "Administrator"
                    : "Member",
              )}
            </div>
          )}
        </div>
        <form action={signOutAction}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground"
          >
            <LogOut className="size-4 shrink-0" />
            {t("Sign out")}
          </button>
        </form>
      </div>
    </nav>
  );
}

function Brand() {
  const t = useT();
  return (
    <Link href="/" className="flex items-center gap-2.5 px-5 py-4">
      <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Images className="size-4" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-semibold tracking-tight">
          xLab Photos
        </span>
        <span className="text-[11px] text-muted-foreground">
          {t("Photo archive")}
        </span>
      </span>
    </Link>
  );
}

export function AppShell({
  children,
  workspaceSelector,
}: {
  children: ReactNode;
  workspaceSelector?: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const t = useT();

  return (
    <div className="flex min-h-screen w-full bg-background">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <Brand />
        {workspaceSelector}
        <NavLinks />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-border bg-background px-4 py-3 lg:hidden">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger
              render={
                <Button variant="outline" size="icon" className="size-9" />
              }
            >
              <Menu className="size-4" />
              <span className="sr-only">{t("Open menu")}</span>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetTitle className="sr-only">{t("Navigation")}</SheetTitle>
              <Brand />
              {workspaceSelector}
              <NavLinks onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          <span className="text-sm font-semibold">xLab Photos</span>
        </header>

        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </div>
  );
}
