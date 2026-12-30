import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/lib/auth";
import { isQuotaExceededError } from "@/lib/firestore-prisma";
import { Prisma } from "@prisma/client";

export const QUOTA_EXHAUSTED_MESSAGE =
  "Database daily free-tier quota is temporarily exhausted. Cached data remains viewable, and new writes will resume after the daily reset (midnight Pacific Time) or once Firestore billing is upgraded.";

export function handleApiError(error: unknown) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  if (isQuotaExceededError(error)) {
    console.warn("[API Quota Exceeded]", error instanceof Error ? error.message : String(error));
    return NextResponse.json({ error: QUOTA_EXHAUSTED_MESSAGE }, { status: 503 });
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "A record with this unique value already exists." },
        { status: 409 }
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json({ error: "Record not found." }, { status: 404 });
    }
  }
  if (error instanceof Error && error.message) {
    console.error("[API Error]", error);
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  console.error("[API Unknown Error]", error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}
