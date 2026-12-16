"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dumbbell,
  Wrench,
  MapPin,
  Award,
  Plus,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function EquipmentAndFacilitiesPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const currency = profile?.tenant?.currency || "KES";

  const [tab, setTab] = useState<"equipment" | "maintenance" | "zones" | "compensation">(
    "equipment"
  );
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [eqForm, setEqForm] = useState({
    name: "",
    assetTag: "",
    category: "Cardio",
    brand: "",
    purchaseCost: "",
  });

  const [maintForm, setMaintForm] = useState({
    equipmentId: "",
    maintenanceType: "preventive",
    summary: "",
    technicianName: "",
    cost: "",
  });

  const [zoneForm, setZoneForm] = useState({
    name: "",
    zoneType: "gym_floor",
    capacity: "30",
  });

  const [compForm, setCompForm] = useState({
    staffUserId: "",
    compensationType: "trainer_commission",
    periodLabel: "Dec 2026",
    amount: "",
    notes: "",
  });

  const branchQuery = activeBranchId ? `?branchId=${activeBranchId}` : "";
  const defaultBranchId = activeBranchId || profile?.branches[0]?.id;

  const equipmentQuery = useQuery({
    queryKey: ["fac-equipment", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/facilities/equipment${branchQuery}`),
  });

  const maintenanceQuery = useQuery({
    queryKey: ["fac-maintenance", activeBranchId],
    enabled: tab === "maintenance" || tab === "equipment",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/facilities/maintenance${branchQuery}`),
  });

  const facilitiesQuery = useQuery({
    queryKey: ["fac-zones", activeBranchId],
    enabled: tab === "zones" || tab === "equipment",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/facilities/facilities${branchQuery}`),
  });

  const compensationQuery = useQuery({
    queryKey: ["fac-compensation", activeBranchId],
    enabled: tab === "compensation",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/facilities/compensation${branchQuery}`),
  });

  const staffQuery = useQuery({
    queryKey: ["fac-staff-list"],
    enabled: tab === "compensation",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/rbac/staff"),
  });

  const syncAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["fac-equipment"] });
    await queryClient.invalidateQueries({ queryKey: ["fac-maintenance"] });
    await queryClient.invalidateQueries({ queryKey: ["fac-zones"] });
    await queryClient.invalidateQueries({ queryKey: ["fac-compensation"] });
  };

  const onErr = (err: unknown) =>
    setFeedback({
      type: "err",
      text: err instanceof ApiClientError ? err.message : "Operation failed.",
    });

  const createEqMutation = useMutation({
    mutationFn: () =>
      apiRequest("/facilities/equipment", {
        method: "POST",
        body: JSON.stringify({
          ...eqForm,
          branchId: defaultBranchId,
          purchaseCost: Number(eqForm.purchaseCost || 0),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Gym equipment registered." });
      setEqForm({ name: "", assetTag: "", category: "Cardio", brand: "", purchaseCost: "" });
      await syncAll();
    },
    onError: onErr,
  });

  const eqStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/facilities/equipment/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Equipment status updated." });
      await syncAll();
    },
    onError: onErr,
  });

  const scheduleMaintMutation = useMutation({
    mutationFn: () =>
      apiRequest("/facilities/maintenance", {
        method: "POST",
        body: JSON.stringify({
          ...maintForm,
          cost: Number(maintForm.cost || 0),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Maintenance task scheduled." });
      setMaintForm({
        equipmentId: "",
        maintenanceType: "preventive",
        summary: "",
        technicianName: "",
        cost: "",
      });
      await syncAll();
    },
    onError: onErr,
  });

  const completeMaintMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/facilities/maintenance/${id}/complete`, {
        method: "PATCH",
        body: JSON.stringify({ restoreOperational: true }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Maintenance marked completed." });
      await syncAll();
    },
    onError: onErr,
  });

  const createZoneMutation = useMutation({
    mutationFn: () =>
      apiRequest("/facilities/facilities", {
        method: "POST",
        body: JSON.stringify({
          ...zoneForm,
          branchId: defaultBranchId,
          capacity: Number(zoneForm.capacity || 30),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Gym zone/facility added." });
      setZoneForm({ name: "", zoneType: "gym_floor", capacity: "30" });
      await syncAll();
    },
    onError: onErr,
  });

  const createCompMutation = useMutation({
    mutationFn: () =>
      apiRequest("/facilities/compensation", {
        method: "POST",
        body: JSON.stringify({
          ...compForm,
          branchId: defaultBranchId,
          amount: Number(compForm.amount),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Staff compensation/commission entry recorded." });
      setCompForm({
        staffUserId: "",
        compensationType: "trainer_commission",
        periodLabel: "Dec 2026",
        amount: "",
        notes: "",
      });
      await syncAll();
    },
    onError: onErr,
  });

  const compStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "paid" }) =>
      apiRequest(`/facilities/compensation/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Compensation status updated." });
      await syncAll();
    },
    onError: onErr,
  });

  const equipmentList = equipmentQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Equipment, Facilities &amp; Staff Compensation
          </h2>
          <p className="text-sm text-slate-500">
            Track gym machines, maintenance schedules, training zones, and trainer/staff payouts.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "equipment", label: "Equipment", icon: Dumbbell },
            { id: "maintenance", label: "Maintenance", icon: Wrench },
            { id: "zones", label: "Facilities & Zones", icon: MapPin },
            { id: "compensation", label: "Staff & Commissions", icon: Award },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  tab === t.id
                    ? "bg-mavora-blue text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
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

      {tab === "equipment" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createEqMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6"
          >
            <input
              required
              placeholder="Equipment Name *"
              value={eqForm.name}
              onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Asset Tag (EQ-001) *"
              value={eqForm.assetTag}
              onChange={(e) => setEqForm({ ...eqForm, assetTag: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Category (Cardio, Racks)"
              value={eqForm.category}
              onChange={(e) => setEqForm({ ...eqForm, category: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              placeholder="Brand"
              value={eqForm.brand}
              onChange={(e) => setEqForm({ ...eqForm, brand: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              placeholder={`Cost (${currency})`}
              value={eqForm.purchaseCost}
              onChange={(e) => setEqForm({ ...eqForm, purchaseCost: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Asset
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Asset</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Update Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {equipmentList.map((eq: any) => (
                  <tr key={eq.id}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-mavora-navy">{eq.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">{eq.assetTag}</div>
                    </td>
                    <td className="px-4 py-3">{eq.branchName}</td>
                    <td className="px-4 py-3">{eq.category}</td>
                    <td className="px-4 py-3 font-semibold uppercase">{eq.status}</td>
                    <td className="px-4 py-3">
                      <select
                        value={eq.status}
                        onChange={(e) =>
                          eqStatusMutation.mutate({ id: eq.id, status: e.target.value })
                        }
                        aria-label={`Change status for ${eq.name}`}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="operational">Operational</option>
                        <option value="under_maintenance">Under Maintenance</option>
                        <option value="damaged">Damaged</option>
                        <option value="out_of_service">Out of Service</option>
                        <option value="retired">Retired</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "maintenance" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scheduleMaintMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
          >
            <select
              required
              value={maintForm.equipmentId}
              onChange={(e) => setMaintForm({ ...maintForm, equipmentId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Select Equipment *</option>
              {equipmentList.map((eq: any) => (
                <option key={eq.id} value={eq.id}>
                  {eq.name} ({eq.assetTag})
                </option>
              ))}
            </select>
            <select
              value={maintForm.maintenanceType}
              onChange={(e) => setMaintForm({ ...maintForm, maintenanceType: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="preventive">Preventive</option>
              <option value="repair">Repair</option>
              <option value="breakdown">Breakdown</option>
              <option value="inspection">Inspection</option>
            </select>
            <input
              required
              placeholder="Maintenance summary *"
              value={maintForm.summary}
              onChange={(e) => setMaintForm({ ...maintForm, summary: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              placeholder={`Cost (${currency})`}
              value={maintForm.cost}
              onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Log Maintenance
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(maintenanceQuery.data?.data ?? []).map((m: any) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    {m.equipmentName} ({m.assetTag}) — {m.summary}
                  </div>
                  <div className="text-slate-500">
                    Type: {m.maintenanceType} • Cost: {currency} {Number(m.cost).toLocaleString()}{" "}
                    • Status: <strong>{m.status}</strong>
                  </div>
                </div>
                {m.status !== "completed" && (
                  <button
                    type="button"
                    onClick={() => completeMaintMutation.mutate(m.id)}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Mark Completed
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "zones" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createZoneMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
          >
            <input
              required
              placeholder="Zone / Facility Name *"
              value={zoneForm.name}
              onChange={(e) => setZoneForm({ ...zoneForm, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={zoneForm.zoneType}
              onChange={(e) => setZoneForm({ ...zoneForm, zoneType: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="gym_floor">Gym Floor</option>
              <option value="cardio_zone">Cardio Zone</option>
              <option value="strength_zone">Strength Zone</option>
              <option value="studio">Group Studio</option>
              <option value="functional_zone">Functional Zone</option>
              <option value="locker_spa">Locker &amp; Changing</option>
            </select>
            <input
              type="number"
              min={1}
              placeholder="Capacity"
              value={zoneForm.capacity}
              onChange={(e) => setZoneForm({ ...zoneForm, capacity: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Add Facility Zone
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(facilitiesQuery.data?.data ?? []).map((f: any) => (
              <div key={f.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <div className="font-bold text-mavora-navy">{f.name}</div>
                <div className="mt-1 text-slate-500">
                  {f.branchName} • {f.zoneType.replace(/_/g, " ")} • Cap: {f.capacity}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "compensation" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCompMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
          >
            <select
              required
              value={compForm.staffUserId}
              onChange={(e) => setCompForm({ ...compForm, staffUserId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Select Staff / Trainer *</option>
              {(staffQuery.data?.data ?? []).map((st: any) => (
                <option key={st.id} value={st.id}>
                  {st.fullName || `${st.firstName || ""} ${st.lastName || ""}`.trim() || st.email}
                </option>
              ))}
            </select>
            <select
              value={compForm.compensationType}
              onChange={(e) => setCompForm({ ...compForm, compensationType: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="trainer_commission">Trainer Commission</option>
              <option value="salary">Base Salary</option>
              <option value="class_stipend">Class Stipend</option>
              <option value="bonus">Performance Bonus</option>
              <option value="reimbursement">Reimbursement</option>
            </select>
            <input
              required
              placeholder="Period (e.g. Dec 2026) *"
              value={compForm.periodLabel}
              onChange={(e) => setCompForm({ ...compForm, periodLabel: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              type="number"
              min={1}
              placeholder={`Amount (${currency}) *`}
              value={compForm.amount}
              onChange={(e) => setCompForm({ ...compForm, amount: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Record Payout Entry
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(compensationQuery.data?.data ?? []).map((c: any) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    {c.staffName} — {c.compensationType.replace(/_/g, " ")} ({c.periodLabel})
                  </div>
                  <div className="text-slate-500">
                    {c.branchName} • {currency} {Number(c.amount).toLocaleString()} • Status:{" "}
                    <strong>{c.status}</strong>
                  </div>
                </div>
                <div className="space-x-2">
                  {c.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => compStatusMutation.mutate({ id: c.id, status: "approved" })}
                      className="rounded bg-mavora-blue px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Approve
                    </button>
                  )}
                  {c.status !== "paid" && (
                    <button
                      type="button"
                      onClick={() => compStatusMutation.mutate({ id: c.id, status: "paid" })}
                      className="rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                    >
                      Mark Paid
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}