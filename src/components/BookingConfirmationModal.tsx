"use client";

import { useEffect } from "react";
import { CheckCircle2 } from "lucide-react";

interface BookingConfirmationModalProps {
  open: boolean;
  requestCode: string;
  message?: string;
  closeHref?: string;
  onClose: () => void;
}

export function BookingConfirmationModal({
  open,
  requestCode,
  message = "Your purchase will be verified and notify you soon.",
  closeHref,
  onClose,
}: BookingConfirmationModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (closeHref) {
          window.location.assign(closeHref);
        } else {
          onClose();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, closeHref, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-confirmation-title"
      onClick={() => {
        if (closeHref) {
          window.location.assign(closeHref);
        } else {
          onClose();
        }
      }}
    >
      <div
        className="corner-card w-full max-w-md rounded-md p-8 text-center bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto w-14 h-14 rounded-full bg-[#5fd194]/25 border border-[#5fd194] flex items-center justify-center mb-5">
          <CheckCircle2 className="w-7 h-7 text-[#0f4d32]" />
        </div>
        <h3
          id="booking-confirmation-title"
          className="text-[20px] font-semibold text-[#0b2e22] mb-2"
        >
          Request Submitted
        </h3>
        <p className="text-[15px] text-[#1d3c30] leading-relaxed mb-4">
          {message}
        </p>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#f2f7f4] border border-black/10 mb-6">
          <span className="text-[12px] text-[#5b7669] uppercase tracking-wider">Request ID</span>
          <span className="font-mono text-[13px] font-semibold text-[#0b2e22]">
            {requestCode}
          </span>
        </div>
        <div>
          {closeHref ? (
            <a
              href={closeHref}
              id="booking-confirm-ok-btn"
              onClick={() => {
                onClose();
              }}
              className="btn-primary w-full sm:w-auto !px-10 no-underline"
            >
              OK
            </a>
          ) : (
            <button
              type="button"
              id="booking-confirm-ok-btn"
              onClick={onClose}
              className="btn-primary w-full sm:w-auto !px-10"
            >
              OK
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
