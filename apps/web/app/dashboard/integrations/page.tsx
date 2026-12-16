// apps/web/app/dashboard/integrations/page.tsx
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plug,
  Play,
  RefreshCw,
  Save,
  CheckCircle2,
  AlertTriangle,
  Send,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const GYM_SYNC_CHANNEL = "mavora-gym-sync";

type ProviderKey =
  | "daraja_mpesa"
  | "etims"
  | "sms"
  | "email"
  | "whatsapp"
  | "access_hardware";

const PROVIDERS: Array<{
  key: ProviderKey;
  title: string;
  description: string;
}> = [
  {
    key: "daraja_mpesa",
    title: "M-Pesa Daraja",
    description: "STK push / payment callback verification & receipt reconciliation.",
  },
  {
    key: "etims",
    title: "KRA eTIMS",
    description: "Electronic tax invoice compliance & fiscal reporting.",
  },
  {
    key: "sms",
    title: "SMS Gateway",
    description: "Member renewal reminders & front-desk SMS alerts.",
  },
  {
    key: "email",
    title: "Email Provider",
    description: "Receipts, membership notices & operational summaries.",
  },
  {
    key: "whatsapp",
    title: "WhatsApp Business",
    description: "Direct member reminders & class/expiry notifications.",
  },
  {
    key: "access_hardware",
    title: "Turnstile / Access Control",
    description: "Member check-in gate & facility access integration.",
  },
];

function extractList<T>(res: unknown): T[] {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === "object") {
    const r = res as Record<string, unknown>;
    if (Array.isArray(r.data)) return r.data as T[];
    if (
      r.data &&
      typeof r.data === "object" &&
      Array.isArray((r.data as Record<string, unknown>).items)
    ) {
      return (r.data as Record<string, unknown>).items as T[];
    }
  }
  return [];
}

