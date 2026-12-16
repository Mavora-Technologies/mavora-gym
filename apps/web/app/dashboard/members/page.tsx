"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  UserPlus,
  Search,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface MemberListItem {
  id: string;
  branchId: string;
  branchName: string;
  branchCode: string;
  memberNumber: string;
  firstName: string;
  lastName: string;
  phone: string;
  email: string | null;
  gender: string | null;
  status: string;
  registeredAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  active: "bg-emerald-100 text-emerald-700",
  pending: "bg-blue-100 text-mavora-blue",
  expired: "bg-red-100 text-red-700",
  frozen: "bg-cyan-100 text-mavora-teal",
  suspended: "bg-amber-100 text-amber-800",
  cancelled: "bg-slate-200 text-slate-700",
  archived: "bg-slate-200 text-slate-500",
};

export default function MembersDirectoryPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();
  const canCreate = hasPermission("members.create");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [showRegister, setShowRegister] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [form, setForm] = useState({
    branchId: "",
    firstName: "",
    lastName: "",
    gender: "",
    dateOfBirth: "",
    phone: "",
    email: "",
    address: "",
    referralSource: "",
    medicalNotes: "",
    emergencyName: "",
    emergencyRelationship: "",
    emergencyPhone: "",
    agreementSigned: false,
    termsAccepted: false,
    privacyConsent: false,
  });

  const membersQuery = useQuery({
    queryKey: ["members", activeBranchId, search, statusFilter, page],
    queryFn: () => {
      const qs = new URLSearchParams({ page: String(page), limit: "20" });
      if (search.trim()) qs.set("search", search.trim());
      if (statusFilter) qs.set("status", statusFilter);
      if (activeBranchId) qs.set("branchId", activeBranchId);
      return apiRequest<{
        success: boolean;
        data: MemberListItem[];
        meta: { page: number; total: number; totalPages: number };
      }>(`/members?${qs.toString()}`);
    },
  });

  const registerMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ success: boolean; data: { id: string; memberNumber: string } }>("/members", {
        method: "POST",
        body: JSON.stringify({
          branchId: form.branchId || activeBranchId || profile?.branches[0]?.id,
          firstName: form.firstName,
          lastName: form.lastName,
          gender: form.gender || null,
          dateOfBirth: form.dateOfBirth || null,
          phone: form.phone,
          email: form.email || null,
          address: form.address || null,
          referralSource: form.referralSource || null,
          medicalNotes: form.medicalNotes || null,
          agreementSigned: form.agreementSigned,
          termsAccepted: form.termsAccepted,
          privacyConsent: form.privacyConsent,
          ...(form.emergencyName && form.emergencyPhone
            ? {
                emergencyContact: {
                  fullName: form.emergencyName,
                  relationship: form.emergencyRelationship || "Emergency Contact",
                  phone: form.emergencyPhone,
                },
              }
            : {}),
        }),
      }),
    onSuccess: async (res) => {
      setFeedback({
        type: "ok",
        text: `Member ${res.data.memberNumber} registered and QR pass generated.`,
      });
      setForm({
        branchId: "",
        firstName: "",
        lastName: "",
        gender: "",
        dateOfBirth: "",
        phone: "",
        email: "",
        address: "",
        referralSource: "",
        medicalNotes: "",
        emergencyName: "",
        emergencyRelationship: "",
        emergencyPhone: "",
        agreementSigned: false,
        termsAccepted: false,
        privacyConsent: false,
      });
      setShowRegister(false);
      await queryClient.invalidateQueries({ queryKey: ["members"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to register member",
      });
    },
  });

  const meta = membersQuery.data?.meta;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Members Directory</h2>
          <p className="text-sm text-slate-500">
            Centralized member registration, QR pass issuance, and tenant-isolated profiles.
          </p>
        </div>
        {canCreate && (
          <button
            onClick={() => setShowRegister((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg bg-mavora-blue px-4 py-2.5 text-sm font-semibold text-white hover:bg-mavora-bright"
          >
            <UserPlus className="h-4 w-4" />
            Register Member
          </button>
        )}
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
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {showRegister && canCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            registerMutation.mutate();
          }}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h3 className="text-sm font-bold text-mavora-navy">New Gym Member Registration</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <select
              value={form.branchId || activeBranchId || profile?.branches[0]?.id || ""}
              onChange={(e) => setForm({ ...form, branchId: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              {profile?.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
            <input
              required
              placeholder="First Name *"
              value={form.firstName}
              onChange={(e) => setForm({ ...form, firstName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Last Name *"
              value={form.lastName}
              onChange={(e) => setForm({ ...form, lastName: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="Phone Number (e.g. +2547...) *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              placeholder="Email Address"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <select
              value={form.gender}
              onChange={(e) => setForm({ ...form, gender: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Gender (Optional)</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
            <input
              type="date"
              value={form.dateOfBirth}
              onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              aria-label="Date of birth"
            />
            <input
              placeholder="Residential Address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              placeholder="Referral Source (e.g. Walk-in, Friend)"
              value={form.referralSource}
              onChange={(e) => setForm({ ...form, referralSource: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase text-mavora-teal">
              Emergency Contact
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <input
                placeholder="Contact Full Name"
                value={form.emergencyName}
                onChange={(e) => setForm({ ...form, emergencyName: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder="Relationship (e.g. Spouse, Parent)"
                value={form.emergencyRelationship}
                onChange={(e) => setForm({ ...form, emergencyRelationship: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder="Emergency Phone"
                value={form.emergencyPhone}
                onChange={(e) => setForm({ ...form, emergencyPhone: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 border-t border-slate-100 pt-4 text-xs text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.agreementSigned}
                onChange={(e) => setForm({ ...form, agreementSigned: e.target.checked })}
              />
              Membership Agreement Signed
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                required
                checked={form.termsAccepted}
                onChange={(e) => setForm({ ...form, termsAccepted: e.target.checked })}
              />
              Accepts Gym Terms &amp; Conditions *
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                required
                checked={form.privacyConsent}
                onChange={(e) => setForm({ ...form, privacyConsent: e.target.checked })}
              />
              Data Protection Act (2019) Privacy Consent *
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRegister(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={registerMutation.isPending}
              className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white hover:bg-mavora-bright disabled:opacity-60"
            >
              {registerMutation.isPending ? "Registering..." : "Save Member & Issue QR"}
            </button>
          </div>
        </form>
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, member ID, phone, email, or QR token..."
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm focus:border-mavora-blue focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-mavora-navy"
        >
          <option value="">All Active &amp; Pending</option>
          <option value="active">Active</option>
          <option value="pending">Pending Payment</option>
          <option value="expired">Expired</option>
          <option value="frozen">Frozen</option>
          <option value="suspended">Suspended</option>
          <option value="cancelled">Cancelled</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Live Members Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">Member</th>
              <th className="px-5 py-3">Member ID</th>
              <th className="px-5 py-3">Branch</th>
              <th className="px-5 py-3">Contact</th>
              <th className="px-5 py-3">Status</th>
              <th className="px-5 py-3">Registered</th>
              <th className="px-5 py-3 text-right">Profile</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {membersQuery.isLoading ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                  Loading members from database...
                </td>
              </tr>
            ) : membersQuery.data?.data.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-8 text-center text-slate-400">
                  No members found matching your filters.
                </td>
              </tr>
            ) : (
              membersQuery.data?.data.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-semibold text-mavora-navy">
                    {m.firstName} {m.lastName}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-700">{m.memberNumber}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {m.branchName} ({m.branchCode})
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    <div>{m.phone}</div>
                    <div className="text-slate-400">{m.email || "—"}</div>
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        STATUS_BADGE[m.status] || "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {new Date(m.registeredAt).toLocaleDateString()}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Link
                      href={`/dashboard/members/${m.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1 text-xs font-semibold text-mavora-blue hover:bg-blue-50"
                    >
                      Open <ExternalLink className="h-3.5 w-3.5" />
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {meta && meta.totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>
            Page {meta.page} of {meta.totalPages} ({meta.total} members)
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