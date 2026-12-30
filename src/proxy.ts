import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import {
  ADMIN_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getSessionSecretKey,
} from "@/lib/auth";

const ADMIN_ROLES = new Set(["ADMIN", "SUPER_ADMIN", "WAREHOUSE", "ACCOUNTS", "TECH_OPS"]);

function redirectTo(request: NextRequest, path: string): NextResponse {
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    request.nextUrl.protocol.replace(":", "") ||
    "http";

  const targetUrl = host ? new URL(path, `${proto}://${host}`) : new URL(path, request.url);
  return NextResponse.redirect(targetUrl, 307);
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Protect /admin/* pages (except /admin/login)
  const isAdminPage = pathname.startsWith("/admin") && pathname !== "/admin/login";
  const isCustomerPrivatePage =
    pathname.startsWith("/my-bookings") ||
    pathname.startsWith("/notifications") ||
    pathname.startsWith("/profile");

  if (!isAdminPage && !isCustomerPrivatePage) {
    return NextResponse.next();
  }

  const cookieName = isAdminPage ? ADMIN_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
  const token = request.cookies.get(cookieName)?.value;
  const nextTarget = `${pathname}${search}`;

  if (!token) {
    if (isAdminPage) {
      return redirectTo(request, `/admin/login?next=${encodeURIComponent(nextTarget)}`);
    }
    return redirectTo(request, `/login?next=${encodeURIComponent(nextTarget)}`);
  }

  try {
    const secretKey = await getSessionSecretKey();
    const { payload } = await jwtVerify(token, secretKey);
    const role = typeof payload.role === "string" ? payload.role : "";

    if (isAdminPage && !ADMIN_ROLES.has(role)) {
      return redirectTo(request, `/admin/login?next=${encodeURIComponent(nextTarget)}`);
    }

    return NextResponse.next();
  } catch {
    const target = isAdminPage ? "/admin/login" : "/login";
    return redirectTo(request, `${target}?next=${encodeURIComponent(nextTarget)}`);
  }
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/my-bookings/:path*",
    "/notifications/:path*",
    "/profile/:path*",
  ],
};
