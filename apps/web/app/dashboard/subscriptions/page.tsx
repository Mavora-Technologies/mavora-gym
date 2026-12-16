"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  Snowflake,
  Play,
  XCircle,
  Banknote,
  Clock,
  CheckCircle2,
  AlertCircle,
  Eye,
  Pencil,
  Trash2,
  X,
  User,
  Phone,
  Mail,
  Calendar,
  CreditCard,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const SUBS_SYNC_CHANNEL = "mavora-gym-subs-sync";

interface SubscriptionRow {
  id: string;
  tenantId?: string;
  branchId?: string;
  memberId: string;
  memberNumber: string;
  memberName: string;
  planName: string;
  branchName: string;
  startDate: string;
  endDate: string;
  totalDue: number;
  pricePaid: number;
  balanceDue: number;
  paymentStatus: string;
  status: string;
  freezeAllowanceDays: number;
  notes?: string | null;
}

interface MemberDetail {
  id: string;
  memberNumber?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  phone?: string | null;
  email?: string | null;
  status?: string;
  branchName?: string;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
}

const BADGE: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  pending: "bg-blue-100 text-mavora-blue",
  frozen: "bg-cyan-100 text-mavora-teal",
  expired: "bg-red-100 text-red-700",
  cancelled: "bg-slate-200 text-slate-600",
};

