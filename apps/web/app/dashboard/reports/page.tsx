"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  TrendingUp,
  Download,
  RefreshCw,
  DollarSign,
  Percent,
  Receipt,
  BarChart3,
  Store,
  Loader2,
  Tags,
  AlertTriangle,
  Printer,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

type PresetRange =
  | "TODAY"
  | "YESTERDAY"
  | "THIS_WEEK"
  | "THIS_MONTH"
  | "PAST_7_DAYS"
  | "PAST_30_DAYS"
  | "CUSTOM";

type ReportKind =
  | "sales"
  | "memberships"
  | "attendance"
  | "finance"
  | "inventory"
  | "equipment";

const GYM_SYNC_CHANNEL = "mavora-gym-pos-sync";
const PIE_COLORS = ["#0554F4", "#10b981", "#f59e0b", "#8b5cf6", "#ef4444", "#14b8a6"];

const REPORT_TABS: Array<{ id: ReportKind; label: string }> = [
  { id: "sales", label: "Sales & POS" },
  { id: "memberships", label: "Memberships" },
  { id: "attendance", label: "Attendance" },
  { id: "finance", label: "Expenses & Finance" },
  { id: "inventory", label: "Inventory" },
  { id: "equipment", label: "Equipment" },
];

// Local calendar YYYY-MM-DD (avoids UTC off-by-one shift in EAT / UTC+3)
const toLocalDateStr = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

const getPresetDates = (preset: Exclude<PresetRange, "CUSTOM">) => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (preset === "TODAY") {
    const s = toLocalDateStr(today);
    return { start: s, end: s };
  }
  if (preset === "YESTERDAY") {
    const y = new Date(today);
    y.setDate(y.getDate() - 1);
    const s = toLocalDateStr(y);
    return { start: s, end: s };
  }
  if (preset === "THIS_WEEK") {
    const day = today.getDay();
    const diff = day === 0 ? 6 : day - 1;
    const start = new Date(today);
    start.setDate(today.getDate() - diff);
    return { start: toLocalDateStr(start), end: toLocalDateStr(today) };
  }
  if (preset === "THIS_MONTH") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return { start: toLocalDateStr(start), end: toLocalDateStr(today) };
  }
  if (preset === "PAST_7_DAYS") {
    const start = new Date(today);
    start.setDate(today.getDate() - 6);
    return { start: toLocalDateStr(start), end: toLocalDateStr(today) };
  }
  const start = new Date(today);
  start.setDate(today.getDate() - 29);
  return { start: toLocalDateStr(start), end: toLocalDateStr(today) };
};

export default function ReportsAndAnalyticsPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const currency = profile?.tenant?.currency || "KES";
  const tenantId = profile?.tenant?.id || "";

  const [preset, setPreset] = useState<PresetRange>("PAST_30_DAYS");
  const [startDate, setStartDate] = useState(() => getPresetDates("PAST_30_DAYS").start);
  const [endDate, setEndDate] = useState(() => getPresetDates("PAST_30_DAYS").end);
  const [reportType, setReportType] = useState<ReportKind>("sales");
  const [exporting, setExporting] = useState(false);

  const startIso = useMemo(() => {
    if (!startDate) return "";
    const [y, m, d] = startDate.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).toISOString();
  }, [startDate]);

  const endIso = useMemo(() => {
    if (!endDate) return "";
    const [y, m, d] = endDate.split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 23, 59, 59, 999).toISOString();
  }, [endDate]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("type", reportType);
    if (activeBranchId) params.set("branchId", activeBranchId);
    if (startIso) params.set("startDate", startIso);
    if (endIso) params.set("endDate", endIso);
    return params.toString();
  }, [reportType, activeBranchId, startIso, endIso]);

  const reportQuery = useQuery({
    queryKey: ["gym-report", tenantId, queryString],
    enabled: Boolean(tenantId),
    queryFn: () =>
      apiRequest<{
        success: boolean;
        data: {
          reportType: ReportKind;
          columns: Array<{ key: string; label: string }>;
          rows: Array<Record<string, unknown>>;
          summary: Record<string, unknown>;
        };
      }>(`/reports?${queryString}`),
  });

  const refreshReport = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ["gym-report"] });
  }, [queryClient]);

  // Two-way live sync: refresh reports when POS, finance, or other views emit updates for this tenant
  useEffect(() => {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      const msg = ev.data;
      if (!msg || (tenantId && msg.tenantId && msg.tenantId !== tenantId)) return;
      if (
        msg.type === "GYM_SALE_CREATED" ||
        msg.type === "GYM_SALE_UPDATED" ||
        msg.type === "INVENTORY_UPDATED"
      ) {
        void refreshReport();
      }
    };
    return () => ch.close();
  }, [refreshReport, tenantId]);

  const applyPreset = (next: Exclude<PresetRange, "CUSTOM">) => {
    setPreset(next);
    const { start, end } = getPresetDates(next);
    setStartDate(start);
    setEndDate(end);
  };

  const payload = reportQuery.data?.data;
  const columns = payload?.columns ?? [];
  const rows = payload?.rows ?? [];
  const summary = payload?.summary ?? {};
  const summaryEntries = Object.entries(summary);

  // Derived analytics strictly from persisted rows (zero mock/hardcoded series)
  const timelineSeries = useMemo(() => {
    const map = new Map<
      string,
      { period: string; count: number; primaryAmount: number; secondaryAmount: number }
    >();

    for (const r of rows) {
      const rawDate =
        (r.soldAt as string) ||
        (r.expenseDate as string) ||
        (r.timestamp as string) ||
        (r.registeredAt as string) ||
        "";
      const period = rawDate ? String(rawDate).slice(0, 10) : "Unscheduled";

      const amt = Number(
        r.total ?? r.amount ?? r.purchaseCost ?? r.balanceDue ?? 0
      );
      const secondary = Number(r.paid ?? r.subtotal ?? 0);

      const cur = map.get(period) || {
        period,
        count: 0,
        primaryAmount: 0,
        secondaryAmount: 0,
      };
      cur.count += 1;
      cur.primaryAmount += Number.isFinite(amt) ? amt : 0;
      cur.secondaryAmount += Number.isFinite(secondary) ? secondary : 0;
      map.set(period, cur);
    }

    return Array.from(map.values()).sort((a, b) => a.period.localeCompare(b.period));
  }, [rows]);

  const branchBreakdown = useMemo(() => {
    const map = new Map<string, { branchName: string; total: number; count: number }>();
    for (const r of rows) {
      const bName = String(r.branchName || "All Branches");
      const amt = Number(r.total ?? r.amount ?? r.purchaseCost ?? 0);
      const cur = map.get(bName) || { branchName: bName, total: 0, count: 0 };
      cur.total += Number.isFinite(amt) ? amt : 0;
      cur.count += 1;
      map.set(bName, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total || b.count - a.count);
  }, [rows]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { label: string; total: number }>();
    for (const r of rows) {
      const rawCat = String(
        r.revenueCategory || r.category || r.status || "General"
      ).replace(/_/g, " ");
      const amt = Number(r.total ?? r.amount ?? r.purchaseCost ?? 1);
      const cur = map.get(rawCat) || { label: rawCat, total: 0 };
      cur.total += Number.isFinite(amt) ? amt : 0;
      map.set(rawCat, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [rows]);

  const maxBranchVal = useMemo(
    () => Math.max(...branchBreakdown.map((b) => b.total || b.count), 1),
    [branchBreakdown]
  );
  const maxCatVal = useMemo(
    () => Math.max(...categoryBreakdown.map((c) => c.total), 1),
    [categoryBreakdown]
  );

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const token =
        typeof window !== "undefined" ? window.localStorage.getItem("mavora_token") : null;
      const baseUrl =
        process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";
      const res = await fetch(`${baseUrl}/reports?${queryString}&format=csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `mavora-${reportType}-${startDate}-to-${endDate}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  const activeBranchLabel = activeBranchId
    ? profile?.branches.find((b) => b.id === activeBranchId)?.name || "Selected Branch"
    : "All Authorized Branches";

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-xs sm:flex-row sm:items-center">
        <div>
          <p className="mb-1 text-[11px] font-bold text-mavora-blue">
            Fitness By Mavora &rsaquo; Reporting Hub &rsaquo; {REPORT_TABS.find((t) => t.id === reportType)?.label}
          </p>
          <h2 className="inline-flex items-center gap-2 text-xl font-black tracking-tight text-mavora-navy">
            <TrendingUp className="h-5 w-5 text-mavora-blue" />
            Gym Analytics &amp; Operational Reports
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Live tenant-isolated telemetry for <strong>{activeBranchLabel}</strong> ({currency}) with two-way sync and audited CSV export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-mavora-navy hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" /> Print
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-mavora-navy hover:bg-slate-50 disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void refreshReport()}
            className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 ${reportQuery.isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Report Stream Tabs + Timeframe Presets + Custom Dates */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {REPORT_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setReportType(t.id)}
                className={`rounded-xl px-3 py-2 text-xs font-bold transition ${
                  reportType === t.id
                    ? "bg-mavora-blue text-white shadow-xs"
                    : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setStartDate(e.target.value);
              }}
              className="bg-transparent font-mono text-xs font-bold text-mavora-navy outline-none"
            />
            <span className="text-xs text-slate-400">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPreset("CUSTOM");
                setEndDate(e.target.value);
              }}
              className="bg-transparent font-mono text-xs font-bold text-mavora-navy outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
          {(
            [
              { key: "TODAY", label: "TODAY" },
              { key: "YESTERDAY", label: "YESTERDAY" },
              { key: "THIS_WEEK", label: "THIS WEEK" },
              { key: "THIS_MONTH", label: "THIS MONTH" },
              { key: "PAST_7_DAYS", label: "PAST 7 DAYS" },
              { key: "PAST_30_DAYS", label: "PAST 30 DAYS" },
            ] as const
          ).map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold tracking-wide transition ${
                preset === p.key
                  ? "bg-mavora-navy text-white shadow-xs"
                  : "bg-slate-50 text-slate-600 border border-slate-200 hover:bg-slate-100"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {reportQuery.isError && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          Failed to load report records from the server.
        </div>
      )}

      {reportQuery.isLoading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-16 text-center">
          <Loader2 className="mx-auto h-7 w-7 animate-spin text-mavora-blue" />
        </div>
      ) : (
        <>
          {/* Summary KPI Cards */}
          {summaryEntries.length > 0 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {summaryEntries.map(([key, val], idx) => {
                const isMoney =
                  key.toLowerCase().includes("revenue") ||
                  key.toLowerCase().includes("collected") ||
                  key.toLowerCase().includes("expense") ||
                  key.toLowerCase().includes("refund") ||
                  key.toLowerCase().includes("balance") ||
                  key.toLowerCase().includes("value");
                const icons = [DollarSign, Receipt, BarChart3];
                const Icon = icons[idx % icons.length];
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
                  >
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {key.replace(/([A-Z])/g, " $1")}
                      </p>
                      <p className="mt-1 font-mono text-lg font-black text-mavora-navy">
                        {typeof val === "number"
                          ? isMoney
                            ? `${currency} ${val.toLocaleString("en-KE", {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : val.toLocaleString()
                          : String(val)}
                      </p>
                    </div>
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-mavora-blue">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Trend & Volume Charts */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4">
                <h3 className="text-sm font-extrabold text-mavora-navy">
                  Value Trend Over Selected Period
                </h3>
                <p className="text-[11px] text-slate-400">
                  Aggregated from live {reportType} records ({currency})
                </p>
              </div>
              <div className="h-60 w-full">
                {timelineSeries.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No time-series data for this date window.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={timelineSeries}>
                      <defs>
                        <linearGradient id="gymRepGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0554F4" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#0554F4" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#64748b" }} />
                      <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
                      <Tooltip
                        formatter={(v: any) => [
                          `${currency} ${Number(v).toLocaleString("en-KE")}`,
                          "Total",
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="primaryAmount"
                        stroke="#0554F4"
                        strokeWidth={2.5}
                        fill="url(#gymRepGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex items-start justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-mavora-navy">
                    Record Volume by Period
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Number of entries per date bucket
                  </p>
                </div>
                <span className="font-mono text-[10px] text-slate-400">
                  Rows: {rows.length}
                </span>
              </div>
              <div className="h-60 w-full">
                {timelineSeries.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                    No entries recorded in this window.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={timelineSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                      <XAxis dataKey="period" tick={{ fontSize: 10, fill: "#64748b" }} />
                      <YAxis
                        tick={{ fontSize: 10, fill: "#64748b" }}
                        allowDecimals={false}
                      />
                      <Tooltip formatter={(v: any) => [`${v} records`, "Volume"]} />
                      <Bar dataKey="count" fill="#10b981" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </div>
          </div>

          {/* 3 Breakdown Panels */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-mavora-navy">By Branch</h3>
                  <p className="text-[11px] text-slate-400">Distribution across branches</p>
                </div>
                <Store className="h-4 w-4 text-mavora-blue" />
              </div>
              {branchBreakdown.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No branch data.</p>
              ) : (
                <div className="space-y-3">
                  {branchBreakdown.map((b, i) => {
                    const metric = b.total > 0 ? b.total : b.count;
                    return (
                      <div key={b.branchName} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="truncate pr-2 font-bold text-mavora-navy">
                            <span className="mr-1.5 text-mavora-blue">{i + 1}</span>
                            {b.branchName}
                          </span>
                          <span className="shrink-0 font-mono font-bold text-mavora-blue">
                            {b.total > 0
                              ? `${currency} ${Math.round(b.total).toLocaleString("en-KE")}`
                              : `${b.count} items`}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-mavora-blue"
                            style={{ width: `${Math.round((metric / maxBranchVal) * 100)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-mavora-navy">Category &amp; Status Mix</h3>
                  <p className="text-[11px] text-slate-400">Share by stream or status</p>
                </div>
                <Percent className="h-4 w-4 text-mavora-blue" />
              </div>
              {categoryBreakdown.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No breakdown data.</p>
              ) : (
                <div className="flex flex-col items-center">
                  <div className="h-40 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryBreakdown}
                          dataKey="total"
                          nameKey="label"
                          innerRadius={42}
                          outerRadius={66}
                          paddingAngle={3}
                        >
                          {categoryBreakdown.map((_, idx) => (
                            <Cell
                              key={idx}
                              fill={PIE_COLORS[idx % PIE_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(v: any) =>
                            `${currency} ${Number(v).toLocaleString("en-KE")}`
                          }
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="mt-2 w-full space-y-1.5">
                    {categoryBreakdown.slice(0, 5).map((c, idx) => (
                      <div key={c.label} className="flex items-center justify-between text-xs">
                        <span className="inline-flex items-center gap-2 font-semibold capitalize text-slate-700">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                          />
                          {c.label}
                        </span>
                        <span className="font-mono font-bold text-mavora-navy">
                          {currency} {Math.round(c.total).toLocaleString("en-KE")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-extrabold text-mavora-navy">Top Streams</h3>
                  <p className="text-[11px] text-slate-400">Highest-volume categories</p>
                </div>
                <Tags className="h-4 w-4 text-mavora-blue" />
              </div>
              {categoryBreakdown.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-400">No stream data.</p>
              ) : (
                <div className="space-y-3">
                  {categoryBreakdown.slice(0, 6).map((c) => (
                    <div key={c.label} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="truncate pr-2 font-bold capitalize text-mavora-navy">
                          {c.label}
                        </span>
                        <span className="shrink-0 font-mono font-bold text-slate-700">
                          {currency} {Math.round(c.total).toLocaleString("en-KE")}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${Math.round((c.total / maxCatVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Detailed Ledger Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-6 py-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-mavora-navy">
                Detailed {REPORT_TABS.find((t) => t.id === reportType)?.label} Ledger ({rows.length})
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Persisted records matching your selected branch, preset, and date range
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] divide-y divide-slate-100 text-left text-xs">
                <thead className="bg-slate-50 uppercase text-slate-500">
                  <tr>
                    {columns.map((col) => (
                      <th key={col.key} className="px-4 py-3">
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={Math.max(columns.length, 1)}
                        className="px-4 py-8 text-center text-slate-400"
                      >
                        No records match the selected report filters.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-slate-50/60">
                        {columns.map((col) => (
                          <td key={col.key} className="px-4 py-3 text-slate-700">
                            {row[col.key] === null || row[col.key] === undefined
                              ? "—"
                              : String(row[col.key])}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}