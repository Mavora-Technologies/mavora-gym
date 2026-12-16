"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Truck,
  PackageCheck,
  Receipt,
  FilePlus2,
  CheckCircle2,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

export default function ProcurementOpsPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";

  // Supplier form state
  const [supplierName, setSupplierName] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("net_14");

  // Purchase Order form state
  const [poSupplierId, setPoSupplierId] = useState("");
  const [poProductId, setPoProductId] = useState("");
  const [poQty, setPoQty] = useState("1");
  const [poUnitCostKes, setPoUnitCostKes] = useState("");
  const [poNotes, setPoNotes] = useState("");

  // GRN form state
  const [selectedPoId, setSelectedPoId] = useState("");
  const [receivedRef, setReceivedRef] = useState("");

  // Expense form state
  const [expenseCategory, setExpenseCategory] = useState("rent");
  const [expenseDescription, setExpenseDescription] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expensePayee, setExpensePayee] = useState("");

  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  const overviewQuery = useQuery({
    queryKey: ["procurement-ops", "overview", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const qs = activeBranchId
        ? `?branchId=${encodeURIComponent(activeBranchId)}`
        : "";
      const res = await apiRequest<{ success: boolean; data: any }>(
        `/procurement/overview${qs}`
      );
      return res?.data ?? null;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["procurement-ops", "products", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data: any }>("/products");
      const raw = res?.data;
      if (Array.isArray(raw)) return raw;
      if (Array.isArray(raw?.items)) return raw.items;
      if (Array.isArray(raw?.products)) return raw.products;
      return [];
    },
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["procurement-ops"] });
    await queryClient.invalidateQueries({ queryKey: ["products"] });
    await queryClient.invalidateQueries({ queryKey: ["inventory"] });
  };

  const supplierMutation = useMutation({
    mutationFn: async () =>
      apiRequest("/procurement/suppliers", {
        method: "POST",
        body: JSON.stringify({
          branchId: activeBranchId || null,
          name: supplierName.trim(),
          phone: supplierPhone.trim() || undefined,
          contactPerson: contactPerson.trim() || undefined,
          paymentTerms,
        }),
      }),
    onSuccess: async () => {
      setSupplierName("");
      setSupplierPhone("");
      setContactPerson("");
      setFeedback({ type: "ok", text: "Supplier saved to database." });
      await invalidateAll();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to add supplier.",
      });
    },
  });

  const poMutation = useMutation({
    mutationFn: async () => {
      const qty = Math.max(1, parseInt(poQty, 10) || 1);
      const unitCostCents = Math.max(0, Math.round((Number(poUnitCostKes) || 0) * 100));
      return apiRequest("/procurement/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          branchId: activeBranchId || null,
          supplierId: poSupplierId,
          notes: poNotes.trim() || undefined,
          items: [
            {
              productId: poProductId,
              orderedQty: qty,
              unitCostCents,
            },
          ],
        }),
      });
    },
    onSuccess: async () => {
      setPoQty("1");
      setPoUnitCostKes("");
      setPoNotes("");
      setFeedback({
        type: "ok",
        text: "Purchase order created (stock updates only when goods are received via GRN).",
      });
      await invalidateAll();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text:
          err instanceof ApiClientError
            ? err.message
            : "Failed to create purchase order.",
      });
    },
  });

  const grnMutation = useMutation({
    mutationFn: async () =>
      apiRequest("/procurement/receive-goods", {
        method: "POST",
        body: JSON.stringify({
          purchaseOrderId: selectedPoId,
          receivedRef: receivedRef.trim(),
          branchId: activeBranchId || null,
        }),
      }),
    onSuccess: async () => {
      setReceivedRef("");
      setFeedback({
        type: "ok",
        text: "Goods received (GRN) recorded and inventory stock updated.",
      });
      await invalidateAll();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to receive goods.",
      });
    },
  });

  const expenseMutation = useMutation({
    mutationFn: async () =>
      apiRequest("/procurement/expenses", {
        method: "POST",
        body: JSON.stringify({
          branchId: activeBranchId || null,
          category: expenseCategory,
          description: expenseDescription.trim(),
          amount: Number(expenseAmount),
          payee: expensePayee.trim() || undefined,
        }),
      }),
    onSuccess: async () => {
      setExpenseDescription("");
      setExpenseAmount("");
      setExpensePayee("");
      setFeedback({ type: "ok", text: "Expense submitted for approval." });
      await invalidateAll();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to submit expense.",
      });
    },
  });

  const reviewExpenseMutation = useMutation({
    mutationFn: async ({
      id,
      decision,
    }: {
      id: string;
      decision: "approved" | "rejected";
    }) =>
      apiRequest(`/procurement/expenses/${id}/review`, {
        method: "PATCH",
        body: JSON.stringify({ decision }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Expense review status updated." });
      await invalidateAll();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to review expense.",
      });
    },
  });

  const data = overviewQuery.data;
  const suppliersList: any[] = data?.suppliers ?? [];
  const poList: any[] = data?.purchaseOrders ?? [];
  const grnList: any[] = data?.goodsReceivedNotes ?? [];
  const expensesList: any[] = data?.expenses ?? [];
  const productsList: any[] = productsQuery.data ?? [];
  const totals = data?.totals;

  const formatKes = (cents: number) =>
    `KES ${(Number(cents || 0) / 100).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Suppliers</div>
          <div className="mt-1 text-2xl font-black text-mavora-navy">
            {totals?.supplierCount ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">Open POs</div>
          <div className="mt-1 text-2xl font-black text-mavora-blue">
            {totals?.openPurchaseOrders ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Approved Expenses
          </div>
          <div className="mt-1 text-2xl font-black text-emerald-700">
            {formatKes(totals?.approvedExpensesCents ?? 0)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-bold uppercase text-slate-400">
            Pending Expenses
          </div>
          <div className="mt-1 text-2xl font-black text-amber-600">
            {formatKes(totals?.pendingExpensesCents ?? 0)}
          </div>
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

      {overviewQuery.isLoading ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-6 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading procurement & expenses...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Column: Supplier, Purchase Order, GRN */}
            <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!supplierName.trim()) return;
                  supplierMutation.mutate();
                }}
                className="space-y-3"
              >
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
                  <Truck className="h-4 w-4 text-mavora-blue" /> Add Supplier
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={supplierName}
                    onChange={(e) => setSupplierName(e.target.value)}
                    placeholder="Supplier business name"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                  <input
                    type="text"
                    value={supplierPhone}
                    onChange={(e) => setSupplierPhone(e.target.value)}
                    placeholder="Phone (+2547...)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="Contact person"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                  <select
                    value={paymentTerms}
                    onChange={(e) => setPaymentTerms(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="cash_on_delivery">Cash on Delivery</option>
                    <option value="net_7">Net 7 Days</option>
                    <option value="net_14">Net 14 Days</option>
                    <option value="net_30">Net 30 Days</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={supplierMutation.isPending}
                  className="rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {supplierMutation.isPending ? "Saving..." : "Save Supplier"}
                </button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!poSupplierId || !poProductId) return;
                  poMutation.mutate();
                }}
                className="space-y-3 border-t border-slate-100 pt-4"
              >
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
                  <FilePlus2 className="h-4 w-4 text-mavora-blue" /> Create Purchase Order
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={poSupplierId}
                    onChange={(e) => setPoSupplierId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    required
                  >
                    <option value="">Select Supplier...</option>
                    {suppliersList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={poProductId}
                    onChange={(e) => setPoProductId(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                    required
                  >
                    <option value="">Select Product...</option>
                    {productsList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name || p.title || p.sku || p.id.slice(0, 8)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={poQty}
                    onChange={(e) => setPoQty(e.target.value)}
                    placeholder="Ordered quantity"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={poUnitCostKes}
                    onChange={(e) => setPoUnitCostKes(e.target.value)}
                    placeholder="Unit cost (KES)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                </div>
                <input
                  type="text"
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="PO notes (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <button
                  type="submit"
                  disabled={poMutation.isPending || !poSupplierId || !poProductId}
                  className="rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {poMutation.isPending ? "Creating PO..." : "Create Purchase Order"}
                </button>
              </form>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!selectedPoId || !receivedRef.trim()) return;
                  grnMutation.mutate();
                }}
                className="space-y-3 border-t border-slate-100 pt-4"
              >
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
                  <PackageCheck className="h-4 w-4 text-mavora-teal" /> Receive Goods (GRN)
                </h3>
                <select
                  value={selectedPoId}
                  onChange={(e) => setSelectedPoId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">Select Purchase Order...</option>
                  {poList.map((po) => (
                    <option key={po.id} value={po.id}>
                      {po.poNumber} ({po.status}) — {formatKes(po.totalAmountCents ?? 0)}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={receivedRef}
                  onChange={(e) => setReceivedRef(e.target.value)}
                  placeholder="Unique delivery / GRN reference"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  required
                />
                <button
                  type="submit"
                  disabled={grnMutation.isPending || !selectedPoId}
                  className="rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {grnMutation.isPending ? "Receiving..." : "Confirm Goods Received"}
                </button>
              </form>
            </div>

            {/* Right Column: Expenses & Approvals */}
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!expenseDescription.trim() || !expenseAmount) return;
                  expenseMutation.mutate();
                }}
                className="space-y-3"
              >
                <h3 className="flex items-center gap-1.5 text-sm font-bold text-mavora-navy">
                  <Receipt className="h-4 w-4 text-mavora-blue" /> Submit Operational Expense
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    value={expenseCategory}
                    onChange={(e) => setExpenseCategory(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="rent">Rent</option>
                    <option value="utilities">Utilities / Power / Water</option>
                    <option value="equipment_maintenance">Equipment Maintenance</option>
                    <option value="cleaning">Cleaning</option>
                    <option value="marketing">Marketing</option>
                    <option value="other">Other</option>
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={expenseAmount}
                    onChange={(e) => setExpenseAmount(e.target.value)}
                    placeholder="Amount (KES)"
                    className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    required
                  />
                </div>
                <input
                  type="text"
                  value={expensePayee}
                  onChange={(e) => setExpensePayee(e.target.value)}
                  placeholder="Payee / Landlord / Utility provider (optional)"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  placeholder="Expense description..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  required
                />
                <button
                  type="submit"
                  disabled={expenseMutation.isPending}
                  className="rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-50"
                >
                  {expenseMutation.isPending ? "Submitting..." : "Submit Expense"}
                </button>
              </form>

              <div className="max-h-72 space-y-2 overflow-y-auto border-t border-slate-100 pt-3">
                <div className="text-[11px] font-bold uppercase text-slate-400">
                  Recorded Expenses ({expensesList.length})
                </div>
                {expensesList.length === 0 ? (
                  <p className="text-xs text-slate-400">No expenses recorded yet.</p>
                ) : (
                  expensesList.map((exp) => (
                    <div
                      key={exp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs"
                    >
                      <div>
                        <span className="font-bold uppercase text-mavora-navy">
                          {exp.category}
                        </span>
                        <span className="ml-2 text-slate-600">{exp.description}</span>
                        {exp.payee && (
                          <span className="ml-2 text-slate-400">({exp.payee})</span>
                        )}
                        <span className="ml-2 font-mono font-bold text-slate-800">
                          {formatKes(exp.amountCents ?? 0)}
                        </span>
                      </div>
                      {exp.approvalStatus === "pending_approval" ? (
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              reviewExpenseMutation.mutate({
                                id: exp.id,
                                decision: "approved",
                              })
                            }
                            className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              reviewExpenseMutation.mutate({
                                id: exp.id,
                                decision: "rejected",
                              })
                            }
                            className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-slate-700">
                          {exp.approvalStatus}
                        </span>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Persisted Suppliers, Purchase Orders & GRNs */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h4 className="mb-3 text-xs font-bold uppercase text-slate-500">
                Suppliers ({suppliersList.length})
              </h4>
              {suppliersList.length === 0 ? (
                <p className="text-xs text-slate-400">No suppliers recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {suppliersList.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 p-2.5"
                    >
                      <div className="font-bold text-mavora-navy">{s.name}</div>
                      <div className="text-slate-500">
                        {s.phone || "No phone"} · Terms: {s.paymentTerms || "net_14"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h4 className="mb-3 text-xs font-bold uppercase text-slate-500">
                Purchase Orders ({poList.length})
              </h4>
              {poList.length === 0 ? (
                <p className="text-xs text-slate-400">No purchase orders yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {poList.map((po) => (
                    <div
                      key={po.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 p-2.5"
                    >
                      <div>
                        <div className="font-mono font-bold text-mavora-navy">
                          {po.poNumber}
                        </div>
                        <div className="text-slate-600">
                          {formatKes(po.totalAmountCents ?? 0)}
                        </div>
                      </div>
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-mavora-blue">
                        {po.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h4 className="mb-3 text-xs font-bold uppercase text-slate-500">
                Goods Received Notes ({grnList.length})
              </h4>
              {grnList.length === 0 ? (
                <p className="text-xs text-slate-400">No goods received yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {grnList.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 p-2.5"
                    >
                      <div className="font-mono font-bold text-mavora-navy">
                        {g.grnNumber}
                      </div>
                      <div className="text-slate-500">Ref: {g.receivedRef}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}