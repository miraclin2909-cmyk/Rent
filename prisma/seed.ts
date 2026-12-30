import {
  PrismaClient,
  RoleName,
  RentalBasis,
  ProductCondition,
  BookingType,
  BookingStatus,
  PaymentStatus,
  PaymentMethod,
  RentalLifecycleStatus,
  ShipmentStatus,
  InventoryTxType,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { subDays, addDays, subMonths } from "date-fns";

const prisma = new PrismaClient();

async function main() {
  console.log("Seeding database with placeholder catalog & lifecycle records...");

  // 1. Roles (ready for future warehouse, accounts, and technical operations modules)
  const roleDefs: Array<{ name: RoleName; description: string }> = [
    { name: "CUSTOMER", description: "Standard customer portal access" },
    { name: "ADMIN", description: "Administrator access for catalog, bookings, payments, shipments" },
    { name: "SUPER_ADMIN", description: "Full system administration and configuration" },
    { name: "WAREHOUSE", description: "Future module role: warehouse inventory & dispatch operations" },
    { name: "ACCOUNTS", description: "Future module role: invoicing, receivables, payment reconciliation" },
    { name: "TECH_OPS", description: "Future module role: installation, dismantling, and inspection" },
  ];

  const roles: Record<string, string> = {};
  for (const r of roleDefs) {
    const saved = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
    roles[r.name] = saved.id;
  }

  // 2. Demo Users (development only; documented in README)
  const adminPasswordHash = await bcrypt.hash("Admin@12345", 12);
  const customerPasswordHash = await bcrypt.hash("Customer@12345", 12);

  const adminUser = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: {},
    create: {
      email: "admin@example.com",
      passwordHash: adminPasswordHash,
      fullName: "Platform Administrator",
      phone: "<ADMIN_PHONE>",
      companyName: "<COMPANY_NAME>",
      roleId: roles.SUPER_ADMIN,
      isActive: true,
    },
  });

  const customerUser = await prisma.user.upsert({
    where: { email: "customer@example.com" },
    update: {},
    create: {
      email: "customer@example.com",
      passwordHash: customerPasswordHash,
      fullName: "Demo Customer",
      phone: "+91 00000 00001",
      companyName: "<CUSTOMER_ORGANIZATION>",
      roleId: roles.CUSTOMER,
      isActive: true,
    },
  });

  const customerTwo = await prisma.user.upsert({
    where: { email: "ops.buyer@example.com" },
    update: {},
    create: {
      email: "ops.buyer@example.com",
      passwordHash: customerPasswordHash,
      fullName: "Secondary Test Customer",
      phone: "+91 00000 00002",
      companyName: "<PARTNER_ORGANIZATION>",
      roleId: roles.CUSTOMER,
      isActive: true,
    },
  });

  // Sample addresses
  const existingAddrCount = await prisma.address.count({ where: { userId: customerUser.id } });
  if (existingAddrCount === 0) {
    await prisma.address.createMany({
      data: [
        {
          userId: customerUser.id,
          label: "Primary Facility",
          line1: "<STREET_ADDRESS>",
          city: "<CITY>",
          state: "<STATE>",
          postalCode: "000001",
          country: "<COUNTRY>",
          isDefault: true,
        },
        {
          userId: customerTwo.id,
          label: "Site Office",
          line1: "<SECONDARY_ADDRESS>",
          city: "<CITY>",
          state: "<STATE>",
          postalCode: "000002",
          country: "<COUNTRY>",
          isDefault: true,
        },
      ],
    });
  }

  // 3. Site Settings (no real company contact details)
  await prisma.siteSetting.upsert({
    where: { key: "company" },
    update: {},
    create: {
      key: "company",
      value: {
        brandName: "ipixel",
        tagline: "Discover. Purchase. Rent.",
        email: "<COMPANY_EMAIL>",
        phone: "<COMPANY_PHONE>",
        address: "<COMPANY_ADDRESS>",
        currency: "INR",
        socialLinks: { linkedin: "#", x: "#", youtube: "#" },
      },
    },
  });

  await prisma.siteSetting.upsert({
    where: { key: "payment" },
    update: {},
    create: {
      key: "payment",
      value: {
        defaultInstructions:
          "Transfer the approved total payable amount via your preferred bank transfer / UPI method and submit your transaction reference ID and payment proof for administrator verification. Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
        defaultDeadlineHours: 48,
        defaultTaxRatePercent: 18,
        gatewayEnabled: false,
      },
    },
  });

  await prisma.siteSetting.upsert({
    where: { key: "rental" },
    update: {},
    create: {
      key: "rental",
      value: {
        defaultPrepBufferDays: 1,
        defaultRentalTerms:
          "Rental equipment is scheduled with a preparation and return buffer. Security deposits are refundable following post-return technical inspection.",
      },
    },
  });

  // 4. Categories (strictly placeholders, editable by Admin)
  const categorySeeds = [
    {
      name: "<CATEGORY_NAME> — A",
      slug: "category-a",
      description: "<PRODUCT_DESCRIPTION>",
      imageUrl: "/images/product-1.jpg",
      sortOrder: 1,
    },
    {
      name: "<CATEGORY_NAME> — B",
      slug: "category-b",
      description: "<PRODUCT_DESCRIPTION>",
      imageUrl: "/images/product-2.jpg",
      sortOrder: 2,
    },
    {
      name: "<CATEGORY_NAME> — C",
      slug: "category-c",
      description: "<PRODUCT_DESCRIPTION>",
      imageUrl: "/images/product-3.jpg",
      sortOrder: 3,
    },
    {
      name: "<CATEGORY_NAME> — D",
      slug: "category-d",
      description: "<PRODUCT_DESCRIPTION>",
      imageUrl: "/images/product-4.jpg",
      sortOrder: 4,
    },
  ];

  const categories: Record<string, string> = {};
  for (const cat of categorySeeds) {
    const saved = await prisma.productCategory.upsert({
      where: { slug: cat.slug },
      update: {},
      create: cat,
    });
    categories[cat.slug] = saved.id;
  }

  // 5. Products (ALL use exact <PRODUCT_NAME>, <PRODUCT_DESCRIPTION>, <FEATURES> placeholders)
  const productSeeds = [
    {
      sku: "PRD-001",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-001",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-a"],
      buyPrice: 45000,
      rentPrice: 1800,
      rentalBasis: RentalBasis.DAILY,
      minRentalQty: 1,
      maxRentalQty: 10,
      securityDeposit: 10000,
      prepBufferDays: 1,
      condition: ProductCondition.NEW,
      buyEnabled: true,
      rentEnabled: true,
      isFeatured: true,
      isActive: true,
      totalQuantity: 12,
      availableQuantity: 8,
      reservedQuantity: 2,
      rentedQuantity: 1,
      soldQuantity: 1,
      damagedQuantity: 0,
      reorderThreshold: 3,
      images: ["/images/product-1.jpg", "/images/product-detail.jpg"],
    },
    {
      sku: "PRD-002",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-002",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-b"],
      buyPrice: 68000,
      rentPrice: 2500,
      rentalBasis: RentalBasis.DAILY,
      minRentalQty: 1,
      maxRentalQty: 6,
      securityDeposit: 15000,
      prepBufferDays: 1,
      condition: ProductCondition.NEW,
      buyEnabled: true,
      rentEnabled: true,
      isFeatured: true,
      isActive: true,
      totalQuantity: 8,
      availableQuantity: 5,
      reservedQuantity: 1,
      rentedQuantity: 1,
      soldQuantity: 1,
      damagedQuantity: 0,
      reorderThreshold: 2,
      images: ["/images/product-2.jpg", "/images/product-detail.jpg"],
    },
    {
      sku: "PRD-003",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-003",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-c"],
      buyPrice: null,
      rentPrice: 1450,
      rentalBasis: RentalBasis.DAILY,
      minRentalQty: 1,
      maxRentalQty: 5,
      securityDeposit: 8000,
      prepBufferDays: 2,
      condition: ProductCondition.FIELD_TESTED,
      buyEnabled: false,
      rentEnabled: true,
      isFeatured: true,
      isActive: true,
      totalQuantity: 6,
      availableQuantity: 4,
      reservedQuantity: 1,
      rentedQuantity: 1,
      soldQuantity: 0,
      damagedQuantity: 0,
      reorderThreshold: 2,
      images: ["/images/product-3.jpg", "/images/product-detail.jpg"],
    },
    {
      sku: "PRD-004",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-004",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-d"],
      buyPrice: 92000,
      rentPrice: null,
      rentalBasis: RentalBasis.DAILY,
      minRentalQty: 1,
      maxRentalQty: 4,
      securityDeposit: null,
      prepBufferDays: 0,
      condition: ProductCondition.NEW,
      buyEnabled: true,
      rentEnabled: false,
      isFeatured: true,
      isActive: true,
      totalQuantity: 5,
      availableQuantity: 2, // Low stock trigger
      reservedQuantity: 1,
      rentedQuantity: 0,
      soldQuantity: 2,
      damagedQuantity: 0,
      reorderThreshold: 3,
      images: ["/images/product-4.jpg", "/images/product-detail.jpg"],
    },
    {
      sku: "PRD-005",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-005",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-a"],
      buyPrice: 54000,
      rentPrice: 9500,
      rentalBasis: RentalBasis.WEEKLY,
      minRentalQty: 1,
      maxRentalQty: 8,
      securityDeposit: 12000,
      prepBufferDays: 1,
      condition: ProductCondition.NEW,
      buyEnabled: true,
      rentEnabled: true,
      isFeatured: false,
      isActive: true,
      totalQuantity: 10,
      availableQuantity: 9,
      reservedQuantity: 0,
      rentedQuantity: 0,
      soldQuantity: 1,
      damagedQuantity: 0,
      reorderThreshold: 3,
      images: ["/images/product-5.jpg", "/images/product-detail.jpg"],
    },
    {
      sku: "PRD-006",
      name: "<PRODUCT_NAME>",
      slug: "product-placeholder-006",
      shortDescription: "<PRODUCT_DESCRIPTION>",
      description: "<PRODUCT_DESCRIPTION>",
      categoryId: categories["category-b"],
      buyPrice: 38000,
      rentPrice: 28000,
      rentalBasis: RentalBasis.MONTHLY,
      minRentalQty: 1,
      maxRentalQty: 4,
      securityDeposit: 10000,
      prepBufferDays: 1,
      condition: ProductCondition.REFURBISHED,
      buyEnabled: true,
      rentEnabled: true,
      isFeatured: false,
      isActive: true,
      totalQuantity: 4,
      availableQuantity: 1, // Low stock trigger
      reservedQuantity: 1,
      rentedQuantity: 1,
      soldQuantity: 0,
      damagedQuantity: 1,
      reorderThreshold: 2,
      images: ["/images/product-1.jpg", "/images/product-5.jpg"],
    },
  ];

  const createdProducts: Record<string, { id: string; inventoryId: string }> = {};

  for (const p of productSeeds) {
    const existing = await prisma.product.findUnique({
      where: { sku: p.sku },
      include: { inventory: true },
    });

    if (existing && existing.inventory) {
      createdProducts[p.sku] = { id: existing.id, inventoryId: existing.inventory.id };
      continue;
    }

    const created = await prisma.product.create({
      data: {
        sku: p.sku,
        name: p.name,
        slug: p.slug,
        shortDescription: p.shortDescription,
        description: p.description,
        categoryId: p.categoryId,
        buyPrice: p.buyPrice,
        rentPrice: p.rentPrice,
        rentalBasis: p.rentalBasis,
        minRentalQty: p.minRentalQty,
        maxRentalQty: p.maxRentalQty,
        securityDeposit: p.securityDeposit,
        prepBufferDays: p.prepBufferDays,
        condition: p.condition,
        buyEnabled: p.buyEnabled,
        rentEnabled: p.rentEnabled,
        isFeatured: p.isFeatured,
        isActive: p.isActive,
        rentalConditions:
          "Rental scheduling, preparation buffer, installation requirements, and return inspection conditions are configured by the administrator.",
        termsConditions:
          "All orders and rental requests are subject to administrator verification, inventory availability checks, and verified payment confirmation prior to dispatch.",
        technicalSpecs: [
          { label: "Specification 01", value: "<FEATURES>" },
          { label: "Specification 02", value: "<FEATURES>" },
          { label: "Specification 03", value: "<FEATURES>" },
          { label: "Specification 04", value: "<FEATURES>" },
        ],
        images: {
          create: p.images.map((url, idx) => ({
            url,
            altText: "<PRODUCT_NAME>",
            isPrimary: idx === 0,
            sortOrder: idx,
          })),
        },
        features: {
          create: [
            { iconName: "Cpu", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>", sortOrder: 1 },
            { iconName: "ShieldCheck", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>", sortOrder: 2 },
            { iconName: "Layers", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>", sortOrder: 3 },
            { iconName: "Gauge", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>", sortOrder: 4 },
            { iconName: "Wrench", title: "<FEATURES>", description: "<PRODUCT_DESCRIPTION>", sortOrder: 5 },
          ],
        },
        inventory: {
          create: {
            totalQuantity: p.totalQuantity,
            availableQuantity: p.availableQuantity,
            reservedQuantity: p.reservedQuantity,
            rentedQuantity: p.rentedQuantity,
            soldQuantity: p.soldQuantity,
            damagedQuantity: p.damagedQuantity,
            reorderThreshold: p.reorderThreshold,
          },
        },
      },
      include: { inventory: true },
    });

    createdProducts[p.sku] = { id: created.id, inventoryId: created.inventory!.id };

    await prisma.inventoryTransaction.create({
      data: {
        inventoryId: created.inventory!.id,
        type: InventoryTxType.RESTOCK,
        quantityDelta: p.totalQuantity,
        previousAvailable: 0,
        newAvailable: p.availableQuantity,
        notes: "Initial placeholder catalog stock seeded",
        performedById: adminUser.id,
      },
    });
  }

  // 6. Optional sample booking requests (disabled by default so admin only shows real customer bookings)
  const existingBookings = await prisma.bookingRequest.count();
  if (existingBookings === 0 && process.env.SEED_DEMO_BOOKINGS === "true") {
    const now = new Date();

    // Booking 1: Pending Buy Request
    const b1 = await prisma.bookingRequest.create({
      data: {
        requestCode: "PUR-2026-DEMO01",
        userId: customerUser.id,
        bookingType: BookingType.BUY,
        status: BookingStatus.PENDING_ADMIN_VERIFICATION,
        paymentStatus: PaymentStatus.NOT_INITIATED,
        customerName: customerUser.fullName,
        customerEmail: customerUser.email,
        customerPhone: customerUser.phone ?? "+91 00000 00001",
        deliveryAddress: "<STREET_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000001",
        notes: "Sample pending purchase request awaiting administrator verification.",
        createdAt: subDays(now, 1),
        items: {
          create: {
            productId: createdProducts["PRD-001"].id,
            quantity: 1,
            unitPrice: 45000,
            lineTotal: 45000,
          },
        },
        statusHistory: {
          create: {
            toStatus: BookingStatus.PENDING_ADMIN_VERIFICATION,
            changedById: customerUser.id,
            note: "Purchase request submitted by customer",
          },
        },
      },
    });

    // Booking 2: Approved Rental - Payment Pending
    const b2Start = addDays(now, 5);
    const b2End = addDays(now, 10);
    const b2 = await prisma.bookingRequest.create({
      data: {
        requestCode: "RNT-2026-DEMO02",
        userId: customerUser.id,
        bookingType: BookingType.RENT,
        status: BookingStatus.APPROVED_PAYMENT_PENDING,
        paymentStatus: PaymentStatus.AWAITING_PAYMENT,
        customerName: customerUser.fullName,
        customerEmail: customerUser.email,
        customerPhone: customerUser.phone ?? "+91 00000 00001",
        deliveryAddress: "<EVENT_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000001",
        eventLocation: "<SITE_LOCATION>",
        notes: "Approved rental quotation awaiting payment submission.",
        approvedAt: subDays(now, 1),
        approvedById: adminUser.id,
        createdAt: subDays(now, 3),
        items: {
          create: {
            productId: createdProducts["PRD-002"].id,
            quantity: 1,
            unitPrice: 2500,
            securityDeposit: 15000,
            lineTotal: 12500,
          },
        },
        rentalDetail: {
          create: {
            startDate: b2Start,
            endDate: b2End,
            durationDays: 5,
            bufferDays: 1,
            eventLocation: "<SITE_LOCATION>",
            rentalStatus: RentalLifecycleStatus.PENDING,
          },
        },
        quotation: {
          create: {
            subtotal: 12500,
            taxAmount: 2250,
            deliveryCharge: 1500,
            securityDeposit: 15000,
            discountAmount: 0,
            totalPayable: 31250,
            paymentInstructions:
              "Transfer via bank NEFT/RTGS or UPI and upload transaction reference. Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
            paymentDeadline: addDays(now, 2),
            issuedById: adminUser.id,
          },
        },
        payments: {
          create: {
            amount: 31250,
            method: PaymentMethod.MANUAL_TRANSFER,
            status: PaymentStatus.AWAITING_PAYMENT,
          },
        },
        statusHistory: {
          createMany: {
            data: [
              {
                toStatus: BookingStatus.PENDING_ADMIN_VERIFICATION,
                changedById: customerUser.id,
                note: "Rental request submitted",
                createdAt: subDays(now, 3),
              },
              {
                fromStatus: BookingStatus.PENDING_ADMIN_VERIFICATION,
                toStatus: BookingStatus.APPROVED_PAYMENT_PENDING,
                changedById: adminUser.id,
                note: "Quotation issued and request approved; awaiting payment",
                createdAt: subDays(now, 1),
              },
            ],
          },
        },
      },
    });

    // Booking 3: Payment Submitted (Ready for Admin Payment Verification)
    const b3 = await prisma.bookingRequest.create({
      data: {
        requestCode: "PUR-2026-DEMO03",
        userId: customerUser.id,
        bookingType: BookingType.BUY,
        status: BookingStatus.PAYMENT_UNDER_VERIFICATION,
        paymentStatus: PaymentStatus.PAYMENT_SUBMITTED,
        customerName: customerUser.fullName,
        customerEmail: customerUser.email,
        customerPhone: customerUser.phone ?? "+91 00000 00001",
        deliveryAddress: "<STREET_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000001",
        approvedAt: subDays(now, 4),
        approvedById: adminUser.id,
        createdAt: subDays(now, 6),
        items: {
          create: {
            productId: createdProducts["PRD-004"].id,
            quantity: 1,
            unitPrice: 92000,
            lineTotal: 92000,
          },
        },
        quotation: {
          create: {
            subtotal: 92000,
            taxAmount: 16560,
            deliveryCharge: 2000,
            securityDeposit: 0,
            discountAmount: 0,
            totalPayable: 110560,
            paymentInstructions: "Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
            paymentDeadline: addDays(now, 1),
            issuedById: adminUser.id,
          },
        },
        payments: {
          create: {
            amount: 110560,
            method: PaymentMethod.BANK_NEFT_RTGS,
            status: PaymentStatus.PAYMENT_SUBMITTED,
            transactionReference: "UTR-DEMO-88492011",
            remarks: "Submitted via bank transfer for verification",
          },
        },
        statusHistory: {
          createMany: {
            data: [
              { toStatus: BookingStatus.PENDING_ADMIN_VERIFICATION, changedById: customerUser.id, createdAt: subDays(now, 6) },
              { fromStatus: BookingStatus.PENDING_ADMIN_VERIFICATION, toStatus: BookingStatus.APPROVED_PAYMENT_PENDING, changedById: adminUser.id, createdAt: subDays(now, 4) },
              { fromStatus: BookingStatus.APPROVED_PAYMENT_PENDING, toStatus: BookingStatus.PAYMENT_UNDER_VERIFICATION, changedById: customerUser.id, note: "Payment reference submitted", createdAt: subDays(now, 1) },
            ],
          },
        },
      },
    });

    // Booking 4: Confirmed & Active Rental (upcoming return!)
    await prisma.bookingRequest.create({
      data: {
        requestCode: "RNT-2026-DEMO04",
        userId: customerTwo.id,
        bookingType: BookingType.RENT,
        status: BookingStatus.RENTAL_ACTIVE,
        paymentStatus: PaymentStatus.PAYMENT_VERIFIED,
        customerName: customerTwo.fullName,
        customerEmail: customerTwo.email,
        customerPhone: customerTwo.phone ?? "+91 00000 00002",
        deliveryAddress: "<SECONDARY_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000002",
        eventLocation: "<DEMO_SITE_HALL>",
        approvedAt: subDays(now, 12),
        approvedById: adminUser.id,
        confirmedAt: subDays(now, 10),
        createdAt: subDays(now, 14),
        items: {
          create: {
            productId: createdProducts["PRD-003"].id,
            quantity: 1,
            unitPrice: 1450,
            securityDeposit: 8000,
            lineTotal: 10150,
          },
        },
        rentalDetail: {
          create: {
            startDate: subDays(now, 4),
            endDate: addDays(now, 3),
            durationDays: 7,
            bufferDays: 2,
            eventLocation: "<DEMO_SITE_HALL>",
            rentalStatus: RentalLifecycleStatus.RENTAL_ACTIVE,
          },
        },
        quotation: {
          create: {
            subtotal: 10150,
            taxAmount: 1827,
            deliveryCharge: 1200,
            securityDeposit: 8000,
            discountAmount: 0,
            totalPayable: 21177,
            paymentInstructions: "Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
            paymentDeadline: subDays(now, 9),
            issuedById: adminUser.id,
          },
        },
        payments: {
          create: {
            amount: 21177,
            method: PaymentMethod.UPI,
            status: PaymentStatus.PAYMENT_VERIFIED,
            transactionReference: "UPI-DEMO-5521009",
            verifiedById: adminUser.id,
            verifiedAt: subDays(now, 10),
            remarks: "Verified in bank ledger",
          },
        },
        shipment: {
          create: {
            status: ShipmentStatus.RENTAL_ACTIVE,
            shippingPartner: "<LOGISTICS_PARTNER>",
            trackingNumber: "TRK-DEMO-4402",
            dispatchDate: subDays(now, 5),
            expectedDeliveryDate: subDays(now, 4),
            deliveredDate: subDays(now, 4),
            remarks: "Installed and active on site",
            updatedById: adminUser.id,
          },
        },
      },
    });

    // Booking 5: Completed Sale (last month for chart)
    await prisma.bookingRequest.create({
      data: {
        requestCode: "PUR-2026-DEMO05",
        userId: customerUser.id,
        bookingType: BookingType.BUY,
        status: BookingStatus.COMPLETED,
        paymentStatus: PaymentStatus.PAYMENT_VERIFIED,
        customerName: customerUser.fullName,
        customerEmail: customerUser.email,
        customerPhone: customerUser.phone ?? "+91 00000 00001",
        deliveryAddress: "<STREET_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000001",
        approvedAt: subMonths(now, 1),
        approvedById: adminUser.id,
        confirmedAt: subMonths(now, 1),
        createdAt: subDays(subMonths(now, 1), 2),
        items: {
          create: {
            productId: createdProducts["PRD-001"].id,
            quantity: 1,
            unitPrice: 45000,
            lineTotal: 45000,
          },
        },
        quotation: {
          create: {
            subtotal: 45000,
            taxAmount: 8100,
            deliveryCharge: 1200,
            securityDeposit: 0,
            discountAmount: 0,
            totalPayable: 54300,
            paymentInstructions: "Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
            paymentDeadline: subMonths(now, 1),
            issuedById: adminUser.id,
          },
        },
        payments: {
          create: {
            amount: 54300,
            method: PaymentMethod.BANK_NEFT_RTGS,
            status: PaymentStatus.PAYMENT_VERIFIED,
            transactionReference: "UTR-DEMO-11223344",
            verifiedById: adminUser.id,
            verifiedAt: subMonths(now, 1),
          },
        },
        shipment: {
          create: {
            status: ShipmentStatus.DELIVERED,
            shippingPartner: "<LOGISTICS_PARTNER>",
            trackingNumber: "TRK-DEMO-1901",
            dispatchDate: subMonths(now, 1),
            deliveredDate: subMonths(now, 1),
            updatedById: adminUser.id,
          },
        },
      },
    });

    // Booking 6: Completed Sale (2 months ago for chart)
    await prisma.bookingRequest.create({
      data: {
        requestCode: "PUR-2026-DEMO06",
        userId: customerTwo.id,
        bookingType: BookingType.BUY,
        status: BookingStatus.COMPLETED,
        paymentStatus: PaymentStatus.PAYMENT_VERIFIED,
        customerName: customerTwo.fullName,
        customerEmail: customerTwo.email,
        customerPhone: customerTwo.phone ?? "+91 00000 00002",
        deliveryAddress: "<SECONDARY_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000002",
        approvedAt: subMonths(now, 2),
        approvedById: adminUser.id,
        confirmedAt: subMonths(now, 2),
        createdAt: subDays(subMonths(now, 2), 3),
        items: {
          create: {
            productId: createdProducts["PRD-005"].id,
            quantity: 1,
            unitPrice: 54000,
            lineTotal: 54000,
          },
        },
        quotation: {
          create: {
            subtotal: 54000,
            taxAmount: 9720,
            deliveryCharge: 1500,
            securityDeposit: 0,
            discountAmount: 2000,
            totalPayable: 63220,
            paymentInstructions: "Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
            paymentDeadline: subMonths(now, 2),
            issuedById: adminUser.id,
          },
        },
        payments: {
          create: {
            amount: 63220,
            method: PaymentMethod.BANK_NEFT_RTGS,
            status: PaymentStatus.PAYMENT_VERIFIED,
            transactionReference: "UTR-DEMO-22334455",
            verifiedById: adminUser.id,
            verifiedAt: subMonths(now, 2),
          },
        },
      },
    });

    // Booking 7: Rejected request
    await prisma.bookingRequest.create({
      data: {
        requestCode: "RNT-2026-DEMO07",
        userId: customerUser.id,
        bookingType: BookingType.RENT,
        status: BookingStatus.REJECTED,
        paymentStatus: PaymentStatus.NOT_INITIATED,
        customerName: customerUser.fullName,
        customerEmail: customerUser.email,
        customerPhone: customerUser.phone ?? "+91 00000 00001",
        deliveryAddress: "<STREET_ADDRESS>",
        city: "<CITY>",
        state: "<STATE>",
        postalCode: "000001",
        eventLocation: "<SITE_LOCATION>",
        rejectionReason: "Requested quantity exceeded available fleet capacity for the selected dates.",
        createdAt: subDays(subMonths(now, 1), 8),
        items: {
          create: {
            productId: createdProducts["PRD-006"].id,
            quantity: 3,
            unitPrice: 28000,
          },
        },
        rentalDetail: {
          create: {
            startDate: addDays(now, 20),
            endDate: addDays(now, 50),
            durationDays: 30,
            bufferDays: 1,
            eventLocation: "<SITE_LOCATION>",
            rentalStatus: RentalLifecycleStatus.CLOSED,
          },
        },
      },
    });

    // Notifications
    await prisma.notification.createMany({
      data: [
        {
          userId: customerUser.id,
          bookingRequestId: b1.id,
          audience: "CUSTOMER",
          type: "BOOKING_SUBMITTED",
          title: "Booking Request Submitted",
          message: `Request ${b1.requestCode} for <PRODUCT_NAME> is pending administrator verification.`,
        },
        {
          userId: customerUser.id,
          bookingRequestId: b2.id,
          audience: "CUSTOMER",
          type: "BOOKING_APPROVED",
          title: "Booking Approved — Payment Pending",
          message: `Request ${b2.requestCode} has been approved. Please review the quotation and submit payment instructions.`,
        },
        {
          userId: customerUser.id,
          bookingRequestId: b3.id,
          audience: "CUSTOMER",
          type: "PAYMENT_SUBMITTED",
          title: "Payment Submitted",
          message: `Payment reference for ${b3.requestCode} has been submitted and is under administrator verification.`,
        },
        {
          userId: adminUser.id,
          bookingRequestId: b1.id,
          audience: "ADMIN",
          type: "NEW_BOOKING_REQUEST",
          title: "New Purchase Request",
          message: `${customerUser.fullName} submitted purchase request ${b1.requestCode} awaiting verification.`,
        },
        {
          userId: adminUser.id,
          bookingRequestId: b3.id,
          audience: "ADMIN",
          type: "PAYMENT_SUBMITTED",
          title: "Payment Proof Pending Verification",
          message: `Transaction reference UTR-DEMO-88492011 submitted for ${b3.requestCode}.`,
        },
      ],
    });

    await prisma.auditLog.create({
      data: {
        actorId: adminUser.id,
        action: "SEED_INITIALIZED",
        entityType: "SYSTEM",
        entityId: "seed",
        metadata: { products: productSeeds.length, note: "Development placeholder data seeded" },
      },
    });
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
