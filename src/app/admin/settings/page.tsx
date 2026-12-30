"use client";

import { useEffect, useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/AdminShell";
import { formatDateTime } from "@/lib/format";

interface AuditLogRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  actor: { fullName: string; email: string } | null;
}

export default function AdminSettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [company, setCompany] = useState({
    brandName: "Rent",
    tagline: "Discover. Purchase. Rent.",
    email: "<COMPANY_EMAIL>",
    phone: "<COMPANY_PHONE>",
    address: "<COMPANY_ADDRESS>",
    currency: "INR",
  });
  const [payment, setPayment] = useState({
    defaultInstructions: "",
    defaultDeadlineHours: 48,
    defaultTaxRatePercent: 18,
    gatewayEnabled: false,
  });
  const [rental, setRental] = useState({
    defaultPrepBufferDays: 1,
    defaultRentalTerms: "",
  });
  const [providers, setProviders] = useState<{
    notifications: {
      inApp: { configured: boolean; status: string };
      email: { configured: boolean; status: string };
      whatsapp: { configured: boolean; status: string };
    };
    storage: { driver: string; cloudinaryConfigured: boolean };
    paymentGateway: { configured: boolean };
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/settings", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data.settings?.company) setCompany(data.settings.company);
          if (data.settings?.payment) setPayment(data.settings.payment);
          if (data.settings?.rental) setRental(data.settings.rental);
          setProviders(data.providers);
          setAuditLogs(data.auditLogs ?? []);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company, payment, rental }),
      });
      if (!res.ok) {
        const err = await res.json();
        toast.error(err.error || "Failed to save settings");
        return;
      }
      toast.success("Platform settings saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminShell
      title="Settings & Audit Logs"
      subtitle="Configure company placeholders, payment/rental defaults, integration readiness, and audit trails"
    >
      {loading ? (
        <div className="h-64 corner-card animate-pulse bg-neutral-200/70 rounded-md" />
      ) : (
        <div className="space-y-6">
          {/* Provider Readiness Banner */}
          {providers && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {[
                { label: "In-App Notifications", status: providers.notifications.inApp.status, ok: true },
                {
                  label: "Email (SMTP)",
                  status: providers.notifications.email.status,
                  ok: providers.notifications.email.configured,
                },
                {
                  label: "WhatsApp Business API",
                  status: providers.notifications.whatsapp.status,
                  ok: providers.notifications.whatsapp.configured,
                },
                {
                  label: "Payment Gateway",
                  status: providers.paymentGateway.configured ? "CONFIGURED" : "PROVIDER_NOT_CONFIGURED",
                  ok: providers.paymentGateway.configured,
                },
              ].map((p) => (
                <div key={p.label} className="corner-card rounded-md bg-white p-4">
                  <p className="text-[11px] uppercase tracking-wider text-[#5c6e82] font-semibold">
                    {p.label}
                  </p>
                  <span
                    className={`mt-2 inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                      p.ok
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={save} className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="corner-card rounded-md bg-white p-6 space-y-3">
                <h2 className="text-[16px] font-semibold">Company Placeholders</h2>
                <input
                  type="text"
                  value={company.brandName}
                  onChange={(e) => setCompany({ ...company, brandName: e.target.value })}
                  placeholder="Brand name"
                  className="input-field"
                />
                <input
                  type="text"
                  value={company.email}
                  onChange={(e) => setCompany({ ...company, email: e.target.value })}
                  placeholder="<COMPANY_EMAIL>"
                  className="input-field"
                />
                <input
                  type="text"
                  value={company.phone}
                  onChange={(e) => setCompany({ ...company, phone: e.target.value })}
                  placeholder="<COMPANY_PHONE>"
                  className="input-field"
                />
                <input
                  type="text"
                  value={company.address}
                  onChange={(e) => setCompany({ ...company, address: e.target.value })}
                  placeholder="<COMPANY_ADDRESS>"
                  className="input-field"
                />
              </div>

              <div className="corner-card rounded-md bg-white p-6 space-y-3">
                <h2 className="text-[16px] font-semibold">Payment &amp; Rental Defaults</h2>
                <textarea
                  rows={3}
                  value={payment.defaultInstructions}
                  onChange={(e) =>
                    setPayment({ ...payment, defaultInstructions: e.target.value })
                  }
                  placeholder="Default payment instructions"
                  className="input-field"
                />
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Tax %</label>
                    <input
                      type="number"
                      value={payment.defaultTaxRatePercent}
                      onChange={(e) =>
                        setPayment({ ...payment, defaultTaxRatePercent: Number(e.target.value) })
                      }
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Deadline (hrs)</label>
                    <input
                      type="number"
                      value={payment.defaultDeadlineHours}
                      onChange={(e) =>
                        setPayment({ ...payment, defaultDeadlineHours: Number(e.target.value) })
                      }
                      className="input-field"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium mb-1">Prep Buffer (d)</label>
                    <input
                      type="number"
                      value={rental.defaultPrepBufferDays}
                      onChange={(e) =>
                        setRental({ ...rental, defaultPrepBufferDays: Number(e.target.value) })
                      }
                      className="input-field"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="corner-card rounded-md bg-white p-6 space-y-2">
              <label
                htmlFor="admin-default-rental-terms"
                className="block text-[16px] font-semibold text-[#0b192c]"
              >
                Design Notes &amp; Terms and Conditions
              </label>
              <p className="text-[12px] text-[#516276]">
                Default Design Notes &amp; Terms and Conditions applied across quotations and
                customer rental views.
              </p>
              <textarea
                id="admin-default-rental-terms"
                rows={10}
                value={rental.defaultRentalTerms}
                onChange={(e) =>
                  setRental({ ...rental, defaultRentalTerms: e.target.value })
                }
                placeholder="Enter terms and conditions..."
                className="input-field font-mono text-[12.5px] leading-relaxed"
              />
            </div>

            <div className="flex justify-end">
              <button type="submit" disabled={saving} className="btn-primary !px-8">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Settings
              </button>
            </div>
          </form>

          {/* Audit Logs */}
          <div className="corner-card rounded-md bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-black/10 flex items-center gap-2 font-semibold text-[15px]">
              <ShieldAlert className="w-4 h-4 text-[#8a6526]" />
              Recent Administrative Audit Logs
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12px] min-w-[680px]">
                <thead className="bg-[#f6f0e4] uppercase tracking-wider text-[#516276]">
                  <tr>
                    <th className="py-2.5 px-4">Timestamp</th>
                    <th className="py-2.5 px-4">Actor</th>
                    <th className="py-2.5 px-4">Action</th>
                    <th className="py-2.5 px-4">Entity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 px-4 text-[#516276]">{formatDateTime(l.createdAt)}</td>
                      <td className="py-2.5 px-4">{l.actor?.fullName ?? "System"}</td>
                      <td className="py-2.5 px-4 font-mono font-medium">{l.action}</td>
                      <td className="py-2.5 px-4 text-[#3e5268]">
                        {l.entityType} · {l.entityId.slice(0, 10)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
