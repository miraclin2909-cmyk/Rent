"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { PaymentStatus } from "@prisma/client";
import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { BookingTypeBadge, PaymentStatusBadge } from "@/components/StatusBadge";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  filterVisiblePayments,
  formatPaymentMethodLabel,
} from "@/lib/payment-options";

export interface AdminPaymentRow {
  id: string;
  amount: number;
  method: string;
  status: PaymentStatus;
  transactionReference: string | null;
  remarks: string | null;
  createdAt: string;
  verifiedAt: string | null;
  proofs: Array<{ id: string; fileUrl: string; fileName: string }>;
  bookingRequest: {
    id: string;
    requestCode: string;
    bookingType: "BUY" | "RENT";
    customerName: string;
    customerEmail: string;
  };
}

const PENDING_STATUSES = new Set<PaymentStatus>([
  "NOT_INITIATED",
  "AWAITING_PAYMENT",
  "PAYMENT_SUBMITTED",
  "UNDER_VERIFICATION",
]);

const COMPLETED_STATUSES = new Set<PaymentStatus>(["PAYMENT_VERIFIED"]);

export function AdminPaymentsClient({
  initialPayments,
  initialNotice = "",
  initialError = "",
}: {
  initialPayments: AdminPaymentRow[];
  initialNotice?: string;
  initialError?: string;
}) {
  const [payments, setPayments] = useState<AdminPaymentRow[]>(initialPayments);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(initialNotice || null);
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError || null);

  async function refreshPayments() {
    const res = await fetch("/api/admin/payments", {
      cache: "no-store",
      credentials: "include",
    });
    if (res.status === 401 || res.status === 403) {
      window.location.assign("/admin/login?next=/admin/payments");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setPayments(data.payments ?? []);
    }
  }

  async function handleActionSubmit(
    e: FormEvent<HTMLFormElement>,
    paymentId: string,
    action: "VERIFY" | "REJECT"
  ) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const remarks = String(fd.get("remarks") || "").trim();

    setBusyId(paymentId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await fetch(`/api/admin/payments/${paymentId}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          action,
          remarks:
            remarks ||
            (action === "VERIFY"
              ? "Verified by administrator."
              : "Payment verification rejected by administrator."),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        window.location.assign("/admin/login?next=/admin/payments");
        return;
      }
      if (!res.ok) {
        setErrorMsg(data.error || "Payment verification action failed.");
        toast.error(data.error || "Action failed.");
        return;
      }
      const msg =
        action === "VERIFY"
          ? "Payment verified, inventory committed, and booking confirmed!"
          : "Payment rejected. Booking remains unconfirmed.";
      setNoticeMsg(msg);
      toast.success(msg);
      await refreshPayments();
    } catch {
      setErrorMsg("Network error while updating payment.");
    } finally {
      setBusyId(null);
    }
  }

  // Hide superseded empty AWAITING_PAYMENT placeholder rows when the booking already has real payment activity
  const visiblePayments = filterVisiblePayments(payments);

  const pendingPayments = visiblePayments.filter((p) => PENDING_STATUSES.has(p.status));
  const completedPayments = visiblePayments.filter((p) => COMPLETED_STATUSES.has(p.status));
  const otherPayments = visiblePayments.filter(
    (p) => !PENDING_STATUSES.has(p.status) && !COMPLETED_STATUSES.has(p.status)
  );

  const completedTotal = completedPayments.reduce((s, p) => s + p.amount, 0);
  const pendingTotal = pendingPayments.reduce((s, p) => s + p.amount, 0);
  const awaitingVerificationCount = pendingPayments.filter(
    (p) => p.status === "PAYMENT_SUBMITTED" || p.status === "UNDER_VERIFICATION"
  ).length;

  function renderTable(rows: AdminPaymentRow[], emptyText: string, allowActions: boolean) {
    if (rows.length === 0) {
      return <div className="p-8 text-center text-[13px] text-[#516276]">{emptyText}</div>;
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] min-w-[960px]">
          <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
            <tr>
              <th className="py-3 px-4">Booking ID</th>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">Type</th>
              <th className="py-3 px-4">Method</th>
              <th className="py-3 px-4">Amount</th>
              <th className="py-3 px-4">Reference / Proof</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Status</th>
              {allowActions && <th className="py-3 px-4 text-right">Verification</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-black/[0.06]">
            {rows.map((p) => {
              const canVerify =
                p.status === "PAYMENT_SUBMITTED" || p.status === "UNDER_VERIFICATION";
              return (
                <tr key={p.id} className="hover:bg-[#f6f0e4]">
                  <td className="py-3 px-4 font-mono font-medium">
                    <Link
                      href={`/admin/bookings/${p.bookingRequest.id}`}
                      className="hover:underline"
                    >
                      {p.bookingRequest.requestCode}
                    </Link>
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-medium text-[#0b192c]">
                      {p.bookingRequest.customerName}
                    </p>
                    <p className="text-[11px] text-[#5c6e82]">
                      {p.bookingRequest.customerEmail}
                    </p>
                  </td>
                  <td className="py-3 px-4">
                    <BookingTypeBadge type={p.bookingRequest.bookingType} />
                  </td>
                  <td className="py-3 px-4 text-[#2c4159] whitespace-nowrap">
                    {formatPaymentMethodLabel(p)}
                  </td>
                  <td className="py-3 px-4 font-semibold whitespace-nowrap">
                    {formatCurrency(p.amount)}
                  </td>
                  <td className="py-3 px-4">
                    <p className="font-mono text-[12px]">{p.transactionReference || "—"}</p>
                    {p.remarks && (
                      <p
                        className="text-[11px] text-[#516276] max-w-[220px] truncate"
                        title={p.remarks}
                      >
                        {p.remarks}
                      </p>
                    )}
                    {p.proofs.length > 0 && (
                      <a
                        href={p.proofs[0].fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-[#8a6526] underline mt-0.5"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Proof ({p.proofs[0].fileName})
                      </a>
                    )}
                  </td>
                  <td className="py-3 px-4 text-[#516276] whitespace-nowrap">
                    {formatDateTime(p.verifiedAt ?? p.createdAt)}
                  </td>
                  <td className="py-3 px-4">
                    <PaymentStatusBadge status={p.status} />
                  </td>
                  {allowActions && (
                    <td className="py-3 px-4 text-right">
                      {canVerify ? (
                        <div className="inline-flex flex-wrap items-center gap-1.5 justify-end">
                          {/* Native POST form for Verify + progressive JS enhancement */}
                          <form
                            method="POST"
                            action={`/api/admin/payments/${p.id}/verify`}
                            onSubmit={(e) => handleActionSubmit(e, p.id, "VERIFY")}
                            className="m-0"
                          >
                            <input type="hidden" name="action" value="VERIFY" />
                            <input
                              type="hidden"
                              name="remarks"
                              value="Verified by administrator."
                            />
                            <input type="hidden" name="returnTo" value="/admin/payments" />
                            <button
                              type="submit"
                              disabled={busyId === p.id}
                              data-payment-action="verify"
                              className="inline-flex items-center gap-1 rounded bg-emerald-600 text-white px-2.5 py-1.5 text-[11.5px] font-semibold hover:bg-emerald-700 cursor-pointer disabled:opacity-60"
                            >
                              {busyId === p.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Verify
                            </button>
                          </form>

                          {/* Native POST form for Reject + optional reason + progressive JS enhancement */}
                          <form
                            method="POST"
                            action={`/api/admin/payments/${p.id}/verify`}
                            onSubmit={(e) => handleActionSubmit(e, p.id, "REJECT")}
                            className="m-0 inline-flex items-center gap-1"
                          >
                            <input type="hidden" name="action" value="REJECT" />
                            <input type="hidden" name="returnTo" value="/admin/payments" />
                            <input
                              type="text"
                              name="remarks"
                              placeholder="Reason (opt.)"
                              aria-label={`Rejection reason for ${p.bookingRequest.requestCode}`}
                              className="input-field !py-1 !px-2 !text-[11.5px] !w-28"
                            />
                            <button
                              type="submit"
                              disabled={busyId === p.id}
                              data-payment-action="reject"
                              className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 text-red-700 px-2.5 py-1.5 text-[11.5px] font-semibold hover:bg-red-100 cursor-pointer disabled:opacity-60"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Reject
                            </button>
                          </form>
                        </div>
                      ) : (
                        <Link
                          href={`/admin/bookings/${p.bookingRequest.id}`}
                          className="text-[12px] text-[#8a6526] hover:underline whitespace-nowrap"
                        >
                          Awaiting customer
                        </Link>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="corner-card rounded-md bg-emerald-50 border border-emerald-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-emerald-800 font-semibold">
            Completed Payments ({completedPayments.length})
          </p>
          <p className="text-[24px] font-semibold text-emerald-950 mt-1">
            {formatCurrency(completedTotal)}
          </p>
        </div>
        <div className="corner-card rounded-md bg-amber-50 border border-amber-200 p-4">
          <p className="text-[11px] uppercase tracking-wider text-amber-800 font-semibold">
            Pending Payments ({pendingPayments.length})
          </p>
          <p className="text-[24px] font-semibold text-amber-950 mt-1">
            {formatCurrency(pendingTotal)}
          </p>
        </div>
        <div className="corner-card rounded-md bg-white p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
            Needs Verification
          </p>
          <p className="text-[24px] font-semibold text-[#0b192c] mt-1">
            {awaitingVerificationCount}
          </p>
        </div>
        <div className="corner-card rounded-md bg-white p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
            Rejected / Refunded
          </p>
          <p className="text-[24px] font-semibold text-red-700 mt-1">{otherPayments.length}</p>
        </div>
      </div>

      {noticeMsg && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900 flex items-center gap-2 font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{noticeMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-900 font-medium"
        >
          {errorMsg}
        </div>
      )}

      {/* Pending Payments Section */}
      <div className="corner-card rounded-md bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 bg-amber-50/40">
          <div>
            <h2 className="text-[15px] font-semibold text-[#0b192c]">
              Pending Payments ({pendingPayments.length})
            </h2>
            <p className="text-[12px] text-[#516276]">
              Awaiting customer submission or administrator verification
            </p>
          </div>
          <span className="text-[13px] font-semibold text-amber-800">
            Total Pending: {formatCurrency(pendingTotal)}
          </span>
        </div>
        {renderTable(pendingPayments, "No pending payments right now.", true)}
      </div>

      {/* Completed Payments Section */}
      <div className="corner-card rounded-md bg-white overflow-hidden">
        <div className="px-5 py-4 border-b border-black/10 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/40">
          <div>
            <h2 className="text-[15px] font-semibold text-[#0b192c]">
              Completed Payments ({completedPayments.length})
            </h2>
            <p className="text-[12px] text-[#516276]">
              Verified payments with confirmed bookings and committed stock
            </p>
          </div>
          <span className="text-[13px] font-semibold text-emerald-800">
            Total Completed: {formatCurrency(completedTotal)}
          </span>
        </div>
        {renderTable(
          completedPayments,
          "No completed payments recorded yet. Verified customer payments will appear here.",
          false
        )}
      </div>

      {/* Rejected / Refunded */}
      {otherPayments.length > 0 && (
        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-black/10">
            <h2 className="text-[15px] font-semibold text-[#0b192c]">
              Rejected / Refunded Payments ({otherPayments.length})
            </h2>
          </div>
          {renderTable(otherPayments, "", false)}
        </div>
      )}
    </div>
  );
}
