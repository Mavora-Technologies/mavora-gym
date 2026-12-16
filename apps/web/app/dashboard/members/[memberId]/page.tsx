"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  ArrowLeft,
  RefreshCw,
  Printer,
  Archive,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export function generateStaticParams() {
  return [{ memberId: "sample" }];
}

const PROFILE_TABS = [
  { id: "overview", label: "Overview" },
  { id: "personal", label: "Personal Info" },
  { id: "memberships", label: "Membership History" },
  { id: "payments", label: "Payments & Invoices" },
  { id: "attendance", label: "Attendance" },
  { id: "bookings", label: "Class Bookings" },
  { id: "trainer", label: "Personal Trainer" },
  { id: "workouts", label: "Workout Plans" },
  { id: "assessments", label: "Fitness Assessments" },
  { id: "purchases", label: "Retail Purchases" },
  { id: "documents", label: "Documents" },
  { id: "notes", label: "Notes" },
  { id: "audit", label: "Audit History" },
] as const;

type TabId = (typeof PROFILE_TABS)[number]["id"];

export default function MemberProfilePage() {
  const params = useParams();
  const memberId = Array.isArray(params.memberId) ? params.memberId[0] : params.memberId;
  const queryClient = useQueryClient();
  const { profile, hasPermission } = useAuth();
  const currency = profile?.tenant?.currency || "KES";

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [noteContent, setNoteContent] = useState("");
  const [noteCategory, setNoteCategory] = useState("general");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const profileQuery = useQuery({
    queryKey: ["member-profile", memberId],
    enabled: Boolean(memberId),
    queryFn: () => apiRequest<{ success: boolean; data: any }>(`/members/${memberId}`),
  });

  const data = profileQuery.data?.data;
  const member = data?.member;

  useEffect(() => {
    if (member?.qrToken) {
      QRCode.toDataURL(member.qrToken, { width: 200, margin: 1 })
        .then(setQrDataUrl)
        .catch(() => setQrDataUrl(""));
    }
  }, [member?.qrToken]);

  const rotateQrMutation = useMutation({
    mutationFn: () => apiRequest(`/members/${memberId}/rotate-qr`, { method: "POST" }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "New QR pass token generated. Previous QR is now invalid." });
      await queryClient.invalidateQueries({ queryKey: ["member-profile", memberId] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to rotate QR pass",
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: (payload: { status: string; reason: string }) =>
      apiRequest(`/members/${memberId}/status`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Member status updated and audit record persisted." });
      await queryClient.invalidateQueries({ queryKey: ["member-profile", memberId] });
      await queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Status update failed",
      });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/members/${memberId}/notes`, {
        method: "POST",
        body: JSON.stringify({ category: noteCategory, content: noteContent, isRestricted: false }),
      }),
    onSuccess: async () => {
      setNoteContent("");
      setFeedback({ type: "ok", text: "Member note saved." });
      await queryClient.invalidateQueries({ queryKey: ["member-profile", memberId] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to save note",
      });
    },
  });

  if (profileQuery.isLoading) {
    return <div className="py-16 text-center text-sm text-slate-500">Loading member profile...</div>;
  }

  if (profileQuery.isError || !member) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        Unable to load member profile. Confirm permissions or return to{" "}
        <Link href="/dashboard/members" className="font-semibold underline">
          Members Directory
        </Link>
        .
      </div>
    );
  }

  const visibleTabs = PROFILE_TABS.filter(
    (t) => t.id !== "audit" || hasPermission("audit_logs.view")
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/members"
            className="rounded-lg border border-slate-200 bg-white p-2 text-mavora-navy hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h2 className="text-xl font-bold text-mavora-navy">
              {member.firstName} {member.lastName}
            </h2>
            <p className="font-mono text-xs text-slate-500">
              {member.memberNumber} | {member.branchName} ({member.branchCode}) | Status:{" "}
              <strong className="uppercase text-mavora-blue">{member.status}</strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" /> Print Card
          </button>
          {hasPermission("members.update") && (
            <button
              onClick={() => rotateQrMutation.mutate()}
              disabled={rotateQrMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-mavora-navy hover:bg-slate-50"
            >
              <RefreshCw className="h-4 w-4" /> Reissue QR
            </button>
          )}
          {hasPermission("members.archive") && member.status !== "archived" && (
            <button
              onClick={() => {
                const reason = window.prompt("Enter mandatory audit reason to archive this member:");
                if (!reason || reason.trim().length < 3) return;
                statusMutation.mutate({ status: "archived", reason: reason.trim() });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Archive className="h-4 w-4" /> Archive Member
            </button>
          )}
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

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 pb-1">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`whitespace-nowrap rounded-t-lg px-3.5 py-2 text-xs font-semibold transition ${
              activeTab === tab.id
                ? "bg-mavora-navy text-white"
                : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="grid grid-cols-2 gap-4 lg:col-span-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Current Subscription</div>
              <div className="mt-1 text-base font-bold text-mavora-navy">
                {data.summary.currentSubscription?.planName || "No Active Plan"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.summary.currentSubscription
                  ? `Expires: ${new Date(data.summary.currentSubscription.endDate).toLocaleDateString()}`
                  : "Assign plan via Subscriptions"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Assigned Personal Trainer</div>
              <div className="mt-1 text-base font-bold text-mavora-navy">
                {data.summary.assignedTrainer?.trainerName || "Unassigned"}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.summary.assignedTrainer?.goalSummary || "Assign via Trainers & PT"}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Outstanding Balance</div>
              <div className="mt-1 text-base font-bold text-mavora-navy">
                {currency} {data.summary.outstandingBalance.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Recorded Visits</div>
              <div className="mt-1 text-base font-bold text-mavora-navy">
                {data.summary.totalVisits}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Last check-in:{" "}
                {data.summary.lastAttendanceAt
                  ? new Date(data.summary.lastAttendanceAt).toLocaleString()
                  : "Never"}
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-mavora-blue">
              Fitness By Mavora — Member Pass
            </div>
            <div className="mt-1 text-sm font-bold text-mavora-navy">
              {member.firstName} {member.lastName}
            </div>
            <div className="font-mono text-xs text-slate-500">{member.memberNumber}</div>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Member QR Access Pass"
                className="my-4 h-44 w-44 rounded-lg border border-slate-100 p-2"
              />
            ) : (
              <div className="my-4 flex h-44 w-44 items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400">
                Generating QR...
              </div>
            )}
            <p className="text-[11px] text-slate-400">
              Secure non-guessable pass token. Personal details are never embedded in the QR payload.
            </p>
          </div>
        </div>
      )}

      {activeTab === "personal" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
            <h3 className="mb-3 font-bold text-mavora-navy">Personal Information</h3>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Phone</dt>
                <dd className="font-medium">{member.phone}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Email</dt>
                <dd className="font-medium">{member.email || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Gender</dt>
                <dd className="font-medium capitalize">{member.gender || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Address</dt>
                <dd className="font-medium">{member.address || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Referral Source</dt>
                <dd className="font-medium">{member.referralSource || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Privacy Consent</dt>
                <dd className="font-medium">{member.privacyConsent ? "Recorded" : "Missing"}</dd>
              </div>
            </dl>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm">
            <h3 className="mb-3 font-bold text-mavora-navy">Emergency Contacts</h3>
            {data.emergencyContacts.length === 0 ? (
              <p className="text-xs text-slate-400">No emergency contacts on file.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.emergencyContacts.map((c: any) => (
                  <li key={c.id} className="rounded-lg border border-slate-100 p-3">
                    <div className="font-semibold text-mavora-navy">
                      {c.fullName} ({c.relationship})
                    </div>
                    <div className="text-slate-600">
                      {c.phone} {c.email ? `| ${c.email}` : ""}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {activeTab === "trainer" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
          {data.trainerAssignments.length === 0 ? (
            <p className="text-slate-400">No personal trainer assigned yet.</p>
          ) : (
            <ul className="space-y-2">
              {data.trainerAssignments.map((a: any) => (
                <li key={a.id} className="rounded-lg border border-slate-100 p-3">
                  <div className="font-bold text-mavora-navy">
                    {a.trainerName} ({a.trainerCode}) —{" "}
                    <span className="uppercase text-emerald-700">{a.status}</span>
                  </div>
                  <div className="text-slate-600">
                    Specializations: {a.specializations || "General"}
                  </div>
                  <div className="text-slate-500">Goal: {a.goalSummary || "—"}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === "workouts" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 text-xs">
          {data.workoutPlans.length === 0 ? (
            <p className="text-slate-400">No workout plans assigned to this member yet.</p>
          ) : (
            <ul className="space-y-2">
              {data.workoutPlans.map((wp: any) => (
                <li key={wp.id} className="rounded-lg border border-slate-100 p-3">
                  <div className="font-bold text-mavora-navy">
                    {wp.title} ({wp.category})
                  </div>
                  <div className="text-slate-600">
                    Schedule: {wp.weeklySchedule} {wp.trainerName ? `• Coach: ${wp.trainerName}` : ""}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === "assessments" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          {data.fitnessAssessments.length === 0 ? (
            <div className="p-6 text-xs text-slate-400">No fitness assessments recorded yet.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Weight (kg)</th>
                  <th className="px-4 py-3">Height (cm)</th>
                  <th className="px-4 py-3">BMI</th>
                  <th className="px-4 py-3">Body Fat %</th>
                  <th className="px-4 py-3">Progress Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.fitnessAssessments.map((fa: any) => (
                  <tr key={fa.id}>
                    <td className="px-4 py-3">{new Date(fa.assessedAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3">{fa.weightKg || "—"}</td>
                    <td className="px-4 py-3">{fa.heightCm || "—"}</td>
                    <td className="px-4 py-3 font-semibold text-mavora-blue">{fa.bmi || "—"}</td>
                    <td className="px-4 py-3">{fa.bodyFatPercent || "—"}</td>
                    <td className="px-4 py-3">{fa.progressNotes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {activeTab === "notes" && (
        <div className="space-y-4">
          {hasPermission("members.update") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!noteContent.trim()) return;
                addNoteMutation.mutate();
              }}
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <select
                  value={noteCategory}
                  onChange={(e) => setNoteCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                >
                  <option value="general">General</option>
                  <option value="billing">Billing</option>
                  <option value="training">Training</option>
                  <option value="safety">Safety</option>
                  <option value="retention">Retention</option>
                </select>
                <input
                  required
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Write an auditable staff note for this member..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={addNoteMutation.isPending}
                  className="rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white"
                >
                  Add Note
                </button>
              </div>
            </form>
          )}
          <div className="space-y-2">
            {data.notes.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-400">
                No notes recorded yet.
              </div>
            ) : (
              data.notes.map((n: any) => (
                <div key={n.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span className="font-semibold uppercase text-mavora-teal">{n.category}</span>
                    <span>
                      {n.authorName || "Staff"} — {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 text-mavora-navy">{n.content}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {activeTab === "audit" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.auditHistory.map((log: any) => (
                <tr key={log.id}>
                  <td className="px-4 py-3">{new Date(log.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-mavora-blue">
                    {log.action}
                  </td>
                  <td className="px-4 py-3">{log.actorName || "System"}</td>
                  <td className="px-4 py-3 text-slate-500">{log.reason || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {[
        "memberships",
        "payments",
        "attendance",
        "bookings",
        "purchases",
        "documents",
      ].includes(activeTab) && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 text-xs text-slate-600">
          {activeTab === "memberships" &&
            (data.membershipHistory.length === 0
              ? "No subscriptions recorded yet."
              : `${data.membershipHistory.length} subscription record(s) on file.`)}
          {activeTab === "payments" &&
            (data.paymentHistory.length === 0
              ? "No payments recorded yet."
              : `${data.paymentHistory.length} payment record(s) on file.`)}
          {activeTab === "attendance" &&
            (data.attendanceHistory.length === 0
              ? "No check-ins recorded yet."
              : `${data.attendanceHistory.length} attendance record(s) on file.`)}
          {activeTab === "bookings" &&
            (data.bookingsHistory.length === 0
              ? "No class bookings recorded yet."
              : `${data.bookingsHistory.length} class booking(s) on file.`)}
          {activeTab === "purchases" &&
            (data.purchaseHistory.length === 0
              ? "No POS purchases recorded yet."
              : `${data.purchaseHistory.length} purchase receipt(s) on file.`)}
          {activeTab === "documents" &&
            (data.documents.length === 0
              ? "No documents uploaded yet."
              : `${data.documents.length} document(s) attached.`)}
        </div>
      )}
    </div>
  );
}