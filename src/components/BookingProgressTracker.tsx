import type { BookingStatus, BookingType, PaymentStatus } from "@prisma/client";
import { Check, XCircle } from "lucide-react";

interface BookingProgressTrackerProps {
  bookingType: BookingType;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
}

const BUY_STEPS = [
  { key: "SUBMITTED", label: "Request Submitted" },
  { key: "VERIFY", label: "Admin Verification" },
  { key: "APPROVED", label: "Booking Approved" },
  { key: "PAYMENT_PENDING", label: "Payment Pending" },
  { key: "PAYMENT_VERIFIED", label: "Payment Verified" },
  { key: "CONFIRMED", label: "Booking Confirmed" },
  { key: "PROCESSING", label: "Processing" },
  { key: "SHIPPED", label: "Shipped / Dispatched" },
  { key: "COMPLETED", label: "Delivered / Completed" },
];

function resolveActiveIndex(status: BookingStatus, paymentStatus: PaymentStatus): number {
  switch (status) {
    case "PENDING_ADMIN_VERIFICATION":
      return 1;
    case "APPROVED_PAYMENT_PENDING":
    case "PAYMENT_SUBMITTED":
    case "PAYMENT_UNDER_VERIFICATION":
      // Never mark "Payment Verified" (step 5 / index 4) until an admin actually verifies payment!
      return paymentStatus === "PAYMENT_VERIFIED" ? 4 : 3;
    case "CONFIRMED":
      return 5;
    case "PROCESSING":
      return 6;
    case "SHIPPED":
    case "RENTAL_ACTIVE":
      return 7;
    case "DELIVERED":
    case "RETURNED":
    case "COMPLETED":
      return 8;
    default:
      return 0;
  }
}

export function BookingProgressTracker({
  bookingType,
  status,
  paymentStatus,
}: BookingProgressTrackerProps) {
  if (status === "REJECTED" || status === "CANCELLED") {
    return (
      <div className="flex items-center gap-3 p-4 rounded-md border border-red-200 bg-red-50 text-red-900 text-[14px]">
        <XCircle className="w-5 h-5 shrink-0" />
        <div>
          <p className="font-semibold">
            {status === "REJECTED" ? "Request Rejected" : "Request Cancelled"}
          </p>
          <p className="text-[13px] opacity-80">
            Fulfilment stages are halted for this request.
          </p>
        </div>
      </div>
    );
  }

  const isPaymentRejected = paymentStatus === "PAYMENT_REJECTED";
  const isPaymentUnderReview =
    status === "PAYMENT_SUBMITTED" || status === "PAYMENT_UNDER_VERIFICATION";

  const steps = BUY_STEPS.map((s) => {
    if (bookingType === "RENT" && s.key === "SHIPPED") {
      return { ...s, label: "Dispatched / Rental Active" };
    }
    if (bookingType === "RENT" && s.key === "COMPLETED") {
      return { ...s, label: "Returned / Completed" };
    }
    if (s.key === "PAYMENT_PENDING" && isPaymentRejected) {
      return { ...s, label: "Payment Rejected" };
    }
    if (s.key === "PAYMENT_PENDING" && isPaymentUnderReview) {
      return { ...s, label: "Payment Under Review" };
    }
    if (s.key === "PAYMENT_VERIFIED" && isPaymentRejected) {
      return { ...s, label: "Verification Pending" };
    }
    return s;
  });

  const activeIdx = resolveActiveIndex(status, paymentStatus);

  return (
    <div className="w-full overflow-x-auto pb-2">
      <div className="min-w-[720px] grid grid-cols-9 gap-2">
        {steps.map((step, idx) => {
          const isRejectedStep = step.key === "PAYMENT_PENDING" && isPaymentRejected;
          const isDone = !isRejectedStep && (idx < activeIdx || status === "COMPLETED");
          const isCurrent = !isRejectedStep && idx === activeIdx && status !== "COMPLETED";
          return (
            <div key={step.key} className="flex flex-col items-center text-center relative">
              {idx > 0 && (
                <div
                  className={`absolute top-3.5 -left-1/2 w-full h-[2px] ${
                    isRejectedStep
                      ? "bg-red-300"
                      : idx <= activeIdx || status === "COMPLETED"
                      ? "bg-[#5fd194]"
                      : "bg-black/10"
                  }`}
                />
              )}
              <div
                className={`relative z-10 w-7 h-7 rounded-full flex items-center justify-center text-[11px] font-semibold border transition-colors ${
                  isRejectedStep
                    ? "bg-red-600 border-red-700 text-white"
                    : isDone
                    ? "bg-[#0b2e22] border-[#0b2e22] text-[#5fd194]"
                    : isCurrent
                    ? "bg-[#5fd194] border-[#0b2e22] text-[#0b2e22]"
                    : "bg-white border-black/15 text-[#6c8779]"
                }`}
              >
                {isRejectedStep ? (
                  <XCircle className="w-4 h-4" />
                ) : isDone ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  idx + 1
                )}
              </div>
              <p
                className={`mt-2 text-[11px] leading-tight px-0.5 ${
                  isRejectedStep
                    ? "font-semibold text-red-700"
                    : isCurrent || isDone
                    ? "font-medium text-[#0b2e22]"
                    : "text-[#6c8779]"
                }`}
              >
                {step.label}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
