"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  MessageSquareHeart,
  Bell,
  UserPlus,
  HeartHandshake,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function CrmAndEngagementPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();

  const [tab, setTab] = useState<"tickets" | "notifications" | "referrals" | "retention">(
    "tickets"
  );
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [ticketForm, setTicketForm] = useState({
    memberName: "",
    memberContact: "",
    ticketType: "feedback",
    subject: "",
    details: "",
    rating: "5",
  });

  const [notifForm, setNotifForm] = useState({
    recipientName: "",
    recipientDestination: "",
    channel: "in_app",
    eventKey: "renewal_reminder",
    title: "",
    message: "",
  });

  const [refForm, setRefForm] = useState({
    referrerMemberName: "",
    referredName: "",
    referredPhone: "",
    rewardNote: "",
  });

  const [retForm, setRetForm] = useState({
    memberRef: "",
    riskReason: "Declining attendance (>14 days)",
    actionPlan: "",
  });

  const branchQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";
  const defaultBranchId = activeBranchId || profile?.branches[0]?.id;

  const ticketsQuery = useQuery({
    queryKey: ["crm-tickets", activeBranchId],
    enabled: tab === "tickets",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/crm/tickets${branchQuery}`),
  });

  const notificationsQuery = useQuery({
    queryKey: ["crm-notifications", activeBranchId],
    enabled: tab === "notifications",
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/crm/notifications${branchQuery}`),
  });

  const referralsQuery = useQuery({
    queryKey: ["crm-referrals", activeBranchId],
    enabled: tab === "referrals",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/crm/referrals${branchQuery}`),
  });

  const retentionQuery = useQuery({
    queryKey: ["crm-retention", activeBranchId],
    enabled: tab === "retention",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>(`/crm/retention${branchQuery}`),
  });

  const syncAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["crm-tickets"] });
    await queryClient.invalidateQueries({ queryKey: ["crm-notifications"] });
    await queryClient.invalidateQueries({ queryKey: ["crm-referrals"] });
    await queryClient.invalidateQueries({ queryKey: ["crm-retention"] });
  };

  const onErr = (err: unknown) =>
    setFeedback({
      type: "err",
      text: err instanceof ApiClientError ? err.message : "Operation failed.",
    });

  const createTicketMutation = useMutation({
    mutationFn: () =>
      apiRequest("/crm/tickets", {
        method: "POST",
        body: JSON.stringify({
          ...ticketForm,
          branchId: defaultBranchId,
          rating: ticketForm.rating ? Number(ticketForm.rating) : null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Member ticket logged." });
      setTicketForm({
        memberName: "",
        memberContact: "",
        ticketType: "feedback",
        subject: "",
        details: "",
        rating: "5",
      });
      await syncAll();
    },
    onError: onErr,
  });

  const ticketStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/crm/tickets/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Ticket status updated." });
      await syncAll();
    },
    onError: onErr,
  });

  const sendNotifMutation = useMutation({
    mutationFn: () =>
      apiRequest("/crm/notifications", {
        method: "POST",
        body: JSON.stringify({
          ...notifForm,
          branchId: defaultBranchId,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Notification recorded in delivery log." });
      setNotifForm({
        recipientName: "",
        recipientDestination: "",
        channel: "in_app",
        eventKey: "renewal_reminder",
        title: "",
        message: "",
      });
      await syncAll();
    },
    onError: onErr,
  });

  const createRefMutation = useMutation({
    mutationFn: () =>
      apiRequest("/crm/referrals", {
        method: "POST",
        body: JSON.stringify({
          ...refForm,
          branchId: defaultBranchId,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Referral recorded." });
      setRefForm({ referrerMemberName: "", referredName: "", referredPhone: "", rewardNote: "" });
      await syncAll();
    },
    onError: onErr,
  });

  const createRetMutation = useMutation({
    mutationFn: () =>
      apiRequest("/crm/retention", {
        method: "POST",
        body: JSON.stringify({
          ...retForm,
          branchId: defaultBranchId,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Retention follow-up saved." });
      setRetForm({
        memberRef: "",
        riskReason: "Declining attendance (>14 days)",
        actionPlan: "",
      });
      await syncAll();
    },
    onError: onErr,
  });

  const retStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiRequest(`/crm/retention/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Retention status updated." });
      await syncAll();
    },
    onError: onErr,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            CRM, Member Engagement &amp; Notifications
          </h2>
          <p className="text-sm text-slate-500">
            Track member feedback, complaints, referrals, notifications, and retention follow-ups.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "tickets", label: "Feedback & Complaints", icon: MessageSquareHeart },
            { id: "notifications", label: "Notifications", icon: Bell },
            { id: "referrals", label: "Referrals", icon: UserPlus },
            { id: "retention", label: "Retention Tasks", icon: HeartHandshake },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as typeof tab)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${
                  tab === t.id ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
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
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === "tickets" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createTicketMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6"
          >
            <input
              required
              placeholder="Member Name *"
              value={ticketForm.memberName}
              onChange={(e) => setTicketForm({ ...ticketForm, memberName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={ticketForm.ticketType}
              onChange={(e) => setTicketForm({ ...ticketForm, ticketType: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="feedback">Feedback</option>
              <option value="complaint">Complaint</option>
              <option value="enquiry">Enquiry</option>
              <option value="follow_up">Follow-Up</option>
            </select>
            <input
              required
              placeholder="Subject *"
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Details *"
              value={ticketForm.details}
              onChange={(e) => setTicketForm({ ...ticketForm, details: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={1}
              max={5}
              placeholder="Rating (1-5)"
              value={ticketForm.rating}
              onChange={(e) => setTicketForm({ ...ticketForm, rating: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Log Ticket
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(ticketsQuery.data?.data ?? []).map((t: any) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    [{t.ticketType.toUpperCase()}] {t.subject} — {t.memberName}
                  </div>
                  <div className="text-slate-500">
                    {t.details} • Status: <strong>{t.status}</strong>
                  </div>
                </div>
                {t.status !== "resolved" && (
                  <button
                    type="button"
                    onClick={() => ticketStatusMutation.mutate({ id: t.id, status: "resolved" })}
                    className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "notifications" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendNotifMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-6"
          >
            <input
              required
              placeholder="Recipient Name *"
              value={notifForm.recipientName}
              onChange={(e) => setNotifForm({ ...notifForm, recipientName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Phone / Email / ID *"
              value={notifForm.recipientDestination}
              onChange={(e) =>
                setNotifForm({ ...notifForm, recipientDestination: e.target.value })
              }
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <select
              value={notifForm.channel}
              onChange={(e) => setNotifForm({ ...notifForm, channel: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="in_app">In-App</option>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>
            <input
              required
              placeholder="Title *"
              value={notifForm.title}
              onChange={(e) => setNotifForm({ ...notifForm, title: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Message *"
              value={notifForm.message}
              onChange={(e) => setNotifForm({ ...notifForm, message: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Send Notice
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(notificationsQuery.data?.data ?? []).map((n: any) => (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    {n.title} → {n.recipientName} ({n.channel.toUpperCase()})
                  </div>
                  <div className="text-slate-500">
                    {n.message} • Status: <strong>{n.status}</strong>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "referrals" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createRefMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-5"
          >
            <input
              required
              placeholder="Referring Member *"
              value={refForm.referrerMemberName}
              onChange={(e) => setRefForm({ ...refForm, referrerMemberName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Referred Friend Name *"
              value={refForm.referredName}
              onChange={(e) => setRefForm({ ...refForm, referredName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              placeholder="Phone"
              value={refForm.referredPhone}
              onChange={(e) => setRefForm({ ...refForm, referredPhone: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              placeholder="Reward Note"
              value={refForm.rewardNote}
              onChange={(e) => setRefForm({ ...refForm, rewardNote: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Add Referral
            </button>
          </form>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(referralsQuery.data?.data ?? []).map((r: any) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-white p-4 text-xs">
                <div className="font-bold text-mavora-navy">
                  {r.referredName} (referred by {r.referrerMemberName})
                </div>
                <div className="mt-1 text-slate-500">
                  {r.branchName} • {r.referredPhone || "No phone"} • Status: <strong>{r.status}</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "retention" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createRetMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
          >
            <input
              required
              placeholder="Member Name / ID *"
              value={retForm.memberRef}
              onChange={(e) => setRetForm({ ...retForm, memberRef: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Risk Reason *"
              value={retForm.riskReason}
              onChange={(e) => setRetForm({ ...retForm, riskReason: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Follow-Up Action Plan *"
              value={retForm.actionPlan}
              onChange={(e) => setRetForm({ ...retForm, actionPlan: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
            >
              Save Follow-Up
            </button>
          </form>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {(retentionQuery.data?.data ?? []).map((item: any) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
              >
                <div>
                  <div className="font-bold text-mavora-navy">
                    {item.memberRef} — {item.riskReason}
                  </div>
                  <div className="text-slate-500">
                    {item.actionPlan} • Status: <strong>{item.status}</strong>
                  </div>
                </div>
                {item.status !== "retained" && (
                  <button
                    type="button"
                    onClick={() => retStatusMutation.mutate({ id: item.id, status: "retained" })}
                    className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Mark Retained
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}