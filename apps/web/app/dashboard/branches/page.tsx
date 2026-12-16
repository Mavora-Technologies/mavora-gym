"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Search, Building2, AlertCircle, CheckCircle2 } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface BranchRecord {
  id: string;
  name: string;
  code: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  isHeadquarters: boolean;
  status: "active" | "inactive" | "archived";
  createdAt: string;
}

export default function BranchesPage() {
  const queryClient = useQueryClient();
  const { hasPermission, refreshProfile } = useAuth();
  const canManage = hasPermission("branches.manage");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [showCreate, setShowCreate] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = useState({
    name: "",
    code: "",
    city: "",
    address: "",
    phone: "",
    email: "",
  });

  const branchesQuery = useQuery({
    queryKey: ["branches", search, statusFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      return apiRequest<{
        success: boolean;
        data: BranchRecord[];
        meta: { total: number };
      }>(`/branches?${qs.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/branches", {
        method: "POST",
        body: JSON.stringify(form),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Branch created and synced to database." });
      setForm({ name: "", code: "", city: "", address: "", phone: "", email: "" });
      setShowCreate(false);
      await queryClient.invalidateQueries({ queryKey: ["branches"] });
      await refreshProfile();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to create branch",
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { branchId: string; status: "active" | "inactive" | "archived"; reason: string }) =>
      apiRequest(`/branches/${payload.branchId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status, reason: payload.reason }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Branch status updated and audit log recorded." });
      await queryClient.invalidateQueries({ queryKey: ["branches"] });
      await refreshProfile();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Status update failed",
      });
    },
  });

  function handleStatusToggle(branch: BranchRecord) {
    const nextStatus = branch.status === "active" ? "inactive" : "active";
    const reason = window.prompt(
      `Enter mandatory audit reason to mark "${branch.name}" as ${nextStatus}:`
    );
    if (!reason || reason.trim().length < 3) return;
    statusMutation.mutate({ branchId: branch.id, status: nextStatus, reason: reason.trim() });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Gym Branches</h2>
          <p className="text-sm text-slate-500">
            Manage multi-branch locations scoped strictly to your tenant organization.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-mavora-blue px-4 py-2.5 text-sm font-semibold text-white hover:bg-mavora-bright"
          >
            <Plus className="h-4 w-4" />
            Add Branch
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
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showCreate && canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h3 className="mb-4 text-sm font-semibold text-mavora-navy">Create New Branch</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <input
              required
              placeholder="Branch Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
            />
            <input
              required
              placeholder="Branch Code (e.g. WST-02) *"
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-mavora-blue focus:outline-none"
            />
            <input
              placeholder="City"
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
            />
            <input
              placeholder="Physical Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
            />
            <input
              placeholder="Branch Phone"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
            />
            <input
              type="email"
              placeholder="Branch Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white hover:bg-mavora-bright disabled:opacity-60"
            >
              {createMutation.isPending ? "Saving..." : "Save Branch"}
            </button>
          </div>
        </form>
      )}

      {/* Server-side Search & Status Filter */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search branches by name, code, or city..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-mavora-blue focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-mavora-navy focus:border-mavora-blue focus:outline-none"
        >
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Live Branch Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">Branch</th>
              <th className="px-5 py-3">Code</th>
              <th className="px-5 py-3">Location</th>
              <th className="px-5 py-3">Contact</th>
              <th className="px-5 py-3">Status</th>
              {canManage && <th className="px-5 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {branchesQuery.isLoading ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                  Loading branches from database...
                </td>
              </tr>
            ) : branchesQuery.isError ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-red-600">
                  Failed to load branches: {(branchesQuery.error as Error).message}
                </td>
              </tr>
            ) : branchesQuery.data?.data.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                  No branches match your search filter.
                </td>
              </tr>
            ) : (
              branchesQuery.data?.data.map((branch) => (
                <tr key={branch.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2.5 font-semibold text-mavora-navy">
                      <Building2 className="h-4 w-4 text-mavora-blue" />
                      <span>{branch.name}</span>
                      {branch.isHeadquarters && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-mavora-blue">
                          HQ
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-700">{branch.code}</td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {[branch.address, branch.city].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    <div>{branch.phone || "—"}</div>
                    <div className="text-slate-400">{branch.email || ""}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        branch.status === "active"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-700"
                      }`}
                    >
                      {branch.status}
                    </span>
                  </td>
                  {canManage && (
                    <td className="px-5 py-3.5 text-right">
                      {!branch.isHeadquarters && (
                        <button
                          onClick={() => handleStatusToggle(branch)}
                          disabled={statusMutation.isPending}
                          className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-mavora-navy hover:bg-slate-100"
                        >
                          {branch.status === "active" ? "Deactivate" : "Reactivate"}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}