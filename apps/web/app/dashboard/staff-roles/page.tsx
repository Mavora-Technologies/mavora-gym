"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus, Shield, CheckCircle2, AlertCircle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface PermissionItem {
  id: string;
  code: string;
  module: string;
  description: string;
}

interface RoleItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystemRole: boolean;
  permissions: string[];
}

interface StaffItem {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: "active" | "suspended" | "deactivated";
  roles: Array<{ id: string; name: string; slug: string }>;
  branches: Array<{ id: string; name: string; code: string }>;
}

export default function StaffRolesPage() {
  const queryClient = useQueryClient();
  const { profile, hasPermission } = useAuth();
  const canManageStaff = hasPermission("employees.manage");
  const canManageRoles = hasPermission("roles.manage");

  const [activeTab, setActiveTab] = useState<"staff" | "roles">("staff");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");

  const [staffForm, setStaffForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
    roleId: "",
    branchIds: [] as string[],
  });

  const staffQuery = useQuery({
    queryKey: ["rbac", "staff"],
    queryFn: () => apiRequest<{ success: boolean; data: StaffItem[] }>("/rbac/staff"),
  });

  const rolesQuery = useQuery({
    queryKey: ["rbac", "roles"],
    queryFn: () => apiRequest<{ success: boolean; data: RoleItem[] }>("/rbac/roles"),
  });

  const permsQuery = useQuery({
    queryKey: ["rbac", "permissions"],
    queryFn: () => apiRequest<{ success: boolean; data: PermissionItem[] }>("/rbac/permissions"),
  });

  const createStaffMutation = useMutation({
    mutationFn: () =>
      apiRequest("/rbac/staff", {
        method: "POST",
        body: JSON.stringify(staffForm),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Staff account provisioned with assigned role & branches." });
      setStaffForm({
        firstName: "",
        lastName: "",
        email: "",
        phone: "",
        password: "",
        roleId: "",
        branchIds: [],
      });
      await queryClient.invalidateQueries({ queryKey: ["rbac", "staff"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to create staff member",
      });
    },
  });

  const toggleStaffStatusMutation = useMutation({
    mutationFn: (payload: { userId: string; status: "active" | "suspended"; reason: string }) =>
      apiRequest(`/rbac/staff/${payload.userId}/access`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status, reason: payload.reason }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Staff account status updated and audited." });
      await queryClient.invalidateQueries({ queryKey: ["rbac", "staff"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update staff status",
      });
    },
  });

  const updateRolePermsMutation = useMutation({
    mutationFn: (payload: { roleId: string; permissionCodes: string[] }) =>
      apiRequest(`/rbac/roles/${payload.roleId}/permissions`, {
        method: "PATCH",
        body: JSON.stringify({ permissionCodes: payload.permissionCodes }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Role permissions saved to PostgreSQL." });
      await queryClient.invalidateQueries({ queryKey: ["rbac", "roles"] });
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update permissions",
      });
    },
  });

  const activeRole =
    rolesQuery.data?.data.find((r) => r.id === selectedRoleId) || rolesQuery.data?.data[0] || null;

  function toggleBranchSelection(branchId: string) {
    setStaffForm((prev) => ({
      ...prev,
      branchIds: prev.branchIds.includes(branchId)
        ? prev.branchIds.filter((id) => id !== branchId)
        : [...prev.branchIds, branchId],
    }));
  }

  function handlePermissionCheckbox(role: RoleItem, permCode: string) {
    if (!canManageRoles || role.slug === "gym_owner") return;
    const exists = role.permissions.includes(permCode);
    const updated = exists
      ? role.permissions.filter((p) => p !== permCode)
      : [...role.permissions, permCode];
    updateRolePermsMutation.mutate({ roleId: role.id, permissionCodes: updated });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">Staff &amp; Granular RBAC</h2>
          <p className="text-sm text-slate-500">
            Provision staff with branch boundaries and configure permission-level access controls.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          <button
            onClick={() => setActiveTab("staff")}
            className={`rounded-md px-4 py-1.5 text-sm font-semibold ${
              activeTab === "staff" ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Staff Directory
          </button>
          <button
            onClick={() => setActiveTab("roles")}
            className={`rounded-md px-4 py-1.5 text-sm font-semibold ${
              activeTab === "roles" ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
            }`}
          >
            Roles &amp; Permissions
          </button>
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

      {activeTab === "staff" && (
        <div className="space-y-6">
          {canManageStaff && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createStaffMutation.mutate();
              }}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-mavora-navy">
                <UserPlus className="h-4 w-4 text-mavora-blue" />
                Provision Staff Member
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <input
                  required
                  placeholder="First Name *"
                  value={staffForm.firstName}
                  onChange={(e) => setStaffForm({ ...staffForm, firstName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  placeholder="Last Name *"
                  value={staffForm.lastName}
                  onChange={(e) => setStaffForm({ ...staffForm, lastName: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="Staff Email *"
                  value={staffForm.email}
                  onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  placeholder="Phone Number"
                  value={staffForm.phone}
                  onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  required
                  type="password"
                  placeholder="Temp Password (10+ chars, A-Z, 0-9) *"
                  value={staffForm.password}
                  onChange={(e) => setStaffForm({ ...staffForm, password: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <select
                  required
                  value={staffForm.roleId}
                  onChange={(e) => setStaffForm({ ...staffForm, roleId: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">Select Role *</option>
                  {rolesQuery.data?.data.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4">
                <div className="mb-2 text-xs font-semibold uppercase text-slate-500">
                  Authorized Branches *
                </div>
                <div className="flex flex-wrap gap-2">
                  {profile?.branches.map((b) => {
                    const selected = staffForm.branchIds.includes(b.id);
                    return (
                      <button
                        type="button"
                        key={b.id}
                        onClick={() => toggleBranchSelection(b.id)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                          selected
                            ? "border-mavora-blue bg-blue-50 text-mavora-blue"
                            : "border-slate-300 bg-white text-slate-600"
                        }`}
                      >
                        {b.name} ({b.code})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button
                  type="submit"
                  disabled={createStaffMutation.isPending || staffForm.branchIds.length === 0}
                  className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white hover:bg-mavora-bright disabled:opacity-60"
                >
                  {createStaffMutation.isPending ? "Provisioning..." : "Create Staff Account"}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Staff Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Assigned Branches</th>
                  <th className="px-5 py-3">Status</th>
                  {canManageStaff && <th className="px-5 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffQuery.isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                      Loading staff directory...
                    </td>
                  </tr>
                ) : (
                  staffQuery.data?.data.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-mavora-navy">
                          {member.firstName} {member.lastName}
                        </div>
                        <div className="text-xs text-slate-500">{member.email}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        {member.roles.map((r) => (
                          <span
                            key={r.id}
                            className="mr-1 rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-mavora-blue"
                          >
                            {r.name}
                          </span>
                        ))}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {member.branches.map((b) => `${b.name} (${b.code})`).join(", ") || "—"}
                      </td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                            member.status === "active"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {member.status}
                        </span>
                      </td>
                      {canManageStaff && (
                        <td className="px-5 py-3.5 text-right">
                          {member.id !== profile?.user.id && (
                            <button
                              onClick={() => {
                                const nextStatus = member.status === "active" ? "suspended" : "active";
                                const reason = window.prompt(
                                  `Audit reason to set ${member.email} to ${nextStatus}:`
                                );
                                if (!reason) return;
                                toggleStaffStatusMutation.mutate({
                                  userId: member.id,
                                  status: nextStatus,
                                  reason,
                                });
                              }}
                              className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-mavora-navy hover:bg-slate-100"
                            >
                              {member.status === "active" ? "Suspend" : "Activate"}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "roles" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Role List */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-mavora-navy">
              <Shield className="h-4 w-4 text-mavora-blue" />
              Tenant Roles
            </h3>
            <div className="space-y-1.5">
              {rolesQuery.data?.data.map((role) => {
                const isSelected = activeRole?.id === role.id;
                return (
                  <button
                    key={role.id}
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm transition ${
                      isSelected
                        ? "bg-mavora-navy text-white"
                        : "text-mavora-navy hover:bg-slate-100"
                    }`}
                  >
                    <span className="font-medium">{role.name}</span>
                    <span
                      className={`rounded px-2 py-0.5 text-xs ${
                        isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {role.permissions.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Permission Matrix */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            {activeRole ? (
              <>
                <div className="mb-4 border-b border-slate-100 pb-3">
                  <h3 className="text-base font-bold text-mavora-navy">{activeRole.name}</h3>
                  <p className="text-xs text-slate-500">
                    {activeRole.description || "Custom role"} —{" "}
                    {activeRole.slug === "gym_owner"
                      ? "System owner permissions are locked."
                      : canManageRoles
                      ? "Toggle checkboxes to sync live permissions."
                      : "Read-only view (requires roles.manage permission)."}
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {permsQuery.data?.data.map((perm) => {
                    const checked = activeRole.permissions.includes(perm.code);
                    const disabled = !canManageRoles || activeRole.slug === "gym_owner";
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs ${
                          checked ? "border-mavora-blue/40 bg-blue-50/40" : "border-slate-200"
                        } ${disabled ? "opacity-75" : "cursor-pointer hover:border-mavora-blue"}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled || updateRolePermsMutation.isPending}
                          onChange={() => handlePermissionCheckbox(activeRole, perm.code)}
                          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-mavora-blue"
                        />
                        <div>
                          <div className="font-mono font-semibold text-mavora-navy">{perm.code}</div>
                          <div className="text-slate-500">{perm.description}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="py-10 text-center text-sm text-slate-400">Loading roles...</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}