import { prisma } from "@/lib/prisma";
import { TERMS_AND_CONDITIONS_TEXT } from "@/lib/terms";

export interface CompanySettings {
  brandName: string;
  tagline: string;
  email: string;
  phone: string;
  address: string;
  currency: string;
  socialLinks: {
    linkedin: string;
    x: string;
    youtube: string;
  };
}

export interface PaymentSettings {
  defaultInstructions: string;
  defaultDeadlineHours: number;
  defaultTaxRatePercent: number;
  gatewayEnabled: boolean;
}

export interface RentalSettings {
  defaultPrepBufferDays: number;
  defaultRentalTerms: string;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  brandName: "Rent",
  tagline: "Discover. Purchase. Rent.",
  email: "<COMPANY_EMAIL>",
  phone: "<COMPANY_PHONE>",
  address: "<COMPANY_ADDRESS>",
  currency: "INR",
  socialLinks: {
    linkedin: "#",
    x: "#",
    youtube: "#",
  },
};

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  defaultInstructions:
    "Please transfer the approved total payable amount via your preferred bank transfer / UPI method and submit the transaction reference ID along with proof of payment for administrator verification. Account details placeholder: <BANK_ACCOUNT_DETAILS>.",
  defaultDeadlineHours: 48,
  defaultTaxRatePercent: 18,
  gatewayEnabled: false,
};

export const DEFAULT_RENTAL_SETTINGS: RentalSettings = {
  defaultPrepBufferDays: 1,
  defaultRentalTerms: TERMS_AND_CONDITIONS_TEXT,
};

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await prisma.siteSetting.findUnique({ where: { key } });
    if (!row || !row.value || typeof row.value !== "object") return fallback;
    return { ...fallback, ...(row.value as Record<string, unknown>) } as T;
  } catch {
    return fallback;
  }
}

export async function getAllSettings() {
  const [company, payment, rental] = await Promise.all([
    getSetting<CompanySettings>("company", DEFAULT_COMPANY_SETTINGS),
    getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
    getSetting<RentalSettings>("rental", DEFAULT_RENTAL_SETTINGS),
  ]);
  return { company, payment, rental };
}
