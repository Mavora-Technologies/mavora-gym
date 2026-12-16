"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, CreditCard, CheckCircle2, AlertCircle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface PlanItem {
  id: string;
  planCode: string | null;
  name: string;
  description: string | null;
  planType: string;
  durationDays: number;
  price: number;
  registrationFee: number;
  renewalPrice: number;
  freezeAllowanceDays: number;
  maxFreezeCount: number;
  accessStartTime: string;
  accessEndTime: string;
  taxRatePercent: number;
  isActive: boolean;
}

export default function MembershipPlansPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";
  const canManage = hasPermission("settings.manage");

  const [showForm, setShowForm] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    planCode: "",
    description: "",
    planType: "monthly",
    durationDays: "30",
    price: "",
    registrationFee: "0",
    renewalPrice: "",
    freezeAllowanceDays: "7",
    maxFreezeCount: "1",
    accessStartTime: "05:30",
    accessEndTime: "21:30",
    taxRatePercent: "16",
  });

  const plansQuery = useQuery({
    queryKey: ["membership-plans", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () =>
      apiRequest<{ success: boolean; data: PlanItem[] }>("/memberships/plans"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/memberships/plans", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          planCode: form.planCode || undefined,
          description: form.description || null,
          planType: form.planType,
          durationDays: Number(form.durationDays),
          price: Number(form.price),
          registrationFee: Number(form.registrationFee || 0),
          renewalPrice: form.renewalPrice ? Number(form.renewalPrice) : Number(form.price),
          freezeAllowanceDays: Number(form.freezeAllowanceDays || 0),
          maxFreezeCount: Number(form.maxFreezeCount || 0),
          accessStartTime: form.accessStartTime,
          accessEndTime: form.accessEndTime,
          taxRatePercent: Number(form.taxRatePercent || 0),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Membership plan saved to database." });
      setShowForm(false);
      setForm({
        name: "",
        planCode: "",
        description: "",
        planType: "monthly",
        durationDays: "30",
        price: "",
        registrationFee: "0",
        renewalPrice: "",
        freezeAllowanceDays: "7",
        maxFreezeCount: "1",
        accessStartTime: "05:30",
        accessEndTime: "21:30",
        taxRatePercent: "16",
      });
      await queryClient.invalidateQueries({ queryKey: ["membership-plans", tenantId] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to save plan",
      });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (payload: { id: string; isActive: boolean }) =>
      apiRequest(`/memberships/plans/${payload.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: payload.isActive }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["membership-plans", tenantId] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Membership Plans</h2>
          <p className="text-sm text-slate-500">
            Configure unlimited database-driven packages, pricing, freeze allowances, and access hours.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-mavora-blue px-4 py-2.5 text-sm font-semibold text-white hover:bg-mavora-bright"
          >
            <Plus className="h-4 w-4" /> Create Plan
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showForm && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div>
            <h3 className="text-sm font-bold text-mavora-navy">New Membership Package</h3>
            <p className="text-xs text-slate-500">
              Fields marked with <span className="font-semibold text-rose-600">*</span> are required.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Plan Name <span className="text-rose-600">*</span>
              </label>
              <input
                required
                placeholder="e.g. Monthly Unlimited"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Plan Code
              </label>
              <input
                placeholder="e.g. MON-UNL (auto if blank)"
                value={form.planCode}
                onChange={(e) => setForm({ ...form, planCode: e.target.value.toUpperCase() })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Billing / Plan Type <span className="text-rose-600">*</span>
              </label>
              <select
                value={form.planType}
                onChange={(e) => setForm({ ...form, planType: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="daily">Daily Pass</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="semi_annual">Semi-Annual</option>
                <option value="annual">Annual</option>
                <option value="student">Student</option>
                <option value="corporate">Corporate</option>
                <option value="couple">Couple</option>
                <option value="family">Family</option>
                <option value="off_peak">Off-Peak</option>
                <option value="vip">VIP</option>
                <option value="custom">Custom</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Duration (Days) <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={1}
                placeholder="e.g. 30"
                value={form.durationDays}
                onChange={(e) => setForm({ ...form, durationDays: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Base Price ({currency}) <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                placeholder="Enter membership price"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Registration Fee ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="0 for none"
                value={form.registrationFee}
                onChange={(e) => setForm({ ...form, registrationFee: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Renewal Price ({currency})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                placeholder="Same as base if blank"
                value={form.renewalPrice}
                onChange={(e) => setForm({ ...form, renewalPrice: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                VAT / Tax Rate (%)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 16"
                value={form.taxRatePercent}
                onChange={(e) => setForm({ ...form, taxRatePercent: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Freeze Allowance (Days)
              </label>
              <input
                type="number"
                min={0}
                placeholder="Max freeze days allowed"
                value={form.freezeAllowanceDays}
                onChange={(e) => setForm({ ...form, freezeAllowanceDays: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Max Freezes Per Term
              </label>
              <input
                type="number"
                min={0}
                placeholder="e.g. 1"
                value={form.maxFreezeCount}
                onChange={(e) => setForm({ ...form, maxFreezeCount: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Daily Access Opens At
              </label>
              <input
                type="time"
                value={form.accessStartTime}
                onChange={(e) => setForm({ ...form, accessStartTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                aria-label="Access start time"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Daily Access Closes At
              </label>
              <input
                type="time"
                value={form.accessEndTime}
                onChange={(e) => setForm({ ...form, accessEndTime: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                aria-label="Access end time"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Plan Description &amp; Inclusions (Optional)
            </label>
            <input
              placeholder="e.g. Full gym floor access, locker room, and 2 group classes per week"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
            >
              {createMutation.isPending ? "Saving..." : "Save Plan"}
            </button>
          </div>
        </form>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plansQuery.isLoading ? (
          <div className="col-span-full py-12 text-center text-sm text-slate-400">
            Loading configured membership plans...
          </div>
        ) : plansQuery.data?.data.length === 0 ? (
          <div className="col-span-full rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
            No membership plans configured yet. Click <strong>Create Plan</strong> to define your first package.
          </div>
        ) : (
          plansQuery.data?.data.map((plan) => (
            <div
              key={plan.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-mavora-blue" />
                    <div>
                      <h3 className="font-bold text-mavora-navy">{plan.name}</h3>
                      <div className="font-mono text-xs text-slate-400">
                        {plan.planCode} • {plan.planType.replace("_", " ")}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      plan.isActive
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {plan.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <div className="mt-4 text-2xl font-bold text-mavora-blue">
                  {currency} {plan.price.toLocaleString()}
                  <span className="ml-1 text-xs font-normal text-slate-500">
                    / {plan.durationDays} days (+{plan.taxRatePercent}% tax)
                  </span>
                </div>

                <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <dt>Registration Fee</dt>
                    <dd className="font-semibold">
                      {currency} {plan.registrationFee.toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Renewal Price</dt>
                    <dd className="font-semibold">
                      {currency} {plan.renewalPrice.toLocaleString()}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Access Window</dt>
                    <dd className="font-semibold">
                      {plan.accessStartTime} – {plan.accessEndTime}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Freeze Policy</dt>
                    <dd className="font-semibold">
                      {plan.freezeAllowanceDays > 0
                        ? `${plan.freezeAllowanceDays} days (max ${plan.maxFreezeCount}x)`
                        : "Not permitted"}
                    </dd>
                  </div>
                </dl>
              </div>

              {canManage && (
                <div className="mt-4 border-t border-slate-100 pt-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleMutation.mutate({ id: plan.id, isActive: !plan.isActive })}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
                  >
                    {plan.isActive ? "Deactivate Plan" : "Activate Plan"}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}