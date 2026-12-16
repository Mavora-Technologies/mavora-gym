"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RefreshCw,
  TrendingUp,
  Receipt,
  Users,
  Dumbbell,
  Wallet,
  Building2,
  ShieldCheck,
  ChevronDown,
  ArrowRight,
  ScanLine,
  UserCheck,
  AlertTriangle,
} from "lucide-react";
import {
  format,
  subDays,
  isAfter,
  isBefore,
  startOfDay,
  endOfDay,
  parseISO,
} from "date-fns";
import { useAuth } from "@/context/AuthContext";
import { apiRequest } from "@/lib/api";

interface SaleRecord {
  id: string;
  receiptNumber?: string;
  total?: number;
  totalCents?: number;
  paid?: number;
  paidCents?: number;
  balanceDue?: number;
  balanceDueCents?: number;
  revenueCategory?: string;
  status?: string;
  branchId?: string;
  branchName?: string;
  soldAt?: string;
  createdAt?: string;
}

interface GymItemRecord {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  currentStock?: number;
  reorderLevel?: number;
  sellingPrice?: number;
  costPrice?: number;
}

interface ExpenseRecord {
  id: string;
  category?: string;
  description?: string;
  amount?: number;
  amountCents?: number;
  status?: string;
  branchId?: string;
  expenseDate?: string;
  createdAt?: string;
}

interface BranchRecord {
  id: string;
  name: string;
  code?: string;
  status: string;
}

interface StaffRecord {
  id: string;
  status: string;
}

interface RoleRecord {
  id: string;
  name: string;
}

interface AuditLogRecord {
  id: string;
  action: string;
  resourceType: string;
  actorName: string | null;
  branchName: string | null;
  createdAt: string;
}

interface MemberRecord {
  id: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  status?: string;
  branchId?: string;
}

interface AttendanceRecord {
  id: string;
  memberId?: string;
  memberName?: string;
  status?: string;
  branchId?: string;
  checkedInAt?: string;
  createdAt?: string;
}

type DashboardTab =
  | "Executive Overview"
  | "Members & Access"
  | "Counter & Pro Shop"
  | "Finance & Audit";

type TimePreset =
  | "Today"
  | "Yesterday"
  | "Past 7 Days"
  | "Past 30 Days"
  | "Custom Range";

const GYM_REVENUE_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: "All Categories", label: "All Revenue Streams" },
  { value: "membership", label: "Memberships & Renewals" },
  { value: "personal_training", label: "Personal Training" },
  { value: "group_class", label: "Fitness Classes" },
  { value: "supplements_gear", label: "Supplements & Gear" },
  { value: "other", label: "Other Gym Services" },
];

function toAmount(cents?: number, dollars?: number): number {
  if (typeof dollars === "number" && !Number.isNaN(dollars)) return dollars;
  if (typeof cents === "number" && !Number.isNaN(cents)) return cents / 100;
  return 0;
}

function formatCategoryLabel(raw?: string): string {
  const key = (raw || "other").toLowerCase();
  if (key === "retail" || key === "supplements_gear") return "SUPPLEMENTS & GEAR";
  if (key === "membership") return "MEMBERSHIPS";
  if (key === "personal_training") return "PERSONAL TRAINING";
  if (key === "group_class") return "FITNESS CLASSES";
  return key.replace(/_/g, " ").toUpperCase();
}

