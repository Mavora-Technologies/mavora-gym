"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ScanLine,
  Camera,
  CameraOff,
  CheckCircle2,
  XCircle,
  ShieldAlert,
  LogOut,
  Users,
  UserPlus,
  Repeat,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface CheckInDecisionResult {
  granted: boolean;
  decision: string;
  reason: string;
  accessEventId: string;
  branch: { id: string; name: string; code: string };
  member: { id: string; memberNumber: string; fullName: string; status: string } | null;
  subscription: { id: string; planName: string | null; endDate: string | null } | null;
}

interface ReceptionWorkspaceData {
  branch: { id: string; name: string; code: string };
  occupancy: {
    current: number;
    capacity: number;
    percent: number;
    entriesToday: number;
    exitsToday: number;
    reconcileWindowHours: number;
  };
  summary: {
    todayRegistrations: number;
    activeMembers: number;
    expiringWithin7Days: number;
    pendingOrFailedPayments: number;
    outstandingBalancesCount: number;
  };
  currentlyInside: Array<{
    attendanceId: string;
    memberId: string;
    memberNumber: string;
    fullName: string;
    phone: string;
    checkInMethod: string;
    checkedInAt: string;
  }>;
  todaysClasses: Array<{
    id: string;
    name: string;
    category: string;
    room: string | null;
    scheduledStart: string;
    maxCapacity: number;
  }>;
  recentAccessEvents: Array<{
    id: string;
    decision: string;
    accessMethod: string;
    denialReason: string | null;
    occurredAt: string;
    memberNumber: string | null;
    memberName: string | null;
  }>;
}

