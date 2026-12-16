"use client";

import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Users,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  XCircle,
  ListOrdered,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function ClassesAndBookingsPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();

  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [classForm, setClassForm] = useState({
    branchId: "",
    trainerId: "",
    name: "",
    category: "HIIT",
    room: "Studio A",
    scheduledStart: "",
    scheduledEnd: "",
    maxCapacity: "20",
    recurringRule: "none",
    occurrences: "1",
  });

  const [categoryForm, setCategoryForm] = useState({
    name: "",
    defaultCapacity: "20",
    colorHex: "#0554F4",
  });

  const [bookMemberId, setBookMemberId] = useState("");

  const classesQuery = useQuery({
    queryKey: ["fitness-classes", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/classes${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const categoriesQuery = useQuery({
    queryKey: ["class-categories"],
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/classes/categories"),
  });

  const trainersQuery = useQuery({
    queryKey: ["trainers-for-classes", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/fitness/trainers${activeBranchId ? `?branchId=${activeBranchId}` : ""}`
      ),
  });

  const membersQuery = useQuery({
    queryKey: ["members-for-classes", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/members?limit=100${activeBranchId ? `&branchId=${activeBranchId}` : ""}`
      ),
  });

  const rosterQuery = useQuery({
    queryKey: ["class-roster", selectedClassId],
    enabled: Boolean(selectedClassId),
    queryFn: () =>
      apiRequest<{ success: boolean; data: { class: any; bookings: any[]; waitlist: any[] } }>(
        `/classes/${selectedClassId}/roster`
      ),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["fitness-classes"] });
    await queryClient.invalidateQueries({ queryKey: ["class-roster", selectedClassId] });
    await queryClient.invalidateQueries({ queryKey: ["dashboard-overview"] });
  };

  const createCategoryMutation = useMutation({
    mutationFn: () =>
      apiRequest("/classes/categories", {
        method: "POST",
        body: JSON.stringify({
          name: categoryForm.name,
          defaultCapacity: Number(categoryForm.defaultCapacity),
          colorHex: categoryForm.colorHex,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Class category created." });
      setCategoryForm({ name: "", defaultCapacity: "20", colorHex: "#0554F4" });
      await queryClient.invalidateQueries({ queryKey: ["class-categories"] });
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const createClassMutation = useMutation({
    mutationFn: () =>
      apiRequest("/classes", {
        method: "POST",
        body: JSON.stringify({
          branchId: classForm.branchId || activeBranchId || profile?.branches[0]?.id,
          trainerId: classForm.trainerId || null,
          name: classForm.name,
          category: classForm.category,
          room: classForm.room || null,
          scheduledStart: new Date(classForm.scheduledStart).toISOString(),
          scheduledEnd: new Date(classForm.scheduledEnd).toISOString(),
          maxCapacity: Number(classForm.maxCapacity),
          recurringRule: classForm.recurringRule,
          occurrences: Number(classForm.occurrences),
        }),
      }),
    onSuccess: async (res: any) => {
      const count = Array.isArray(res?.data) ? res.data.length : 1;
      setFeedback({
        type: "ok",
        text: `${count} class session(s) scheduled with conflict checking.`,
      });
      setClassForm({
        branchId: "",
        trainerId: "",
        name: "",
        category: "HIIT",
        room: "Studio A",
        scheduledStart: "",
        scheduledEnd: "",
        maxCapacity: "20",
        recurringRule: "none",
        occurrences: "1",
      });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Schedule conflict or validation error",
      }),
  });

  const bookMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/classes/${selectedClassId}/bookings`, {
        method: "POST",
        body: JSON.stringify({ memberId: bookMemberId }),
      }),
    onSuccess: async (res: any) => {
      const mode = res?.data?.mode;
      setFeedback({
        type: "ok",
        text:
          mode === "waitlisted"
            ? `Class full — member added to waiting list at position #${res.data.waitlistEntry.position}.`
            : "Member booking confirmed.",
      });
      setBookMemberId("");
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Booking failed" }),
  });

  const bookingActionMutation = useMutation({
    mutationFn: (payload: { bookingId: string; status: "checked_in" | "attended" | "no_show" | "cancelled" }) =>
      apiRequest(`/classes/bookings/${payload.bookingId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: payload.status }),
      }),
    onSuccess: async (res: any) => {
      setFeedback({
        type: "ok",
        text: res?.data?.promotedBooking
          ? "Booking cancelled and next waitlisted member was automatically promoted!"
          : "Booking attendance status updated.",
      });
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Update failed" }),
  });

  const classList = classesQuery.data?.data ?? [];
  const categories = categoriesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-mavora-navy">
          Fitness Classes, Recurring Schedules &amp; Waiting Lists
        </h2>
        <p className="text-sm text-slate-500">
          Schedule one-time or recurring classes, prevent trainer/studio double-booking, enforce capacity, and auto-promote waitlists.
        </p>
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

      {/* Schedule Class Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createClassMutation.mutate();
        }}
        className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h3 className="text-sm font-bold text-mavora-navy">Schedule Fitness Class</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select
            value={classForm.branchId || activeBranchId || profile?.branches[0]?.id || ""}
            onChange={(e) => setClassForm({ ...classForm, branchId: e.target.value })}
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
            placeholder="Class Name (e.g. Morning HIIT) *"
            value={classForm.name}
            onChange={(e) => setClassForm({ ...classForm, name: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            list="class-category-options"
            placeholder="Category (e.g. HIIT, Yoga, Spin) *"
            value={classForm.category}
            onChange={(e) => setClassForm({ ...classForm, category: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <datalist id="class-category-options">
            {categories.map((c: any) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>

          <select
            value={classForm.trainerId}
            onChange={(e) => setClassForm({ ...classForm, trainerId: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Assigned Instructor (Optional)</option>
            {trainersQuery.data?.data.map((t) => (
              <option key={t.id} value={t.id}>
                {t.firstName} {t.lastName}
              </option>
            ))}
          </select>
          <input
            placeholder="Studio / Facility (e.g. Studio A)"
            value={classForm.room}
            onChange={(e) => setClassForm({ ...classForm, room: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="datetime-local"
            value={classForm.scheduledStart}
            onChange={(e) => setClassForm({ ...classForm, scheduledStart: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <input
            required
            type="datetime-local"
            value={classForm.scheduledEnd}
            onChange={(e) => setClassForm({ ...classForm, scheduledEnd: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />

          <input
            required
            type="number"
            min={1}
            placeholder="Max Capacity *"
            value={classForm.maxCapacity}
            onChange={(e) => setClassForm({ ...classForm, maxCapacity: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <select
            value={classForm.recurringRule}
            onChange={(e) => setClassForm({ ...classForm, recurringRule: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="none">One-Time Class</option>
            <option value="daily">Recurring Daily</option>
            <option value="weekly">Recurring Weekly</option>
          </select>
          <input
            type="number"
            min={1}
            max={24}
            disabled={classForm.recurringRule === "none"}
            placeholder="Occurrences"
            value={classForm.occurrences}
            onChange={(e) => setClassForm({ ...classForm, occurrences: e.target.value })}
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={createClassMutation.isPending}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" /> Publish Schedule
          </button>
        </div>
      </form>

      {/* Add Category Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          createCategoryMutation.mutate();
        }}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4"
      >
        <span className="text-xs font-bold text-mavora-navy">New Class Category:</span>
        <input
          required
          placeholder="Category Name (e.g. Pilates, Zumba)"
          value={categoryForm.name}
          onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })}
          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
        />
        <input
          type="number"
          min={1}
          value={categoryForm.defaultCapacity}
          onChange={(e) => setCategoryForm({ ...categoryForm, defaultCapacity: e.target.value })}
          className="w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
        />
        <button
          type="submit"
          className="rounded-lg border border-mavora-blue px-3 py-1.5 text-xs font-semibold text-mavora-blue hover:bg-blue-50"
        >
          Add Category
        </button>
      </form>

      {/* Classes Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {classList.map((cls) => (
          <div
            key={cls.id}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-[11px] font-bold uppercase text-mavora-blue">
                    {cls.category}
                  </span>
                  <h3 className="mt-1.5 font-bold text-mavora-navy">{cls.name}</h3>
                  <div className="text-xs text-slate-500">
                    {cls.branchName} {cls.room ? `• ${cls.room}` : ""}
                  </div>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    cls.status === "cancelled"
                      ? "bg-red-100 text-red-700"
                      : cls.isFull
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {cls.status === "cancelled" ? "Cancelled" : cls.isFull ? "Full / Waitlist" : "Open"}
                </span>
              </div>

              <div className="mt-3 text-xs text-slate-600">
                <div>{new Date(cls.scheduledStart).toLocaleString()}</div>
                <div className="mt-0.5 text-slate-400">
                  Instructor: {cls.trainerName || "Unassigned"}
                </div>
              </div>

              <div className="mt-3 border-t border-slate-100 pt-3 text-xs">
                <div className="flex justify-between font-semibold">
                  <span>
                    Seats: {cls.bookedCount} / {cls.maxCapacity} ({cls.utilizationPercent}%)
                  </span>
                  <span className="text-mavora-teal">Waitlist: {cls.waitlistCount}</span>
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end border-t border-slate-100 pt-3">
              <button
                onClick={() => setSelectedClassId(cls.id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-mavora-navy px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-mavora-blue"
              >
                <Users className="h-3.5 w-3.5" /> Roster &amp; Bookings
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Selected Class Roster, Bookings & Waitlist Drawer/Panel */}
      {selectedClassId && rosterQuery.data?.data && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-bold text-mavora-navy">
                Roster: {rosterQuery.data.data.class.name}
              </h3>
              <p className="text-xs text-slate-500">
                Capacity: {rosterQuery.data.data.class.maxCapacity} • Confirmed/Attended:{" "}
                {rosterQuery.data.data.bookings.filter((b: any) => b.status !== "cancelled").length} •
                Waitlisted: {rosterQuery.data.data.waitlist.length}
              </p>
            </div>
            <button
              onClick={() => setSelectedClassId(null)}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-600"
            >
              Close Roster
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!bookMemberId) return;
              bookMutation.mutate();
            }}
            className="flex flex-wrap gap-3"
          >
            <select
              required
              value={bookMemberId}
              onChange={(e) => setBookMemberId(e.target.value)}
              className="min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select Active Member to Book or Join Waitlist...</option>
              {membersQuery.data?.data
                .filter((m: any) => m.status === "active")
                .map((m: any) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName} ({m.memberNumber})
                  </option>
                ))}
            </select>
            <button
              type="submit"
              disabled={bookMutation.isPending}
              className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
            >
              Book / Join Waitlist
            </button>
          </form>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase text-slate-500">
                Bookings &amp; Attendance
              </h4>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {rosterQuery.data.data.bookings.map((b: any) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold text-mavora-navy">{b.memberName}</span>{" "}
                      <span className="font-mono text-slate-400">({b.memberNumber})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold capitalize">
                        {b.status}
                      </span>
                      {b.status === "confirmed" && (
                        <>
                          <button
                            onClick={() =>
                              bookingActionMutation.mutate({ bookingId: b.id, status: "attended" })
                            }
                            className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                            title="Mark Attended"
                          >
                            <UserCheck className="inline h-3 w-3" /> Attend
                          </button>
                          <button
                            onClick={() =>
                              bookingActionMutation.mutate({ bookingId: b.id, status: "cancelled" })
                            }
                            className="rounded bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700"
                            title="Cancel & Promote Next Waitlisted Member"
                          >
                            <XCircle className="inline h-3 w-3" /> Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1 text-xs font-bold uppercase text-slate-500">
                <ListOrdered className="h-3.5 w-3.5 text-mavora-teal" /> Ordered Waiting List
              </h4>
              <div className="divide-y divide-slate-100 rounded-lg border border-slate-100">
                {rosterQuery.data.data.waitlist.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400">No members currently waiting.</div>
                ) : (
                  rosterQuery.data.data.waitlist.map((w: any) => (
                    <div
                      key={w.id}
                      className="flex items-center justify-between px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-mavora-navy">
                        #{w.position} — {w.memberName} ({w.memberNumber})
                      </span>
                      <span className="rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                        Waiting
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}