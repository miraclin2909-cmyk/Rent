import { PrismaClient } from "@prisma/client";
import { createFirestorePrismaClient } from "@/lib/firestore-prisma";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createClient(): PrismaClient {
  const useFirestore =
    process.env.USE_FIRESTORE === "true" ||
    process.env.USE_FIRESTORE === "1" ||
    !process.env.DATABASE_URL;

  if (useFirestore) {
    return createFirestorePrismaClient();
  }

  return new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