export default function ReceptionWorkspacePage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const effectiveBranchId = activeBranchId || profile?.branches[0]?.id;

  const [scanInput, setScanInput] = useState("");
  const [lastDecision, setLastDecision] = useState<CheckInDecisionResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const workspaceQuery = useQuery({
    queryKey: ["reception-workspace", effectiveBranchId],
    enabled: Boolean(effectiveBranchId),
    refetchInterval: 20000,
    queryFn: () =>
      apiRequest<{ success: boolean; data: ReceptionWorkspaceData }>(
        `/attendance/reception-workspace?branchId=${effectiveBranchId}`
      ),
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["reception-workspace"] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
  };

  const checkInMutation = useMutation({
    mutationFn: (rawValue: string) => {
      const trimmed = rawValue.trim();
      const isQr = trimmed.startsWith("fbm_");
      return apiRequest<{ success: boolean; data: CheckInDecisionResult }>("/attendance/check-in", {
        method: "POST",
        body: JSON.stringify({
          ...(isQr ? { qrToken: trimmed } : { memberNumber: trimmed }),
          branchId: effectiveBranchId,
        }),
      });
    },
    onSuccess: async (res) => {
      setErrorMsg(null);
      setLastDecision(res.data);
      setScanInput("");
      await invalidate();
      inputRef.current?.focus();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Validation request failed");
    },
  });

  const checkOutMutation = useMutation({
    mutationFn: (attendanceId: string) =>
      apiRequest("/attendance/check-out", {
        method: "POST",
        body: JSON.stringify({ attendanceId }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      await invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Check-out failed");
    },
  });

  const overrideMutation = useMutation({
    mutationFn: (payload: { memberId: string; reason: string }) =>
      apiRequest("/attendance/override", {
        method: "POST",
        body: JSON.stringify({
          memberId: payload.memberId,
          branchId: effectiveBranchId,
          reason: payload.reason,
        }),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      if (lastDecision) {
        setLastDecision({
          ...lastDecision,
          granted: true,
          decision: "ACCESS_GRANTED",
          reason: "Authorized manual override recorded and audited",
        });
      }
      await invalidate();
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Manual override failed");
    },
  });

  // Optional native browser camera QR scanning (BarcodeDetector API)
  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    if (!cameraActive) return;
    let cancelled = false;

    const startScan = async () => {
      const DetectorCtor = (window as unknown as { BarcodeDetector?: any }).BarcodeDetector;
      if (!DetectorCtor) {
        setErrorMsg(
          "Camera QR detection is not supported in this browser. Use a USB/Bluetooth QR scanner or paste/type the member QR token or Member ID."
        );
        setCameraActive(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        const detector = new DetectorCtor({ formats: ["qr_code"] });
        const tick = async () => {
          if (cancelled || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              stopCamera();
              checkInMutation.mutate(codes[0].rawValue);
              return;
            }
          } catch {
            // Continue scanning frames
          }
          if (!cancelled) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } catch {
        setErrorMsg("Unable to access camera. Check browser camera permissions.");
        setCameraActive(false);
      }
    };

    startScan();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [cameraActive]);

  const ws = workspaceQuery.data?.data;

  return (
    <div className="space-y-6">
      {/* Fast Actions Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Reception &amp; Front-Desk Workspace
          </h2>
          <p className="text-sm text-slate-500">
            Active Gate: <strong>{ws?.branch.name || "Select branch"}</strong> — All entry decisions validated server-side.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/dashboard/members"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
          >
            <UserPlus className="h-4 w-4 text-mavora-blue" /> Register / Find Member
          </Link>
          <Link
            href="/dashboard/subscriptions"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
          >
            <Repeat className="h-4 w-4 text-mavora-teal" /> Sell / Renew Plan
          </Link>
        </div>
      </div>

      {/* Live Front-Desk KPIs */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Currently Inside</div>
          <div className="mt-1 text-2xl font-bold text-mavora-blue">
            {ws?.occupancy.current ?? 0}
            <span className="ml-1 text-xs font-normal text-slate-400">
              / {ws?.occupancy.capacity ?? 0} ({ws?.occupancy.percent ?? 0}%)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full bg-mavora-cyan transition-all"
              style={{ width: `${ws?.occupancy.percent ?? 0}%` }}
            />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Check-ins / Outs Today</div>
          <div className="mt-1 text-2xl font-bold text-mavora-navy">
            {ws?.occupancy.entriesToday ?? 0} / {ws?.occupancy.exitsToday ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Active Members</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {ws?.summary.activeMembers ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Registered Today</div>
          <div className="mt-1 text-2xl font-bold text-mavora-navy">
            {ws?.summary.todayRegistrations ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Expiring (7 Days)</div>
          <div className="mt-1 text-2xl font-bold text-amber-600">
            {ws?.summary.expiringWithin7Days ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pending / Overdue Bills</div>
          <div className="mt-1 text-2xl font-bold text-red-600">
            {ws?.summary.outstandingBalancesCount ?? 0}
          </div>
        </div>
      </div>

      {/* QR / Member ID Scanner Console */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-mavora-navy">
            <ScanLine className="h-5 w-5 text-mavora-blue" />
            QR Pass Scanner &amp; Member Check-In Gate
          </div>
          <button
            type="button"
            onClick={() => (cameraActive ? stopCamera() : setCameraActive(true))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
          >
            {cameraActive ? (
              <>
                <CameraOff className="h-4 w-4 text-red-600" /> Stop Camera
              </>
            ) : (
              <>
                <Camera className="h-4 w-4 text-mavora-blue" /> Scan with Camera
              </>
            )}
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!scanInput.trim()) return;
            checkInMutation.mutate(scanInput);
          }}
          className="flex flex-wrap gap-3"
        >
          <input
            ref={inputRef}
            autoFocus
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            placeholder="Scan member QR token (fbm_...) or enter Member ID (FBM-2026-...) and press Enter"
            className="min-w-[260px] flex-1 rounded-lg border border-slate-300 px-4 py-3 font-mono text-sm focus:border-mavora-blue focus:outline-none"
          />
          <button
            type="submit"
            disabled={checkInMutation.isPending || !scanInput.trim()}
            className="rounded-lg bg-mavora-blue px-6 py-3 text-sm font-semibold text-white hover:bg-mavora-bright disabled:opacity-50"
          >
            {checkInMutation.isPending ? "Validating..." : "Validate & Check In"}
          </button>
        </form>

        {cameraActive && (
          <div className="mt-4 flex justify-center rounded-lg bg-slate-950 p-3">
            <video ref={videoRef} className="max-h-64 rounded-lg" muted playsInline />
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Prominent Access Validation Result Banner */}
        {lastDecision && (
          <div
            className={`mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${
              lastDecision.granted
                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                : "border-red-300 bg-red-50 text-red-900"
            }`}
          >
            <div className="flex items-start gap-3">
              {lastDecision.granted ? (
                <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
              )}
              <div>
                <div className="font-mono text-sm font-bold tracking-wide">
                  {lastDecision.decision.replaceAll("_", " ")}
                </div>
                <div className="text-sm">{lastDecision.reason}</div>
                {lastDecision.member && (
                  <div className="mt-1 text-xs opacity-80">
                    Member:{" "}
                    <Link
                      href={`/dashboard/members/${lastDecision.member.id}`}
                      className="font-semibold underline"
                    >
                      {lastDecision.member.fullName} ({lastDecision.member.memberNumber})
                    </Link>
                    {lastDecision.subscription?.planName &&
                      ` • Plan: ${lastDecision.subscription.planName}`}
                  </div>
                )}
              </div>
            </div>

            {!lastDecision.granted &&
              lastDecision.member &&
              hasPermission("attendance.override") && (
                <button
                  type="button"
                  disabled={overrideMutation.isPending}
                  onClick={() => {
                    const reason = window.prompt(
                      `Enter mandatory supervisor audit reason to override "${lastDecision.decision}" for ${lastDecision.member?.fullName}:`
                    );
                    if (!reason || reason.trim().length < 5) return;
                    overrideMutation.mutate({
                      memberId: lastDecision.member!.id,
                      reason: reason.trim(),
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  <ShieldAlert className="h-4 w-4" /> Authorized Manual Override
                </button>
              )}
          </div>
        )}
      </div>

      {/* Live Currently Inside + Recent Gate Events */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-mavora-navy">
              <Users className="h-4 w-4 text-mavora-cyan" />
              Members Currently Inside ({ws?.currentlyInside.length ?? 0})
            </h3>
            <span className="text-xs text-slate-400">
              Reconciliation window: {ws?.occupancy.reconcileWindowHours ?? 6}h
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {!ws || ws.currentlyInside.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No members currently checked inside this branch.
              </div>
            ) : (
              ws.currentlyInside.map((item) => (
                <div
                  key={item.attendanceId}
                  className="flex items-center justify-between px-5 py-3 text-sm"
                >
                  <div>
                    <Link
                      href={`/dashboard/members/${item.memberId}`}
                      className="font-semibold text-mavora-navy hover:text-mavora-blue"
                    >
                      {item.fullName}
                    </Link>
                    <div className="font-mono text-xs text-slate-400">
                      {item.memberNumber} • In at{" "}
                      {new Date(item.checkedInAt).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </div>
                  <button
                    onClick={() => checkOutMutation.mutate(item.attendanceId)}
                    disabled={checkOutMutation.isPending}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-mavora-navy hover:bg-slate-100"
                  >
                    <LogOut className="h-3.5 w-3.5" /> Check Out
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-mavora-navy">
              <Clock className="h-4 w-4 text-mavora-blue" />
              Recent Gate Access Events
            </h3>
            <Link
              href="/dashboard/attendance"
              className="text-xs font-semibold text-mavora-blue hover:underline"
            >
              Full Logs
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {!ws || ws.recentAccessEvents.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No access events recorded for this branch yet.
              </div>
            ) : (
              ws.recentAccessEvents.map((ev) => (
                <div key={ev.id} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <div className="font-semibold text-mavora-navy">
                      {ev.memberName || "Unknown / Invalid Pass"}
                    </div>
                    <div className="text-slate-500">
                      {ev.denialReason || `Validated via ${ev.accessMethod}`}
                    </div>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                        ev.decision === "ACCESS_GRANTED"
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-red-100 text-red-700"
                      }`}
                    >
                      {ev.decision}
                    </span>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {new Date(ev.occurredAt).toLocaleTimeString()}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}