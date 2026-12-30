import { NextResponse } from "next/server";
import {
  ADMIN_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
} from "@/lib/auth";

function clearPortalCookie(
  response: NextResponse,
  request: Request,
  portal: "admin" | "customer"
) {
  const opts = getSessionCookieOptions(request);
  const cookieName = portal === "admin" ? ADMIN_SESSION_COOKIE_NAME : SESSION_COOKIE_NAME;
  response.cookies.set(cookieName, "", {
    ...opts,
    maxAge: 0,
    expires: new Date(0),
  });
}

function isAdminReferer(request: Request): boolean {
  const referer = request.headers.get("referer");
  if (!referer) return false;
  try {
    return new URL(referer).pathname.startsWith("/admin");
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");
  const queryPortal = new URL(request.url).searchParams.get("portal");

  if (isFormSubmit) {
    let returnTo = "/";
    let formPortal: string | null = null;
    try {
      const fd = await request.formData();
      const rt = String(fd.get("returnTo") || "");
      if (rt.startsWith("/") && !rt.startsWith("//")) returnTo = rt;
      const p = fd.get("portal");
      if (typeof p === "string") formPortal = p;
    } catch {
      returnTo = "/";
    }
    const portal: "admin" | "customer" =
      formPortal === "admin" ||
      queryPortal === "admin" ||
      returnTo.startsWith("/admin") ||
      (formPortal !== "customer" && queryPortal !== "customer" && isAdminReferer(request))
        ? "admin"
        : "customer";

    const response = new NextResponse(null, {
      status: 303,
      headers: { Location: returnTo },
    });
    clearPortalCookie(response, request, portal);
    return response;
  }

  let bodyPortal: string | null = null;
  try {
    const body = await request.json();
    if (body && typeof body.portal === "string") {
      bodyPortal = body.portal;
    }
  } catch {
    // Empty body is valid
  }

  const portal: "admin" | "customer" =
    bodyPortal === "admin" ||
    queryPortal === "admin" ||
    (bodyPortal !== "customer" && queryPortal !== "customer" && isAdminReferer(request))
      ? "admin"
      : "customer";

  const response = NextResponse.json({ ok: true, portal });
  clearPortalCookie(response, request, portal);
  return response;
}
