import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  listQuotationRequests,
  type QuotationRequestStatus,
} from "@/lib/quotation-requests-store";

export const dynamic = "force-dynamic";

function statusMeta(status: QuotationRequestStatus): { label: string; cls: string } {
  if (status === "APPROVED_QUOTED") {
    return { label: "Approved / Quoted", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" };
  }
  if (status === "REJECTED") {
    return { label: "Rejected", cls: "bg-red-50 text-red-800 border-red-200" };
  }
  return { label: "Pending Admin Review", cls: "bg-amber-50 text-amber-800 border-amber-200" };
}

export default async function MyQuotationsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/my-quotations");
  }

  const quotations = await listQuotationRequests({ userId: session.userId });

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#136c45] font-semibold mb-1.5">
              Customer Account
            </p>
            <h1 className="text-[32px] font-semibold text-[#0b2e22]">My Quotations</h1>
            <p className="text-[14px] text-[#3d594c] mt-1">
              Track your submitted purchase and rental quotation requests.
            </p>
          </div>
          <Link href="/products" className="btn-primary !py-2.5 no-underline">
            Browse Products
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-black/10 flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#0b2e22]">Quotation Requests</h2>
            <span className="text-[12px] text-[#5b7669]">{quotations.length} record(s)</span>
          </div>

          {quotations.length === 0 ? (
            <div className="p-14 text-center">
              <FileText className="w-10 h-10 text-[#6c8779] mx-auto mb-3" />
              <p className="text-[16px] font-semibold text-[#0b2e22]">No quotations yet</p>
              <p className="text-[14px] text-[#3d594c] mt-1 mb-5">
                Open any product and choose Buy Now or Rent Now to request a quotation.
              </p>
              <Link href="/products" className="btn-primary no-underline inline-flex">
                Explore Products
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-black/10 bg-[#f2f7f4] text-[11px] uppercase tracking-[0.08em] text-[#4c695b]">
                    <th className="py-3 px-4 font-semibold">Quotation ID</th>
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                    <th className="py-3 px-4 font-semibold">Qty</th>
                    <th className="py-3 px-4 font-semibold">Dates / Dimensions</th>
                    <th className="py-3 px-4 font-semibold">Amount</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Submitted</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] text-[13px]">
                  {quotations.map((q) => {
                    const meta = statusMeta(q.status);
                    const isPending = q.status === "PENDING_ADMIN_REVIEW";
                    const isConfirmed = q.status === "APPROVED_QUOTED" && q.confirmedTotal !== null;
                    const displayAmount = isConfirmed ? q.confirmedTotal! : q.estimatedTotal;
                    const isAccepted = q.customerDecision === "ACCEPTED" || Boolean(q.bookingRequestId);
                    const isDeclined = q.customerDecision === "DECLINED";
                    const actionLabel = isAccepted
                      ? "View Booking"
                      : q.status === "APPROVED_QUOTED" && !isDeclined
                      ? "Review & Accept"
                      : q.status === "REJECTED"
                      ? "View Reason"
                      : "Edit Request";

                    return (
                      <tr key={q.id} className="hover:bg-[#f2f7f4]/60 align-top">
                        <td className="py-3.5 px-4 font-mono font-semibold text-[#0b2e22] whitespace-nowrap">
                          <Link
                            href={isPending ? `/my-quotations/${q.id}?edit=1` : `/my-quotations/${q.id}`}
                            className={`hover:underline no-underline ${
                              isPending ? "text-[#4c695b] hover:text-[#0e7a4d]" : "text-[#0b2e22] hover:text-[#0e7a4d]"
                            }`}
                          >
                            {q.requestCode}
                          </Link>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={q.productImageUrl || "/images/product-1.jpg"}
                              alt=""
                              className="w-10 h-8 object-cover rounded border border-black/10 shrink-0"
                            />
                            <div>
                              <p className="font-medium text-[#0b2e22]">{q.productName}</p>
                              <p className="text-[11px] font-mono text-[#5b7669]">{q.productSku}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                              q.requestType === "RENTAL"
                                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                : "bg-[#0b2e22] text-white border-[#0b2e22]"
                            }`}
                          >
                            {q.requestType === "RENTAL" ? "Rental" : "Purchase"}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-medium">{q.quantity}</td>
                        <td className="py-3.5 px-4 text-[#3d594c] text-[12px]">
                          {q.requestType === "RENTAL" ? (
                            <div className="space-y-0.5">
                              <p>
                                {formatDate(q.startDate)} → {formatDate(q.endDate)} ({q.rentalDays}d)
                              </p>
                              {q.requestedWidth && q.requestedHeight && (
                                <p className="text-[#5b7669]">
                                  Size: {q.requestedWidth} × {q.requestedHeight}{" "}
                                  {q.measurementUnit || "ft"}
                                </p>
                              )}
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {isConfirmed ? (
                            <>
                              <p className="font-semibold text-[#0b2e22]">
                                {formatCurrency(displayAmount)}
                              </p>
                              <p className="text-[11px] text-[#5b7669]">Confirmed by admin</p>
                              {(q.confirmedDiscountAmount ?? 0) > 0 && (
                                <p className="text-[11px] font-medium text-emerald-700">
                                  Discount: −{formatCurrency(q.confirmedDiscountAmount!)}
                                </p>
                              )}
                              {q.requestType === "RENTAL" && (
                                <p className="text-[11px] text-amber-800 mt-0.5">
                                  Deposit:{" "}
                                  {q.confirmedSecurityDeposit !== null
                                    ? formatCurrency(q.confirmedSecurityDeposit)
                                    : "To be confirmed"}
                                </p>
                              )}
                            </>
                          ) : q.status === "REJECTED" ? (
                            <p className="text-[12px] text-[#5b7669]">—</p>
                          ) : (
                            <p className="text-[12px] text-amber-800 font-medium">
                              Awaiting admin quote
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 space-y-1">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${meta.cls}`}
                          >
                            {meta.label}
                          </span>
                          {isAccepted && (
                            <div>
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300 whitespace-nowrap">
                                Accepted · {q.bookingRequestCode || "Booking Created"}
                              </span>
                            </div>
                          )}
                          {isDeclined && (
                            <div>
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-300 whitespace-nowrap">
                                Declined by You
                              </span>
                            </div>
                          )}
                          {q.adminRemarks && (
                            <p className="text-[11.5px] text-[#3d594c] max-w-[220px]">
                              Admin: {q.adminRemarks}
                            </p>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[#3d594c] whitespace-nowrap">
                          {formatDate(q.createdAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <Link
                            href={isPending ? `/my-quotations/${q.id}?edit=1` : `/my-quotations/${q.id}`}
                            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-[12px] font-semibold no-underline transition-colors ${
                              q.status === "APPROVED_QUOTED" && !isAccepted && !isDeclined
                                ? "bg-[#0e7a4d] hover:bg-[#07291d] text-white"
                                : isPending
                                ? "border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900"
                                : "border border-black/15 bg-white hover:bg-[#f2f7f4] text-[#0b2e22]"
                            }`}
                          >
                            {actionLabel}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
