"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, ChevronLeft, ChevronRight } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface AuditLogRecord {
  id: string;
  action: string;
  resourceType: string;
  resourceId: string | null;
  ipAddress: string | null;
  reason: string | null;
  beforeValues: Record<string, unknown> | null;
  afterValues: Record<string, unknown> | null;
  actorName: string | null;
  actorEmail: string | null;
  branchName: string | null;
  createdAt: string;
}

export default function AuditLogsPage() {
  const { activeBranchId } = useAuth();
  const [actionFilter, setActionFilter] = useState("");
  const [resourceFilter, setResourceFilter] = useState("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const logsQuery = useQuery({
    queryKey: ["audit-logs", activeBranchId, actionFilter, resourceFilter, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: "20" });
      if (actionFilter.trim()) qs.set("action", actionFilter.trim());
      if (resourceFilter) qs.set("resourceType", resourceFilter);
      if (activeBranchId) qs.set("branchId", activeBranchId);
      return apiRequest<{
        success: boolean;
        data: AuditLogRecord[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/audit-logs?${qs.toString()}`);
    },
  });

  const meta = logsQuery.data?.meta;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-mavora-navy">Compliance &amp; Audit Logs</h2>
        <p className="text-sm text-slate-500">
          Immutable tenant-scoped record of authentication, RBAC changes, and branch operations.
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by action (e.g. branch.created, staff.created, auth.login)..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-mavora-blue focus:outline-none"
          />
        </div>
        <select
          value={resourceFilter}
          onChange={(e) => {
            setResourceFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-mavora-navy"
        >
          <option value="">All Resources</option>
          <option value="tenant">Tenant</option>
          <option value="branch">Branch</option>
          <option value="user">User / Staff</option>
          <option value="role">Role</option>
          <option value="user_session">Session</option>
        </select>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">Timestamp</th>
              <th className="px-5 py-3">Action</th>
              <th className="px-5 py-3">Resource</th>
              <th className="px-5 py-3">Actor</th>
              <th className="px-5 py-3">Branch</th>
              <th className="px-5 py-3">IP / Reason</th>
              <th className="px-5 py-3 text-right">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logsQuery.isLoading ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                  Loading audit logs...
                </td>
              </tr>
            ) : logsQuery.data?.data.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                  No audit records found matching your filters.
                </td>
              </tr>
            ) : (
              logsQuery.data?.data.map((log) => (
                <React.Fragment key={log.id}>
                  <tr className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-600">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs font-semibold text-mavora-blue">
                      {log.action}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-700">{log.resourceType}</td>
                    <td className="px-5 py-3 text-xs">
                      <div className="font-medium text-mavora-navy">{log.actorName || "System"}</div>
                      <div className="text-slate-400">{log.actorEmail || ""}</div>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      {log.branchName || "Tenant-wide"}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      <div>{log.ipAddress || "—"}</div>
                      {log.reason && <div className="italic text-slate-700">{log.reason}</div>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {(log.beforeValues || log.afterValues) && (
                        <button
                          onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                          className="text-xs font-semibold text-mavora-blue hover:underline"
                        >
                          {expandedId === log.id ? "Hide JSON" : "Inspect"}
                        </button>
                      )}
                    </td>
                  </tr>
                  {expandedId === log.id && (
                    <tr className="bg-slate-50">
                      <td colSpan={7} className="px-5 py-4">
                        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                          <div>
                            <div className="mb-1 text-xs font-semibold uppercase text-slate-500">
                              Before Values
                            </div>
                            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
                              {JSON.stringify(log.beforeValues, null, 2)}
                            </pre>
                          </div>
                          <div>
                            <div className="mb-1 text-xs font-semibold uppercase text-slate-500">
                              After Values
                            </div>
                            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-200">
                              {JSON.stringify(log.afterValues, null, 2)}
                            </pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} total events)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" /> Prev
            </button>
            <button
              disabled={page >= meta.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Next <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}