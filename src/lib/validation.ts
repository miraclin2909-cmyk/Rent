import { z } from "zod";

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  phone: z.string().trim().min(7, "Phone number is required").max(30),
  companyName: z.string().trim().max(120).optional().or(z.literal("")),
  password: z.string().min(8, "Password must be at least 8 characters").max(100),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const buyBookingSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(1000),
  customerName: z.string().trim().min(2, "Customer name is required").max(120),
  customerEmail: z.string().trim().email("Valid email is required").toLowerCase(),
  customerPhone: z.string().trim().min(7, "Phone number is required").max(30),
  deliveryAddress: z.string().trim().min(5, "Delivery address is required").max(500),
  city: z.string().trim().min(2, "City is required").max(100),
  state: z.string().trim().min(2, "State is required").max(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  idempotencyKey: z.string().trim().max(120).optional(),
  useCustomMeasurements: z.union([z.boolean(), z.string()]).optional(),
  mWid: z.coerce.number().positive().max(500000).optional(),
  mHgt: z.coerce.number().positive().max(500000).optional(),
  mLen: z.coerce.number().positive().max(500000).optional(),
  mUnit: z.enum(["ft", "mm"]).optional(),
});

export const rentBookingSchema = buyBookingSchema
  .extend({
    startDate: z.string().min(1, "Rental start date is required"),
    endDate: z.string().min(1, "Rental end date is required"),
    eventLocation: z.string().trim().min(2, "Event/use location is required").max(300),
  })
  .superRefine((data, ctx) => {
    const start = new Date(data.startDate);
    const end = new Date(data.endDate);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (Number.isNaN(start.getTime())) {
      ctx.addIssue({ code: "custom", path: ["startDate"], message: "Invalid start date" });
      return;
    }
    if (Number.isNaN(end.getTime())) {
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "Invalid end date" });
      return;
    }
    if (start < today) {
      ctx.addIssue({
        code: "custom",
        path: ["startDate"],
        message: "Start date cannot be in the past",
      });
    }
    if (end < start) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date cannot be earlier than start date",
      });
    }
  });

export const productSchema = z.object({
  sku: z.string().trim().min(2).max(60),
  name: z.string().trim().min(1).max(160).default("<PRODUCT_NAME>"),
  shortDescription: z.string().trim().min(1).max(400).default("<PRODUCT_DESCRIPTION>"),
  description: z.string().trim().min(1).max(5000).default("<PRODUCT_DESCRIPTION>"),
  categoryId: z.string().min(1, "Category is required"),
  buyPrice: z.coerce.number().min(0).nullable().optional(),
  rentPrice: z.coerce.number().min(0).nullable().optional(),
  rentalBasis: z.enum(["DAILY", "WEEKLY", "MONTHLY"]).default("DAILY"),
  minRentalQty: z.coerce.number().int().min(1).default(1),
  maxRentalQty: z.coerce.number().int().min(1).default(10),
  securityDeposit: z.coerce.number().min(0).nullable().optional(),
  prepBufferDays: z.coerce.number().int().min(0).max(30).default(1),
  condition: z.enum(["NEW", "REFURBISHED", "FIELD_TESTED"]).default("NEW"),
  buyEnabled: z.boolean().default(true),
  rentEnabled: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
  totalStock: z.coerce.number().int().min(0).default(0),
  reorderThreshold: z.coerce.number().int().min(0).default(3),
  rentalConditions: z.string().max(3000).optional().or(z.literal("")),
  termsConditions: z.string().max(3000).optional().or(z.literal("")),
  technicalSpecs: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  images: z
    .array(
      z.object({
        url: z.string().min(1),
        altText: z.string().optional(),
        isPrimary: z.boolean().optional(),
      })
    )
    .optional(),
  features: z
    .array(
      z.object({
        iconName: z.string().default("CheckCircle2"),
        title: z.string().min(1),
        description: z.string().optional(),
      })
    )
    .optional(),
});

export const approveBookingSchema = z.object({
  subtotal: z.coerce.number().min(0),
  taxAmount: z.coerce.number().min(0).default(0),
  deliveryCharge: z.coerce.number().min(0).default(0),
  securityDeposit: z.coerce.number().min(0).default(0),
  discountAmount: z.coerce.number().min(0).default(0),
  paymentInstructions: z.string().trim().min(5, "Payment instructions are required").max(2000),
  paymentDeadline: z.string().min(1, "Payment deadline is required"),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const rejectBookingSchema = z.object({
  reason: z.string().trim().min(3, "Rejection reason is required").max(1000),
});

export const submitPaymentSchema = z.object({
  method: z.enum(["MANUAL_TRANSFER", "BANK_NEFT_RTGS", "UPI", "CARD_GATEWAY", "GATEWAY_PENDING"]),
  paymentPlan: z.enum(["FULL", "ADVANCE", "BALANCE"]).optional().default("FULL"),
  transactionReference: z.string().trim().min(3, "Transaction reference ID is required").max(160),
  remarks: z.string().trim().max(1000).optional().or(z.literal("")),
  proofUrl: z.string().optional().or(z.literal("")),
  proofName: z.string().optional().or(z.literal("")),
  proofMime: z.string().optional().or(z.literal("")),
});

export const verifyPaymentSchema = z.object({
  action: z.enum(["VERIFY", "REJECT"]),
  remarks: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const shipmentUpdateSchema = z.object({
  status: z.enum([
    "ORDER_PROCESSING",
    "PACKING",
    "READY_FOR_DISPATCH",
    "SHIPPED",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "SCHEDULED_INSTALLATION",
    "INSTALLATION_COMPLETED",
    "RENTAL_ACTIVE",
    "DISMANTLING_SCHEDULED",
    "RETURNED",
    "INSPECTION_COMPLETED",
    "BOOKING_CLOSED",
  ]),
  shippingPartner: z.string().trim().max(160).optional().or(z.literal("")),
  trackingNumber: z.string().trim().max(160).optional().or(z.literal("")),
  dispatchDate: z.string().optional().or(z.literal("")),
  expectedDeliveryDate: z.string().optional().or(z.literal("")),
  deliveredDate: z.string().optional().or(z.literal("")),
  remarks: z.string().trim().max(1000).optional().or(z.literal("")),
  inspectionNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const inventoryAdjustSchema = z.object({
  productId: z.string().min(1),
  type: z.enum(["RESTOCK", "DAMAGE", "ADJUSTMENT"]),
  quantityDelta: z.coerce.number().int().refine((v) => v !== 0, "Quantity must be non-zero"),
  notes: z.string().trim().min(2, "Reason/notes required").max(500),
});
