"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import type { RoleName } from "@prisma/client";
import {
  NOTIFICATIONS_UPDATED_EVENT,
  dispatchNewNotification,
} from "@/components/MarkNotificationsReadOnOpen";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  phone?: string | null;
  companyName?: string | null;
  role: RoleName;
}

interface AuthContextValue {
  user: AuthUser | null;
  unreadNotifications: number;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

const POLL_INTERVAL_MS = 10_000;

const AuthContext = createContext<AuthContextValue>({
  user: null,
  unreadNotifications: 0,
  loading: false,
  refresh: async () => {},
  logout: async () => {},
});

export function AuthProvider({
  children,
  initialUser = null,
  initialUnread = 0,
}: {
  children: React.ReactNode;
  initialUser?: AuthUser | null;
  initialUnread?: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [unreadNotifications, setUnreadNotifications] = useState(initialUnread);
  const [loading, setLoading] = useState(false);
  const notifEpochRef = useRef(0);
  const initializedRef = useRef(false);
  const lastUnreadRef = useRef(initialUnread);
  const lastLatestIdRef = useRef<string | null>(null);
  const lastUserIdRef = useRef<string | null>(initialUser?.id ?? null);

  const checkSessionAndNotifications = useCallback(
    async (allowAutoRefresh: boolean) => {
      const epochAtStart = notifEpochRef.current;
      try {
        const res = await fetch("/api/auth/me?portal=customer", {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) {
          if (res.status === 401) {
            setUser(null);
            setUnreadNotifications(0);
            lastUserIdRef.current = null;
            initializedRef.current = false;
            lastLatestIdRef.current = null;
            lastUnreadRef.current = 0;
          }
          return;
        }
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) {
          return;
        }
        const data = await res.json();
        const nextUser: AuthUser | null = data.user ?? null;
        const nextUnread: number = Number(data.unreadNotifications ?? 0);
        const nextLatestId: string | null =
          typeof data.latestNotificationId === "string" ? data.latestNotificationId : null;

        setUser(nextUser);

        if (!nextUser) {
          setUnreadNotifications(0);
          lastUserIdRef.current = null;
          initializedRef.current = false;
          lastLatestIdRef.current = null;
          lastUnreadRef.current = 0;
          return;
        }

        const userChanged = lastUserIdRef.current !== nextUser.id;
        if (userChanged || !initializedRef.current) {
          lastUserIdRef.current = nextUser.id;
          initializedRef.current = true;
          lastLatestIdRef.current = nextLatestId;
          lastUnreadRef.current = nextUnread;
          if (notifEpochRef.current === epochAtStart) {
            setUnreadNotifications(nextUnread);
          }
          return;
        }

        if (notifEpochRef.current !== epochAtStart) {
          return;
        }

        const hasNewNotification =
          (nextLatestId !== null && nextLatestId !== lastLatestIdRef.current) ||
          nextUnread > lastUnreadRef.current;

        lastLatestIdRef.current = nextLatestId;
        lastUnreadRef.current = nextUnread;
        setUnreadNotifications(nextUnread);

        if (allowAutoRefresh && hasNewNotification) {
          dispatchNewNotification("customer", {
            unread: nextUnread,
            latestNotificationId: nextLatestId,
          });
          toast.info("New notification received");
          router.refresh();
        }
      } catch {
        // Preserve SSR-hydrated user on transient network/proxy errors
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  const refresh = useCallback(async () => {
    await checkSessionAndNotifications(false);
  }, [checkSessionAndNotifications]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portal: "customer" }),
    });
    setUser(null);
    setUnreadNotifications(0);
    lastUserIdRef.current = null;
    initializedRef.current = false;
    lastLatestIdRef.current = null;
    lastUnreadRef.current = 0;
  }, []);

  useEffect(() => {
    if (pathname.startsWith("/admin")) return;
    checkSessionAndNotifications(false);
  }, [checkSessionAndNotifications, pathname]);

  useEffect(() => {
    if (pathname.startsWith("/admin") || !user) return;
    const poll = () => {
      if (document.visibilityState === "visible") {
        checkSessionAndNotifications(true);
      }
    };
    const timer = window.setInterval(poll, POLL_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkSessionAndNotifications(true);
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pathname, user, checkSessionAndNotifications]);

  useEffect(() => {
    function handleUpdated(e: Event) {
      const detail = (e as CustomEvent<{ portal?: string; unread?: number }>).detail;
      if (detail?.portal !== "customer") return;
      notifEpochRef.current += 1;
      if (typeof detail.unread === "number") {
        lastUnreadRef.current = detail.unread;
        setUnreadNotifications(detail.unread);
      } else {
        refresh();
      }
    }
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdated);
  }, [refresh]);

  return (
    <AuthContext.Provider value={{ user, unreadNotifications, loading, refresh, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
