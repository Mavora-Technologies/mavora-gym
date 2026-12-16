"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ScanLine,
  Users,
  CalendarPlus,
  ShoppingCart,
  UserPlus,
  CheckCircle2,
  XCircle,
  Loader2,
  Search,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function ReceptionDeskWorkspacePage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";

  const [search, setSearch] = useState("");
  const [qrInput, setQrInput] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");
  const [scanResult, setScanResult] = useState<{
    allowed: boolean;
    outcome: string;
    message: string;
  } | null>(null);

  const overviewQuery = useQuery({
    queryKey: ["reception-desk", "overview", tenantId, activeBranchId, search],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const params = new URLSearchParams();
      if (activeBranchId) params.set("branchId", activeBranchId);
      if (search.trim()) params.set("search", search.trim());
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await apiRequest<{ success: boolean; data: any }>(`/reception/overview${qs}`);
      return res?.data ?? null;
    },
  });

  const checkinMutation = useMutation({
    mutationFn: async (tokenOrQuery: string) => {
      return apiRequest<{ success: boolean; data: any }>("/reception/checkin", {
        method: "POST",
        body: JSON.stringify({
          tokenOrQuery,
          branchId: activeBranchId || null,
          recordCheckin: true,
        }),
      });
    },
    onSuccess: async (res) => {
      const d = res?.data;
      setScanResult({
        allowed: Boolean(d?.allowed),
        outcome: String(d?.outcome || "result"),
        message: String(d?.message || ""),
      });
      setQrInput("");
      await queryClient.invalidateQueries({ queryKey: ["reception-desk"] });
    },
    onError: (err: unknown) => {
      setScanResult({
        allowed: false,
        outcome: "error",
        message: err instanceof ApiClientError ? err.message : "Check-in failed.",
      });
    },
  });

  const bookMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("/reception/book-class", {
        method: "POST",
        body: JSON.stringify({
          memberId: selectedMemberId,
          classId: selectedClassId,
          branchId: activeBranchId || null,
        }),
      });
    },
    onSuccess: async () => {
      setScanResult({
        allowed: true,
        outcome: "class_booked",
        message: "Member booked into selected class.",
      });
      await queryClient.invalidateQueries({ queryKey: ["reception-desk"] });
    },
    onError: (err: unknown) => {
      setScanResult({
        allowed: false,
        outcome: "booking_error",
        message: err instanceof ApiClientError ? err.message : "Booking failed.",
      });
    },
  });

  const kpis = overviewQuery.data?.kpis;
  const membersList: any[] = overviewQuery.data?.members ?? [];
  const classesList: any[] = overviewQuery.data?.classes ?? [];
  const recentCheckins: any[] = overviewQuery.data?.recentCheckins ?? [];

  return (
    <div className="space-y-6">
      {/* Quick Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-black text-mavora-navy">Front-Desk Fast Operations</h2>
          <p className="text-xs text-slate-500">
            QR/code validation, live occupancy, quick class booking, and direct POS/member shortcuts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/dashboard/members"
            className="inline-flex items-center gap-1.5 rounded-xl bg-mavora-blue px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700"
          >
            <UserPlus className="h-3.5 w-3.5" /> Register / Find Member
          </Link>
          <Link
            href="/dashboard/pos"
            className="inline-flex items-center gap-1.5 rounded-xl bg-mavora-navy px-3.5 py-2 text-xs font-bold text-white hover:opacity-95"
          >
            <ShoppingCart className="h-3.5 w-3.5" /> Open POS Checkout
          </Link>
        </div>
      </div>

      {/* Live Desk KPIs */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Inside Now</div>
          <div className="mt-1 text-2xl font-black text-mavora-teal">
            {kpis?.currentlyInside ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">
            Today check-ins: {kpis?.todayCheckins ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Active Memberships</div>
          <div className="mt-1 text-2xl font-black text-mavora-navy">
            {kpis?.activeMemberships ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">
            Registered: {kpis?.registeredMembers ?? 0} (+{kpis?.newRegisteredToday ?? 0} today)
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Expiring (7d)</div>
          <div className="mt-1 text-2xl font-black text-amber-600">
            {kpis?.expiringSoon ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">Needs renewal follow-up</div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Pending / Failed Pay</div>
          <div className="mt-1 text-2xl font-black text-rose-600">
            {kpis?.failedOrPendingPayments ?? 0}
          </div>
          <div className="text-[11px] text-slate-500">
            Classes today/total: {kpis?.scheduledClasses ?? 0}
          </div>
        </div>
      </div>

      {scanResult && (
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-bold ${
            scanResult.allowed
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {scanResult.allowed ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-rose-700" />
          )}
          <span>
            [{scanResult.outcome.toUpperCase()}] {scanResult.message}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* QR / Code Check-in Scanner Input */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
            <ScanLine className="h-4 w-4 text-mavora-blue" /> QR Token / Code Check-In
          </h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!qrInput.trim()) return;
              checkinMutation.mutate(qrInput.trim());
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
              placeholder="Scan/enter QR token, member code, or phone..."
              className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={checkinMutation.isPending || !qrInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-mavora-navy px-4 py-2.5 text-xs font-extrabold uppercase text-white hover:opacity-95 disabled:opacity-50"
            >
              {checkinMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                "Check In"
              )}
            </button>
          </form>

          {/* Quick Class Booking */}
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase text-slate-600">
              <CalendarPlus className="h-4 w-4 text-mavora-teal" /> Quick Class Booking
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Select member...</option>
                {membersList.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.membershipStatus})
                  </option>
                ))}
              </select>
              <select
                value={selectedClassId}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              >
                <option value="">Select class...</option>
                {classesList.map((c) => (
                  <option key={c.id} value={c.id} disabled={c.availableSpots <= 0}>
                    {c.title} ({c.availableSpots} spots left)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              disabled={!selectedMemberId || !selectedClassId || bookMutation.isPending}
              onClick={() => bookMutation.mutate()}
              className="w-full rounded-xl bg-mavora-blue py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {bookMutation.isPending ? "Booking..." : "Confirm Class Booking"}
            </button>
          </div>
        </div>

        {/* Member Lookup & Recent Check-ins */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
              <Users className="h-4 w-4 text-mavora-blue" /> Quick Member Lookup
            </h3>
            <div className="relative w-48">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name/phone..."
                className="w-full rounded-lg border border-slate-300 py-1.5 pl-8 pr-2.5 text-xs"
              />
            </div>
          </div>

          <div className="max-h-44 space-y-1.5 overflow-y-auto">
            {membersList.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">No matching members.</p>
            ) : (
              membersList.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-bold text-mavora-navy">{m.name}</span>
                    <span className="ml-2 font-mono text-[11px] text-slate-500">
                      {m.qrToken}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => checkinMutation.mutate(m.qrToken || m.id)}
                    className="rounded-lg bg-mavora-navy px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                  >
                    Check In
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-slate-100 pt-3">
            <h4 className="mb-2 text-xs font-bold uppercase text-slate-500">
              Today&apos;s Check-ins ({recentCheckins.length})
            </h4>
            <div className="max-h-32 space-y-1 overflow-y-auto text-xs">
              {recentCheckins.length === 0 ? (
                <p className="text-slate-400">No check-ins recorded today yet.</p>
              ) : (
                recentCheckins.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-center justify-between rounded-lg bg-emerald-50/50 px-3 py-1.5"
                  >
                    <span className="font-semibold text-mavora-navy">{a.memberName}</span>
                    <span className="text-[11px] font-bold uppercase text-emerald-700">
                      {a.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}