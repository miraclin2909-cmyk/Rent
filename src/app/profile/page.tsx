"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, MapPin, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { useAuth } from "@/components/AuthProvider";

interface AddressItem {
  id: string;
  label: string;
  line1: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  isDefault: boolean;
}

export default function ProfilePage() {
  const { refresh } = useAuth();
  const [profile, setProfile] = useState({ fullName: "", email: "", phone: "", companyName: "" });
  const [addresses, setAddresses] = useState<AddressItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [addingAddr, setAddingAddr] = useState(false);
  const [newAddr, setNewAddr] = useState({
    label: "Facility",
    line1: "",
    city: "",
    state: "",
    postalCode: "",
    country: "<COUNTRY>",
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data.user) {
        setProfile({
          fullName: data.user.fullName ?? "",
          email: data.user.email ?? "",
          phone: data.user.phone ?? "",
          companyName: data.user.companyName ?? "",
        });
        setAddresses(data.user.addresses ?? []);
      }
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: profile.fullName,
          phone: profile.phone,
          companyName: profile.companyName,
        }),
      });
      if (!res.ok) {
        toast.error("Failed to update profile");
        return;
      }
      toast.success("Profile updated.");
      await refresh();
    } finally {
      setSaving(false);
    }
  }

  async function addAddress(e: React.FormEvent) {
    e.preventDefault();
    setAddingAddr(true);
    try {
      const res = await fetch("/api/addresses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newAddr),
      });
      if (!res.ok) {
        toast.error("Failed to add address");
        return;
      }
      setNewAddr({
        label: "Facility",
        line1: "",
        city: "",
        state: "",
        postalCode: "",
        country: "<COUNTRY>",
      });
      toast.success("Address saved.");
      await load();
    } finally {
      setAddingAddr(false);
    }
  }

  async function deleteAddress(id: string) {
    await fetch(`/api/addresses/${id}`, { method: "DELETE" });
    await load();
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1040px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div>
          <p className="text-[12px] uppercase tracking-[0.14em] text-[#136c45] font-semibold mb-1">
            Account Settings
          </p>
          <h1 className="text-[30px] font-semibold text-[#0b2e22]">Customer Profile</h1>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={saveProfile} className="corner-card rounded-md p-6 bg-white space-y-4">
            <h2 className="text-[17px] font-semibold">Profile Details</h2>
            <div>
              <label className="block text-[12px] font-medium mb-1">Full Name</label>
              <input
                type="text"
                required
                value={profile.fullName}
                onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Email (read-only)</label>
              <input
                type="email"
                readOnly
                value={profile.email}
                className="input-field bg-[#f2f7f4] text-[#5b7669]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Phone</label>
              <input
                type="tel"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Company / Organization</label>
              <input
                type="text"
                value={profile.companyName}
                onChange={(e) => setProfile({ ...profile, companyName: e.target.value })}
                className="input-field"
              />
            </div>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Save Changes
            </button>
          </form>

          <div className="corner-card rounded-md p-6 bg-white space-y-4">
            <h2 className="text-[17px] font-semibold">Saved Addresses</h2>
            <div className="space-y-3">
              {addresses.map((a) => (
                <div
                  key={a.id}
                  className="p-3.5 rounded-md border border-black/10 bg-[#f2f7f4] flex items-start justify-between gap-3 text-[13px]"
                >
                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#136c45] mt-0.5 shrink-0" />
                    <div>
                      <p className="font-semibold text-[#0b2e22]">{a.label}</p>
                      <p className="text-[#3d594c]">
                        {a.line1}, {a.city}, {a.state} {a.postalCode}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteAddress(a.id)}
                    className="text-[#5b7669] hover:text-red-700 cursor-pointer"
                    aria-label="Delete address"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={addAddress} className="pt-4 border-t border-black/10 space-y-3">
              <p className="text-[13px] font-semibold flex items-center gap-1.5">
                <Plus className="w-4 h-4" />
                Add Address
              </p>
              <input
                type="text"
                required
                placeholder="Label (e.g. Warehouse, Site Office)"
                value={newAddr.label}
                onChange={(e) => setNewAddr({ ...newAddr, label: e.target.value })}
                className="input-field"
              />
              <input
                type="text"
                required
                placeholder="Street address"
                value={newAddr.line1}
                onChange={(e) => setNewAddr({ ...newAddr, line1: e.target.value })}
                className="input-field"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  placeholder="City"
                  value={newAddr.city}
                  onChange={(e) => setNewAddr({ ...newAddr, city: e.target.value })}
                  className="input-field"
                />
                <input
                  type="text"
                  required
                  placeholder="State"
                  value={newAddr.state}
                  onChange={(e) => setNewAddr({ ...newAddr, state: e.target.value })}
                  className="input-field"
                />
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  title="Please enter a valid 6-digit pincode"
                  placeholder="Pincode *"
                  value={newAddr.postalCode}
                  onChange={(e) =>
                    setNewAddr({
                      ...newAddr,
                      postalCode: e.target.value.replace(/\D/g, "").slice(0, 6),
                    })
                  }
                  className="input-field"
                />
              </div>
              <button type="submit" disabled={addingAddr} className="btn-secondary">
                {addingAddr && <Loader2 className="w-4 h-4 animate-spin" />}
                Save Address
              </button>
            </form>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
