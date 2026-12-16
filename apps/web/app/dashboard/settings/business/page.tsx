"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  MapPin,
  Sliders,
  Upload,
  Save,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const GYM_SYNC_CHANNEL = "mavora-gym-sync";

type TenantRecord = Record<string, unknown>;

function readProp(obj: Record<string, unknown> | null | undefined, key: string): unknown {
  return obj && key in obj ? obj[key] : undefined;
}

export default function GymBusinessSettingsPage() {
  const queryClient = useQueryClient();
  const auth = useAuth() as ReturnType<typeof useAuth> & {
    refreshProfile?: () => Promise<void> | void;
  };
  const { profile, activeBranchId } = auth;
  const tenant = profile?.tenant as TenantRecord | undefined;
  const tenantId = typeof tenant?.id === "string" ? tenant.id : "";
  const tenantCurrency =
    typeof tenant?.currency === "string" && tenant.currency ? tenant.currency : "KES";
  const tenantStatus =
    typeof tenant?.status === "string" && tenant.status ? tenant.status : "ACTIVE";

  const [subTab, setSubTab] = useState<"business" | "branches" | "pos_prefs">("business");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [businessForm, setBusinessForm] = useState({
    tradingName: "",
    legalName: "",
    slug: "",
    taxPin: "",
    segment: "Gym & Fitness Club",
    registrationNo: "",
    email: "",
    phone: "",
    address: "",
    currency: "KES",
    logoUrl: "",
  });

  const [posPrefs, setPosPrefs] = useState({
    requireOpenShiftForSale: false,
    allowPartialMembershipPayments: true,
    lowStockAlertEnabled: true,
    defaultReceiptRoll: "80mm" as "80mm" | "58mm",
    vatRatePercent: "16",
  });

  const tenantSettingsQuery = useQuery({
    queryKey: ["gym-settings", tenantId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest<{ success: boolean; data: TenantRecord }>("/tenants/current"),
  });

  const hydrateFromSource = useCallback(
    (src?: TenantRecord | null) => {
      const t = src ?? tenant ?? {};
      setBusinessForm({
        tradingName: String(readProp(t, "tradingName") ?? readProp(t, "name") ?? ""),
        legalName: String(
          readProp(t, "legalName") ?? readProp(t, "registeredName") ?? readProp(t, "name") ?? ""
        ),
        slug: String(readProp(t, "slug") ?? ""),
        taxPin: String(readProp(t, "taxPin") ?? readProp(t, "kraPin") ?? ""),
        segment: String(readProp(t, "segment") ?? "Gym & Fitness Club"),
        registrationNo: String(readProp(t, "registrationNo") ?? readProp(t, "cr12") ?? ""),
        email: String(readProp(t, "email") ?? profile?.user?.email ?? ""),
        phone: String(readProp(t, "phone") ?? ""),
        address: String(readProp(t, "address") ?? ""),
        currency: String(readProp(t, "currency") ?? "KES"),
        logoUrl: String(readProp(t, "logoUrl") ?? ""),
      });

      const rawPrefs = readProp(t, "settings") ?? readProp(t, "preferences");
      const prefs: TenantRecord =
        rawPrefs && typeof rawPrefs === "object" ? (rawPrefs as TenantRecord) : {};
      const rollVal = readProp(prefs, "defaultReceiptRoll");
      const vatVal = readProp(prefs, "vatRatePercent");

      setPosPrefs({
        requireOpenShiftForSale: Boolean(readProp(prefs, "requireOpenShiftForSale") ?? false),
        allowPartialMembershipPayments: Boolean(
          readProp(prefs, "allowPartialMembershipPayments") ?? true
        ),
        lowStockAlertEnabled: Boolean(readProp(prefs, "lowStockAlertEnabled") ?? true),
        defaultReceiptRoll: rollVal === "58mm" ? "58mm" : "80mm",
        vatRatePercent: vatVal !== undefined ? String(vatVal) : "16",
      });
    },
    [tenant, profile?.user?.email]
  );

  useEffect(() => {
    const remote = tenantSettingsQuery.data?.data;
    if (remote && Object.keys(remote).length > 0) {
      hydrateFromSource(remote);
    } else if (tenant) {
      hydrateFromSource(tenant);
    }
  }, [tenantSettingsQuery.data, tenant, hydrateFromSource]);

  const broadcastSync = useCallback(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.postMessage({ type: "SETTINGS_UPDATED", tenantId, branchId: activeBranchId || null });
    ch.close();
  }, [tenantId, activeBranchId]);

  useEffect(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data?.tenantId === tenantId) {
        void queryClient.invalidateQueries({ queryKey: ["gym-settings", tenantId] });
        void auth.refreshProfile?.();
      }
    };
    return () => ch.close();
  }, [tenantId, queryClient, auth]);

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedback({ type: "err", text: "Select PNG, JPG, WebP, or SVG up to 2MB." });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({ type: "err", text: "Logo file must be 2MB or smaller." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setBusinessForm((prev) => ({ ...prev, logoUrl: reader.result as string }));
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: businessForm.tradingName.trim(),
        tradingName: businessForm.tradingName.trim(),
        legalName: businessForm.legalName.trim() || null,
        slug: businessForm.slug.trim() || null,
        taxPin: businessForm.taxPin.trim() || null,
        segment: businessForm.segment,
        registrationNo: businessForm.registrationNo.trim() || null,
        email: businessForm.email.trim() || null,
        phone: businessForm.phone.trim() || null,
        address: businessForm.address.trim() || null,
        currency: businessForm.currency.trim() || "KES",
        logoUrl: businessForm.logoUrl.trim() || null,
        settings: {
          ...posPrefs,
          vatRatePercent: Number(posPrefs.vatRatePercent || 16),
        },
      };

      return apiRequest("/tenants/current", {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Gym profile & settings saved and synced." });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["gym-settings", tenantId] }),
        auth.refreshProfile?.(),
      ]);
      broadcastSync();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to save settings",
      });
    },
  });

  const branches = profile?.branches ?? [];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <div className="text-xs font-semibold text-mavora-blue">
            Organization &amp; Settings &bull; Gym Entity &amp; Identity
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-extrabold text-mavora-navy">
              Gym Profile &amp; Entity Identity
            </h1>
            <span className="rounded-md bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold uppercase text-mavora-blue">
              {tenantCurrency}
            </span>
            <span className="rounded-md bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-700">
              {tenantStatus}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure gym trading identity, tax PIN compliance, billing currency, club branches, and gym brand assets.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void queryClient.invalidateQueries({ queryKey: ["gym-settings", tenantId] });
            void auth.refreshProfile?.();
          }}
          aria-label="Reload settings"
          className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${tenantSettingsQuery.isFetching ? "animate-spin" : ""}`} />
        </button>
      </div>

      {/* Section Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubTab("business")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === "business"
              ? "bg-mavora-blue text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Building2 className="h-3.5 w-3.5" />
          Gym &amp; Legal Entity
        </button>

        <button
          type="button"
          onClick={() => setSubTab("branches")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === "branches"
              ? "bg-mavora-blue text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <MapPin className="h-3.5 w-3.5" />
          Branches &amp; Clubs ({branches.length})
        </button>

        <button
          type="button"
          onClick={() => setSubTab("pos_prefs")}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold ${
            subTab === "pos_prefs"
              ? "bg-mavora-blue text-white"
              : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          <Sliders className="h-3.5 w-3.5" />
          Gym POS &amp; Preferences
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {subTab === "business" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="grid grid-cols-1 gap-6 lg:grid-cols-3"
        >
          <div className="space-y-6 lg:col-span-2">
            {/* Trading & Legal Entity Details */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-mavora-navy">
                <Building2 className="h-4 w-4 text-mavora-blue" />
                <span>Trading &amp; Legal Entity Details</span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Trading Name (Displays on POS &amp; Receipts) *
                  </label>
                  <input
                    required
                    value={businessForm.tradingName}
                    onChange={(e) =>
                      setBusinessForm({ ...businessForm, tradingName: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Registered Legal Corporate Name
                  </label>
                  <input
                    value={businessForm.legalName}
                    onChange={(e) =>
                      setBusinessForm({ ...businessForm, legalName: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gym Web Slug / URL Identifier
                  </label>
                  <div className="flex overflow-hidden rounded-xl border border-slate-300 text-xs">
                    <span className="flex items-center bg-slate-50 px-2.5 text-slate-500">
                      gym.app/
                    </span>
                    <input
                      value={businessForm.slug}
                      onChange={(e) => setBusinessForm({ ...businessForm, slug: e.target.value })}
                      className="w-full px-2.5 py-2 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    KRA Tax PIN
                  </label>
                  <input
                    value={businessForm.taxPin}
                    onChange={(e) => setBusinessForm({ ...businessForm, taxPin: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Facility Segment / Industry
                  </label>
                  <select
                    value={businessForm.segment}
                    onChange={(e) => setBusinessForm({ ...businessForm, segment: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="Gym & Fitness Club">Gym &amp; Fitness Club</option>
                    <option value="Multi-Branch Fitness Chain">Multi-Branch Fitness Chain</option>
                    <option value="Strength & Conditioning Studio">Strength &amp; Conditioning Studio</option>
                    <option value="Athletic & Wellness Club">Athletic &amp; Wellness Club</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Business Registration / CR12 No.
                  </label>
                  <input
                    placeholder="E.G. PVT-2026-004819"
                    value={businessForm.registrationNo}
                    onChange={(e) =>
                      setBusinessForm({ ...businessForm, registrationNo: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Official Communications & Contact */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-bold text-mavora-navy">
                Official Communications &amp; Contact
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Primary Corporate Email
                  </label>
                  <input
                    type="email"
                    value={businessForm.email}
                    onChange={(e) => setBusinessForm({ ...businessForm, email: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Headquarters Phone Contact
                  </label>
                  <input
                    placeholder="+254 700 000 000"
                    value={businessForm.phone}
                    onChange={(e) => setBusinessForm({ ...businessForm, phone: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Headquarters Street / Physical Address
                  </label>
                  <input
                    placeholder="e.g. Wood Avenue, Kilimani, Nairobi, Kenya"
                    value={businessForm.address}
                    onChange={(e) => setBusinessForm({ ...businessForm, address: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="text-xs font-bold text-mavora-navy">Gym Brand Asset</div>
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
                {businessForm.logoUrl ? (
                  <img
                    src={businessForm.logoUrl}
                    alt="Gym logo"
                    className="mb-3 h-16 w-16 rounded-xl border border-slate-200 bg-white object-contain p-1"
                  />
                ) : (
                  <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-mavora-blue">
                    <Building2 className="h-5 w-5" />
                  </div>
                )}
                <div className="text-xs font-semibold text-slate-700">
                  Upload your gym or club logo
                </div>
                <div className="text-[11px] text-slate-400">PNG, JPG, WEBP, or SVG up to 2 MB</div>
                <label className="mt-2.5 inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-mavora-bright">
                  <Upload className="h-3.5 w-3.5" /> Upload Logo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoFile}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Hosted Logo URL
                </label>
                <input
                  placeholder="https://..."
                  value={businessForm.logoUrl}
                  onChange={(e) => setBusinessForm({ ...businessForm, logoUrl: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-mavora-navy">Active Branch Nodes</span>
                <Link
                  href="/dashboard/branches"
                  className="text-xs font-semibold text-mavora-blue hover:underline"
                >
                  Manage &rarr;
                </Link>
              </div>

              {branches.length === 0 ? (
                <div className="text-xs text-slate-400">No branches found.</div>
              ) : (
                branches.map((b) => (
                  <div
                    key={b.id}
                    className={`flex items-center justify-between rounded-xl border p-3 text-xs ${
                      b.id === activeBranchId
                        ? "border-mavora-blue bg-blue-50/40"
                        : "border-slate-200"
                    }`}
                  >
                    <div>
                      <div className="font-bold text-mavora-navy">{b.name}</div>
                      <div className="text-[11px] text-slate-500">
                        GYM &bull; {b.code || "MAIN"} &bull; {businessForm.currency}
                      </div>
                    </div>
                    <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                      ACTIVE
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saveMutation.isPending}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-mavora-blue px-4 py-2.5 text-xs font-bold text-white hover:bg-mavora-bright"
              >
                <Save className="h-4 w-4" />
                {saveMutation.isPending ? "Saving..." : "Save Gym Entity"}
              </button>
            </div>
          </div>
        </form>
      )}

      {subTab === "branches" && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {branches.map((b) => (
            <div
              key={b.id}
              className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-xs"
            >
              <div>
                <div className="text-sm font-bold text-mavora-navy">{b.name}</div>
                <div className="text-slate-500">
                  Code: <span className="font-mono">{b.code || "—"}</span> &bull; Currency:{" "}
                  {businessForm.currency}
                </div>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                {b.id === activeBranchId ? "Selected" : "Active"}
              </span>
            </div>
          ))}
        </div>
      )}

      {subTab === "pos_prefs" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="text-xs font-bold text-mavora-navy">
            Gym Front-Desk POS, Memberships &amp; Stock Rules
          </div>

          <div className="space-y-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3.5">
              <div>
                <div className="font-bold text-mavora-navy">Enforce Open Register Shift</div>
                <div className="text-slate-500">
                  Require an open shift before completing POS checkouts.
                </div>
              </div>
              <input
                type="checkbox"
                checked={posPrefs.requireOpenShiftForSale}
                onChange={(e) =>
                  setPosPrefs({ ...posPrefs, requireOpenShiftForSale: e.target.checked })
                }
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3.5">
              <div>
                <div className="font-bold text-mavora-navy">Allow Partial Membership Payments</div>
                <div className="text-slate-500">
                  Permit installment/partial payments on gym memberships and PT packages.
                </div>
              </div>
              <input
                type="checkbox"
                checked={posPrefs.allowPartialMembershipPayments}
                onChange={(e) =>
                  setPosPrefs({ ...posPrefs, allowPartialMembershipPayments: e.target.checked })
                }
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-200 p-3.5">
              <div>
                <div className="font-bold text-mavora-navy">
                  Supplement &amp; Gear Low-Stock Alerts
                </div>
                <div className="text-slate-500">
                  Show alerts in the Operational Alert Inbox when stock hits reorder threshold.
                </div>
              </div>
              <input
                type="checkbox"
                checked={posPrefs.lowStockAlertEnabled}
                onChange={(e) =>
                  setPosPrefs({ ...posPrefs, lowStockAlertEnabled: e.target.checked })
                }
              />
            </label>

            <div className="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Default Thermal Receipt Roll
                </label>
                <select
                  value={posPrefs.defaultReceiptRoll}
                  onChange={(e) =>
                    setPosPrefs({
                      ...posPrefs,
                      defaultReceiptRoll: e.target.value === "58mm" ? "58mm" : "80mm",
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="80mm">80mm Roll</option>
                  <option value="58mm">58mm Roll</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">VAT Rate (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={posPrefs.vatRatePercent}
                  onChange={(e) => setPosPrefs({ ...posPrefs, vatRatePercent: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-blue px-5 py-2.5 text-xs font-bold text-white hover:bg-mavora-bright"
            >
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? "Saving..." : "Save Gym Preferences"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}