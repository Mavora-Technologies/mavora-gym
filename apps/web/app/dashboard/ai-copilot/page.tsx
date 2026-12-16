"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Sparkles,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  AlertTriangle,
  History,
  Loader2,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

interface AiCopilotRecord {
  id: string;
  intent: string;
  question: string;
  answer: string;
  evidence: Record<string, unknown>;
  recommendations: string[];
  requiresHumanApproval: boolean;
  createdAt: string;
}

const STARTER_PROMPTS = [
  "How much revenue and cash did we generate in this window, and what balances are outstanding?",
  "Which memberships are expiring within 7 days and how can we improve retention?",
  "What are our attendance check-ins, active gym occupancy, and low-stock items?",
  "How much have we spent on equipment maintenance and are there pending refunds?",
];

export default function GymAiCopilotPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";

  const [question, setQuestion] = useState("");
  const [daysWindow, setDaysWindow] = useState(30);
  const [latestResult, setLatestResult] = useState<AiCopilotRecord | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const branchParam = activeBranchId
    ? `?branchId=${encodeURIComponent(activeBranchId)}`
    : "";

  const historyQuery = useQuery({
    queryKey: ["ai-copilot", "history", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data: AiCopilotRecord[] }>(
        `/ai-copilot/history${branchParam}`
      );
      return Array.isArray(res?.data) ? res.data : [];
    },
  });

  const askMutation = useMutation({
    mutationFn: async (promptText: string) => {
      return apiRequest<{ success: boolean; data: AiCopilotRecord }>("/ai-copilot/query", {
        method: "POST",
        body: JSON.stringify({
          question: promptText,
          branchId: activeBranchId || undefined,
          daysWindow,
        }),
      });
    },
    onSuccess: async (res) => {
      setErrorMsg(null);
      if (res?.data) {
        setLatestResult(res.data);
      }
      setQuestion("");
      await queryClient.invalidateQueries({ queryKey: ["ai-copilot", "history"] });
    },
    onError: (err: unknown) => {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : (err as Error).message || "Unable to run AI Copilot query."
      );
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || askMutation.isPending) return;
    askMutation.mutate(question.trim());
  };

  const activeItem = latestResult || historyQuery.data?.[0] || null;
  const evidenceEntries = activeItem?.evidence ? Object.entries(activeItem.evidence) : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-mavora-blue">
            <Sparkles className="h-4 w-4" />
            Phase 14 • Gym AI Copilot (Decision Support)
          </div>
          <h2 className="mt-1 text-xl font-black text-mavora-navy">
            Management Intelligence, Retention &amp; Forecasting Assistant
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Grounded in live database records for <strong>{profile?.tenant?.name || "your gym"}</strong> •
            Human approval required for all consequential actions
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>Read-Only AI • No Autonomous Mutations</span>
        </div>
      </div>

      {/* Query Composer */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
            Ask Gym AI Copilot
          </label>
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-slate-500">Analysis Window:</span>
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDaysWindow(d)}
                className={`rounded-lg px-2.5 py-1 font-bold ${
                  daysWindow === d
                    ? "bg-mavora-navy text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Last {d}d
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Which memberships expire in 7 days, what is our revenue & balance due, and what needs restocking?"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-xs font-medium text-mavora-navy outline-none focus:border-mavora-blue"
          />
          <button
            type="submit"
            disabled={askMutation.isPending || !question.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-mavora-blue px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {askMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Analyze
          </button>
        </div>

        {/* Starter Prompts */}
        <div className="flex flex-wrap gap-2 pt-1">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => askMutation.mutate(prompt)}
              disabled={askMutation.isPending}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-[11px] font-semibold text-slate-700 hover:border-mavora-blue hover:bg-blue-50/40"
            >
              {prompt}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Active Analysis & Evidence */}
      {activeItem && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-mavora-navy">
                <TrendingUp className="h-4 w-4 text-mavora-blue" />
                {activeItem.intent.replace(/_/g, " ")}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                {new Date(activeItem.createdAt).toLocaleString()}
              </span>
            </div>

            <div className="text-xs font-bold text-slate-500">Q: {activeItem.question}</div>
            <p className="text-sm leading-relaxed text-mavora-navy">{activeItem.answer}</p>

            <div className="space-y-2 border-t border-slate-100 pt-4">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
                <Users className="h-3.5 w-3.5 text-mavora-teal" />
                Recommended Management Actions (Human Approval Required)
              </h3>
              <ul className="space-y-2">
                {(activeItem.recommendations || []).map((rec, idx) => (
                  <li
                    key={idx}
                    className="rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700"
                  >
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-mavora-navy">
              Persisted Evidence Snapshot
            </h3>
            <p className="text-xs text-slate-500">
              Aggregated strictly from authorized records in your gym scope
            </p>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {evidenceEntries.map(([k, v]) => {
                const isCurrency =
                  k.toLowerCase().includes("revenue") ||
                  k.toLowerCase().includes("collected") ||
                  k.toLowerCase().includes("balance") ||
                  k.toLowerCase().includes("spend");
                return (
                  <div
                    key={k}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                  >
                    <div className="text-[10px] font-bold uppercase text-slate-400">
                      {k.replace(/([A-Z])/g, " $1")}
                    </div>
                    <div className="mt-1 font-mono text-xs font-black text-mavora-navy">
                      {typeof v === "number"
                        ? isCurrency
                          ? `${currency} ${v.toLocaleString()}`
                          : v.toLocaleString()
                        : String(v)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Recent Copilot Queries */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-6 py-4">
          <History className="h-4 w-4 text-mavora-blue" />
          <h3 className="text-sm font-bold text-mavora-navy">Recent Copilot Queries</h3>
        </div>
        <div className="divide-y divide-slate-100">
          {(historyQuery.data ?? []).length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-400">
              No AI Copilot queries recorded yet.
            </div>
          ) : (
            (historyQuery.data ?? []).slice(0, 8).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLatestResult(item)}
                className="flex w-full items-center justify-between gap-4 px-6 py-3.5 text-left text-xs hover:bg-slate-50"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold text-mavora-navy">{item.question}</div>
                  <div className="truncate text-[11px] text-slate-500">{item.answer}</div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400">
                  {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}