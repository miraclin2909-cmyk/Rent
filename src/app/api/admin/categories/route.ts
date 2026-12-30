import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { slugify } from "@/lib/format";
import { handleApiError } from "@/lib/api-utils";

const catSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).optional().or(z.literal("")),
  imageUrl: z.string().trim().optional().or(z.literal("")),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().default(0),
});

export async function GET() {
  try {
    await requireAdmin();
    const categories = await prisma.productCategory.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { products: true } } },
    });
    return NextResponse.json({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin();
    const body = await request.json();
    const data = catSchema.parse(body);

    const slug = `${slugify(data.name)}-${Date.now().toString(36).slice(-3)}`;
    const category = await prisma.productCategory.create({
      data: {
        name: data.name,
        slug,
        description: data.description || null,
        imageUrl: data.imageUrl || "/images/product-1.jpg",
        isActive: data.isActive,
        sortOrder: data.sortOrder,
      },
    });
    return NextResponse.json({ category }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await requireAdmin();
    const body = await request.json();
    const data = catSchema.parse(body);
    if (!data.id) {
      return NextResponse.json({ error: "Category id is required" }, { status: 400 });
    }
    const category = await prisma.productCategory.update({
      where: { id: data.id },
      data: {
        name: data.name,
        description: data.description || null,
        imageUrl: data.imageUrl || undefined,
        isActive: data.isActive,
        sortOrder: data.sortOrder,
      },
    });
    return NextResponse.json({ category });
  } catch (error) {
    return handleApiError(error);
  }
}
