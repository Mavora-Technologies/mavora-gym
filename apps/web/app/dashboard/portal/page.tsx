"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  QrCode,
  CalendarDays,
  CreditCard,
  Snowflake,
  XCircle,
  MessageSquarePlus,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function MemberPortalPage() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const tenantId = profile?.tenant?.id || "";

  const [selectedMemberId, setSelectedMemberId] = useState<string>("");
  const [requestType, setRequestType] = useState<"freeze" | "cancel" | "enquiry">("freeze");
  const [reason, setReason] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [phone, setPhone] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const portalQuery = useQuery({
    queryKey: ["member-portal", "overview", tenantId, selectedMemberId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const qs = selectedMemberId
        ? `?memberId=${encodeURIComponent(selectedMemberId)}`
        : "";
      const res = await apiRequest<{ success: boolean; data: any }>(
        `/member-portal/overview${qs}`
      );
      return res?.data ?? null;
    },
  });

  const data = portalQuery.data;
  const member = data?.member;
  const activeMemberId = member?.id || selectedMemberId || undefined;
  const activeMembership = data?.activeMembership;
  const memberOptions: Array<{
    id: string;
    label: string;
    email?: string | null;
    phone?: string | null;
    status?: string;
  }> = Array.isArray(data?.memberOptions) ? data.memberOptions : [];

  const requestMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("/member-portal/requests", {
        method: "POST",
        body: JSON.stringify({
          memberId: activeMemberId,
          requestType,
          reason: reason.trim(),
          requestedStartDate: startDate || null,
          requestedEndDate: endDate || null,
        }),
      });
    },
    onSuccess: async () => {
      setReason("");
      setStartDate("");
      setEndDate("");
      setFeedback({
        type: "ok",
        text: "Request submitted with 'pending' status for staff review.",
      });
      await queryClient.invalidateQueries({ queryKey: ["member-portal"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to submit request.",
      });
    },
  });

  const contactMutation = useMutation({
    mutationFn: async () => {
      return apiRequest("/member-portal/contact", {
        method: "PATCH",
        body: JSON.stringify({
          memberId: activeMemberId,
          phone: phone.trim(),
        }),
      });
    },
    onSuccess: async () => {
      setPhone("");
      setFeedback({ type: "ok", text: "Contact phone updated and audited." });
      await queryClient.invalidateQueries({ queryKey: ["member-portal"] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update contact.",
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-mavora-blue">
            <QrCode className="h-4 w-4" />
            Member Self-Service Portal
          </div>
          <h2 className="mt-1 text-xl font-black text-mavora-navy">
            {member
              ? `${member.firstName ?? ""} ${member.lastName ?? ""}`.trim() ||
                member.fullName ||
                "Member Pass"
              : "Member Portal"}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Membership status, check-in history, bookings, payments, and approval-gated lifecycle requests.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {memberOptions.length > 0 && (
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase text-slate-400">
                Preview / Select Member
              </label>
              <select
                value={member?.id || selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-mavora-navy"
              >
                {memberOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} {opt.phone ? `(${opt.phone})` : ""}
                  </option>
                ))}
              </select>
            </div>
          )}

          {member && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-right">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                QR Token / Member ID
              </div>
              <div className="font-mono text-xs font-bold text-mavora-navy">
                {member.qrToken || member.memberCode || member.id}
              </div>
            </div>
          )}
        </div>
      </div>

      {data?.isStaffPreview && member && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
          Viewing member portal as authorized staff ({member.firstName} {member.lastName}). Switch members above or sign in as a member account to view a specific member&apos;s own session.
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {portalQuery.isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading member records...
        </div>
      ) : !member ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-xs font-semibold text-amber-800">
          No member records exist yet in this tenant, or this user account is not linked to a member profile. Register a member first under Members or Reception Desk.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                <CreditCard className="h-4 w-4 text-mavora-blue" /> Membership Status
              </div>
              <div className="mt-2 text-lg font-black uppercase text-mavora-navy">
                {activeMembership?.status || member.status || "none"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Current phone: {member.phone || "—"}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                <CalendarDays className="h-4 w-4 text-mavora-teal" /> Recorded Check-ins
              </div>
              <div className="mt-2 text-lg font-black text-mavora-navy">
                {data?.attendanceCount ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Class bookings: {(data?.bookings ?? []).length}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-500">
                <CreditCard className="h-4 w-4 text-emerald-600" /> Payment Records
              </div>
              <div className="mt-2 text-lg font-black text-mavora-navy">
                {(data?.recentPayments ?? []).length}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Pending requests:{" "}
                {(data?.requests ?? []).filter((r: any) => r.status === "pending").length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reason.trim()) return;
                requestMutation.mutate();
              }}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6"
            >
              <h3 className="text-sm font-bold text-mavora-navy">
                Submit Freeze, Cancellation, or Enquiry Request
              </h3>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: "freeze", label: "Freeze", icon: Snowflake },
                    { key: "cancel", label: "Cancel", icon: XCircle },
                    { key: "enquiry", label: "Enquiry", icon: MessageSquarePlus },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setRequestType(opt.key)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                        requestType === opt.key
                          ? "border-mavora-blue bg-blue-50 text-mavora-blue"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {requestType === "freeze" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-600">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Reason / Details
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Provide reason for freeze, cancellation, or enquiry..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={requestMutation.isPending}
                className="w-full rounded-xl bg-mavora-navy py-2.5 text-xs font-extrabold uppercase tracking-wider text-white hover:opacity-95 disabled:opacity-50"
              >
                {requestMutation.isPending ? "Submitting..." : "Submit Request for Review"}
              </button>
            </form>

            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
              <h3 className="text-sm font-bold text-mavora-navy">Update Contact Phone</h3>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+2547..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={contactMutation.isPending || phone.trim().length < 5}
                  onClick={() => contactMutation.mutate()}
                  className="rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  Save
                </button>
              </div>

              <h4 className="pt-2 text-xs font-bold uppercase text-slate-500">
                Submitted Requests ({(data?.requests ?? []).length})
              </h4>
              <div className="max-h-52 space-y-2 overflow-y-auto">
                {(data?.requests ?? []).length === 0 ? (
                  <p className="text-xs text-slate-400">No requests submitted yet.</p>
                ) : (
                  (data?.requests ?? []).map((r: any) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                    >
                      <div>
                        <span className="font-bold uppercase text-mavora-navy">
                          {r.requestType}
                        </span>
                        <span className="ml-2 text-slate-600">{r.reason}</span>
                      </div>
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-800">
                        {r.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}