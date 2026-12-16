"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  AlertCircle,
  Cpu,
  Sliders,
  ClipboardCheck,
  ShieldAlert,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const DECISIONS = [
  "ACCESS_GRANTED",
  "MEMBERSHIP_EXPIRED",
  "MEMBERSHIP_FROZEN",
  "MEMBERSHIP_SUSPENDED",
  "OUTSTANDING_PAYMENT_RESTRICTION",
  "UNAUTHORIZED_BRANCH",
  "OUTSIDE_PERMITTED_HOURS",
  "MEMBERSHIP_NOT_YET_ACTIVE",
  "INVALID_QR_CODE",
  "DUPLICATE_ENTRY_ATTEMPT",
  "MANUAL_REVIEW_REQUIRED",
];

export default function AttendanceManagementPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const effectiveBranchId = activeBranchId || profile?.branches[0]?.id;
  const canManageAccess = hasPermission("access_control.manage");

  const [tab, setTab] = useState<"records" | "events" | "policy" | "devices">("records");
  const [decisionFilter, setDecisionFilter] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [policyForm, setPolicyForm] = useState({
    maxOccupancy: 120,
    duplicateCheckInWindowMinutes: 15,
    autoReconcileHours: 6,
    requireFullPaymentForEntry: true,
    allowOfflineFallback: false,
  });

  const [deviceForm, setDeviceForm] = useState({
    name: "",
    deviceCode: "",
    deviceType: "qr_scanner",
    protocol: "hid_keyboard",
    endpointUrl: "",
  });

  const recordsQuery = useQuery({
    queryKey: ["attendance-records", activeBranchId],
    enabled: tab === "records",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/attendance/records?limit=50${activeBranchId ? `&branchId=${activeBranchId}` : ""}`
      ),
  });

  const eventsQuery = useQuery({
    queryKey: ["access-events", activeBranchId, decisionFilter],
    enabled: tab === "events",
    queryFn: () => {
      const qs = new URLSearchParams({ limit: "50" });
      if (activeBranchId) qs.set("branchId", activeBranchId);
      if (decisionFilter) qs.set("decision", decisionFilter);
      return apiRequest<{ success: boolean; data: any[] }>(`/attendance/events?${qs.toString()}`);
    },
  });

  const policyQuery = useQuery({
    queryKey: ["access-policy", effectiveBranchId],
    enabled: tab === "policy" && Boolean(effectiveBranchId),
    queryFn: () =>
      apiRequest<{ success: boolean; data: { policy: typeof policyForm } }>(
        `/attendance/policy?branchId=${effectiveBranchId}`
      ),
  });

  useEffect(() => {
    if (policyQuery.data?.data?.policy) {
      setPolicyForm(policyQuery.data.data.policy);
    }
  }, [policyQuery.data]);

  const devicesQuery = useQuery({
    queryKey: ["access-devices", activeBranchId],
    enabled: tab === "devices",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/attendance/devices${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const savePolicyMutation = useMutation({
    mutationFn: () =>
      apiRequest("/attendance/policy", {
        method: "PUT",
        body: JSON.stringify({ ...policyForm, branchId: effectiveBranchId }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Branch access policy saved to database." });
      await queryClient.invalidateQueries({ queryKey: ["access-policy"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to save policy",
      });
    },
  });

  const registerDeviceMutation = useMutation({
    mutationFn: () =>
      apiRequest("/attendance/devices", {
        method: "POST",
        body: JSON.stringify({
          ...deviceForm,
          branchId: effectiveBranchId,
          endpointUrl: deviceForm.endpointUrl || null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({
        type: "ok",
        text: "Access hardware device registered (status: unconfigured until physical protocol is verified).",
      });
      setDeviceForm({
        name: "",
        deviceCode: "",
        deviceType: "qr_scanner",
        protocol: "hid_keyboard",
        endpointUrl: "",
      });
      await queryClient.invalidateQueries({ queryKey: ["access-devices"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to register device",
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Attendance &amp; Access Control</h2>
          <p className="text-sm text-slate-500">
            Audit check-in/check-out records, inspect denied gate attempts, and manage branch access policies.
          </p>
        </div>
        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "records", label: "Attendance Logs", icon: ClipboardCheck },
            { id: "events", label: "Access Events", icon: ShieldAlert },
            { id: "policy", label: "Access Policy", icon: Sliders },
            { id: "devices", label: "Hardware Devices", icon: Cpu },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  tab === t.id ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            );
          })}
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
          {feedback.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === "records" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Method</th>
                <th className="px-4 py-3">Checked In</th>
                <th className="px-4 py-3">Checked Out</th>
                <th className="px-4 py-3">Staff / Override</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recordsQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Loading attendance logs...
                  </td>
                </tr>
              ) : recordsQuery.data?.data.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No attendance records found.
                  </td>
                </tr>
              ) : (
                recordsQuery.data?.data.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/members/${r.memberId}`}
                        className="font-semibold text-mavora-blue hover:underline"
                      >
                        {r.memberName}
                      </Link>
                      <div className="font-mono text-xs text-slate-400">{r.memberNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">{r.branchName}</td>
                    <td className="px-4 py-3 font-mono text-xs uppercase">{r.checkInMethod}</td>
                    <td className="px-4 py-3 text-xs">{new Date(r.checkedInAt).toLocaleString()}</td>
                    <td className="px-4 py-3 text-xs">
                      {r.checkedOutAt ? (
                        new Date(r.checkedOutAt).toLocaleString()
                      ) : (
                        <span className="rounded bg-cyan-100 px-2 py-0.5 font-semibold text-mavora-teal">
                          Inside
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{r.recordedByName || "System"}</div>
                      {r.overrideReason && (
                        <div className="italic text-amber-700">Override: {r.overrideReason}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "events" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <select
              value={decisionFilter}
              onChange={(e) => setDecisionFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-mavora-navy"
            >
              <option value="">All Access Decisions</option>
              {DECISIONS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Decision</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eventsQuery.data?.data.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3">{new Date(e.occurredAt).toLocaleString()}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono font-bold ${
                          e.decision === "ACCESS_GRANTED"
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {e.decision}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {e.memberName ? `${e.memberName} (${e.memberNumber})` : "Unrecognized Pass"}
                    </td>
                    <td className="px-4 py-3">{e.branchName}</td>
                    <td className="px-4 py-3 text-slate-600">{e.denialReason || "Validated"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "policy" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            savePolicyMutation.mutate();
          }}
          className="max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h3 className="text-sm font-bold text-mavora-navy">
            Branch Access Control &amp; Occupancy Policy
          </h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Max Occupancy</label>
              <input
                type="number"
                min={1}
                disabled={!canManageAccess}
                value={policyForm.maxOccupancy}
                onChange={(e) => setPolicyForm({ ...policyForm, maxOccupancy: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Duplicate Scan Window (Min)
              </label>
              <input
                type="number"
                min={1}
                disabled={!canManageAccess}
                value={policyForm.duplicateCheckInWindowMinutes}
                onChange={(e) =>
                  setPolicyForm({
                    ...policyForm,
                    duplicateCheckInWindowMinutes: Number(e.target.value),
                  })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Occupancy Reconcile (Hours)
              </label>
              <input
                type="number"
                min={1}
                disabled={!canManageAccess}
                value={policyForm.autoReconcileHours}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, autoReconcileHours: Number(e.target.value) })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2 pt-2 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canManageAccess}
                checked={policyForm.requireFullPaymentForEntry}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, requireFullPaymentForEntry: e.target.checked })
                }
              />
              Require confirmed full subscription payment before granting ordinary gym access
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                disabled={!canManageAccess}
                checked={policyForm.allowOfflineFallback}
                onChange={(e) =>
                  setPolicyForm({ ...policyForm, allowOfflineFallback: e.target.checked })
                }
              />
              Enable controlled offline fallback verification policy (never auto-grants expired caches)
            </label>
          </div>

          {canManageAccess && (
            <button
              type="submit"
              disabled={savePolicyMutation.isPending}
              className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
            >
              {savePolicyMutation.isPending ? "Saving..." : "Save Policy"}
            </button>
          )}
        </form>
      )}

      {tab === "devices" && (
        <div className="space-y-6">
          {canManageAccess && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                registerDeviceMutation.mutate();
              }}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
            >
              <h3 className="text-sm font-bold text-mavora-navy">
                Register Physical Access Device (Hardware Readiness Layer)
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  required
                  placeholder="Device Name (e.g. Main Gate Turnstile)"
                  value={deviceForm.name}
                  onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Device Code (e.g. GATE-01)"
                  value={deviceForm.deviceCode}
                  onChange={(e) =>
                    setDeviceForm({ ...deviceForm, deviceCode: e.target.value.toUpperCase() })
                  }
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase"
                />
                <select
                  value={deviceForm.deviceType}
                  onChange={(e) => setDeviceForm({ ...deviceForm, deviceType: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="qr_scanner">QR Scanner</option>
                  <option value="turnstile">Electronic Turnstile</option>
                  <option value="smart_door">Smart Door Controller</option>
                  <option value="rfid_reader">NFC / RFID Reader</option>
                  <option value="biometric_reader">Biometric Reader (Consent Required)</option>
                </select>
                <select
                  value={deviceForm.protocol}
                  onChange={(e) => setDeviceForm({ ...deviceForm, protocol: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="hid_keyboard">USB / Bluetooth HID Scanner</option>
                  <option value="webhook">HTTP Webhook Controller</option>
                  <option value="rest_api">Local REST API Bridge</option>
                  <option value="mqtt">MQTT Broker</option>
                  <option value="unconfigured">Unconfigured</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={registerDeviceMutation.isPending}
                className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                Register Device
              </button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Device</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Protocol</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {!devicesQuery.data || devicesQuery.data.data.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      No physical access devices registered yet.
                    </td>
                  </tr>
                ) : (
                  devicesQuery.data.data.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-3 font-semibold text-mavora-navy">{d.name}</td>
                      <td className="px-4 py-3 font-mono">{d.deviceCode}</td>
                      <td className="px-4 py-3 capitalize">{d.deviceType.replace("_", " ")}</td>
                      <td className="px-4 py-3 font-mono">{d.protocol}</td>
                      <td className="px-4 py-3">{d.branchName}</td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold capitalize text-amber-800">
                          {d.status}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}