export default function GymIntegrationsPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";

  const [selectedProvider, setSelectedProvider] = useState<ProviderKey>("daraja_mpesa");
  const [branchScoped, setBranchScoped] = useState<boolean>(false);
  const [displayName, setDisplayName] = useState<string>("M-Pesa Daraja");
  const [environment, setEnvironment] = useState<"sandbox" | "production">("sandbox");
  const [isEnabled, setIsEnabled] = useState<boolean>(false);
  const [credentialsConfigured, setCredentialsConfigured] = useState<boolean>(false);
  const [settingsJson, setSettingsJson] = useState<string>("{}");

  const [dispatchForm, setDispatchForm] = useState({
    channel: "in_app" as "in_app" | "sms" | "email" | "whatsapp",
    recipient: "",
    subject: "",
    body: "",
  });

  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const effectiveBranchId = branchScoped ? activeBranchId || null : null;
  const branchParam = activeBranchId
    ? `?branchId=${encodeURIComponent(activeBranchId)}`
    : "";

  const configsQuery = useQuery({
    queryKey: ["gym-integrations-configs", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/integrations/configs${branchParam}`),
    retry: false,
  });

  const callbacksQuery = useQuery({
    queryKey: ["gym-integrations-callbacks", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/integrations/callbacks/daraja${branchParam}`),
    retry: false,
  });

  const notificationsQuery = useQuery({
    queryKey: ["gym-integrations-notifications", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: () => apiRequest(`/integrations/notifications${branchParam}`),
    retry: false,
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const configs = useMemo(
    () => extractList<Record<string, any>>(configsQuery.data),
    [configsQuery.data]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const callbacks = useMemo(
    () => extractList<Record<string, any>>(callbacksQuery.data),
    [callbacksQuery.data]
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dispatchLogs = useMemo(
    () => extractList<Record<string, any>>(notificationsQuery.data),
    [notificationsQuery.data]
  );

  const loadProviderIntoForm = useCallback(
    (prov: ProviderKey, useBranch: boolean) => {
      const targetBranch = useBranch ? activeBranchId || null : null;
      const meta = PROVIDERS.find((p) => p.key === prov);
      const match =
        configs.find(
          (c) =>
            c.provider === prov &&
            (targetBranch ? c.branchId === targetBranch : c.branchId == null)
        ) ?? configs.find((c) => c.provider === prov);

      setSelectedProvider(prov);
      setDisplayName(String(match?.displayName || meta?.title || prov));
      setEnvironment(match?.environment === "production" ? "production" : "sandbox");
      setIsEnabled(Boolean(match?.isEnabled));
      setCredentialsConfigured(Boolean(match?.credentialsConfigured));
      setSettingsJson(
        match?.settings && typeof match.settings === "object"
          ? JSON.stringify(match.settings, null, 2)
          : "{}"
      );
    },
    [configs, activeBranchId]
  );

  useEffect(() => {
    loadProviderIntoForm(selectedProvider, branchScoped);
  }, [configs, selectedProvider, branchScoped, loadProviderIntoForm]);

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["gym-integrations-configs", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["gym-integrations-callbacks", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["gym-integrations-notifications", tenantId] }),
    ]);
  }, [queryClient, tenantId]);

  const broadcastSync = useCallback(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.postMessage({
      type: "INTEGRATIONS_UPDATED",
      tenantId,
      branchId: activeBranchId || null,
    });
    ch.close();
  }, [tenantId, activeBranchId]);

  useEffect(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data?.tenantId === tenantId) {
        void invalidateAll();
      }
    };
    return () => ch.close();
  }, [tenantId, invalidateAll]);

  const saveConfigMutation = useMutation({
    mutationFn: async () => {
      let parsedSettings: Record<string, unknown> = {};
      if (settingsJson.trim()) {
        parsedSettings = JSON.parse(settingsJson);
      }
      return apiRequest("/integrations/configs", {
        method: "PUT",
        body: JSON.stringify({
          provider: selectedProvider,
          branchId: effectiveBranchId,
          displayName: displayName.trim() || selectedProvider,
          environment,
          isEnabled,
          credentialsConfigured,
          settings: parsedSettings,
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Integration configuration saved." });
      await invalidateAll();
      broadcastSync();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text:
          err instanceof SyntaxError
            ? "Settings JSON is invalid."
            : err instanceof ApiClientError
            ? err.message
            : "Failed to save integration config",
      });
    },
  });

  const sweepMutation = useMutation({
    mutationFn: () =>
      apiRequest("/integrations/notifications/sweep", {
        method: "POST",
        body: JSON.stringify({ branchId: activeBranchId || null }),
      }),
    onSuccess: async (res: any) => {
      const created = res?.data?.notificationsCreated ?? res?.notificationsCreated ?? 0;
      setFeedback({
        type: "ok",
        text: `Automation sweep completed (${created} new notification(s) created).`,
      });
      await invalidateAll();
      broadcastSync();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Automation sweep failed",
      });
    },
  });

  const dispatchMutation = useMutation({
    mutationFn: async () => {
      const stamp = Date.now();
      return apiRequest("/integrations/notifications/dispatch", {
        method: "POST",
        body: JSON.stringify({
          eventKey: `manual.${dispatchForm.channel}`,
          dedupeKey: `manual:${tenantId}:${activeBranchId || "all"}:${stamp}`,
          channel: dispatchForm.channel,
          recipient: dispatchForm.recipient.trim(),
          subject: dispatchForm.subject.trim() || undefined,
          body: dispatchForm.body.trim(),
          branchId: activeBranchId || null,
        }),
      });
    },
    onSuccess: async () => {
      setDispatchForm((prev) => ({ ...prev, recipient: "", subject: "", body: "" }));
      setFeedback({ type: "ok", text: "Notification dispatch processed." });
      await invalidateAll();
      broadcastSync();
    },
    onError: (err) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to dispatch notification",
      });
    },
  });

  const isRefreshing =
    configsQuery.isFetching || callbacksQuery.isFetching || notificationsQuery.isFetching;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div>
          <div className="text-xs font-semibold text-mavora-blue">
            Gym Operations &bull; Payments, Messaging &amp; Automation
          </div>
          <div className="mt-1 flex items-center gap-2.5">
            <Plug className="h-5 w-5 text-mavora-navy" />
            <h1 className="text-xl font-extrabold text-mavora-navy">Integrations &amp; Webhooks</h1>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Configure M-Pesa callbacks, messaging channels, 7-day membership/maintenance sweeps, and dispatch logs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={sweepMutation.isPending}
            onClick={() => sweepMutation.mutate()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white hover:bg-mavora-bright disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {sweepMutation.isPending ? "Running Sweep..." : "Run Automation Sweep"}
          </button>
          <button
            type="button"
            onClick={() => void invalidateAll()}
            aria-label="Refresh integrations"
            className="inline-flex cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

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

      {/* Provider Cards + Config Form */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-2.5 lg:col-span-1">
          {PROVIDERS.map((p) => {
            const activeCfg = configs.find((c) => c.provider === p.key);
            const selected = selectedProvider === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => loadProviderIntoForm(p.key, branchScoped)}
                className={`w-full cursor-pointer rounded-2xl border p-4 text-left transition ${
                  selected
                    ? "border-mavora-blue bg-blue-50/40"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-mavora-navy">{p.title}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      activeCfg?.isEnabled
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {activeCfg?.isEnabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">{p.description}</p>
              </button>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveConfigMutation.mutate();
          }}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-mavora-navy">
              Provider Settings: {selectedProvider}
            </div>
            {activeBranchId && (
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={branchScoped}
                  onChange={(e) => setBranchScoped(e.target.checked)}
                />
                Scope to active branch
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Display Name
              </label>
              <input
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Environment
              </label>
              <select
                value={environment}
                onChange={(e) =>
                  setEnvironment(e.target.value === "production" ? "production" : "sandbox")
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="sandbox">Sandbox</option>
                <option value="production">Production</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
              />
              Enable integration
            </label>

            <label className="inline-flex cursor-pointer items-center gap-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={credentialsConfigured}
                onChange={(e) => setCredentialsConfigured(e.target.checked)}
              />
              Live credentials configured
            </label>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Provider Settings (JSON)
            </label>
            <textarea
              rows={4}
              value={settingsJson}
              onChange={(e) => setSettingsJson(e.target.value)}
              className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saveConfigMutation.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white hover:bg-mavora-bright disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saveConfigMutation.isPending ? "Saving..." : "Save Configuration"}
            </button>
          </div>
        </form>
      </div>

      {/* Dispatch Test / Alert + Logs */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            dispatchMutation.mutate();
          }}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5"
        >
          <div className="text-xs font-bold text-mavora-navy">Dispatch Alert / Message</div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              value={dispatchForm.channel}
              onChange={(e) =>
                setDispatchForm({
                  ...dispatchForm,
                  channel: e.target.value as typeof dispatchForm.channel,
                })
              }
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="in_app">In-App Inbox</option>
              <option value="sms">SMS</option>
              <option value="email">Email</option>
              <option value="whatsapp">WhatsApp</option>
            </select>

            <input
              required
              placeholder="Recipient (phone, email, or member/ref)"
              value={dispatchForm.recipient}
              onChange={(e) => setDispatchForm({ ...dispatchForm, recipient: e.target.value })}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <input
            placeholder="Subject (optional)"
            value={dispatchForm.subject}
            onChange={(e) => setDispatchForm({ ...dispatchForm, subject: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />

          <textarea
            required
            rows={2}
            placeholder="Notification message body..."
            value={dispatchForm.body}
            onChange={(e) => setDispatchForm({ ...dispatchForm, body: e.target.value })}
            className="w-full rounded-xl border border-slate-300 p-3 text-xs"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={dispatchMutation.isPending}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white hover:opacity-95 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {dispatchMutation.isPending ? "Dispatching..." : "Dispatch"}
            </button>
          </div>
        </form>

        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div>
            <div className="text-xs font-bold text-mavora-navy">
              Recent Daraja Callback Logs ({callbacks.length})
            </div>
            <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs">
              {callbacks.length === 0 ? (
                <div className="text-slate-400">No callback logs recorded yet.</div>
              ) : (
                callbacks.map((cb) => (
                  <div
                    key={cb.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <span className="font-mono text-[11px]">{cb.externalRef}</span>
                    <span className="font-bold text-mavora-navy">{cb.verificationStatus}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-mavora-navy">
              Recent Dispatch Logs ({dispatchLogs.length})
            </div>
            <div className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs">
              {dispatchLogs.length === 0 ? (
                <div className="text-slate-400">No notification dispatches yet.</div>
              ) : (
                dispatchLogs.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <span className="truncate pr-2 font-semibold text-slate-700">
                      [{d.channel}] {d.recipient} — {d.body}
                    </span>
                    <span className="shrink-0 rounded bg-slate-200 px-2 py-0.5 text-[10px] font-bold">
                      {d.status}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}