"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  LayoutDashboard,
  Package,
  Boxes,
  ClipboardList,
  FileText,
  CheckSquare,
  CreditCard,
  Truck,
  Users,
  Bell,
  BarChart3,
  Settings,
  LogOut,
  Menu,
  X,
  ExternalLink,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import type { AuthUser } from "@/components/AuthProvider";
import { BackButton } from "@/components/BackButton";
import {
  NOTIFICATIONS_UPDATED_EVENT,
  dispatchNewNotification,
} from "@/components/MarkNotificationsReadOnOpen";

const POLL_INTERVAL_MS = 10_000;

function getAdminBackFallback(pathname: string): string {
  if (pathname.startsWith("/admin/bookings/")) return "/admin/bookings";
  if (pathname.startsWith("/admin/quotations/")) return "/admin/quotations";
  if (pathname === "/admin/products/add") return "/admin/products";
  return "/admin/dashboard";
}

const NAV_ITEMS = [
  { href: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/inventory", label: "Inventory", icon: Boxes },
  { href: "/admin/bookings", label: "Booking Requests", icon: ClipboardList },
  { href: "/admin/quotations", label: "Quotation Requests", icon: FileText },
  { href: "/admin/bookings?view=approved", label: "Approved Bookings", icon: CheckSquare },
  { href: "/admin/payments", label: "Payments", icon: CreditCard },
  { href: "/admin/shipments", label: "Shipments", icon: Truck },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
  { href: "/admin/reports", label: "Reports", icon: BarChart3 },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [adminUser, setAdminUser] = useState<AuthUser | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const notifEpochRef = useRef(0);
  const initializedRef = useRef(false);
  const lastUnreadRef = useRef(0);
  const lastLatestIdRef = useRef<string | null>(null);

  const checkAdminNotifications = useCallback(
    async (allowAutoRefresh: boolean) => {
      const epochAtStart = notifEpochRef.current;
      try {
        const res = await fetch("/api/auth/me?portal=admin", {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!data) return;

        setAdminUser(data.user ?? null);
        if (!data.user || notifEpochRef.current !== epochAtStart) return;

        const nextUnread: number = Number(data.unreadNotifications ?? 0);
        const nextLatestId: string | null =
          typeof data.latestNotificationId === "string" ? data.latestNotificationId : null;

        if (!initializedRef.current) {
          initializedRef.current = true;
          lastUnreadRef.current = nextUnread;
          lastLatestIdRef.current = nextLatestId;
          setUnreadNotifications(nextUnread);
          return;
        }

        const hasNewNotification =
          (nextLatestId !== null && nextLatestId !== lastLatestIdRef.current) ||
          nextUnread > lastUnreadRef.current;

        lastUnreadRef.current = nextUnread;
        lastLatestIdRef.current = nextLatestId;
        setUnreadNotifications(nextUnread);

        if (allowAutoRefresh && hasNewNotification) {
          dispatchNewNotification("admin", {
            unread: nextUnread,
            latestNotificationId: nextLatestId,
          });
          toast.info("New admin notification received");
          router.refresh();
        }
      } catch {
        // Keep fallback label on transient errors
      }
    },
    [router]
  );

  useEffect(() => {
    checkAdminNotifications(false);
  }, [checkAdminNotifications, pathname]);

  useEffect(() => {
    if (pathname === "/admin/login") return;
    const poll = () => {
      if (document.visibilityState === "visible") {
        checkAdminNotifications(true);
      }
    };
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkAdminNotifications(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pathname, checkAdminNotifications]);

  useEffect(() => {
    function handleUpdated(e: Event) {
      const detail = (e as CustomEvent<{ portal?: string; unread?: number }>).detail;
      if (detail?.portal !== "admin") return;
      notifEpochRef.current += 1;
      if (typeof detail.unread === "number") {
        lastUnreadRef.current = detail.unread;
        setUnreadNotifications(detail.unread);
      }
    }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
  }, []);

  async function handleLogout(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ portal: "admin" }),
      });
    } catch {
      // Fall through to full reload redirect
    }
    window.location.assign("/admin/login");
  }

  return (
    <div className="admin-theme min-h-screen flex text-[#0b192c]">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#040a14]/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-gradient-to-b from-[#06111f] via-[#0b1d33] to-[#132f52] text-white flex flex-col shrink-0 transition-transform duration-200 border-r border-[#dfc18b]/25 overflow-hidden ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="relative h-[76px] px-5 border-b border-[#dfc18b]/15 flex items-center justify-between">
          <Link href="/admin/dashboard" onClick={() => setSidebarOpen(false)}>
            <BrandLogo inverted variant="sand" subtitle="admin console" size="sm" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-[#e6d5b4] hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="relative flex-1 overflow-y-auto px-3 py-4 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const baseHref = item.href.split("?")[0];
            const isExactApproved = item.href.includes("view=approved");
            const active =
              !isExactApproved &&
              (pathname === baseHref ||
                (baseHref !== "/admin/dashboard" && pathname.startsWith(`${baseHref}/`)));
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                onClick={() => setSidebarOpen(false)}
                className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-md text-[13.5px] transition-all ${
                  active
                    ? "bg-gradient-to-r from-[#dfc18b] to-[#c69c53] text-[#07111f] font-bold shadow-md shadow-[#030811]/40"
                    : "text-[#d5dfeb] hover:text-[#fffaf0] hover:bg-white/[0.09]"
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === "/admin/notifications" && unreadNotifications > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? "bg-[#07111f] text-[#dfc18b]" : "bg-[#dfc18b] text-[#07111f]"
                    }`}
                  >
                    {unreadNotifications}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="relative p-3 border-t border-[#dfc18b]/15 space-y-1">
          <Link
            href="/"
            className="flex items-center gap-3 px-3.5 py-2 rounded-md text-[13px] text-[#e6d5b4]/85 hover:text-[#fffaf0] hover:bg-white/[0.09]"
          >
            <ExternalLink className="w-4 h-4" />
            Customer Website
          </Link>
          <form method="POST" action="/api/auth/logout" onSubmit={handleLogout}>
            <input type="hidden" name="portal" value="admin" />
            <input type="hidden" name="returnTo" value="/admin/login" />
            <button
              type="submit"
              className="w-full flex items-center gap-3 px-3.5 py-2 rounded-md text-[13px] text-red-300 hover:text-red-200 hover:bg-red-500/10 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </form>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-[76px] bg-[#fffdf9]/85 backdrop-blur-xl border-b border-[#0b192c]/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 shadow-[0_2px_14px_-10px_rgba(11,25,44,0.2)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-md border border-[#0b192c]/15 text-[#0b192c]"
              aria-label="Open admin menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <BackButton
              fallbackHref={getAdminBackFallback(pathname)}
              label="Back"
              variant="light"
              className="!py-1.5 !px-2.5 sm:!px-3"
            />
            <div className="min-w-0">
              <h1 className="text-[19px] sm:text-[21px] font-semibold text-[#0b192c] truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="text-[12px] text-[#5a6a7d] truncate hidden sm:block">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {actions}
            <div className="hidden sm:block text-right">
              <p className="text-[13px] font-medium text-[#0b192c]">
                {adminUser?.fullName ?? "Administrator"}
              </p>
              <p className="text-[11px] uppercase tracking-wider text-[#8a6526] font-semibold">
                {adminUser?.role ?? "ADMIN"}
              </p>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1520px] w-full mx-auto animate-page-enter">
          {children}
        </main>
      </div>
    </div>
  );
}
