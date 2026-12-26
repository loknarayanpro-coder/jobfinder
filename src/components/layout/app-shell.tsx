"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Compass,
  Bot,
  KanbanSquare,
  FileText,
  Mail,
  GraduationCap,
  BarChart3,
  Plug,
  Settings,
  ShieldCheck,
  Bell,
  LogOut,
  Menu,
  X,
  BriefcaseBusiness,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/jobs", label: "Discover Jobs", icon: Compass },
  { href: "/agent", label: "AI Job Agent", icon: Bot },
  { href: "/applications", label: "My Applications", icon: KanbanSquare },
  { href: "/resumes", label: "Resume Studio", icon: FileText },
  { href: "/cover-letters", label: "Cover Letters", icon: Mail },
  { href: "/interviews", label: "Interview Prep", icon: GraduationCap },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/integrations", label: "Integrations", icon: Plug },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  children,
  title,
  subtitle,
  actions,
}: {
  children: React.ReactNode;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userEmail, setUserEmail] = useState<string>("");

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch("/api/notifications", { signal: controller.signal }).then((r) =>
        r.ok ? r.json() : null
      ),
      fetch("/api/profile", { signal: controller.signal }).then((r) =>
        r.ok ? r.json() : null
      ),
    ])
      .then(([notifData, profileData]) => {
        if (notifData) {
          setNotifications(notifData.notifications ?? []);
          setUnreadCount(notifData.unreadCount ?? 0);
        }
        if (profileData) {
          setIsAdmin(Boolean(profileData.isAdmin));
          setUserEmail(profileData.profile?.email || "");
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const handleSignOut = async () => {
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    router.push("/login");
    router.refresh();
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    setUnreadCount(0);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#fafbfc]">
      <div className="flex h-16 items-center gap-2.5 border-b border-[#e5e7eb] px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0e1013] text-white">
          <BriefcaseBusiness className="h-4 w-4" />
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-bold tracking-tight text-[#111214]">
            AI Job Hunter
          </span>
          <span className="text-[11px] text-[#6b7280]">Career SaaS</span>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                active
                  ? "bg-[#e3f7ee] text-[#065f46] border border-[#bbf0da]"
                  : "text-[#4b5563] hover:bg-[#f1f3f6] hover:text-[#111214] border border-transparent"
              )}
            >
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  active ? "text-[#059669]" : "text-[#8b929c]"
                )}
              />
              {item.label}
            </Link>
          );
        })}

        {isAdmin && (
          <div className="pt-4 mt-4 border-t border-[#e5e7eb]">
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                pathname.startsWith("/admin")
                  ? "bg-[#0e1013] text-white"
                  : "text-[#4b5563] hover:bg-[#f1f3f6] hover:text-[#111214]"
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              Admin Panel
            </Link>
          </div>
        )}
      </nav>

      <div className="border-t border-[#e5e7eb] p-3 space-y-2">
        {userEmail && (
          <p className="truncate px-2 text-xs text-[#6b7280]">{userEmail}</p>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={handleSignOut}
          className="w-full justify-start gap-2.5 text-[#4b5563] hover:text-[#111214]"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-[#f5f6f8] text-[#111214]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-[#e5e7eb] bg-[#fafbfc] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/35 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative h-full w-64 border-r border-[#e5e7eb] bg-[#fafbfc]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-4 rounded-md p-1.5 text-[#6b7280] hover:text-[#111214]"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="lg:pl-60 flex min-h-[100dvh] flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#e5e7eb] bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#d1d5db] bg-white p-1.5 text-[#111214] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold tracking-tight text-[#111214] sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-[#6b7280] sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {actions}
            <div className="relative">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </Button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#e5e7eb] bg-white p-3 shadow-xl">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#111214]">
                      Notifications
                    </span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllRead}
                        className="text-xs font-medium text-emerald-700 hover:underline"
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#6b7280]">
                        No notifications yet.
                      </p>
                    ) : (
                      notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            "rounded-xl border p-2.5 text-xs",
                            n.is_read
                              ? "border-[#e5e7eb] bg-[#f8f9fb] text-[#5b616b]"
                              : "border-emerald-200 bg-[#eefaf4] text-[#111214]"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#111214]">
                              {n.title}
                            </span>
                            {!n.is_read && <Badge variant="default">New</Badge>}
                          </div>
                          <p className="mt-1 text-[#5b616b] leading-relaxed">
                            {n.message}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1400px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
