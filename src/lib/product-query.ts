import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_PRODUCT_DIMENSIONS,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";
import { getAllProductDimensionConfigs } from "@/lib/product-dimensions-server";

export interface CatalogQueryParams {
  q?: string;
  category?: string;
  mode?: string;
  availability?: string;
  featured?: string | boolean;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export interface SerializedCatalogProduct {
  id: string;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  buyPrice: number | null;
  rentPrice: number | null;
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY";
  minRentalQty: number;
  maxRentalQty: number;
  securityDeposit: number | null;
  prepBufferDays: number;
  buyEnabled: boolean;
  rentEnabled: boolean;
  isFeatured: boolean;
  isActive: boolean;
  category: { id: string; name: string; slug: string };
  images: Array<{ id: string; url: string; altText: string; isPrimary: boolean; sortOrder: number }>;
  features: Array<{ id: string; iconName: string | null; title: string; description: string | null; sortOrder: number }>;
  inventory: {
    totalQuantity: number;
    availableQuantity: number;
    reorderThreshold: number;
  } | null;
  dimensionConfig?: ProductDimensionConfig;
  createdAt: Date;
}

function parseNonNegativeNumber(raw?: string): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (trimmed === "") return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function getEffectivePrice(
  product: { buyEnabled: boolean; rentEnabled: boolean; buyPrice: Prisma.Decimal | null; rentPrice: Prisma.Decimal | null },
  mode: string
): number | null {
  if (mode === "BUY") {
    return product.buyPrice !== null ? Number(product.buyPrice) : null;
  }
  if (mode === "RENT") {
    return product.rentPrice !== null ? Number(product.rentPrice) : null;
  }
  if (product.buyEnabled && product.buyPrice !== null) {
    return Number(product.buyPrice);
  }
  if (product.rentEnabled && product.rentPrice !== null) {
    return Number(product.rentPrice);
  }
  if (product.buyPrice !== null) return Number(product.buyPrice);
  if (product.rentPrice !== null) return Number(product.rentPrice);
  return null;
}

export async function queryCatalogProducts(rawParams: CatalogQueryParams) {
  const category = rawParams.category?.trim() || "";
  const mode = rawParams.mode?.trim().toUpperCase() || "";
  const availability = rawParams.availability?.trim().toLowerCase() || "";
  const q = rawParams.q?.trim() || "";
  const featuredRaw =
    typeof rawParams.featured === "string"
      ? rawParams.featured.trim().toLowerCase()
      : rawParams.featured;
  const featured =
    featuredRaw === true ||
    featuredRaw === "true" ||
    featuredRaw === "on" ||
    featuredRaw === "1";
  const min = parseNonNegativeNumber(rawParams.minPrice);
  const max = parseNonNegativeNumber(rawParams.maxPrice);
  const sort = rawParams.sort?.trim().toLowerCase() || "newest";
  const page = Number.isFinite(rawParams.page) ? Math.max(1, Math.floor(rawParams.page!)) : 1;
  const limit = Number.isFinite(rawParams.limit)
    ? Math.min(48, Math.max(1, Math.floor(rawParams.limit!)))
    : 12;

  const andConditions: Prisma.ProductWhereInput[] = [{ isActive: true }];

  if (category) {
    andConditions.push({
      category: {
        OR: [
          { slug: { equals: category, mode: "insensitive" } },
          { id: category },
          { name: { equals: category, mode: "insensitive" } },
        ],
      },
    });
  }

  if (mode === "BUY") {
    andConditions.push({ buyEnabled: true });
  } else if (mode === "RENT") {
    andConditions.push({ rentEnabled: true });
  } else if (mode === "BOTH") {
    andConditions.push({ buyEnabled: true, rentEnabled: true });
  }

  if (featured) {
    andConditions.push({ isFeatured: true });
  }

  if (q) {
    andConditions.push({
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { shortDescription: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
        { category: { name: { contains: q, mode: "insensitive" } } },
        { category: { slug: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  if (availability === "in_stock") {
    andConditions.push({ inventory: { is: { availableQuantity: { gt: 0 } } } });
  } else if (availability === "out_of_stock") {
    andConditions.push({
      OR: [
        { inventory: { is: null } },
        { inventory: { is: { availableQuantity: { lte: 0 } } } },
      ],
    });
  }

  // Price range filter: require a SINGLE enabled price field to satisfy BOTH min and max together
  if (min !== null || max !== null) {
    const priceRange: Prisma.DecimalNullableFilter = {};
    if (min !== null) priceRange.gte = min;
    if (max !== null) priceRange.lte = max;

    if (mode === "BUY") {
      andConditions.push({ buyEnabled: true, buyPrice: priceRange });
    } else if (mode === "RENT") {
      andConditions.push({ rentEnabled: true, rentPrice: priceRange });
    } else {
      andConditions.push({
        OR: [
          { buyEnabled: true, buyPrice: priceRange },
          { rentEnabled: true, rentPrice: priceRange },
        ],
      });
    }
  }

  const where: Prisma.ProductWhereInput = { AND: andConditions };

  const include = {
    category: { select: { id: true, name: true, slug: true } },
    images: { orderBy: [{ isPrimary: "desc" as const }, { sortOrder: "asc" as const }] },
    features: { orderBy: { sortOrder: "asc" as const } },
    inventory: {
      select: {
        totalQuantity: true,
        availableQuantity: true,
        reorderThreshold: true,
      },
    },
  };

  let products;
  let total: number;

  const isPriceSort = sort === "price_asc" || sort === "price_desc";
  const needsEffectivePriceSort = isPriceSort && mode !== "BUY" && mode !== "RENT";

  if (needsEffectivePriceSort) {
    const allMatched = await prisma.product.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      include,
    });
    total = allMatched.length;
    allMatched.sort((a, b) => {
      const pa = getEffectivePrice(a, mode);
      const pb = getEffectivePrice(b, mode);
      if (pa === null && pb === null) return 0;
      if (pa === null) return 1;
      if (pb === null) return -1;
      return sort === "price_asc" ? pa - pb : pb - pa;
    });
    products = allMatched.slice((page - 1) * limit, page * limit);
  } else {
    let orderBy: Prisma.ProductOrderByWithRelationInput[] = [{ createdAt: "desc" }];
    if (sort === "featured") {
      orderBy = [{ isFeatured: "desc" }, { createdAt: "desc" }];
    } else if (sort === "price_asc") {
      orderBy =
        mode === "RENT"
          ? [{ rentPrice: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }]
          : [{ buyPrice: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }];
    } else if (sort === "price_desc") {
      orderBy =
        mode === "RENT"
          ? [{ rentPrice: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
          : [{ buyPrice: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }];
    }

    [total, products] = await Promise.all([
      prisma.product.count({ where }),
      prisma.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
        include,
      }),
    ]);
  }

  const dimensionConfigs = await getAllProductDimensionConfigs();

  return {
    products: products.map((p) => ({
      ...p,
      buyPrice: p.buyPrice !== null ? Number(p.buyPrice) : null,
      rentPrice: p.rentPrice !== null ? Number(p.rentPrice) : null,
      securityDeposit: p.securityDeposit !== null ? Number(p.securityDeposit) : null,
      dimensionConfig: dimensionConfigs[p.id] ?? DEFAULT_PRODUCT_DIMENSIONS,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
