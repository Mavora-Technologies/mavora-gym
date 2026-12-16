"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Award,
  Package,
  Users,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function TrainersManagementPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const currency = profile?.tenant?.currency || "KES";
  const canManage = hasPermission("trainers.manage");
  const canApproveComm = hasPermission("commissions.approve");

  const [tab, setTab] = useState<
    "trainers" | "assignments" | "packages" | "sessions" | "commissions"
  >("trainers");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [showNewTrainer, setShowNewTrainer] = useState(false);

  const [trainerForm, setTrainerForm] = useState({
    branchId: "",
    firstName: "",
    lastName: "",
    phone: "",
    email: "",
    specializations: "",
    employmentType: "full_time",
    hourlyRate: "1500",
    commissionPercent: "15",
  });

  const [assignForm, setAssignForm] = useState({ trainerId: "", memberId: "", goalSummary: "" });
  const [pkgForm, setPkgForm] = useState({
    memberId: "",
    trainerId: "",
    packageName: "",
    totalSessions: "10",
    price: "15000",
    paymentMethod: "mpesa",
    providerReference: "",
    confirmImmediately: true,
  });
  const [sessionForm, setSessionForm] = useState({
    trainerId: "",
    memberId: "",
    packageId: "",
    scheduledStart: "",
    scheduledEnd: "",
    fee: "2000",
    notes: "",
  });

  const trainersQuery = useQuery({
    queryKey: ["fitness-trainers", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/fitness/trainers${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const membersQuery = useQuery({
    queryKey: ["members-dropdown", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/members?limit=100${activeBranchId ? `&branchId=${activeBranchId}` : ""}`
      ),
  });

  const assignmentsQuery = useQuery({
    queryKey: ["fitness-assignments"],
    enabled: tab === "assignments",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/assignments"),
  });

  const packagesQuery = useQuery({
    queryKey: ["fitness-packages", activeBranchId],
    enabled: tab === "packages" || tab === "sessions",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/fitness/packages${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const sessionsQuery = useQuery({
    queryKey: ["fitness-sessions", activeBranchId],
    enabled: tab === "sessions",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/fitness/sessions${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const commissionsQuery = useQuery({
    queryKey: ["fitness-commissions"],
    enabled: tab === "commissions",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/commissions"),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["fitness-trainers"] });
    await queryClient.invalidateQueries({ queryKey: ["fitness-assignments"] });
    await queryClient.invalidateQueries({ queryKey: ["fitness-packages"] });
    await queryClient.invalidateQueries({ queryKey: ["fitness-sessions"] });
    await queryClient.invalidateQueries({ queryKey: ["fitness-commissions"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
  };

  const createTrainerMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/trainers", {
        method: "POST",
        body: JSON.stringify({
          ...trainerForm,
          branchId: trainerForm.branchId || activeBranchId || profile?.branches[0]?.id,
          hourlyRate: Number(trainerForm.hourlyRate || 0),
          commissionPercent: Number(trainerForm.commissionPercent || 0),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Trainer profile created." });
      setShowNewTrainer(false);
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/assignments", {
        method: "POST",
        body: JSON.stringify(assignForm),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Trainer assigned to member and synced to member profile." });
      setAssignForm({ trainerId: "", memberId: "", goalSummary: "" });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const createPkgMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/packages", {
        method: "POST",
        body: JSON.stringify({
          memberId: pkgForm.memberId,
          trainerId: pkgForm.trainerId,
          packageName: pkgForm.packageName,
          totalSessions: Number(pkgForm.totalSessions),
          price: Number(pkgForm.price),
          payment: pkgForm.confirmImmediately
            ? {
                method: pkgForm.paymentMethod,
                amount: Number(pkgForm.price),
                providerReference: pkgForm.providerReference || undefined,
                confirmImmediately: true,
              }
            : undefined,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "PT package created and synced to revenue ledger." });
      setPkgForm({
        memberId: "",
        trainerId: "",
        packageName: "",
        totalSessions: "10",
        price: "15000",
        paymentMethod: "mpesa",
        providerReference: "",
        confirmImmediately: true,
      });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const scheduleSessionMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/sessions", {
        method: "POST",
        body: JSON.stringify({
          trainerId: sessionForm.trainerId,
          memberId: sessionForm.memberId,
          packageId: sessionForm.packageId || null,
          scheduledStart: new Date(sessionForm.scheduledStart).toISOString(),
          scheduledEnd: new Date(sessionForm.scheduledEnd).toISOString(),
          fee: Number(sessionForm.fee || 0),
          notes: sessionForm.notes || null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "PT session scheduled with zero scheduling conflicts." });
      setSessionForm({
        trainerId: "",
        memberId: "",
        packageId: "",
        scheduledStart: "",
        scheduledEnd: "",
        fee: "2000",
        notes: "",
      });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Conflict or validation error",
      }),
  });

  const sessionStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: "completed" | "cancelled" | "no_show" }) =>
      apiRequest(`/fitness/sessions/${payload.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Session updated and eligible commission recalculated." });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const approveCommMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/fitness/commissions/${id}/approve`, { method: "POST" }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Trainer commission approved and audited." });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const trainerList = trainersQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Trainers, Personal Training &amp; Commissions
          </h2>
          <p className="text-sm text-slate-500">
            Manage trainer rosters, client assignments, PT packages, conflict-checked sessions, and verified commissions.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "trainers", label: "Trainers" },
            { id: "assignments", label: "Client Assignments" },
            { id: "packages", label: "PT Packages" },
            { id: "sessions", label: "Sessions" },
            { id: "commissions", label: "Commissions" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                tab === t.id ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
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

      {trainersQuery.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {(trainersQuery.error as ApiClientError)?.message ||
            "Could not load trainers from API. Confirm backend server is running and migrations are applied."}
        </div>
      )}

      {tab === "trainers" && (
        <div className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <button
                onClick={() => setShowNewTrainer((v) => !v)}
                className="inline-flex items-center gap-2 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                <UserPlus className="h-4 w-4" /> Add Trainer
              </button>
            </div>
          )}

          {showNewTrainer && canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createTrainerMutation.mutate();
              }}
              className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3"
            >
              <select
                value={trainerForm.branchId || activeBranchId || profile?.branches[0]?.id || ""}
                onChange={(e) => setTrainerForm({ ...trainerForm, branchId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {profile?.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="First Name *"
                value={trainerForm.firstName}
                onChange={(e) => setTrainerForm({ ...trainerForm, firstName: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Last Name *"
                value={trainerForm.lastName}
                onChange={(e) => setTrainerForm({ ...trainerForm, lastName: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Phone *"
                value={trainerForm.phone}
                onChange={(e) => setTrainerForm({ ...trainerForm, phone: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="email"
                placeholder="Email"
                value={trainerForm.email}
                onChange={(e) => setTrainerForm({ ...trainerForm, email: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder="Specializations (e.g. HIIT, Strength)"
                value={trainerForm.specializations}
                onChange={(e) =>
                  setTrainerForm({ ...trainerForm, specializations: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                max={100}
                placeholder="Commission %"
                value={trainerForm.commissionPercent}
                onChange={(e) =>
                  setTrainerForm({ ...trainerForm, commissionPercent: e.target.value })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={createTrainerMutation.isPending}
                className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white sm:col-span-2"
              >
                Save Trainer Profile
              </button>
            </form>
          )}

          {trainersQuery.isLoading ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
              Loading trainers...
            </div>
          ) : trainerList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
              No trainers found for this branch. Run the SQL seed script or click <strong>Add Trainer</strong>.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {trainerList.map((t) => (
                <div
                  key={t.id}
                  className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-bold text-mavora-navy">
                        {t.firstName} {t.lastName}
                      </div>
                      <div className="font-mono text-xs text-slate-400">
                        {t.trainerCode} • {t.branchName}
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-700">
                      {t.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600">
                    {t.specializations || "General Fitness & Conditioning"}
                  </div>
                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center text-xs">
                    <div>
                      <div className="font-bold text-mavora-navy">{t.activeClientsCount}</div>
                      <div className="text-slate-400">Clients</div>
                    </div>
                    <div>
                      <div className="font-bold text-mavora-blue">{t.completedSessionsCount}</div>
                      <div className="text-slate-400">Completed</div>
                    </div>
                    <div>
                      <div className="font-bold text-mavora-teal">{t.commissionPercent}%</div>
                      <div className="text-slate-400">Comm. Rate</div>
                    </div>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-2 text-xs">
                    <span className="text-slate-500">Pending Commission:</span>
                    <strong className="text-mavora-navy">
                      {currency} {t.pendingCommission.toLocaleString()}
                    </strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "assignments" && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                assignMutation.mutate();
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
            >
              <select
                required
                value={assignForm.trainerId}
                onChange={(e) => setAssignForm({ ...assignForm, trainerId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select Trainer *</option>
                {trainerList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.firstName} {t.lastName} ({t.trainerCode})
                  </option>
                ))}
              </select>
              <select
                required
                value={assignForm.memberId}
                onChange={(e) => setAssignForm({ ...assignForm, memberId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select Member *</option>
                {membersQuery.data?.data.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName} ({m.memberNumber})
                  </option>
                ))}
              </select>
              <input
                placeholder="Training Goal Summary"
                value={assignForm.goalSummary}
                onChange={(e) => setAssignForm({ ...assignForm, goalSummary: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={assignMutation.isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                <Users className="h-4 w-4" /> Assign Client
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Trainer</th>
                  <th className="px-4 py-3">Assigned Member</th>
                  <th className="px-4 py-3">Goal Summary</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignmentsQuery.data?.data.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-semibold text-mavora-navy">
                      {a.trainerName} ({a.trainerCode})
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/members/${a.memberId}`}
                        className="font-semibold text-mavora-blue hover:underline"
                      >
                        {a.memberName} ({a.memberNumber})
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{a.goalSummary || "—"}</td>
                    <td className="px-4 py-3 text-xs font-semibold capitalize text-emerald-700">
                      {a.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "packages" && (
        <div className="space-y-4">
          {canManage && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createPkgMutation.mutate();
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"
            >
              <select
                required
                value={pkgForm.memberId}
                onChange={(e) => setPkgForm({ ...pkgForm, memberId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Member *</option>
                {membersQuery.data?.data.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName}
                  </option>
                ))}
              </select>
              <select
                required
                value={pkgForm.trainerId}
                onChange={(e) => setPkgForm({ ...pkgForm, trainerId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Trainer *</option>
                {trainerList.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.firstName} {t.lastName}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Package Name *"
                value={pkgForm.packageName}
                onChange={(e) => setPkgForm({ ...pkgForm, packageName: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                type="number"
                min={1}
                placeholder="Sessions *"
                value={pkgForm.totalSessions}
                onChange={(e) => setPkgForm({ ...pkgForm, totalSessions: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                type="number"
                min={0}
                placeholder={`Price (${currency}) *`}
                value={pkgForm.price}
                onChange={(e) => setPkgForm({ ...pkgForm, price: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="M-Pesa / Receipt Ref *"
                value={pkgForm.providerReference}
                onChange={(e) => setPkgForm({ ...pkgForm, providerReference: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={createPkgMutation.isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white sm:col-span-full"
              >
                <Package className="h-4 w-4" /> Sell &amp; Activate PT Package
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Package</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Trainer</th>
                  <th className="px-4 py-3">Sessions Used</th>
                  <th className="px-4 py-3">Price</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {packagesQuery.data?.data.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-semibold text-mavora-navy">{p.packageName}</td>
                    <td className="px-4 py-3 text-xs">{p.memberName}</td>
                    <td className="px-4 py-3 text-xs">{p.trainerName}</td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {p.completedSessions} / {p.totalSessions} ({p.remainingSessions} left)
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {currency} {p.price.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold capitalize text-emerald-700">
                      {p.status}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "sessions" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              scheduleSessionMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"
          >
            <select
              required
              value={sessionForm.trainerId}
              onChange={(e) => setSessionForm({ ...sessionForm, trainerId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Trainer *</option>
              {trainerList.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.firstName} {t.lastName}
                </option>
              ))}
            </select>
            <select
              required
              value={sessionForm.memberId}
              onChange={(e) => setSessionForm({ ...sessionForm, memberId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Member *</option>
              {membersQuery.data?.data.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.firstName} {m.lastName}
                </option>
              ))}
            </select>
            <select
              value={sessionForm.packageId}
              onChange={(e) => setSessionForm({ ...sessionForm, packageId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Single Paid Session (No Package)</option>
              {packagesQuery.data?.data
                .filter((p) => p.status === "active" && p.remainingSessions > 0)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.packageName} — {p.memberName} ({p.remainingSessions} left)
                  </option>
                ))}
            </select>
            <input
              required
              type="datetime-local"
              value={sessionForm.scheduledStart}
              onChange={(e) => setSessionForm({ ...sessionForm, scheduledStart: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              type="datetime-local"
              value={sessionForm.scheduledEnd}
              onChange={(e) => setSessionForm({ ...sessionForm, scheduledEnd: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={scheduleSessionMutation.isPending}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
            >
              <CalendarClock className="h-4 w-4" /> Book Session
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date &amp; Time</th>
                  <th className="px-4 py-3">Trainer</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Fee Basis</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sessionsQuery.data?.data.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3 text-xs">
                      {new Date(s.scheduledStart).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-mavora-navy">{s.trainerName}</td>
                    <td className="px-4 py-3 text-xs">{s.memberName}</td>
                    <td className="px-4 py-3 text-xs">
                      {currency} {s.fee.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold capitalize">{s.status}</td>
                    <td className="px-4 py-3 text-right">
                      {s.status === "scheduled" && (
                        <div className="flex justify-end gap-1.5">
                          <button
                            onClick={() =>
                              sessionStatusMutation.mutate({ id: s.id, status: "completed" })
                            }
                            className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white"
                          >
                            Complete
                          </button>
                          <button
                            onClick={() =>
                              sessionStatusMutation.mutate({ id: s.id, status: "cancelled" })
                            }
                            className="rounded border border-slate-300 px-2.5 py-1 text-xs text-slate-700"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "commissions" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Trainer</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Session Basis</th>
                <th className="px-4 py-3">Rate</th>
                <th className="px-4 py-3">Commission</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Approval</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {commissionsQuery.data?.data.map((c) => (
                <tr key={c.id}>
                  <td className="px-4 py-3 font-semibold text-mavora-navy">
                    {c.trainerName} ({c.trainerCode})
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">{c.sourceType}</td>
                  <td className="px-4 py-3 text-xs">
                    {currency} {c.basisAmount.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs">{c.commissionRatePercent}%</td>
                  <td className="px-4 py-3 font-bold text-mavora-blue">
                    {currency} {c.commissionAmount.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold capitalize">{c.status}</td>
                  <td className="px-4 py-3 text-right">
                    {c.status === "pending" && canApproveComm && (
                      <button
                        onClick={() => approveCommMutation.mutate(c.id)}
                        className="inline-flex items-center gap-1 rounded bg-mavora-blue px-3 py-1 text-xs font-semibold text-white"
                      >
                        <Award className="h-3.5 w-3.5" /> Approve
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}