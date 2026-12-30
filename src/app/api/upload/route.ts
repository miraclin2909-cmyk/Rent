import { NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import crypto from "crypto";
import { AuthError, getAdminSession, getSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

const EXT_MAP: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "application/pdf": ".pdf",
};

export async function POST(request: Request) {
  try {
    const session = (await getSession()) ?? (await getAdminSession());
    if (!session) {
      throw new AuthError("Authentication required", 401);
    }
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Unsupported file format. Upload JPG, PNG, WEBP, or PDF." },
        { status: 400 }
      );
    }

    if (file.size > MAX_SIZE_BYTES) {
      return NextResponse.json(
        { error: "File exceeds maximum size of 5 MB." },
        { status: 400 }
      );
    }

    // If Cloudinary credentials are configured, upload directly to Cloudinary
    if (
      process.env.UPLOAD_DRIVER === "cloudinary" &&
      process.env.CLOUDINARY_CLOUD_NAME &&
      process.env.CLOUDINARY_API_KEY &&
      process.env.CLOUDINARY_API_SECRET
    ) {
      // Signed Cloudinary upload implementation placeholder hook
      return NextResponse.json(
        { error: "Cloudinary upload adapter requires signed preset configuration." },
        { status: 501 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const useFirestore =
      process.env.USE_FIRESTORE === "true" ||
      process.env.USE_FIRESTORE === "1" ||
      !process.env.DATABASE_URL;

    if (useFirestore) {
      if (buffer.byteLength > 700 * 1024) {
        return NextResponse.json(
          { error: "File exceeds 700 KB limit for free Starter Tier storage." },
          { status: 400 }
        );
      }
      const { getAdminDb } = await import("@/lib/firebase-admin");
      const docId = `upl_${Date.now().toString(36)}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
      await getAdminDb().collection("uploaded_files").doc(docId).set({
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        dataBase64: buffer.toString("base64"),
        uploadedAt: new Date().toISOString(),
      });
      return NextResponse.json({
        url: `/api/uploads/${docId}`,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        driver: "firestore",
      });
    }

    const ext = EXT_MAP[file.type] ?? ".bin";
    const filename = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    const uploadDir = path.join(process.cwd(), "public", "uploads");
    await mkdir(uploadDir, { recursive: true });
    const fullPath = path.join(uploadDir, filename);
    await writeFile(fullPath, buffer);

    return NextResponse.json({
      url: `/uploads/${filename}`,
      fileName: file.name,
      mimeType: file.type,
      size: file.size,
      driver: "local",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
