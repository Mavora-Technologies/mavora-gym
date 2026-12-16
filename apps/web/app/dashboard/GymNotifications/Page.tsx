"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCheck,
  RefreshCw,
  AlertTriangle,
  ShieldAlert,
  Info,
  Zap,
  Search,
  ExternalLink,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const GYM_SYNC_CHANNEL = "mavora-gym-sync";

type Severity = "info" | "warning" | "critical";
type Category = "pos_sales" | "stock_inventory" | "action_items" | "compliance_audit";

interface GymNotification {
  id: string;
  tenantId: string;
  branchId: string | null;
  branchName: string;
  severity: Severity;
  category: Category;
  moduleLabel: string;
  title: string;
  message: string;
  badge?: string;
  createdAt: string;
  acknowledged: boolean;
  href?: string;
}

interface GymNotificationsPageProps {
  onNavigate?: (targetTabOrRoute: string) => void;
}

function extractList<T>(res: unknown): T[] {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === "object") {
    const r = res as Record<string, unknown>;
    if (Array.isArray(r.data)) return r.data as T[];
    if (
      r.data &&
      typeof r.data === "object" &&
      Array.isArray((r.data as Record<string, unknown>).items)
    ) {
      return (r.data as Record<string, unknown>).items as T[];
    }
  }
  return [];
}

