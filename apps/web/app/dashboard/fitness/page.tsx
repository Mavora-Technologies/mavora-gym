"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Dumbbell, ClipboardList, Activity, CheckCircle2, AlertCircle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function WorkoutsAndAssessmentsPage() {
  const queryClient = useQueryClient();
  const { activeBranchId, hasPermission } = useAuth();
  const canManagePlans = hasPermission("workout_plans.manage");
  const canAssess = hasPermission("fitness_assessments.manage");

  const [tab, setTab] = useState<"exercises" | "plans" | "assessments">("exercises");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [exForm, setExForm] = useState({
    name: "",
    category: "strength",
    muscleGroup: "",
    equipmentRequired: "",
    difficulty: "intermediate",
    instructions: "",
    safetyNotes: "",
  });

  const [planForm, setPlanForm] = useState({
    memberId: "",
    trainerId: "",
    title: "",
    category: "strength",
    goal: "",
    weeklySchedule: "Mon, Wed, Fri",
    exerciseId: "",
    sets: "4",
    reps: "10-12",
    restSeconds: "60",
  });

  const [assessForm, setAssessForm] = useState({
    memberId: "",
    trainerId: "",
    weightKg: "",
    heightCm: "",
    bodyFatPercent: "",
    waistCm: "",
    fitnessGoals: "",
    progressNotes: "",
  });

  const exercisesQuery = useQuery({
    queryKey: ["fitness-exercises"],
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/exercises"),
  });

  const plansQuery = useQuery({
    queryKey: ["fitness-workout-plans"],
    enabled: tab === "plans",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/workout-plans"),
  });

  const assessmentsQuery = useQuery({
    queryKey: ["fitness-assessments"],
    enabled: tab === "assessments",
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/assessments"),
  });

  const membersQuery = useQuery({
    queryKey: ["members-select-fit", activeBranchId],
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(
        `/members?limit=100${activeBranchId ? `&branchId=${activeBranchId}` : ""}`
      ),
  });

  const trainersQuery = useQuery({
    queryKey: ["trainers-select-fit"],
    queryFn: () => apiRequest<{ success: boolean; data: any[] }>("/fitness/trainers"),
  });

  const createExerciseMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/exercises", {
        method: "POST",
        body: JSON.stringify(exForm),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Exercise added to gym Exercise Library." });
      setExForm({
        name: "",
        category: "strength",
        muscleGroup: "",
        equipmentRequired: "",
        difficulty: "intermediate",
        instructions: "",
        safetyNotes: "",
      });
      await queryClient.invalidateQueries({ queryKey: ["fitness-exercises"] });
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const createPlanMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/workout-plans", {
        method: "POST",
        body: JSON.stringify({
          memberId: planForm.memberId,
          trainerId: planForm.trainerId || null,
          title: planForm.title,
          category: planForm.category,
          goal: planForm.goal || null,
          weeklySchedule: planForm.weeklySchedule,
          exercises: [
            {
              exerciseId: planForm.exerciseId,
              dayLabel: "Day 1",
              sets: Number(planForm.sets),
              reps: planForm.reps,
              restSeconds: Number(planForm.restSeconds),
            },
          ],
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Workout plan created and linked to member profile." });
      setPlanForm({
        memberId: "",
        trainerId: "",
        title: "",
        category: "strength",
        goal: "",
        weeklySchedule: "Mon, Wed, Fri",
        exerciseId: "",
        sets: "4",
        reps: "10-12",
        restSeconds: "60",
      });
      await queryClient.invalidateQueries({ queryKey: ["fitness-workout-plans"] });
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  const createAssessmentMutation = useMutation({
    mutationFn: () =>
      apiRequest("/fitness/assessments", {
        method: "POST",
        body: JSON.stringify({
          memberId: assessForm.memberId,
          trainerId: assessForm.trainerId || null,
          weightKg: assessForm.weightKg ? Number(assessForm.weightKg) : null,
          heightCm: assessForm.heightCm ? Number(assessForm.heightCm) : null,
          bodyFatPercent: assessForm.bodyFatPercent ? Number(assessForm.bodyFatPercent) : null,
          waistCm: assessForm.waistCm ? Number(assessForm.waistCm) : null,
          fitnessGoals: assessForm.fitnessGoals || null,
          progressNotes: assessForm.progressNotes || null,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Fitness assessment saved to member progress log." });
      setAssessForm({
        memberId: "",
        trainerId: "",
        weightKg: "",
        heightCm: "",
        bodyFatPercent: "",
        waistCm: "",
        fitnessGoals: "",
        progressNotes: "",
      });
      await queryClient.invalidateQueries({ queryKey: ["fitness-assessments"] });
    },
    onError: (err) =>
      setFeedback({ type: "err", text: err instanceof ApiClientError ? err.message : "Failed" }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Exercise Library, Workout Plans &amp; Assessments
          </h2>
          <p className="text-sm text-slate-500">
            Standardized exercises, member-specific training programmes, and physical progress logs.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "exercises", label: "Exercise Library", icon: Dumbbell },
            { id: "plans", label: "Workout Plans", icon: ClipboardList },
            { id: "assessments", label: "Fitness Assessments", icon: Activity },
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
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : (
            <AlertCircle className="h-4 w-4" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {tab === "exercises" && (
        <div className="space-y-4">
          {canManagePlans && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createExerciseMutation.mutate();
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-4"
            >
              <input
                required
                placeholder="Exercise Name (e.g. Barbell Back Squat) *"
                value={exForm.name}
                onChange={(e) => setExForm({ ...exForm, name: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                value={exForm.category}
                onChange={(e) => setExForm({ ...exForm, category: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="strength">Strength</option>
                <option value="hypertrophy">Hypertrophy</option>
                <option value="cardio">Cardio</option>
                <option value="functional">Functional</option>
                <option value="core">Core</option>
                <option value="mobility">Mobility</option>
              </select>
              <input
                required
                placeholder="Target Muscle Group *"
                value={exForm.muscleGroup}
                onChange={(e) => setExForm({ ...exForm, muscleGroup: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder="Equipment (e.g. Barbell, Rack)"
                value={exForm.equipmentRequired}
                onChange={(e) => setExForm({ ...exForm, equipmentRequired: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                required
                placeholder="Execution Instructions *"
                value={exForm.instructions}
                onChange={(e) => setExForm({ ...exForm, instructions: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm sm:col-span-3"
              />
              <button
                type="submit"
                disabled={createExerciseMutation.isPending}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                <Plus className="h-4 w-4" /> Add Exercise
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {exercisesQuery.data?.data.map((ex) => (
              <div key={ex.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-semibold uppercase text-mavora-blue">
                    {ex.category}
                  </span>
                  <span className="text-xs capitalize text-slate-400">{ex.difficulty}</span>
                </div>
                <h3 className="mt-2 font-bold text-mavora-navy">{ex.name}</h3>
                <div className="text-xs font-medium text-mavora-teal">
                  {ex.muscleGroup} {ex.equipmentRequired ? `• ${ex.equipmentRequired}` : ""}
                </div>
                <p className="mt-2 text-xs text-slate-600">{ex.instructions}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "plans" && (
        <div className="space-y-4">
          {canManagePlans && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createPlanMutation.mutate();
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"
            >
              <select
                required
                value={planForm.memberId}
                onChange={(e) => setPlanForm({ ...planForm, memberId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Member *</option>
                {membersQuery.data?.data.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName}
                  </option>
                ))}
              </select>
              <select
                value={planForm.trainerId}
                onChange={(e) => setPlanForm({ ...planForm, trainerId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Trainer (Optional)</option>
                {trainersQuery.data?.data.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.firstName} {t.lastName}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Plan Title (e.g. 8-Week Strength) *"
                value={planForm.title}
                onChange={(e) => setPlanForm({ ...planForm, title: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <select
                required
                value={planForm.exerciseId}
                onChange={(e) => setPlanForm({ ...planForm, exerciseId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Primary Exercise *</option>
                {exercisesQuery.data?.data.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Sets x Reps (e.g. 10-12)"
                value={planForm.reps}
                onChange={(e) => setPlanForm({ ...planForm, reps: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={createPlanMutation.isPending}
                className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                Assign Workout Plan
              </button>
            </form>
          )}

          <div className="space-y-3">
            {plansQuery.data?.data.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-mavora-navy">{p.title}</h3>
                    <div className="text-xs text-slate-500">
                      Member:{" "}
                      <Link
                        href={`/dashboard/members/${p.memberId}`}
                        className="font-semibold text-mavora-blue hover:underline"
                      >
                        {p.memberName} ({p.memberNumber})
                      </Link>
                      {p.trainerName ? ` • Coach: ${p.trainerName}` : ""} • Schedule:{" "}
                      {p.weeklySchedule}
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold capitalize text-emerald-700">
                    {p.status}
                  </span>
                </div>
                <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100 pt-2 text-xs">
                  {p.exercises.map((ex: any) => (
                    <div key={ex.id} className="flex justify-between py-1.5">
                      <span className="font-semibold text-mavora-navy">
                        {ex.dayLabel}: {ex.exerciseName} ({ex.muscleGroup})
                      </span>
                      <span className="font-mono text-slate-600">
                        {ex.sets} sets × {ex.reps} • Rest {ex.restSeconds}s
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "assessments" && (
        <div className="space-y-4">
          {canAssess && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createAssessmentMutation.mutate();
              }}
              className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3 lg:grid-cols-6"
            >
              <select
                required
                value={assessForm.memberId}
                onChange={(e) => setAssessForm({ ...assessForm, memberId: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Member *</option>
                {membersQuery.data?.data.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.firstName} {m.lastName}
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.1"
                placeholder="Weight (kg)"
                value={assessForm.weightKg}
                onChange={(e) => setAssessForm({ ...assessForm, weightKg: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.1"
                placeholder="Height (cm)"
                value={assessForm.heightCm}
                onChange={(e) => setAssessForm({ ...assessForm, heightCm: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="number"
                step="0.1"
                placeholder="Body Fat %"
                value={assessForm.bodyFatPercent}
                onChange={(e) => setAssessForm({ ...assessForm, bodyFatPercent: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                placeholder="Fitness Goal / Progress Notes"
                value={assessForm.progressNotes}
                onChange={(e) => setAssessForm({ ...assessForm, progressNotes: e.target.value })}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={createAssessmentMutation.isPending}
                className="rounded-lg bg-mavora-blue px-4 py-2 text-sm font-semibold text-white"
              >
                Record Assessment
              </button>
            </form>
          )}

          <p className="text-xs text-slate-400">
            Note: Automated body composition and BMI figures are fitness progress metrics only and do not constitute medical diagnoses.
          </p>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Weight (kg)</th>
                  <th className="px-4 py-3">Height (cm)</th>
                  <th className="px-4 py-3">BMI</th>
                  <th className="px-4 py-3">Body Fat %</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assessmentsQuery.data?.data.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3">{new Date(a.assessedAt).toLocaleDateString()}</td>
                    <td className="px-4 py-3 font-semibold text-mavora-navy">{a.memberName}</td>
                    <td className="px-4 py-3">{a.weightKg || "—"}</td>
                    <td className="px-4 py-3">{a.heightCm || "—"}</td>
                    <td className="px-4 py-3 font-semibold text-mavora-blue">{a.bmi || "—"}</td>
                    <td className="px-4 py-3">{a.bodyFatPercent || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{a.progressNotes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}