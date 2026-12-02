"use client";

import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { useStaffSession } from "@/lib/useStaffSession";
import { supabase } from "@/lib/supabase/client";
import { Spinner } from "@/components/ui/Spinner";
import { Settings, Building2, Receipt, Percent, AlertTriangle, Plus, Trash2, Info } from "lucide-react";

type TaxRow = {
  id?: string;
  name: string;
  tax_type: "CGST" | "SGST" | "IGST";
  rate_percentage: string;
  is_default: boolean;
  is_active: boolean;
  _deleted?: boolean;
};

// Format validation only — does not verify GST registration with any authority
function validateGSTIN(v: string) {
  if (!v) return true;
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v.toUpperCase());
}
function validatePAN(v: string) {
  if (!v) return true;
  return /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(v.toUpperCase());
}
function validateStateCode(v: string) {
  if (!v) return true;
  return /^[0-9]{2}$/.test(v);
}

export default function SettingsPage({ params }: { params: { slug: string } }) {
  const { loading: authLoading, restaurant: initialRestaurant, role } = useStaffSession(params.slug);

  // Basic info
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [invoiceFooter, setInvoiceFooter] = useState("");
  const [invoicePrefix, setInvoicePrefix] = useState("INV/");

  // GST fields
  const [gstRegistered, setGstRegistered] = useState(false);
  const [gstin, setGstin] = useState("");
  const [fssaiNo, setFssaiNo] = useState("");
  const [panNo, setPanNo] = useState("");
  const [stateCode, setStateCode] = useState("");

  // Tax rows
  const [taxRows, setTaxRows] = useState<TaxRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    if (!initialRestaurant) return;
    setLoading(true);
    try {
      const { data: r } = await supabase
        .from("restaurants")
        .select("*")
        .eq("id", initialRestaurant.id)
        .single();

      if (r) {
        setName(r.name || "");
        setAddress(r.address || "");
        setPhone(r.phone || "");
        setEmail(r.email || "");
        setInvoiceFooter(r.invoice_footer || "");
        setInvoicePrefix(r.invoice_prefix || "INV/");
        setGstRegistered(r.gst_registered || false);
        setGstin(r.gstin || "");
        setFssaiNo(r.fssai_no || "");
        setPanNo(r.pan_no || "");
        setStateCode(r.state_code || "");
      }

      const { data: taxes } = await supabase
        .from("taxes")
        .select("*")
        .eq("restaurant_id", initialRestaurant.id)
        .order("tax_type");

      setTaxRows(
        (taxes ?? []).map((t) => ({
          id: t.id,
          name: t.name,
          tax_type: t.tax_type || "CGST",
          rate_percentage: String(t.rate_percentage),
          is_default: t.is_default,
          is_active: t.is_active,
        }))
      );
    } finally {
      setLoading(false);
    }
  }, [initialRestaurant]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const addTaxRow = () => {
    setTaxRows((rows) => [
      ...rows,
      { name: "", tax_type: "CGST", rate_percentage: "", is_default: true, is_active: true },
    ]);
  };

  const removeTaxRow = (idx: number) => {
    setTaxRows((rows) =>
      rows.map((r, i) => (i === idx ? { ...r, _deleted: true } : r))
    );
  };

  const updateTaxRow = (idx: number, field: keyof TaxRow, value: any) => {
    setTaxRows((rows) => rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!initialRestaurant) return;

    // Validate formats — NOT claiming legal verification
    if (gstin && !validateGSTIN(gstin)) {
      return toast.error("GSTIN format appears invalid (expected: 2 digits + 5 letters + 4 digits + 1 letter + 1 alphanumeric + Z + 1 alphanumeric).");
    }
    if (panNo && !validatePAN(panNo)) {
      return toast.error("PAN format appears invalid (expected: 5 letters + 4 digits + 1 letter).");
    }
    if (stateCode && !validateStateCode(stateCode)) {
      return toast.error("State code must be exactly 2 digits (e.g. 27 for Maharashtra).");
    }
    if (gstRegistered && !gstin) {
      return toast.error("GSTIN is required when GST Tax Invoice mode is enabled.");
    }

    setSaving(true);
    try {
      // Update restaurant
      const { error: rErr } = await supabase
        .from("restaurants")
        .update({
          name: name.trim(),
          address: address.trim() || null,
          phone: phone.trim() || null,
          email: email.trim() || null,
          invoice_footer: invoiceFooter.trim() || null,
          invoice_prefix: invoicePrefix.trim() || "INV/",
          gst_registered: gstRegistered,
          gstin: gstin.trim().toUpperCase() || null,
          fssai_no: fssaiNo.trim() || null,
          pan_no: panNo.trim().toUpperCase() || null,
          state_code: stateCode.trim() || null,
        })
        .eq("id", initialRestaurant.id);

      if (rErr) throw rErr;

      // Save tax rows
      const toDelete = taxRows.filter((r) => r._deleted && r.id);
      const toInsert = taxRows.filter((r) => !r._deleted && !r.id && r.name && r.rate_percentage);
      const toUpdate = taxRows.filter((r) => !r._deleted && r.id);

      await Promise.all([
        ...toDelete.map((r) => supabase.from("taxes").delete().eq("id", r.id!)),
        ...toUpdate.map((r) =>
          supabase.from("taxes").update({
            name: r.name,
            tax_type: r.tax_type,
            rate_percentage: parseFloat(r.rate_percentage) || 0,
            is_default: r.is_default,
            is_active: r.is_active,
          }).eq("id", r.id!)
        ),
        toInsert.length > 0
          ? supabase.from("taxes").insert(
              toInsert.map((r) => ({
                restaurant_id: initialRestaurant.id,
                name: r.name,
                tax_type: r.tax_type,
                rate_percentage: parseFloat(r.rate_percentage) || 0,
                is_default: r.is_default,
                is_active: r.is_active,
              }))
            )
          : Promise.resolve(),
      ]);

      toast.success("Settings saved.");
      loadData();
    } catch (err: any) {
      toast.error(err.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || !initialRestaurant) {
    return (
      <div className="min-h-dvh grid place-items-center bg-ink text-paper">
        <Spinner className="w-6 h-6" />
      </div>
    );
  }

  const visibleTaxRows = taxRows.filter((r) => !r._deleted);

  return (
    <main className="min-h-dvh bg-paper pb-24">
      <div className="max-w-3xl mx-auto px-6 py-8">
        <div className="mb-8">
          <h1 className="font-display font-700 text-3xl flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gray-100 flex items-center justify-center text-gray-600">
              <Settings className="w-5 h-5" />
            </div>
            Restaurant Settings
          </h1>
          <p className="text-char/50 mt-1 text-sm">Manage your restaurant profile, GST details and tax configuration.</p>
        </div>

        {loading ? (
          <div className="py-20 flex justify-center"><Spinner className="w-6 h-6" /></div>
        ) : (
          <form onSubmit={handleSave} className="space-y-8">

            {/* Basic Info */}
            <section className="bg-white rounded-3xl border border-char/10 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-char/10 bg-char/5 flex items-center gap-3">
                <Building2 className="w-5 h-5 text-char/40" />
                <h2 className="font-display font-700 text-lg">Restaurant Details</h2>
              </div>
              <div className="p-6 space-y-4">
                <div>
                  <label className="block text-sm font-semibold mb-1.5 text-char/70">Restaurant Name <span className="text-red-500">*</span></label>
                  <input value={name} onChange={(e) => setName(e.target.value)} required
                    className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30" />
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1.5 text-char/70">Address</label>
                  <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2}
                    className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30 resize-none"
                    placeholder="123, MG Road, Pune, Maharashtra" />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">Phone</label>
                    <input value={phone} onChange={(e) => setPhone(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30"
                      placeholder="+91-9876543210" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">Email</label>
                    <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30"
                      placeholder="billing@yourrestaurant.in" />
                  </div>
                </div>
              </div>
            </section>

            {/* Invoice Settings */}
            <section className="bg-white rounded-3xl border border-char/10 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-char/10 bg-char/5 flex items-center gap-3">
                <Receipt className="w-5 h-5 text-char/40" />
                <h2 className="font-display font-700 text-lg">Invoice Settings</h2>
              </div>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">Invoice Prefix</label>
                    <input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)}
                      className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30 font-mono"
                      placeholder="INV/" />
                    <p className="text-xs text-char/40 mt-1">Example: INV/2026-27-00001</p>
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-semibold mb-1.5 text-char/70">Invoice Footer Message</label>
                  <input value={invoiceFooter} onChange={(e) => setInvoiceFooter(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30"
                    placeholder="Thank you for dining with us! Visit us again." />
                </div>
              </div>
            </section>

            {/* GST & Legal */}
            <section className="bg-white rounded-3xl border border-char/10 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-char/10 bg-char/5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Receipt className="w-5 h-5 text-char/40" />
                  <h2 className="font-display font-700 text-lg">GST & Legal Details</h2>
                </div>
                {/* Toggle */}
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <span className="text-sm font-semibold text-char/70">GST Tax Invoices</span>
                  <button
                    type="button"
                    onClick={() => setGstRegistered((v) => !v)}
                    className={`relative w-11 h-6 rounded-full transition-colors ${gstRegistered ? "bg-emerald-500" : "bg-char/20"}`}
                  >
                    <span className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${gstRegistered ? "translate-x-5" : ""}`} />
                  </button>
                </label>
              </div>

              {gstRegistered && (
                <div className="px-6 pt-5 pb-2">
                  <div className="flex gap-3 p-4 bg-amber-50 border border-amber-200 rounded-2xl mb-5">
                    <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                    <p className="text-sm text-amber-800">
                      Enabling GST Tax Invoice mode means this restaurant will issue Tax Invoices as per GST rules.
                      The applicable tax treatment, rates, GSTIN validity, ITC eligibility, HSN/SAC classification,
                      and place of supply must be verified by your accountant.{" "}
                      <strong>This software does not validate GST registration with any government authority.</strong>
                    </p>
                  </div>
                </div>
              )}

              <div className="p-6 pt-2 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">
                      GSTIN
                      {gstRegistered && <span className="text-red-500 ml-1">*</span>}
                    </label>
                    <input
                      value={gstin}
                      onChange={(e) => setGstin(e.target.value.toUpperCase())}
                      maxLength={15}
                      className={`w-full px-4 py-2.5 rounded-xl border focus:outline-none focus:ring-2 focus:ring-saffron/30 font-mono uppercase text-sm ${
                        gstin && !validateGSTIN(gstin) ? "border-red-400 bg-red-50" : "border-char/15"
                      }`}
                      placeholder="27AAAPA1234A1Z5"
                    />
                    <p className="text-xs text-char/40 mt-1">
                      {gstin && !validateGSTIN(gstin)
                        ? "⚠ Format check failed — verify with your registration certificate"
                        : "Format check only — not verified against GST portal"}
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">State Code</label>
                    <input
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      maxLength={2}
                      className={`w-full px-4 py-2.5 rounded-xl border focus:outline-none focus:ring-2 focus:ring-saffron/30 font-mono ${
                        stateCode && !validateStateCode(stateCode) ? "border-red-400 bg-red-50" : "border-char/15"
                      }`}
                      placeholder="27"
                    />
                    <p className="text-xs text-char/40 mt-1">2-digit state code (e.g. 27 = Maharashtra)</p>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">FSSAI License No.</label>
                    <input value={fssaiNo} onChange={(e) => setFssaiNo(e.target.value)} maxLength={14}
                      className="w-full px-4 py-2.5 rounded-xl border border-char/15 focus:outline-none focus:ring-2 focus:ring-saffron/30 font-mono"
                      placeholder="10023456789012" />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-1.5 text-char/70">PAN</label>
                    <input
                      value={panNo}
                      onChange={(e) => setPanNo(e.target.value.toUpperCase())}
                      maxLength={10}
                      className={`w-full px-4 py-2.5 rounded-xl border focus:outline-none focus:ring-2 focus:ring-saffron/30 font-mono uppercase text-sm ${
                        panNo && !validatePAN(panNo) ? "border-red-400 bg-red-50" : "border-char/15"
                      }`}
                      placeholder="AAAPA1234A"
                    />
                    <p className="text-xs text-char/40 mt-1">
                      {panNo && !validatePAN(panNo) ? "⚠ Format check failed" : "Format check only"}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Tax Configuration */}
            <section className="bg-white rounded-3xl border border-char/10 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-char/10 bg-char/5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Percent className="w-5 h-5 text-char/40" />
                  <h2 className="font-display font-700 text-lg">Tax Configuration</h2>
                </div>
                <button type="button" onClick={addTaxRow}
                  className="flex items-center gap-1.5 text-sm font-semibold text-emerald-600 hover:text-emerald-700 transition">
                  <Plus className="w-4 h-4" /> Add tax
                </button>
              </div>
              <div className="p-6">
                <div className="flex gap-3 p-4 bg-blue-50 border border-blue-200 rounded-2xl mb-5">
                  <Info className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" />
                  <p className="text-sm text-blue-800">
                    Configure applicable tax rates here. For dine-in restaurants, common configurations are:
                    CGST 2.5% + SGST 2.5% (5% total) or CGST 9% + SGST 9% (18% total).{" "}
                    <strong>Rates must be verified with your accountant.</strong>{" "}
                    This software calculates based on the rates you configure.
                  </p>
                </div>

                {visibleTaxRows.length === 0 ? (
                  <p className="text-sm text-char/40 text-center py-6">No tax rates configured. Click "Add tax" to begin.</p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-[1fr,120px,100px,80px,36px] gap-2 text-xs font-semibold text-char/50 uppercase tracking-wider px-1">
                      <span>Name</span>
                      <span>Type</span>
                      <span>Rate %</span>
                      <span>Default</span>
                      <span></span>
                    </div>
                    {taxRows.map((row, idx) =>
                      row._deleted ? null : (
                        <div key={idx} className="grid grid-cols-[1fr,120px,100px,80px,36px] gap-2 items-center">
                          <input
                            value={row.name}
                            onChange={(e) => updateTaxRow(idx, "name", e.target.value)}
                            placeholder="e.g. CGST 2.5%"
                            className="px-3 py-2 rounded-lg border border-char/15 text-sm focus:outline-none focus:ring-2 focus:ring-saffron/30"
                          />
                          <select
                            value={row.tax_type}
                            onChange={(e) => updateTaxRow(idx, "tax_type", e.target.value as any)}
                            className="px-3 py-2 rounded-lg border border-char/15 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-saffron/30"
                          >
                            <option value="CGST">CGST</option>
                            <option value="SGST">SGST</option>
                            <option value="IGST">IGST</option>
                          </select>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.01"
                            value={row.rate_percentage}
                            onChange={(e) => updateTaxRow(idx, "rate_percentage", e.target.value)}
                            placeholder="2.5"
                            className="px-3 py-2 rounded-lg border border-char/15 text-sm focus:outline-none focus:ring-2 focus:ring-saffron/30"
                          />
                          <div className="flex justify-center">
                            <input
                              type="checkbox"
                              checked={row.is_default}
                              onChange={(e) => updateTaxRow(idx, "is_default", e.target.checked)}
                              className="w-4 h-4 accent-emerald-500 cursor-pointer"
                              title="Apply by default when generating bills"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => removeTaxRow(idx)}
                            className="w-9 h-9 flex items-center justify-center rounded-lg text-char/30 hover:text-red-500 hover:bg-red-50 transition"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
            </section>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={saving || role === "kitchen"}
                className="flex items-center gap-2 bg-ink text-paper font-semibold px-8 py-3 rounded-2xl hover:bg-ink/90 transition disabled:opacity-50"
              >
                {saving ? <Spinner className="w-5 h-5" /> : <Settings className="w-5 h-5" />}
                {saving ? "Saving…" : "Save Settings"}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