export default function GymNotificationsPage({ onNavigate }: GymNotificationsPageProps) {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";

  const branchNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of profile?.branches ?? []) {
      if (b?.id && b?.name) map.set(b.id, b.name);
    }
    return map;
  }, [profile?.branches]);

  const [filterTab, setFilterTab] = useState<"all" | Category>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | Severity>("all");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [ackedIds, setAckedIds] = useState<Set<string>>(() => new Set());
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const ackStorageKey = tenantId ? `fbm-acked-alerts:${tenantId}` : "";

  useEffect(() => {
    if (!ackStorageKey || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(ackStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setAckedIds(new Set(parsed));
      }
    } catch {
      // ignore storage errors
    }
  }, [ackStorageKey]);

  const persistAcked = useCallback(
    (next: Set<string>) => {
      setAckedIds(next);
      if (ackStorageKey && typeof window !== "undefined") {
        try {
          localStorage.setItem(ackStorageKey, JSON.stringify(Array.from(next)));
        } catch {
          // ignore storage errors
        }
      }
    },
    [ackStorageKey]
  );

  const branchQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";

  const salesQuery = useQuery({
    queryKey: ["gym-notif-sales", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/pos/sales${branchQuery}`),
    retry: false,
  });

  const productsQuery = useQuery({
    queryKey: ["gym-notif-products", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/inventory/products${branchQuery}`),
    retry: false,
  });

  const auditQuery = useQuery({
    queryKey: ["gym-notif-audit", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/audit-logs${branchQuery}`),
    retry: false,
  });

  const syncAll = useCallback(async () => {
    setErrorBanner(null);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["gym-notif-sales", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["gym-notif-products", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["gym-notif-audit", tenantId] }),
    ]);
  }, [queryClient, tenantId]);

  const broadcastSync = useCallback(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.postMessage({ type: "NOTIFICATIONS_UPDATED", tenantId, branchId: activeBranchId || null });
    ch.close();
  }, [tenantId, activeBranchId]);

  useEffect(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data?.tenantId === tenantId) {
        void syncAll();
      }
    };
    return () => ch.close();
  }, [tenantId, syncAll]);

  const ackMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await apiRequest("/notifications/acknowledge", {
        method: "POST",
        body: JSON.stringify({ ids, branchId: activeBranchId || null }),
      });
    },
    onSuccess: (_data, ids) => {
      const next = new Set(ackedIds);
      for (const id of ids) next.add(id);
      persistAcked(next);
      broadcastSync();
    },
    onError: (err) => {
      setErrorBanner(err instanceof ApiClientError ? err.message : "Failed to acknowledge alert");
    },
  });

  const notifications = useMemo<GymNotification[]>(() => {
    if (!tenantId) return [];
    const items: GymNotification[] = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const salesList = extractList<Record<string, any>>(salesQuery.data).filter(
      (s) =>
        (!s.tenantId || s.tenantId === tenantId) &&
        (!activeBranchId || !s.branchId || s.branchId === activeBranchId)
    );

    for (const sale of salesList) {
      const bId = sale.branchId || activeBranchId || null;
      const bName = (bId && branchNameMap.get(bId)) || profile?.tenant?.name || "Branch";
      const totalAmt =
        Number(sale.totalCents ?? sale.total ?? 0) / (sale.totalCents !== undefined ? 100 : 1);
      const receipt = sale.receiptNumber || sale.id;
      const isRefund = sale.status === "refunded" || Number(sale.totalCents ?? 0) < 0;
      const isPartial = sale.status === "partial" || Number(sale.balanceDueCents ?? 0) > 0;

      const id = `sale:${sale.id}`;
      items.push({
        id,
        tenantId,
        branchId: bId,
        branchName: bName,
        severity: isRefund || isPartial ? "warning" : "info",
        category: isPartial ? "action_items" : "pos_sales",
        moduleLabel: "POS & SALES",
        title: isRefund
          ? `POS Refund Issued: ${receipt}`
          : isPartial
          ? `Balance Due on Sale: ${receipt}`
          : `POS Order Processed: ${receipt}`,
        message: isPartial
          ? `Total ${currency} ${totalAmt.toLocaleString()} with pending balance on receipt ${receipt}.`
          : `Sale of ${currency} ${totalAmt.toLocaleString()} recorded (${sale.status || "paid"}).`,
        badge: String(receipt),
        createdAt: sale.soldAt || sale.createdAt || new Date().toISOString(),
        acknowledged: ackedIds.has(id),
        href: "pos",
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const productsList = extractList<Record<string, any>>(productsQuery.data).filter(
      (p) =>
        (!p.tenantId || p.tenantId === tenantId) &&
        (!activeBranchId || !p.branchId || p.branchId === activeBranchId)
    );

    for (const prod of productsList) {
      const stock = Number(prod.currentStock ?? prod.quantityOnHand ?? 0);
      const reorder = Number(prod.reorderLevel ?? 5);
      const low = Boolean(prod.isLowStock) || stock <= reorder;
      if (!low) continue;

      const bId = prod.branchId || activeBranchId || null;
      const bName = (bId && branchNameMap.get(bId)) || profile?.tenant?.name || "Branch";
      const id = `low-stock:${prod.id}`;
      const isOut = stock <= 0;

      items.push({
        id,
        tenantId,
        branchId: bId,
        branchName: bName,
        severity: isOut ? "critical" : "warning",
        category: "stock_inventory",
        moduleLabel: "INVENTORY & STOCK",
        title: isOut ? `Out of Stock: ${prod.name}` : `Low Stock Alert: ${prod.name}`,
        message: `SKU ${prod.sku || "—"} has ${stock} units on hand (reorder threshold: ${reorder}).`,
        badge: String(prod.sku || prod.name),
        createdAt: prod.updatedAt || prod.createdAt || new Date().toISOString(),
        acknowledged: ackedIds.has(id),
        href: "inventory",
      });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const auditList = extractList<Record<string, any>>(auditQuery.data).filter(
      (a) =>
        (!a.tenantId || a.tenantId === tenantId) &&
        (!activeBranchId || !a.branchId || a.branchId === activeBranchId)
    );

    for (const log of auditList) {
      const bId = log.branchId || activeBranchId || null;
      const bName = (bId && branchNameMap.get(bId)) || profile?.tenant?.name || "Branch";
      const id = `audit:${log.id || `${log.action}-${log.createdAt}`}`;
      const actionStr = String(log.action || "system.event");

      items.push({
        id,
        tenantId,
        branchId: bId,
        branchName: bName,
        severity: actionStr.includes("delete") || actionStr.includes("refund") ? "warning" : "info",
        category: "compliance_audit",
        moduleLabel: "COMPLIANCE & AUDIT",
        title: `Audit Event: ${actionStr}`,
        message:
          typeof log.afterValues === "object" && log.afterValues
            ? JSON.stringify(log.afterValues)
            : `${log.resourceType || "record"} ${log.resourceId || ""}`.trim(),
        badge: log.resourceType ? String(log.resourceType).toUpperCase() : undefined,
        createdAt: log.createdAt || new Date().toISOString(),
        acknowledged: ackedIds.has(id),
        href: "settings",
      });
    }

    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [
    tenantId,
    activeBranchId,
    branchNameMap,
    profile?.tenant?.name,
    currency,
    ackedIds,
    salesQuery.data,
    productsQuery.data,
    auditQuery.data,
  ]);

  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const n of notifications) set.add(n.moduleLabel);
    return Array.from(set);
  }, [notifications]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filterTab !== "all" && n.category !== filterTab) return false;
      if (severityFilter !== "all" && n.severity !== severityFilter) return false;
      if (moduleFilter !== "all" && n.moduleLabel !== moduleFilter) return false;
      if (unreadOnly && n.acknowledged) return false;
      if (q) {
        const hay = `${n.title} ${n.message} ${n.badge || ""} ${n.branchName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [notifications, filterTab, severityFilter, moduleFilter, unreadOnly, search]);

  const unreadItems = notifications.filter((n) => !n.acknowledged);
  const actionCount = notifications.filter(
    (n) => !n.acknowledged && n.category === "action_items"
  ).length;
  const criticalCount = notifications.filter(
    (n) => !n.acknowledged && n.severity === "critical"
  ).length;
  const warningCount = notifications.filter(
    (n) => !n.acknowledged && n.severity === "warning"
  ).length;

  const isLoading = salesQuery.isLoading || productsQuery.isLoading || auditQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <div className="text-xs font-semibold text-mavora-blue">
            Gym Operations &bull; Action &amp; Escalation Bus
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <Bell className="h-5 w-5 text-mavora-navy" />
            <h1 className="text-xl font-extrabold text-mavora-navy">Operational Alert Inbox</h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Tenant- and branch-scoped alerts for gym POS sales, supplement/gear stock levels, member balances, and audit logs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={unreadItems.length === 0 || ackMutation.isPending}
            onClick={() => ackMutation.mutate(unreadItems.map((i) => i.id))}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <CheckCheck className="h-4 w-4" />
            Acknowledge All ({unreadItems.length})
          </button>
          <button
            type="button"
            onClick={() => void syncAll()}
            aria-label="Refresh notifications"
            className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {errorBanner && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
          {errorBanner}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Action Required</div>
            <div className="mt-1 text-lg font-extrabold text-mavora-navy">{actionCount} Tasks</div>
            <div className="text-[11px] text-slate-500">Pending Balances / Follow-ups</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-mavora-blue">
            <Zap className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Critical Alerts</div>
            <div className="mt-1 text-lg font-extrabold text-rose-600">{criticalCount} Urgent</div>
            <div className="text-[11px] text-slate-500">Out-of-Stock / Immediate</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Warnings</div>
            <div className="mt-1 text-lg font-extrabold text-amber-600">{warningCount} Active</div>
            <div className="text-[11px] text-slate-500">Low Stock / Refunds / Variances</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
        </div>

        <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <div className="text-[11px] font-bold uppercase text-slate-400">Total Unread</div>
            <div className="mt-1 text-lg font-extrabold text-mavora-navy">{unreadItems.length}</div>
            <div className="text-[11px] text-slate-500">In your tenant/branch scope</div>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Bell className="h-5 w-5" />
          </div>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: "all", label: `All Alerts (${notifications.length})` },
              { id: "pos_sales", label: "POS & Sales Feed" },
              { id: "stock_inventory", label: "Inventory & Stock" },
              { id: "action_items", label: `Action Items (${actionCount})` },
              { id: "compliance_audit", label: "Compliance & Audit" },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilterTab(t.id as typeof filterTab)}
                className={`cursor-pointer rounded-xl px-3 py-1.5 text-xs font-bold ${
                  filterTab === t.id
                    ? "bg-mavora-blue text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
              className="rounded border-slate-300"
            />
            Show Unread Only
          </label>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as typeof severityFilter)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="all">All Severities</option>
            <option value="critical">Critical</option>
            <option value="warning">Warning</option>
            <option value="info">Info</option>
          </select>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="all">All Authorized Modules</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              placeholder="Search alerts, SKU, receipt #, branch..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-xl border border-slate-300 py-2 pl-8 pr-3 text-xs"
            />
          </div>
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
            {isLoading
              ? "Loading tenant operational alerts..."
              : "No notifications match the active filters."}
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4 transition ${
                item.acknowledged ? "border-slate-200/70 opacity-70" : "border-slate-200"
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-bold uppercase ${
                      item.severity === "critical"
                        ? "bg-rose-100 text-rose-700"
                        : item.severity === "warning"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-blue-50 text-mavora-blue"
                    }`}
                  >
                    <Info className="h-3 w-3" /> {item.severity}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-bold text-slate-700">
                    {item.moduleLabel}
                  </span>
                  <span className="text-slate-500">
                    Branch: <strong>{item.branchName}</strong>
                  </span>
                  <span className="text-slate-400">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-mavora-navy">{item.title}</span>
                  {item.badge && (
                    <span className="rounded-md bg-purple-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-purple-700">
                      {item.badge}
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-600">{item.message}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={item.acknowledged || ackMutation.isPending}
                  onClick={() => ackMutation.mutate([item.id])}
                  className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-default disabled:opacity-50"
                >
                  {item.acknowledged ? "Acknowledged" : "Acknowledge"}
                </button>

                {item.href && onNavigate && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.href!)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-mavora-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-mavora-bright"
                  >
                    Open Module <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}