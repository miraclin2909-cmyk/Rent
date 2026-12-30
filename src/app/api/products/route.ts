import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-utils";
import { queryCatalogProducts } from "@/lib/product-query";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await queryCatalogProducts({
      category: searchParams.get("category") ?? "",
      mode: searchParams.get("mode") ?? "",
      availability: searchParams.get("availability") ?? "",
      q: searchParams.get("q") ?? "",
      featured: searchParams.get("featured") ?? "",
      minPrice: searchParams.get("minPrice") ?? "",
      maxPrice: searchParams.get("maxPrice") ?? "",
      sort: searchParams.get("sort") ?? "newest",
      page: Number(searchParams.get("page") || 1),
      limit: Number(searchParams.get("limit") || 12),
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
