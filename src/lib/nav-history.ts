"use client";

const CUSTOMER_STORAGE_KEY = "ipixel_nav_history_customer_v2";
const ADMIN_STORAGE_KEY = "ipixel_nav_history_admin_v2";
const MAX_STACK = 40;

type Portal = "customer" | "admin";

const memoryStacks: Record<Portal, string[]> = {
  customer: [],
  admin: [],
};

function getPathname(url: string): string {
  return (url.split("?")[0] || "").split("#")[0] || "/";
}

export function isHomeUrl(url: string): boolean {
  const pathname = getPathname(url);
  return pathname === "/" || pathname === "/admin/dashboard" || pathname === "/admin";
}

function getPortalFromUrl(url: string): Portal {
  const pathname = getPathname(url);
  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    return "admin";
  }
  return "customer";
}

function getStorageKey(portal: Portal): string {
  return portal === "admin" ? ADMIN_STORAGE_KEY : CUSTOMER_STORAGE_KEY;
}

function readStack(portal: Portal): string[] {
  if (typeof window === "undefined") return memoryStacks[portal];
  try {
    const raw = window.sessionStorage.getItem(getStorageKey(portal));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
        memoryStacks[portal] = parsed;
        return parsed;
      }
    }
  } catch {
    // sessionStorage may be blocked in sandboxed iframes; fall back to memoryStacks
  }
  return memoryStacks[portal];
}

function writeStack(portal: Portal, stack: string[]) {
  const trimmed = stack.slice(-MAX_STACK);
  memoryStacks[portal] = trimmed;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(getStorageKey(portal), JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

export function getCurrentRelativeUrl(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`;
}

export function recordNavigationUrl(url: string) {
  if (!url || !url.startsWith("/")) return;
  const portal = getPortalFromUrl(url);

  // Reaching a home page resets that portal's stack so Back can never loop past Home
  if (isHomeUrl(url)) {
    writeStack(portal, [url]);
    return;
  }

  const stack = readStack(portal);
  if (stack[stack.length - 1] === url) return;

  // If this URL already appeared earlier in the stack, truncate to it instead of creating a cycle
  const existingIdx = stack.lastIndexOf(url);
  if (existingIdx !== -1) {
    writeStack(portal, stack.slice(0, existingIdx + 1));
    return;
  }

  writeStack(portal, [...stack, url]);
}

/**
 * Update the top of the history stack when filters change via history.replaceState
 * so clicking Back after opening a detail page returns to the filtered URL.
 */
export function replaceCurrentNavigationUrl(url: string) {
  if (!url || !url.startsWith("/")) return;
  const portal = getPortalFromUrl(url);
  if (isHomeUrl(url)) {
    writeStack(portal, [url]);
    return;
  }
  const stack = readStack(portal);
  if (stack.length === 0) {
    writeStack(portal, [url]);
    return;
  }
  const next = [...stack];
  next[next.length - 1] = url;
  writeStack(portal, next);
}

/**
 * Pops the current entry and returns the previous in-app URL for the same portal,
 * or null if at Home or no previous page exists.
 */
export function popPreviousNavigationUrl(currentUrl: string): string | null {
  const portal = getPortalFromUrl(currentUrl);

  // Never navigate back once the user has reached a home page
  if (isHomeUrl(currentUrl)) {
    writeStack(portal, [currentUrl]);
    return null;
  }

  const stack = [...readStack(portal)];

  // Remove trailing entries that match the current URL
  while (stack.length > 0 && stack[stack.length - 1] === currentUrl) {
    stack.pop();
  }

  const prev = stack[stack.length - 1] ?? null;
  writeStack(portal, stack);
  return prev && prev !== currentUrl ? prev : null;
}

export function getNavigationHistoryLength(url?: string): number {
  const portal = getPortalFromUrl(url ?? getCurrentRelativeUrl());
  return readStack(portal).length;
}