export default function DashboardHomePage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, setActiveBranch, hasPermission } = useAuth();
  const currency = profile?.tenant?.currency || "KES";

  const [activeTab, setActiveTab] = useState<DashboardTab>("Executive Overview");
  const [selectedTime, setSelectedTime] = useState<TimePreset>("Past 7 Days");
  const [timeOpen, setTimeOpen] = useState(false);
  const [showCustomPicker, setShowCustomPicker] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [categoryFilter, setCategoryFilter] = useState("All Categories");
  const [categoryOpen, setCategoryOpen] = useState(false);

  const timeRef = useRef<HTMLDivElement>(null);
  const categoryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (timeRef.current && !timeRef.current.contains(event.target as Node)) {
        setTimeOpen(false);
      }
      if (categoryRef.current && !categoryRef.current.contains(event.target as Node)) {
        setCategoryOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const handleBranchChange = async (nextBranchId: string) => {
    const normalized = nextBranchId || null;
    setActiveBranch(normalized);
    await queryClient.invalidateQueries({ queryKey: ["gym-dashboard"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-summary"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-expenses"] });
  };

  const safeListQuery = async <T,>(url: string, fallback: T[] = []): Promise<T[]> => {
    try {
      const res = await apiRequest<{ success: boolean; data?: T[] }>(url);
      return Array.isArray(res?.data) ? res.data : fallback;
    } catch {
      return fallback;
    }
  };

  const branchParam = activeBranchId ? `&branchId=${encodeURIComponent(activeBranchId)}` : "";
  const branchQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";

  const branchesQuery = useQuery({
    queryKey: ["gym-dashboard", "branches", profile?.tenant?.id],
    queryFn: () =>
      apiRequest<{
        success: boolean;
        data: BranchRecord[];
        meta?: { total: number };
      }>("/branches?limit=100"),
    enabled: Boolean(profile?.tenant?.id) && hasPermission("branches.view"),
  });

  const staffQuery = useQuery({
    queryKey: ["gym-dashboard", "staff", profile?.tenant?.id],
    queryFn: () => safeListQuery<StaffRecord>("/rbac/staff"),
    enabled: Boolean(profile?.tenant?.id) && hasPermission("employees.view"),
  });

  const rolesQuery = useQuery({
    queryKey: ["gym-dashboard", "roles", profile?.tenant?.id],
    queryFn: () => safeListQuery<RoleRecord>("/rbac/roles"),
    enabled: Boolean(profile?.tenant?.id) && hasPermission("employees.view"),
  });

  const membersQuery = useQuery({
    queryKey: ["gym-dashboard", "members", profile?.tenant?.id, activeBranchId],
    queryFn: () => safeListQuery<MemberRecord>(`/members${branchQuery}`),
    enabled: Boolean(profile?.tenant?.id) && hasPermission("members.view"),
  });

  const attendanceQuery = useQuery({
    queryKey: ["gym-dashboard", "attendance", profile?.tenant?.id, activeBranchId],
    queryFn: () => safeListQuery<AttendanceRecord>(`/attendance${branchQuery}`),
    enabled:
      Boolean(profile?.tenant?.id) &&
      (hasPermission("attendance.view") || hasPermission("attendance.checkin")),
  });

  const salesQuery = useQuery({
    queryKey: ["gym-dashboard", "sales", profile?.tenant?.id, activeBranchId],
    queryFn: () => safeListQuery<SaleRecord>(`/pos/sales${branchQuery}`),
    enabled:
      Boolean(profile?.tenant?.id) &&
      (hasPermission("pos.sell") || hasPermission("reports.view")),
  });

  const productsQuery = useQuery({
    queryKey: ["gym-dashboard", "pro-shop", profile?.tenant?.id, activeBranchId],
    queryFn: () => safeListQuery<GymItemRecord>(`/inventory/products${branchQuery}`),
    enabled:
      Boolean(profile?.tenant?.id) &&
      (hasPermission("inventory.manage") || hasPermission("pos.sell")),
  });

  const expensesQuery = useQuery({
    queryKey: ["gym-dashboard", "expenses", profile?.tenant?.id, activeBranchId],
    queryFn: () => safeListQuery<ExpenseRecord>(`/finance/expenses${branchQuery}`),
    enabled:
      Boolean(profile?.tenant?.id) &&
      (hasPermission("reports.view") || hasPermission("settings.manage")),
  });

  const auditQuery = useQuery({
    queryKey: ["gym-dashboard", "audit", profile?.tenant?.id, activeBranchId],
    queryFn: () =>
      apiRequest<{
        success: boolean;
        data: AuditLogRecord[];
        meta?: { total: number };
      }>(`/audit-logs?limit=10${branchParam}`),
    enabled: Boolean(profile?.tenant?.id) && hasPermission("audit_logs.view"),
  });

  const isAnyLoading =
    branchesQuery.isLoading ||
    staffQuery.isLoading ||
    rolesQuery.isLoading ||
    membersQuery.isLoading ||
    attendanceQuery.isLoading ||
    salesQuery.isLoading ||
    productsQuery.isLoading ||
    expensesQuery.isLoading ||
    auditQuery.isLoading;

  const refreshAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["gym-dashboard"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-summary"] });
    await queryClient.invalidateQueries({ queryKey: ["fin-expenses"] });
  };

  const telemetry = useMemo(() => {
    const now = new Date();
    let rangeStart: Date | null = startOfDay(now);
    let rangeEnd: Date | null = endOfDay(now);

    if (selectedTime === "Yesterday") {
      rangeStart = startOfDay(subDays(now, 1));
      rangeEnd = endOfDay(subDays(now, 1));
    } else if (selectedTime === "Past 7 Days") {
      rangeStart = startOfDay(subDays(now, 7));
    } else if (selectedTime === "Past 30 Days") {
      rangeStart = startOfDay(subDays(now, 30));
    } else if (selectedTime === "Custom Range") {
      rangeStart = startDate ? startOfDay(parseISO(startDate)) : null;
      rangeEnd = endDate ? endOfDay(parseISO(endDate)) : null;
    }

    const inWindow = (rawDate?: string) => {
      if (!rawDate || !rangeStart || !rangeEnd) return true;
      const dt = parseISO(rawDate);
      if (Number.isNaN(dt.getTime())) return true;
      return !isBefore(dt, rangeStart) && !isAfter(dt, rangeEnd);
    };

    const allSales = salesQuery.data ?? [];
    const filteredSales = allSales.filter((sale) => {
      if (activeBranchId && sale.branchId && sale.branchId !== activeBranchId) {
        return false;
      }
      if (categoryFilter !== "All Categories") {
        const saleCat = (sale.revenueCategory || "").toLowerCase();
        const matchesSupplements =
          categoryFilter === "supplements_gear" &&
          (saleCat === "supplements_gear" || saleCat === "retail");
        if (!matchesSupplements && saleCat !== categoryFilter.toLowerCase()) {
          return false;
        }
      }
      return inWindow(sale.soldAt || sale.createdAt);
    });

    const periodRevenue = filteredSales.reduce(
      (sum, s) => sum + toAmount(s.totalCents, s.total),
      0
    );
    const cashCollected = filteredSales.reduce(
      (sum, s) => sum + toAmount(s.paidCents, s.paid),
      0
    );
    const outstandingBalance = filteredSales.reduce(
      (sum, s) => sum + toAmount(s.balanceDueCents, s.balanceDue),
      0
    );

    const allExpenses = expensesQuery.data ?? [];
    const filteredExpenses = allExpenses.filter((exp) => {
      if (activeBranchId && exp.branchId && exp.branchId !== activeBranchId) {
        return false;
      }
      return inWindow(exp.expenseDate || exp.createdAt);
    });

    const paidExpensesInWindow = filteredExpenses.filter(
      (e) => (e.status || "").toLowerCase() === "paid"
    );
    const totalExpenses = paidExpensesInWindow.reduce(
      (sum, e) => sum + toAmount(e.amountCents, e.amount),
      0
    );
    const netOperating = periodRevenue - totalExpenses;

    const branchesList = branchesQuery.data?.data ?? [];
    const activeBranchesCount = branchesList.filter((b) => b.status === "active").length;
    const activeStaffCount = (staffQuery.data ?? []).filter((s) => s.status === "active").length;
    const rolesCount = (rolesQuery.data ?? []).length;

    const membersList = (membersQuery.data ?? []).filter(
      (m) => !activeBranchId || !m.branchId || m.branchId === activeBranchId
    );
    const activeMembersCount = membersList.filter(
      (m) => (m.status || "active").toLowerCase() === "active"
    ).length;

    const attendanceList = (attendanceQuery.data ?? []).filter((a) => {
      if (activeBranchId && a.branchId && a.branchId !== activeBranchId) return false;
      return inWindow(a.checkedInAt || a.createdAt);
    });
    const insideCount = attendanceList.filter(
      (a) => (a.status || "").toLowerCase() === "checked_in"
    ).length;

    const proShopItems = productsQuery.data ?? [];
    const totalProShopItems = proShopItems.length;
    const lowStockItems = proShopItems.filter(
      (p) => Number(p.currentStock ?? 0) <= Number(p.reorderLevel ?? 5)
    );
    const proShopValue = proShopItems.reduce(
      (sum, p) => sum + Number(p.currentStock ?? 0) * Number(p.costPrice ?? p.sellingPrice ?? 0),
      0
    );

    const trendMap: Record<string, { sortKey: number; label: string; revenue: number }> = {};
    filteredSales.forEach((sale) => {
      const rawDate = sale.soldAt || sale.createdAt;
      if (!rawDate) return;
      const dt = parseISO(rawDate);
      if (Number.isNaN(dt.getTime())) return;
      const key = format(dt, "yyyy-MM-dd");
      const label = format(dt, selectedTime === "Past 7 Days" ? "EEE" : "MMM dd");
      if (!trendMap[key]) {
        trendMap[key] = { sortKey: dt.getTime(), label, revenue: 0 };
      }
      trendMap[key].revenue += toAmount(sale.totalCents, sale.total);
    });
    const trendData = Object.values(trendMap)
      .sort((a, b) => a.sortKey - b.sortKey)
      .map(({ label, revenue }) => ({ label, revenue }));

    const mixMap: Record<string, number> = {};
    filteredSales.forEach((sale) => {
      const label = formatCategoryLabel(sale.revenueCategory);
      mixMap[label] = (mixMap[label] || 0) + toAmount(sale.totalCents, sale.total);
    });
    const mixData = Object.entries(mixMap).map(([label, amount]) => ({ label, amount }));

    return {
      periodRevenue,
      cashCollected,
      outstandingBalance,
      transactionCount: filteredSales.length,
      totalExpenses,
      netOperating,
      activeBranchesCount,
      totalBranchesCount: branchesQuery.data?.meta?.total ?? branchesList.length,
      activeStaffCount,
      totalStaffCount: (staffQuery.data ?? []).length,
      rolesCount,
      totalMembersCount: membersList.length,
      activeMembersCount,
      checkInsInWindowCount: attendanceList.length,
      insideCount,
      attendanceList: attendanceList.slice(0, 8),
      totalProShopItems,
      lowStockCount: lowStockItems.length,
      lowStockItems: lowStockItems.slice(0, 6),
      proShopValue,
      trendData,
      mixData,
      recentSales: filteredSales.slice(0, 8),
      recentExpenses: filteredExpenses.slice(0, 6),
    };
  }, [
    salesQuery.data,
    expensesQuery.data,
    branchesQuery.data,
    staffQuery.data,
    rolesQuery.data,
    membersQuery.data,
    attendanceQuery.data,
    productsQuery.data,
    activeBranchId,
    categoryFilter,
    selectedTime,
    startDate,
    endDate,
  ]);

  const isGraphEmpty = telemetry.trendData.length === 0 || telemetry.periodRevenue === 0;
  const svgW = 1000;
  const svgH = 320;
  const pad = { top: 20, right: 20, bottom: 38, left: 76 };
  const plotW = svgW - pad.left - pad.right;
  const plotH = svgH - pad.top - pad.bottom;
  const maxVal = isGraphEmpty
    ? 0
    : Math.max(...telemetry.trendData.map((d) => d.revenue), 10);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((pct) => ({
    y: pad.top + plotH - pct * plotH,
    val: maxVal * pct,
  }));

  const pts = telemetry.trendData.map((d, idx) => ({
    x:
      pad.left +
      (telemetry.trendData.length > 1
        ? (idx / (telemetry.trendData.length - 1)) * plotW
        : plotW / 2),
    y: pad.top + plotH - (d.revenue / (maxVal || 1)) * plotH,
    label: d.label,
  }));

  let linePath = "";
  let areaPath = "";
  if (!isGraphEmpty && pts.length > 1) {
    linePath = `M ${pts[0].x},${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const c1x = p0.x + (p1.x - p0.x) / 3;
      const c2x = p1.x - (p1.x - p0.x) / 3;
      linePath += ` C ${c1x},${p0.y} ${c2x},${p1.y} ${p1.x},${p1.y}`;
    }
    areaPath = `${linePath} L ${pts[pts.length - 1].x},${pad.top + plotH} L ${pts[0].x},${pad.top + plotH} Z`;
  } else if (!isGraphEmpty && pts.length === 1) {
    linePath = `M ${pts[0].x - 24},${pts[0].y} L ${pts[0].x + 24},${pts[0].y}`;
    areaPath = `M ${pts[0].x - 24},${pad.top + plotH} L ${pts[0].x - 24},${pts[0].y} L ${pts[0].x + 24},${pts[0].y} L ${pts[0].x + 24},${pad.top + plotH} Z`;
  }

  const donutSegments = useMemo(() => {
    const total = telemetry.mixData.reduce((s, item) => s + item.amount, 0);
    if (telemetry.mixData.length === 0 || total === 0) return [];
    const circumference = 2 * Math.PI * 40;
    const palette = ["#0554F4", "#05BBBB", "#10B981", "#F59E0B", "#041F56"];
    let offset = 0;
    return telemetry.mixData.map((item, idx) => {
      const pct = item.amount / total;
      const dashArray = `${pct * circumference} ${circumference}`;
      const dashOffset = -offset;
      offset += pct * circumference;
      return {
        ...item,
        pct,
        dashArray,
        dashOffset,
        color: palette[idx % palette.length],
      };
    });
  }, [telemetry.mixData]);

  const activeBranchName = activeBranchId
    ? profile?.branches.find((b) => b.id === activeBranchId)?.name || "Selected Branch"
    : "All Authorized Branches";

  const activeCategoryLabel =
    GYM_REVENUE_CATEGORIES.find((c) => c.value === categoryFilter)?.label || "All Revenue Streams";

  const tabs: Array<{
    id: DashboardTab;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "Executive Overview", icon: TrendingUp },
    { id: "Members & Access", icon: Users },
    { id: "Counter & Pro Shop", icon: Dumbbell },
    { id: "Finance & Audit", icon: ShieldCheck },
  ];

  return (
    <div className="w-full space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm xl:flex-row xl:items-center sm:p-6">
        <div>
          <div className="mb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-mavora-blue">
            <span className="h-2 w-2 rounded-full bg-mavora-blue" />
            MAVORA GYM CONTROL TOWER
            <span className="text-slate-300">/</span>
            <span className="text-slate-500">{profile?.tenant?.name || "Gym Tenant"}</span>
          </div>
          <h2 className="text-xl font-black tracking-tight text-mavora-navy sm:text-2xl">
            Gym Operations &amp; Performance
          </h2>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Branch Scope: <strong className="text-slate-700">{activeBranchName}</strong> • Currency:{" "}
            <strong className="text-slate-700">{currency}</strong> • Live tenant database
          </p>
        </div>

        <div className="flex flex-col flex-wrap items-stretch gap-2.5 sm:flex-row sm:items-center">
          {hasPermission("attendance.checkin") && (
            <Link
              href="/dashboard/reception"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-navy px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:opacity-95"
            >
              <ScanLine className="h-4 w-4" /> Front Desk
            </Link>
          )}

          {hasPermission("pos.sell") && (
            <Link
              href="/dashboard/pos"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Receipt className="h-4 w-4" /> Gym POS
            </Link>
          )}

          {profile && profile.branches.length > 0 && (
            <select
              value={activeBranchId || ""}
              onChange={(e) => handleBranchChange(e.target.value)}
              aria-label="Filter dashboard by gym branch"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-mavora-blue focus:outline-none"
            >
              <option value="">All Branches ({profile.branches.length})</option>
              {profile.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          )}

          <div className="relative" ref={categoryRef}>
            <button
              type="button"
              onClick={() => setCategoryOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 sm:w-auto"
            >
              <span>{activeCategoryLabel}</span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>
            {categoryOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-52 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                {GYM_REVENUE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() => {
                      setCategoryFilter(cat.value);
                      setCategoryOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs ${
                      categoryFilter === cat.value
                        ? "bg-mavora-blue font-semibold text-white"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative" ref={timeRef}>
            <button
              type="button"
              onClick={() => setTimeOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-slate-400 sm:w-auto"
            >
              <span>{selectedTime}</span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>
            {timeOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-48 rounded-lg border border-slate-200 bg-white py-1 shadow-xl">
                {(
                  ["Today", "Yesterday", "Past 7 Days", "Past 30 Days", "Custom Range"] as const
                ).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setSelectedTime(opt);
                      setShowCustomPicker(opt === "Custom Range");
                      setTimeOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs ${
                      selectedTime === opt
                        ? "bg-mavora-blue font-semibold text-white"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={refreshAll}
            aria-label="Sync gym telemetry"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900"
          >
            <RefreshCw className={`h-4 w-4 ${isAnyLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {showCustomPicker && (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Custom Date Range:
          </span>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            From:
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            To:
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold"
            />
          </label>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                active
                  ? "bg-mavora-navy text-white shadow-sm"
                  : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.id}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">
              Gym Revenue ({selectedTime})
            </span>
            <Wallet className="h-5 w-5 text-mavora-blue" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-mavora-navy">
            {currency} {telemetry.periodRevenue.toLocaleString()}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Collected: {currency} {telemetry.cashCollected.toLocaleString()}</span>
            <span>{telemetry.transactionCount} txns</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">
              Net Operating ({selectedTime})
            </span>
            <TrendingUp className="h-5 w-5 text-emerald-600" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-mavora-navy">
            {currency} {telemetry.netOperating.toLocaleString()}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Paid Expenses: {currency} {telemetry.totalExpenses.toLocaleString()}</span>
            <span>Due: {currency} {telemetry.outstandingBalance.toLocaleString()}</span>
          </div>
        </div>

        <Link
          href="/dashboard/branches"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-mavora-blue"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">Active Branches</span>
            <Building2 className="h-5 w-5 text-mavora-teal" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-mavora-navy">
            {telemetry.activeBranchesCount} / {telemetry.totalBranchesCount}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span>Active Staff: {telemetry.activeStaffCount}</span>
            <span className="inline-flex items-center gap-1 font-semibold text-mavora-blue">
              Branches <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </div>
        </Link>

        <Link
          href="/dashboard/inventory"
          className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-mavora-blue"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-slate-500">
              Supplements &amp; Gear Stock
            </span>
            <Dumbbell className="h-5 w-5 text-mavora-bright" />
          </div>
          <div className="mt-2.5 text-2xl font-black text-mavora-navy">
            {telemetry.totalProShopItems} Items
          </div>
          <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
            <span className={telemetry.lowStockCount > 0 ? "font-semibold text-amber-700" : ""}>
              {telemetry.lowStockCount} low stock
            </span>
            <span>Value: {currency} {telemetry.proShopValue.toLocaleString()}</span>
          </div>
        </Link>
      </div>

      {activeTab === "Executive Overview" && (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-mavora-navy">Revenue Trend</h3>
                  <p className="text-xs text-slate-500">
                    Persisted gym checkouts for {activeCategoryLabel.toLowerCase()} ({selectedTime.toLowerCase()})
                  </p>
                </div>
                <span className="rounded-md bg-mavora-bg px-2.5 py-1 text-xs font-bold text-mavora-blue">
                  {currency}
                </span>
              </div>

              <div className="w-full overflow-x-auto">
                <svg viewBox={`0 0 ${svgW} ${svgH}`} className="h-64 w-full min-w-[520px]">
                  {yTicks.map((tick, i) => (
                    <g key={i}>
                      <line
                        x1={pad.left}
                        x2={svgW - pad.right}
                        y1={tick.y}
                        y2={tick.y}
                        stroke="#e2e8f0"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={pad.left - 10}
                        y={tick.y + 4}
                        textAnchor="end"
                        className="fill-slate-400 text-[11px] font-semibold"
                      >
                        {Math.round(tick.val).toLocaleString()}
                      </text>
                    </g>
                  ))}

                  {!isGraphEmpty && areaPath && (
                    <>
                      <defs>
                        <linearGradient id="mavoraGymAreaGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0554F4" stopOpacity="0.25" />
                          <stop offset="100%" stopColor="#0554F4" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      <path d={areaPath} fill="url(#mavoraGymAreaGrad)" />
                      <path
                        d={linePath}
                        fill="none"
                        stroke="#0554F4"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                      {pts.map((p, idx) => (
                        <g key={idx}>
                          <circle cx={p.x} cy={p.y} r="4.5" fill="#0554F4" />
                          <text
                            x={p.x}
                            y={svgH - 10}
                            textAnchor="middle"
                            className="fill-slate-500 text-[11px] font-semibold"
                          >
                            {p.label}
                          </text>
                        </g>
                      ))}
                    </>
                  )}

                  {isGraphEmpty && (
                    <text
                      x={svgW / 2}
                      y={svgH / 2}
                      textAnchor="middle"
                      className="fill-slate-400 text-xs font-semibold"
                    >
                      No recorded gym revenue in this filter window
                    </text>
                  )}
                </svg>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4">
              <h3 className="text-sm font-bold text-mavora-navy">Revenue by Stream</h3>
              <p className="mb-4 text-xs text-slate-500">
                Filtered gym transactions ({selectedTime.toLowerCase()})
              </p>

              {donutSegments.length === 0 ? (
                <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-slate-200 text-xs text-slate-400">
                  No revenue stream data in this filter window
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex justify-center">
                    <svg viewBox="0 0 120 120" className="h-36 w-36 -rotate-90">
                      {donutSegments.map((seg, idx) => (
                        <circle
                          key={idx}
                          cx="60"
                          cy="60"
                          r="40"
                          fill="transparent"
                          stroke={seg.color}
                          strokeWidth="16"
                          strokeDasharray={seg.dashArray}
                          strokeDashoffset={seg.dashOffset}
                        />
                      ))}
                    </svg>
                  </div>
                  <div className="space-y-2 text-xs">
                    {donutSegments.map((seg) => (
                      <div key={seg.label} className="flex items-center justify-between">
                        <span className="flex items-center gap-2 font-medium text-slate-700">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: seg.color }}
                          />
                          {seg.label}
                        </span>
                        <span className="font-bold text-mavora-navy">
                          {currency} {seg.amount.toLocaleString()} ({Math.round(seg.pct * 100)}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-mavora-navy">Recent Gym Receipts</h3>
                {hasPermission("pos.sell") && (
                  <Link
                    href="/dashboard/pos"
                    className="text-xs font-semibold text-mavora-blue hover:underline"
                  >
                    Open POS
                  </Link>
                )}
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {telemetry.recentSales.length === 0 ? (
                  <p className="py-6 text-center text-slate-400">
                    No receipts match the current branch, stream, and time filters.
                  </p>
                ) : (
                  telemetry.recentSales.map((s) => (
                    <div key={s.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <div className="font-mono font-bold text-mavora-navy">
                          {s.receiptNumber || s.id.slice(0, 8)}
                        </div>
                        <div className="text-slate-500">
                          {s.branchName || activeBranchName} •{" "}
                          {formatCategoryLabel(s.revenueCategory)}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-mavora-navy">
                          {currency} {toAmount(s.totalCents, s.total).toLocaleString()}
                        </div>
                        <span className="text-[10px] font-semibold uppercase text-slate-500">
                          {s.status || "paid"}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-mavora-navy">Recent Audit Events</h3>
                {hasPermission("audit_logs.view") && (
                  <Link
                    href="/dashboard/audit-logs"
                    className="text-xs font-semibold text-mavora-blue hover:underline"
                  >
                    Full Trail
                  </Link>
                )}
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {(auditQuery.data?.data ?? []).length === 0 ? (
                  <p className="py-6 text-center text-slate-400">
                    No audit events recorded for this scope.
                  </p>
                ) : (
                  (auditQuery.data?.data ?? []).slice(0, 6).map((log) => (
                    <div key={log.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <div className="font-mono font-semibold text-mavora-blue">{log.action}</div>
                        <div className="text-slate-500">
                          {log.actorName || "System"} • {log.branchName || "Tenant-wide"}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {format(parseISO(log.createdAt), "MMM dd, HH:mm")}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {activeTab === "Members & Access" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Registered Members</span>
                <Users className="h-4 w-4 text-mavora-blue" />
              </div>
              <div className="mt-2 text-2xl font-black text-mavora-navy">
                {telemetry.totalMembersCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Active status: {telemetry.activeMembersCount}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Check-Ins ({selectedTime})</span>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 text-2xl font-black text-mavora-navy">
                {telemetry.checkInsInWindowCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Branch: {activeBranchName}</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between text-xs font-bold uppercase text-slate-500">
                <span>Currently Inside</span>
                <ScanLine className="h-4 w-4 text-mavora-teal" />
              </div>
              <div className="mt-2 text-2xl font-black text-mavora-navy">
                {telemetry.insideCount}
              </div>
              <div className="mt-1 text-xs text-slate-500">Active floor check-ins</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-mavora-navy">
                Attendance &amp; Entry Log ({selectedTime})
              </h3>
              {hasPermission("attendance.checkin") && (
                <Link
                  href="/dashboard/reception"
                  className="text-xs font-semibold text-mavora-blue hover:underline"
                >
                  Launch Check-In Desk
                </Link>
              )}
            </div>
            {telemetry.attendanceList.length === 0 ? (
              <p className="py-6 text-center text-xs text-slate-400">
                No attendance events recorded for this branch and time window.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {telemetry.attendanceList.map((entry) => {
                  const ts = entry.checkedInAt || entry.createdAt;
                  return (
                    <div key={entry.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <div className="font-semibold text-mavora-navy">
                          {entry.memberName || entry.memberId || entry.id.slice(0, 8)}
                        </div>
                        <div className="text-[10px] font-semibold uppercase text-slate-500">
                          {entry.status || "recorded"}
                        </div>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {ts ? format(parseISO(ts), "MMM dd, HH:mm") : "—"}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "Counter & Pro Shop" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-mavora-navy">
                Low-Stock Supplements &amp; Gym Gear
              </h3>
              {hasPermission("inventory.manage") && (
                <Link
                  href="/dashboard/inventory"
                  className="text-xs font-semibold text-mavora-blue hover:underline"
                >
                  Open Inventory &amp; Procurement
                </Link>
              )}
            </div>
            {telemetry.lowStockItems.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                All supplements and gym gear items are at or above reorder levels.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {telemetry.lowStockItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-mavora-navy">{item.name}</span>
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    </div>
                    <div className="mt-1.5 text-slate-600">
                      On Hand: <strong>{item.currentStock ?? 0}</strong> • Reorder Level:{" "}
                      <strong>{item.reorderLevel ?? 5}</strong>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "Finance & Audit" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
              <div className="text-slate-500">Configured Roles</div>
              <div className="mt-1 text-xl font-black text-mavora-navy">{telemetry.rolesCount}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
              <div className="text-slate-500">Paid Operating Expenses ({selectedTime})</div>
              <div className="mt-1 text-xl font-black text-mavora-navy">
                {currency} {telemetry.totalExpenses.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
              <div className="text-slate-500">Outstanding Member / Counter Balances</div>
              <div className="mt-1 text-xl font-black text-mavora-navy">
                {currency} {telemetry.outstandingBalance.toLocaleString()}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-mavora-navy">
                Recent Operating Expenses ({selectedTime})
              </h3>
              <Link
                href="/dashboard/finance"
                className="text-xs font-semibold text-mavora-blue hover:underline"
              >
                Open Finance &amp; Shifts
              </Link>
            </div>
            {telemetry.recentExpenses.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                No operating expenses recorded for this scope and period.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {telemetry.recentExpenses.map((exp) => (
                  <div key={exp.id} className="flex items-center justify-between py-2.5">
                    <div>
                      <div className="font-bold text-mavora-navy">
                        {exp.category || "Expense"} — {exp.description || "Operational item"}
                      </div>
                      <div className="text-[10px] font-semibold uppercase text-slate-500">
                        {exp.status || "recorded"}
                      </div>
                    </div>
                    <div className="font-bold text-mavora-navy">
                      {currency} {toAmount(exp.amountCents, exp.amount).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}