function toDateInputValue(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export default function SubscriptionsPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";

  const [statusFilter, setStatusFilter] = useState("");
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Inspect modal state
  const [inspectTarget, setInspectTarget] = useState<SubscriptionRow | null>(null);

  // Edit modal state
  const [editTarget, setEditTarget] = useState<SubscriptionRow | null>(null);
  const [editForm, setEditForm] = useState({
    startDate: "",
    endDate: "",
    status: "active",
    notes: "",
  });

  // Freeze modal state
  const [freezeTarget, setFreezeTarget] = useState<SubscriptionRow | null>(null);
  const [freezeForm, setFreezeForm] = useState({ days: "5", reason: "" });

  // Pay modal state
  const [payTarget, setPayTarget] = useState<SubscriptionRow | null>(null);
  const [payForm, setPayForm] = useState({
    method: "mpesa",
    amount: "",
    providerReference: "",
  });

  // Renew modal state
  const [renewTarget, setRenewTarget] = useState<SubscriptionRow | null>(null);
  const [renewForm, setRenewForm] = useState({
    method: "mpesa",
    amount: "",
    providerReference: "",
  });

  // Cancel / Delete modal state
  const [cancelTarget, setCancelTarget] = useState<SubscriptionRow | null>(null);
  const [cancelForm, setCancelForm] = useState({
    reason: "",
    refundEligibleAmount: "0",
    hardDelete: false,
  });

  // Assign form state
  const [assignForm, setAssignForm] = useState({
    memberId: "",
    planId: "",
    paymentMethod: "mpesa",
    amountPaid: "",
    providerReference: "",
    confirmNow: true,
  });

  const subsQuery = useQuery({
    queryKey: ["subscriptions", tenantId, activeBranchId, statusFilter],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const qs = new URLSearchParams({ limit: "100" });
      if (statusFilter) qs.set("status", statusFilter);
      if (activeBranchId) qs.set("branchId", activeBranchId);
      const res = await apiRequest<{ success: boolean; data: SubscriptionRow[] }>(
        `/memberships/subscriptions?${qs.toString()}`
      );
      const rows = Array.isArray(res?.data) ? res.data : [];
      return {
        ...res,
        data: rows.filter(
          (r) =>
            (!r.tenantId || r.tenantId === tenantId) &&
            (!activeBranchId || !r.branchId || r.branchId === activeBranchId)
        ),
      };
    },
  });

  const memberDetailQuery = useQuery({
    queryKey: ["member-inspect", inspectTarget?.memberId, tenantId],
    enabled: Boolean(inspectTarget?.memberId && tenantId),
    queryFn: async () => {
      try {
        const res = await apiRequest<{ success: boolean; data: MemberDetail }>(
          `/members/${inspectTarget!.memberId}`
        );
        return res?.data ?? null;
      } catch {
        return null;
      }
    },
  });

  const membersQuery = useQuery({
    queryKey: ["members-select", tenantId, activeBranchId],
    enabled: showAssignModal && Boolean(tenantId),
    queryFn: () =>
      apiRequest<{
        success: boolean;
        data: Array<{ id: string; firstName: string; lastName: string; memberNumber: string }>;
      }>(`/members?limit=100${activeBranchId ? `&branchId=${activeBranchId}` : ""}`),
  });

  const plansQuery = useQuery({
    queryKey: ["plans-select", tenantId],
    enabled: showAssignModal && Boolean(tenantId),
    queryFn: () =>
      apiRequest<{
        success: boolean;
        data: Array<{
          id: string;
          name: string;
          price: number;
          registrationFee: number;
          taxRatePercent: number;
        }>;
      }>("/memberships/plans?activeOnly=true"),
  });

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["subscriptions"] }),
      queryClient.invalidateQueries({ queryKey: ["members"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] }),
      queryClient.invalidateQueries({ queryKey: ["fin-summary"] }),
    ]);
  }, [queryClient]);

  const broadcastSync = useCallback(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(SUBS_SYNC_CHANNEL);
    ch.postMessage({ type: "SUBSCRIPTIONS_UPDATED", tenantId, branchId: activeBranchId || null });
    ch.close();
  }, [tenantId, activeBranchId]);

  useEffect(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(SUBS_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data?.tenantId === tenantId) {
        void invalidateAll();
      }
    };
    return () => ch.close();
  }, [tenantId, invalidateAll]);

  const assignMutation = useMutation({
    mutationFn: () => {
      const selectedPlan = plansQuery.data?.data.find((p) => p.id === assignForm.planId);
      const computedGross = selectedPlan
        ? (selectedPlan.price + selectedPlan.registrationFee) *
          (1 + selectedPlan.taxRatePercent / 100)
        : 0;
      const amount = assignForm.amountPaid
        ? Number(assignForm.amountPaid)
        : Math.round(computedGross * 100) / 100;

      return apiRequest("/memberships/subscriptions", {
        method: "POST",
        body: JSON.stringify({
          memberId: assignForm.memberId,
          planId: assignForm.planId,
          ...(activeBranchId ? { branchId: activeBranchId } : {}),
          ...(assignForm.confirmNow
            ? {
                payment: {
                  method: assignForm.paymentMethod,
                  amount,
                  providerReference: assignForm.providerReference || undefined,
                  confirmImmediately: true,
                },
              }
            : {}),
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Subscription created and financial ledger updated." });
      setShowAssignModal(false);
      setAssignForm({
        memberId: "",
        planId: "",
        paymentMethod: "mpesa",
        amountPaid: "",
        providerReference: "",
        confirmNow: true,
      });
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to assign subscription",
      });
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editTarget) return;
      return apiRequest(`/memberships/subscriptions/${editTarget.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          startDate: editForm.startDate ? new Date(editForm.startDate).toISOString() : undefined,
          endDate: editForm.endDate ? new Date(editForm.endDate).toISOString() : undefined,
          status: editForm.status,
          notes: editForm.notes.trim() || null,
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Subscription details updated." });
      setEditTarget(null);
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update subscription",
      });
    },
  });

  const actionMutation = useMutation({
    mutationFn: (payload: {
      url: string;
      method?: "POST" | "DELETE";
      body?: Record<string, unknown>;
      successMessage: string;
    }) =>
      apiRequest(payload.url, {
        method: payload.method || "POST",
        body: payload.body ? JSON.stringify(payload.body) : undefined,
      }),
    onSuccess: async (_data, vars) => {
      setFeedback({ type: "ok", text: vars.successMessage });
      setFreezeTarget(null);
      setPayTarget(null);
      setRenewTarget(null);
      setCancelTarget(null);
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Operation failed",
      });
    },
  });

  const openEditModal = (sub: SubscriptionRow) => {
    setEditTarget(sub);
    setEditForm({
      startDate: toDateInputValue(sub.startDate),
      endDate: toDateInputValue(sub.endDate),
      status: sub.status,
      notes: sub.notes || "",
    });
  };

  const openFreezeModal = (sub: SubscriptionRow) => {
    setFreezeTarget(sub);
    setFreezeForm({
      days: String(Math.min(5, sub.freezeAllowanceDays || 5)),
      reason: "",
    });
  };

  const openPayModal = (sub: SubscriptionRow) => {
    setPayTarget(sub);
    setPayForm({
      method: "mpesa",
      amount: String(sub.balanceDue),
      providerReference: "",
    });
  };

  const openRenewModal = (sub: SubscriptionRow) => {
    setRenewTarget(sub);
    setRenewForm({
      method: "mpesa",
      amount: String(sub.totalDue),
      providerReference: "",
    });
  };

  const openCancelModal = (sub: SubscriptionRow) => {
    setCancelTarget(sub);
    setCancelForm({
      reason: "",
      refundEligibleAmount: "0",
      hardDelete: false,
    });
  };

  const rows = subsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Subscriptions &amp; Lifecycle</h2>
          <p className="text-xs text-slate-500 sm:text-sm">
            Inspect members, edit terms, assign plans, collect balances, freeze, renew, or cancel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasPermission("memberships.renew") && (
            <button
              type="button"
              onClick={() =>
                actionMutation.mutate({
                  url: "/memberships/subscriptions/run-expiry-sweep",
                  successMessage: "Expiry sweep completed.",
                })
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
            >
              <Clock className="h-4 w-4 text-mavora-blue" /> Run Expiry Sweep
            </button>
          )}

          {hasPermission("memberships.create") && (
            <button
              type="button"
              onClick={() => setShowAssignModal(true)}
              className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-mavora-bright sm:text-sm"
            >
              <Plus className="h-4 w-4" /> Assign Subscription
            </button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium sm:text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss"
            className="cursor-pointer rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Status
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-mavora-navy outline-none focus:border-mavora-blue"
          >
            <option value="">All Subscription Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending Payment</option>
            <option value="frozen">Frozen</option>
            <option value="expired">Expired</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div className="text-xs font-medium text-slate-500">
          Showing <strong className="text-mavora-navy">{rows.length}</strong> subscriptions
        </div>
      </div>

      {/* Subscriptions Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-100 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Plan &amp; Branch</th>
              <th className="px-4 py-3">Term Dates</th>
              <th className="px-4 py-3">Paid / Due</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100">
            {subsQuery.isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                  Loading subscriptions...
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-xs text-slate-400">
                  No subscriptions found for the current filter.
                </td>
              </tr>
            ) : (
              rows.map((sub) => (
                <tr key={sub.id} className="transition hover:bg-slate-50/80">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setInspectTarget(sub)}
                      className="cursor-pointer text-left font-bold text-mavora-blue hover:underline"
                    >
                      {sub.memberName}
                    </button>
                    <div className="font-mono text-[11px] text-slate-400">{sub.memberNumber}</div>
                  </td>

                  <td className="px-4 py-3 text-xs">
                    <div className="font-bold text-mavora-navy">{sub.planName}</div>
                    <div className="text-slate-500">{sub.branchName}</div>
                  </td>

                  <td className="px-4 py-3 text-xs text-slate-600">
                    <div>{new Date(sub.startDate).toLocaleDateString()} &rarr;</div>
                    <div className="font-semibold text-mavora-navy">
                      {new Date(sub.endDate).toLocaleDateString()}
                    </div>
                  </td>

                  <td className="px-4 py-3 text-xs">
                    <div className="font-bold text-emerald-700">
                      {currency} {sub.pricePaid.toLocaleString()}
                    </div>
                    <div className="text-slate-500">
                      of {currency} {sub.totalDue.toLocaleString()} ({sub.paymentStatus})
                    </div>
                  </td>

                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                        BADGE[sub.status] || "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {sub.status}
                    </span>
                  </td>

                  <td className="px-4 py-3 text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectTarget(sub)}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        title="Inspect member & subscription"
                      >
                        <Eye className="h-3.5 w-3.5 text-mavora-blue" /> Inspect
                      </button>

                      {hasPermission("memberships.create") && (
                        <button
                          type="button"
                          onClick={() => openEditModal(sub)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
                          title="Edit subscription"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                      )}

                      {sub.balanceDue > 0 &&
                        sub.status !== "cancelled" &&
                        hasPermission("pos.sell") && (
                          <button
                            type="button"
                            onClick={() => openPayModal(sub)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <Banknote className="h-3.5 w-3.5" /> Pay
                          </button>
                        )}

                      {sub.status === "active" && hasPermission("memberships.freeze") && (
                        <button
                          type="button"
                          onClick={() => openFreezeModal(sub)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-xs font-semibold text-mavora-teal hover:bg-cyan-100"
                        >
                          <Snowflake className="h-3.5 w-3.5" /> Freeze
                        </button>
                      )}

                      {sub.status === "frozen" && hasPermission("memberships.freeze") && (
                        <button
                          type="button"
                          onClick={() =>
                            actionMutation.mutate({
                              url: `/memberships/subscriptions/${sub.id}/unfreeze`,
                              successMessage: "Subscription unfrozen.",
                            })
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-blue-300 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-mavora-blue hover:bg-blue-100"
                        >
                          <Play className="h-3.5 w-3.5" /> Unfreeze
                        </button>
                      )}

                      {["active", "expired"].includes(sub.status) &&
                        hasPermission("memberships.renew") && (
                          <button
                            type="button"
                            onClick={() => openRenewModal(sub)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" /> Renew
                          </button>
                        )}

                      {hasPermission("memberships.cancel") && (
                        <button
                          type="button"
                          onClick={() => openCancelModal(sub)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                          title="Cancel or delete subscription"
                        >
                          {sub.status === "cancelled" ? (
                            <>
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3.5 w-3.5" /> Cancel
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 1. INSPECT MODAL (Member Details + Subscription Breakdown) */}
      {inspectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">
                  Member &amp; Subscription Details
                </h3>
                <p className="font-mono text-xs text-slate-400">{inspectTarget.memberNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                aria-label="Close inspect modal"
                className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-bold text-mavora-navy text-sm">
                    <User className="h-4 w-4 text-mavora-blue" />
                    {memberDetailQuery.data?.fullName ||
                      [memberDetailQuery.data?.firstName, memberDetailQuery.data?.lastName]
                        .filter(Boolean)
                        .join(" ") ||
                      inspectTarget.memberName}
                  </span>
                  <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-mavora-blue capitalize">
                    {memberDetailQuery.data?.status || "member"}
                  </span>
                </div>

                {memberDetailQuery.isLoading ? (
                  <p className="text-slate-400">Loading member contact record...</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-slate-600">
                    <div className="flex items-center gap-1.5">
                      <Phone className="h-3.5 w-3.5 text-slate-400" />
                      <span>{memberDetailQuery.data?.phone || "No phone on file"}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Mail className="h-3.5 w-3.5 text-slate-400" />
                      <span className="truncate">
                        {memberDetailQuery.data?.email || "No email on file"}
                      </span>
                    </div>
                    {memberDetailQuery.data?.emergencyContactName && (
                      <div className="sm:col-span-2 text-[11px] text-slate-500">
                        Emergency: <strong>{memberDetailQuery.data.emergencyContactName}</strong>{" "}
                        {memberDetailQuery.data.emergencyContactPhone
                          ? `(${memberDetailQuery.data.emergencyContactPhone})`
                          : ""}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 p-3.5">
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">Plan</dt>
                  <dd className="font-bold text-mavora-navy">{inspectTarget.planName}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">Branch</dt>
                  <dd className="font-semibold text-slate-700">{inspectTarget.branchName}</dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">Start Date</dt>
                  <dd className="font-semibold text-slate-700">
                    {new Date(inspectTarget.startDate).toLocaleDateString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">End Date</dt>
                  <dd className="font-semibold text-slate-700">
                    {new Date(inspectTarget.endDate).toLocaleDateString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">Paid / Total</dt>
                  <dd className="font-mono font-bold text-emerald-700">
                    {currency} {inspectTarget.pricePaid.toLocaleString()} / {currency}{" "}
                    {inspectTarget.totalDue.toLocaleString()}
                  </dd>
                </div>
                <div>
                  <dt className="text-[10px] font-bold uppercase text-slate-400">Balance Due</dt>
                  <dd className="font-mono font-bold text-mavora-navy">
                    {currency} {inspectTarget.balanceDue.toLocaleString()}
                  </dd>
                </div>
              </dl>

              <div className="flex items-center justify-between pt-2">
                <Link
                  href={`/dashboard/members/${inspectTarget.memberId}`}
                  className="text-xs font-bold text-mavora-blue hover:underline"
                >
                  Open Full Member Profile &rarr;
                </Link>
                <button
                  type="button"
                  onClick={() => setInspectTarget(null)}
                  className="cursor-pointer rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. ASSIGN / ADD MODAL */}
      {showAssignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              assignMutation.mutate();
            }}
            className="w-full max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-mavora-navy">
                Assign Membership Plan to Member
              </h3>
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Member *
                </label>
                <select
                  required
                  value={assignForm.memberId}
                  onChange={(e) => setAssignForm({ ...assignForm, memberId: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select Member</option>
                  {membersQuery.data?.data.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.firstName} {m.lastName} ({m.memberNumber})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Active Plan *
                </label>
                <select
                  required
                  value={assignForm.planId}
                  onChange={(e) => setAssignForm({ ...assignForm, planId: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="">Select Plan</option>
                  {plansQuery.data?.data.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — {currency} {p.price.toLocaleString()} (+{p.taxRatePercent}% tax)
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-mavora-navy">
              <input
                type="checkbox"
                checked={assignForm.confirmNow}
                onChange={(e) => setAssignForm({ ...assignForm, confirmNow: e.target.checked })}
              />
              Record &amp; Confirm Payment Now
            </label>

            {assignForm.confirmNow && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Method</label>
                  <select
                    value={assignForm.paymentMethod}
                    onChange={(e) =>
                      setAssignForm({ ...assignForm, paymentMethod: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  >
                    <option value="mpesa">M-Pesa</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Auto if blank"
                    value={assignForm.amountPaid}
                    onChange={(e) => setAssignForm({ ...assignForm, amountPaid: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Payment Reference
                  </label>
                  <input
                    required={assignForm.paymentMethod === "mpesa"}
                    placeholder="Txn code / ref"
                    value={assignForm.providerReference}
                    onChange={(e) =>
                      setAssignForm({ ...assignForm, providerReference: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAssignModal(false)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={assignMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white"
              >
                {assignMutation.isPending ? "Saving..." : "Create Subscription"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. EDIT MODAL */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              editMutation.mutate();
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">Edit Subscription</h3>
                <p className="text-xs text-slate-500">
                  {editTarget.memberName} &bull; {editTarget.planName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Start Date</label>
                <input
                  type="date"
                  value={editForm.startDate}
                  onChange={(e) => setEditForm({ ...editForm, startDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">End Date</label>
                <input
                  type="date"
                  value={editForm.endDate}
                  onChange={(e) => setEditForm({ ...editForm, endDate: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
              <select
                value={editForm.status}
                onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="frozen">Frozen</option>
                <option value="expired">Expired</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Notes</label>
              <input
                placeholder="Optional admin note"
                value={editForm.notes}
                onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white"
              >
                {editMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 4. FREEZE MODAL */}
      {freezeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const days = Number(freezeForm.days);
              const start = new Date();
              const end = new Date(start.getTime() + days * 24 * 60 * 60 * 1000);
              actionMutation.mutate({
                url: `/memberships/subscriptions/${freezeTarget.id}/freeze`,
                body: {
                  freezeStartDate: start.toISOString(),
                  freezeEndDate: end.toISOString(),
                  reason: freezeForm.reason.trim(),
                },
                successMessage: `Subscription frozen for ${days} day(s).`,
              });
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">Freeze Subscription</h3>
                <p className="text-xs text-slate-500">
                  {freezeTarget.memberName} &bull; Allowance: {freezeTarget.freezeAllowanceDays} days
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFreezeTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Freeze Duration (Days) *
              </label>
              <input
                required
                type="number"
                min={1}
                value={freezeForm.days}
                onChange={(e) => setFreezeForm({ ...freezeForm, days: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Reason *
              </label>
              <input
                required
                placeholder="e.g. Travel, medical recovery"
                value={freezeForm.reason}
                onChange={(e) => setFreezeForm({ ...freezeForm, reason: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setFreezeTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-teal px-4 py-2 text-xs font-bold text-white"
              >
                Confirm Freeze
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 5. PAY MODAL */}
      {payTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              actionMutation.mutate({
                url: `/memberships/subscriptions/${payTarget.id}/confirm-payment`,
                body: {
                  method: payForm.method,
                  amount: Number(payForm.amount),
                  providerReference: payForm.providerReference.trim() || undefined,
                },
                successMessage: "Payment confirmed and ledger updated.",
              });
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">Confirm Balance Payment</h3>
                <p className="text-xs text-slate-500">
                  {payTarget.memberName} &bull; Balance: {currency}{" "}
                  {payTarget.balanceDue.toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Method</label>
                <select
                  value={payForm.method}
                  onChange={(e) => setPayForm({ ...payForm, method: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="mpesa">M-Pesa</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Amount ({currency}) *
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={payForm.amount}
                  onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Payment Reference *
              </label>
              <input
                required
                placeholder="Verified transaction reference"
                value={payForm.providerReference}
                onChange={(e) => setPayForm({ ...payForm, providerReference: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionMutation.isPending}
                className="cursor-pointer rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                Confirm Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 6. RENEW MODAL */}
      {renewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              actionMutation.mutate({
                url: `/memberships/subscriptions/${renewTarget.id}/renew`,
                body: {
                  payment: {
                    method: renewForm.method,
                    amount: Number(renewForm.amount),
                    providerReference: renewForm.providerReference.trim(),
                    confirmImmediately: true,
                  },
                },
                successMessage: "Subscription renewed and activated.",
              });
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">Renew Subscription</h3>
                <p className="text-xs text-slate-500">
                  {renewTarget.memberName} &bull; {renewTarget.planName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Method</label>
                <select
                  value={renewForm.method}
                  onChange={(e) => setRenewForm({ ...renewForm, method: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="mpesa">M-Pesa</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                  <option value="bank_transfer">Bank Transfer</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Renewal Amount ({currency}) *
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={renewForm.amount}
                  onChange={(e) => setRenewForm({ ...renewForm, amount: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Payment Reference *
              </label>
              <input
                required
                placeholder="Verified transaction reference"
                value={renewForm.providerReference}
                onChange={(e) =>
                  setRenewForm({ ...renewForm, providerReference: e.target.value })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={actionMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white"
              >
                Renew &amp; Activate
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 7. CANCEL / DELETE MODAL */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (cancelForm.hardDelete) {
                actionMutation.mutate({
                  url: `/memberships/subscriptions/${cancelTarget.id}`,
                  method: "DELETE",
                  successMessage: "Subscription deleted.",
                });
              } else {
                actionMutation.mutate({
                  url: `/memberships/subscriptions/${cancelTarget.id}/cancel`,
                  body: {
                    reason: cancelForm.reason.trim(),
                    refundEligibleAmount: Number(cancelForm.refundEligibleAmount || 0),
                  },
                  successMessage: "Subscription cancelled.",
                });
              }
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">
                  {cancelForm.hardDelete ? "Delete Subscription" : "Cancel Subscription"}
                </h3>
                <p className="text-xs text-slate-500">
                  {cancelTarget.memberName} &bull; {cancelTarget.planName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!cancelForm.hardDelete && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Cancellation Reason *
                  </label>
                  <input
                    required
                    placeholder="Enter reason for cancellation"
                    value={cancelForm.reason}
                    onChange={(e) => setCancelForm({ ...cancelForm, reason: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Refund Eligible Amount ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={cancelForm.refundEligibleAmount}
                    onChange={(e) =>
                      setCancelForm({ ...cancelForm, refundEligibleAmount: e.target.value })
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </>
            )}

            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs font-semibold text-rose-800">
              <input
                type="checkbox"
                checked={cancelForm.hardDelete}
                onChange={(e) => setCancelForm({ ...cancelForm, hardDelete: e.target.checked })}
              />
              Permanently delete record instead of cancelling
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancelTarget(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Keep
              </button>
              <button
                type="submit"
                disabled={actionMutation.isPending}
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white"
              >
                {cancelForm.hardDelete ? "Delete Permanently" : "Confirm Cancellation"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}