"use client";

import { useEffect, useRef } from "react";

export const NOTIFICATIONS_UPDATED_EVENT = "ipixel:notifications-updated";
export const NEW_NOTIFICATION_EVENT = "ipixel:new-notification";

export function dispatchNotificationsUpdated(portal: "admin" | "customer", unread: number) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, {
      detail: { portal, unread },
    })
  );
}

export function dispatchNewNotification(
  portal: "admin" | "customer",
  detail?: { unread?: number; latestNotificationId?: string | null }
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(NEW_NOTIFICATION_EVENT, {
      detail: { portal, ...detail },
    })
  );
}

export function MarkNotificationsReadOnOpen({
  portal,
  hasUnread,
}: {
  portal: "admin" | "customer";
  hasUnread: boolean;
}) {
  const ranRef = useRef(false);

  useEffect(() => {
    if (!hasUnread || ranRef.current) return;
    ranRef.current = true;

    let cancelled = false;
    fetch(`/api/notifications/read-all?portal=${portal}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ portal }),
    })
      .then((res) => {
        if (!res.ok || cancelled) return;
        dispatchNotificationsUpdated(portal, 0);
      })
      .catch(() => {
        // Leave badge unchanged on transient network failure
      });

    return () => {
      cancelled = true;
    };
  }, [portal, hasUnread]);

  return null;
}
