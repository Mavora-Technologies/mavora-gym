"use client";

import React, { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  AlertCircle,
  Plus,
  Lock,
  Unlock,
} from "lucide-react";
import { subDays, startOfDay, endOfDay, parseISO } from "date-fns";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

type FinanceWindow =
  | "All Time"
  | "Today"
  | "Yesterday"
  | "Past 7 Days"
  | "Past 30 Days"
  | "Custom Range";

export default function FinanceAndCashPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const currency = profile?.tenant?.currency || "KES";

  const [tab, setTab] = useState<"overview" | "expenses" | "shifts">("overview");
  const [timeWindow, setTimeWindow] = useState<FinanceWindow>("Past 7 Days");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [expForm, setExpForm] = useState({
    category: "Utilities",
    description: "",
    payee: "",
    amount: "",
    paymentMethod: "mpesa",
  });

  const [openShiftForm, setOpenShiftForm] = useState({
    registerId: "",
    openingFloat: "5000",
  });
  const [closeCashByShift, setCloseCashByShift] = useState<Record<string, string>>({});

  const dateBounds = useMemo(() => {
    const now = new Date();
    if (timeWindow === "All Time") {
      return { startIso: undefined, endIso: undefined };
    }
    if (timeWindow === "Today") {
      return {
        startIso: startOfDay(now).toISOString(),
        endIso: endOfDay(now).toISOString(),
      };
    }
    if (timeWindow === "Yesterday") {
      const y = subDays(now, 1);
      return {
        startIso: startOfDay(y).toISOString(),
        endIso: endOfDay(y).toISOString(),
      };
    }
    if (timeWindow === "Past 7 Days") {
      return {
        startIso: startOfDay(subDays(now, 7)).toISOString(),
        endIso: endOfDay(now).toISOString(),
      };
    }
    if (timeWindow === "Past 30 Days") {
      return {
        startIso: startOfDay(subDays(now, 30)).toISOString(),
        endIso: endOfDay(now).toISOString(),
      };
    }
    return {
      startIso: customStart ? startOfDay(parseISO(customStart)).toISOString() : undefined,
      endIso: customEnd ? endOfDay(parseISO(customEnd)).toISOString() : undefined,
    };
  }, [timeWindow, customStart, customEnd]);

  const queryStr = useMemo(() => {
    const params = new URLSearchParams();
    if (activeBranchId) params.set("branchId", activeBranchId);
    if (dateBounds.startIso) params.set("startDate", dateBounds.startIso);
    if (dateBounds.endIso) params.set("endDate", dateBounds.endIso);
    const qs = params.toString();
    return qs ? `?${qs}` : "";
  }, [activeBranchId, dateBounds.startIso, dateBounds.endIso]);

  const branchOnlyStr = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";

  const summaryQuery = useQuery({
    queryKey: ["fin-summary", activeBranchId, dateBounds.startIso, dateBounds.endIso],
    queryFn: () => apiRequest<{ success: boolean; data: any }>(`/finance/summary${queryStr}`),
  });

  const expensesQuery = useQuery({
    queryKey: ["fin-expenses", activeBranchId, dateBounds.startIso, dateBounds.endIso],
    enabled: tab === "expenses" || tab === "overview",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/finance/expenses${queryStr}`),
  });

  const registersQuery = useQuery({
    queryKey: ["fin-registers", activeBranchId],
    enabled: tab === "shifts",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/finance/registers${branchOnlyStr}`),
  });

  const shiftsQuery = useQuery({
    queryKey: ["fin-shifts", activeBranchId],
    enabled: tab === "shifts",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/finance/shifts${branchOnlyStr}`),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["fin-summary"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-expenses"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-shifts"] });
    await queryClient.invalidateQueries({ queryKey: ["gym-dashboard"] });
  };

  const createExpMutation = useMutation({
    mutationFn: () =>
      apiRequest("/finance/expenses", {
        method: "POST",
        body: JSON.stringify({
          ...expForm,
          branchId: activeBranchId || profile?.branches[0]?.id,
          amount: Number(expForm.amount),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Expense submitted for approval." });
      setExpForm({
        category: "Utilities",
        description: "",
        payee: "",
        amount: "",
        paymentMethod: "mpesa",
      });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const statusExpMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" | "paid" }) =>
      apiRequest(`/finance/expenses/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Expense status updated." });
      await invalidateAll();
    },
  });

  const openShiftMutation = useMutation({
    mutationFn: () =>
      apiRequest("/finance/shifts/open", {
        method: "POST",
        body: JSON.stringify({
          registerId: openShiftForm.registerId,
          openingFloat: Number(openShiftForm.openingFloat),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Cash register shift opened." });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const closeShiftMutation = useMutation({
    mutationFn: (shiftId: string) =>
      apiRequest(`/finance/shifts/${shiftId}/close`, {
        method: "POST",
        body: JSON.stringify({
          actualCash: Number(closeCashByShift[shiftId] || 0),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Shift closed and reconciled." });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const s = summaryQuery.data?.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Finance, Expenses &amp; Cash Shift Reconciliation
          </h2>
          <p className="text-sm text-slate-500">
            Track net revenue vs. cash collected, approve operating expenses, and reconcile cashier shifts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={timeWindow}
            onChange={(e) => setTimeWindow(e.target.value as FinanceWindow)}
            aria-label="Finance reporting window"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="Today">Today</option>
            <option value="Yesterday">Yesterday</option>
            <option value="Past 7 Days">Past 7 Days</option>
            <option value="Past 30 Days">Past 30 Days</option>
            <option value="All Time">All Time</option>
            <option value="Custom Range">Custom Range</option>
          </select>

          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
            {[
              { id: "overview", label: "Financial Overview" },
              { id: "expenses", label: "Expenses" },
              { id: "shifts", label: "Cash Registers & Shifts" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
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
      </div>

      {timeWindow === "Custom Range" && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-blue-200 bg-white p-3.5 text-xs">
          <label className="flex items-center gap-2 text-slate-600">
            From:
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
            />
          </label>
          <label className="flex items-center gap-2 text-slate-600">
            To:
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs"
            />
          </label>
        </div>
      )}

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

      {tab === "overview" && s && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Net Revenue", value: s.netRevenue },
            { label: "Cash Collected", value: s.cashCollected },
            { label: "Operating Expenses (Paid)", value: s.operatingExpenses },
            { label: "Operating Result", value: s.operatingResult },
            { label: "Gross Revenue", value: s.grossRevenue },
            { label: "Discounts", value: s.discounts },
            { label: "Processed Refunds", value: s.refunds },
            { label: "Outstanding Receivables", value: s.outstandingReceivables },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">{card.label}</div>
              <div className="mt-1 text-xl font-bold text-mavora-navy">
                {currency} {Number(card.value || 0).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "expenses" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createExpMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
          >
            <input
              required
              placeholder="Category (Rent, Electricity, Cleaning)"
              value={expForm.category}
              onChange={(e) => setExpForm({ ...expForm, category: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Description *"
              value={expForm.description}
              onChange={(e) => setExpForm({ ...expForm, description: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              placeholder="Payee / Supplier"
              value={expForm.payee}
              onChange={(e) => setExpForm({ ...expForm, payee: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              type="number"
              min={1}
              placeholder={`Amount (${currency}) *`}
              value={expForm.amount}
              onChange={(e) => setExpForm({ ...expForm, amount: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" /> Submit Expense
            </button>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(expensesQuery.data?.data ?? []).map((e: any) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-semibold text-mavora-navy">{e.category}</td>
                    <td className="px-4 py-3">{e.description}</td>
                    <td className="px-4 py-3 font-bold">
                      {currency} {Number(e.amount).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold uppercase">{e.status}</td>
                    <td className="px-4 py-3 space-x-1.5">
                      {e.status === "pending_approval" && (
                        <button
                          type="button"
                          onClick={() => statusExpMutation.mutate({ id: e.id, status: "paid" })}
                          className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Approve &amp; Pay
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "shifts" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              openShiftMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3"
          >
            <select
              required
              value={openShiftForm.registerId}
              onChange={(e) => setOpenShiftForm({ ...openShiftForm, registerId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Select Cash Register *</option>
              {(registersQuery.data?.data ?? []).map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.code})
                </option>
              ))}
            </select>
            <input
              required
              type="number"
              min={0}
              placeholder={`Opening Float (${currency})`}
              value={openShiftForm.openingFloat}
              onChange={(e) => setOpenShiftForm({ ...openShiftForm, openingFloat: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              <Unlock className="h-3.5 w-3.5" /> Open Shift
            </button>
          </form>

          <div className="space-y-3">
            {(shiftsQuery.data?.data ?? []).map((sh: any) => (
              <div
                key={sh.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    {sh.registerName} ({sh.registerCode}) — {sh.cashierName}
                  </div>
                  <div className="text-slate-500">
                    Float: {currency} {Number(sh.openingFloat).toLocaleString()} • Expected:{" "}
                    {currency} {Number(sh.expectedCash).toLocaleString()} • Variance:{" "}
                    <strong>
                      {sh.variance !== null
                        ? `${currency} ${Number(sh.variance).toLocaleString()}`
                        : "Open"}
                    </strong>
                  </div>
                </div>
                {sh.status === "open" ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      placeholder="Actual Cash Counted"
                      value={closeCashByShift[sh.id] ?? ""}
                      onChange={(e) =>
                        setCloseCashByShift({ ...closeCashByShift, [sh.id]: e.target.value })
                      }
                      className="w-40 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => closeShiftMutation.mutate(sh.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-mavora-navy px-3 py-1.5 font-semibold text-white"
                    >
                      <Lock className="h-3.5 w-3.5" /> Close &amp; Reconcile
                    </button>
                  </div>
                ) : (
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold uppercase text-emerald-700">
                    {sh.status}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}