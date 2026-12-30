import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { RoleName } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "ipixel_session";
export const ADMIN_SESSION_COOKIE_NAME = "ipixel_admin_session";

export const ADMIN_ROLES: RoleName[] = [
  "ADMIN",
  "SUPER_ADMIN",
  "WAREHOUSE",
  "ACCOUNTS",
  "TECH_OPS",
];

export const APPROVAL_ROLES: RoleName[] = ["ADMIN", "SUPER_ADMIN"];

import crypto from "node:crypto";
import { getAdminDb } from "@/lib/firebase-admin";

const globalForSecret = globalThis as unknown as {
  __ipixelSessionKey?: Uint8Array;
};

export async function getSessionSecretKey(): Promise<Uint8Array> {
  if (globalForSecret.__ipixelSessionKey) {
    return globalForSecret.__ipixelSessionKey;
  }

  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    const key = new TextEncoder().encode(envSecret);
    globalForSecret.__ipixelSessionKey = key;
    return key;
  }

  const useFirestore =
    process.env.USE_FIRESTORE === "true" ||
    process.env.USE_FIRESTORE === "1" ||
    !process.env.DATABASE_URL;

  if (useFirestore) {
    try {
      const ref = getAdminDb().collection("_server_config").doc("session");
      const snap = await ref.get();
      if (snap.exists) {
        const stored = snap.data()?.signingKey;
        if (typeof stored === "string" && stored.length >= 32) {
          const key = new TextEncoder().encode(stored);
          globalForSecret.__ipixelSessionKey = key;
          return key;
        }
      }
      const generated = crypto.randomBytes(32).toString("base64url");
      await ref.set({ signingKey: generated, createdAt: new Date().toISOString() }, { merge: true });
      const key = new TextEncoder().encode(generated);
      globalForSecret.__ipixelSessionKey = key;
      return key;
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw new Error(
          `Unable to load session signing key from Firestore: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set to a strong value in production.");
  }
  const fallback = new TextEncoder().encode("dev-only-fallback-session-secret-change-me");
  globalForSecret.__ipixelSessionKey = fallback;
  return fallback;
}

export interface SessionPayload {
  userId: string;
  email: string;
  fullName: string;
  role: RoleName;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  const secretKey = await getSessionSecretKey();
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const secretKey = await getSessionSecretKey();
    const { payload } = await jwtVerify(token, secretKey);
    if (
      typeof payload.userId === "string" &&
      typeof payload.email === "string" &&
      typeof payload.fullName === "string" &&
      typeof payload.role === "string"
    ) {
      return {
        userId: payload.userId,
        email: payload.email,
        fullName: payload.fullName,
        role: payload.role as RoleName,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getSessionCookieOptions(request?: Request) {
  const forwardedProto = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const isHttps =
    forwardedProto === "https" ||
    Boolean(request?.url?.startsWith("https://")) ||
    Boolean(process.env.NEXT_PUBLIC_APP_URL?.startsWith("https://"));

  return {
    httpOnly: true,
    sameSite: (isHttps ? "none" : "lax") as "none" | "lax",
    secure: isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  };
}

export async function setSessionCookie(payload: SessionPayload, request?: Request): Promise<void> {
  const token = await signSessionToken(payload);
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(request));
}

export async function setAdminSessionCookie(payload: SessionPayload, request?: Request): Promise<void> {
  const token = await signSessionToken(payload);
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE_NAME, token, getSessionCookieOptions(request));
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function clearAdminSessionCookie(): Promise<void> {
  const store = await cookies();
  store.set(ADMIN_SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

async function getSessionFromCookie(cookieName: string): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(cookieName)?.value;
  if (!token) return null;
  const payload = await verifySessionToken(token);
  if (!payload) return null;

  // Verify user still exists and is active with current role
  const user = await prisma.user.findUnique({
    where: { id: payload.userId },
    select: {
      id: true,
      email: true,
      fullName: true,
      isActive: true,
      role: { select: { name: true } },
    },
  });

  if (!user || !user.isActive) return null;

  return {
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role.name,
  };
}

export async function getSession(): Promise<SessionPayload | null> {
  return getSessionFromCookie(SESSION_COOKIE_NAME);
}

export async function getAdminSession(): Promise<SessionPayload | null> {
  const session = await getSessionFromCookie(ADMIN_SESSION_COOKIE_NAME);
  if (!session || !isAdminRole(session.role)) return null;
  return session;
}

export function isAdminRole(role?: RoleName | null): boolean {
  if (!role) return false;
  return ADMIN_ROLES.includes(role);
}

export async function requireAuth(): Promise<SessionPayload> {
  const session = await getSession();
  if (!session) {
    throw new AuthError("Authentication required", 401);
  }
  return session;
}

export async function requireAdmin(): Promise<SessionPayload> {
  const session = await getAdminSession();
  if (!session) {
    throw new AuthError("Administrator access required", 401);
  }
  if (!isAdminRole(session.role)) {
    throw new AuthError("Administrator access required", 403);
  }
  return session;
}

export async function requireApprover(): Promise<SessionPayload> {
  const session = await getAdminSession();
  if (!session) {
    throw new AuthError("Administrator access required", 401);
  }
  if (!APPROVAL_ROLES.includes(session.role)) {
    throw new AuthError("Authorized administrator privilege required", 403);
  }
  return session;
}

export class AuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.status = status;
  }
}
