import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase-admin";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 120 || !/^[A-Za-z0-9_-]+$/.test(id)) {
      return NextResponse.json({ error: "Invalid file ID." }, { status: 400 });
    }
    const snap = await getAdminDb().collection("uploaded_files").doc(id).get();
    if (!snap.exists) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    const data = snap.data() as {
      dataBase64?: string;
      mimeType?: string;
      fileName?: string;
    };
    if (!data?.dataBase64) {
      return NextResponse.json({ error: "File content missing." }, { status: 404 });
    }
    const buf = Buffer.from(data.dataBase64, "base64");
    const safeName = (data.fileName || id).replace(/[^A-Za-z0-9._-]/g, "_");
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": data.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load file." },
      { status: 500 }
    );
  }
}
