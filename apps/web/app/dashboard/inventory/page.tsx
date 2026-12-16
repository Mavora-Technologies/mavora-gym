"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Truck,
  PackageCheck,
  CheckCircle2,
  AlertCircle,
  Plus,
  Eye,
  Pencil,
  Trash2,
  Upload,
  X,
  Package,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const INV_SYNC_CHANNEL = "mavora-gym-inventory-sync";

interface RetailProduct {
  id: string;
  tenantId?: string;
  branchId?: string;
  sku: string;
  name: string;
  category?: string;
  brand?: string | null;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  currentStock: number;
  isLowStock?: boolean;
  imageUrl?: string | null;
}

interface SupplierItem {
  id: string;
  tenantId?: string;
  name: string;
  contactPerson?: string | null;
  phone: string;
  email?: string | null;
  paymentTermsDays?: number;
}

interface PurchaseOrderItem {
  id: string;
  tenantId?: string;
  poNumber: string;
  supplierId?: string;
  supplierName: string;
  branchId?: string;
  totalCost: number;
  status: string;
  notes?: string | null;
  items?: Array<{
    id: string;
    productId?: string;
    productName?: string;
    quantityOrdered: number;
    unitCost: number;
    remainingToReceive: number;
  }>;
}

async function readImageFileAsDataUrl(file: File, maxDim = 640): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      if (!raw) return reject(new Error("Could not read image file."));

      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(raw);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => resolve(raw);
      img.src = raw;
    };
    reader.onerror = () => reject(new Error("Failed to load image."));
    reader.readAsDataURL(file);
  });
}

function ProductThumbnail({
  product,
  sizeClass = "h-11 w-11",
}: {
  product: { name: string; imageUrl?: string | null };
  sizeClass?: string;
}) {
  const [srcIndex, setSrcIndex] = useState(0);
  const [failed, setFailed] = useState(false);

  const candidates = React.useMemo(() => {
    const list: string[] = [];
    if (product.imageUrl?.trim()) list.push(product.imageUrl.trim());
    const clean = product.name.trim();
    if (clean) {
      list.push(`/${clean}.jpg`);
      list.push(`/${encodeURIComponent(clean)}.jpg`);
    }
    return Array.from(new Set(list));
  }, [product.name, product.imageUrl]);

  useEffect(() => {
    setSrcIndex(0);
    setFailed(false);
  }, [product.name, product.imageUrl]);

  if (failed || !candidates[srcIndex]) {
    return (
      <div
        className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400`}
      >
        <Package className="h-4 w-4" />
      </div>
    );
  }

  return (
    <img
      src={candidates[srcIndex]}
      alt={product.name}
      onError={() => {
        if (srcIndex + 1 < candidates.length) {
          setSrcIndex((i) => i + 1);
        } else {
          setFailed(true);
        }
      }}
      className={`${sizeClass} shrink-0 rounded-lg border border-slate-200 bg-slate-100 object-cover`}
    />
  );
}

export default function InventoryAndProcurementPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId } = useAuth();
  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";

  const [tab, setTab] = useState<"products" | "movements" | "suppliers" | "procurement">("products");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Add Product Form State
  const [prodForm, setProdForm] = useState({
    sku: "",
    name: "",
    category: "Supplements",
    brand: "",
    costPrice: "0",
    sellingPrice: "0",
    reorderLevel: "5",
    openingStock: "0",
    imageUrl: "",
  });

  // Supplier Form State
  const [supplierForm, setSupplierForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    paymentTermsDays: "14",
  });

  // Purchase Order Form State
  const [poForm, setPoForm] = useState({
    supplierId: "",
    productId: "",
    quantityOrdered: "10",
    unitCost: "1000",
    notes: "",
  });

  // Inspect / Edit / Delete modals
  const [inspectProduct, setInspectProduct] = useState<RetailProduct | null>(null);
  const [editProduct, setEditProduct] = useState<RetailProduct | null>(null);
  const [editProdForm, setEditProdForm] = useState({
    sku: "",
    name: "",
    category: "",
    brand: "",
    costPrice: "0",
    sellingPrice: "0",
    reorderLevel: "5",
    imageUrl: "",
  });

  const [editSupplier, setEditSupplier] = useState<SupplierItem | null>(null);
  const [editSupplierForm, setEditSupplierForm] = useState({
    name: "",
    contactPerson: "",
    phone: "",
    email: "",
    paymentTermsDays: "14",
  });

  const [inspectPo, setInspectPo] = useState<PurchaseOrderItem | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    kind: "product" | "supplier" | "po";
    id: string;
    label: string;
  } | null>(null);

  const branchQuery = activeBranchId ? `?branchId=${encodeURIComponent(activeBranchId)}` : "";

  const productsQuery = useQuery({
    queryKey: ["inv-products", tenantId, activeBranchId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data: RetailProduct[] }>(
        `/inventory/products${branchQuery}`
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      return list.filter(
        (p) =>
          (!p.tenantId || p.tenantId === tenantId) &&
          (!activeBranchId || !p.branchId || p.branchId === activeBranchId)
      );
    },
  });

  const movementsQuery = useQuery({
    queryKey: ["inv-movements", tenantId, activeBranchId],
    enabled: tab === "movements" && Boolean(tenantId),
    queryFn: () =>
      apiRequest<{ success: boolean; data: any[] }>(`/inventory/movements${branchQuery}`),
  });

  const suppliersQuery = useQuery({
    queryKey: ["inv-suppliers", tenantId],
    enabled: Boolean(tenantId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data: SupplierItem[] }>(
        "/inventory/suppliers"
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      return list.filter((s) => !s.tenantId || s.tenantId === tenantId);
    },
  });

  const posQuery = useQuery({
    queryKey: ["inv-pos", tenantId, activeBranchId],
    enabled: tab === "procurement" && Boolean(tenantId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data: PurchaseOrderItem[] }>(
        `/inventory/purchase-orders${branchQuery}`
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      return list.filter(
        (po) =>
          (!po.tenantId || po.tenantId === tenantId) &&
          (!activeBranchId || !po.branchId || po.branchId === activeBranchId)
      );
    },
  });

  const invalidateAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["inv-products", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["inv-movements", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["inv-suppliers", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["inv-pos", tenantId] }),
      queryClient.invalidateQueries({ queryKey: ["gym-pos", "products", tenantId] }),
    ]);
  }, [queryClient, tenantId]);

  const broadcastSync = useCallback(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(INV_SYNC_CHANNEL);
    ch.postMessage({ type: "INVENTORY_UPDATED", tenantId, branchId: activeBranchId || null });
    ch.close();
  }, [tenantId, activeBranchId]);

  useEffect(() => {
    if (!tenantId || typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    const ch = new BroadcastChannel(INV_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      if (ev.data?.tenantId === tenantId) {
        void invalidateAll();
      }
    };
    return () => ch.close();
  }, [tenantId, invalidateAll]);

  const handleImageChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFeedback({ type: "err", text: "Please select a valid image file (JPG, PNG, WebP)." });
      return;
    }
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      onLoaded(dataUrl);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        type: "err",
        text: (err as Error).message || "Could not process selected image.",
      });
    }
  };

  const createProdMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inventory/products", {
        method: "POST",
        body: JSON.stringify({
          sku: prodForm.sku.trim(),
          name: prodForm.name.trim(),
          category: prodForm.category.trim() || "Supplements",
          brand: prodForm.brand.trim() || null,
          branchId: activeBranchId || profile?.branches?.[0]?.id,
          costPrice: Number(prodForm.costPrice),
          sellingPrice: Number(prodForm.sellingPrice),
          reorderLevel: Number(prodForm.reorderLevel),
          openingStock: Number(prodForm.openingStock),
          imageUrl: prodForm.imageUrl || undefined,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Retail product added to catalogue." });
      setProdForm({
        sku: "",
        name: "",
        category: "Supplements",
        brand: "",
        costPrice: "0",
        sellingPrice: "0",
        reorderLevel: "5",
        openingStock: "0",
        imageUrl: "",
      });
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to add product",
      }),
  });

  const updateProdMutation = useMutation({
    mutationFn: async () => {
      if (!editProduct) return;
      return apiRequest(`/inventory/products/${editProduct.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          sku: editProdForm.sku.trim(),
          name: editProdForm.name.trim(),
          category: editProdForm.category.trim() || "Supplements",
          brand: editProdForm.brand.trim() || null,
          costPrice: Number(editProdForm.costPrice),
          sellingPrice: Number(editProdForm.sellingPrice),
          reorderLevel: Number(editProdForm.reorderLevel),
          imageUrl: editProdForm.imageUrl || null,
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Product details updated." });
      setEditProduct(null);
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update product",
      }),
  });

  const createSupplierMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inventory/suppliers", {
        method: "POST",
        body: JSON.stringify({
          name: supplierForm.name.trim(),
          contactPerson: supplierForm.contactPerson.trim() || null,
          phone: supplierForm.phone.trim(),
          email: supplierForm.email.trim() || null,
          paymentTermsDays: Number(supplierForm.paymentTermsDays || 14),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Supplier registered." });
      setSupplierForm({
        name: "",
        contactPerson: "",
        phone: "",
        email: "",
        paymentTermsDays: "14",
      });
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to register supplier",
      }),
  });

  const updateSupplierMutation = useMutation({
    mutationFn: async () => {
      if (!editSupplier) return;
      return apiRequest(`/inventory/suppliers/${editSupplier.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editSupplierForm.name.trim(),
          contactPerson: editSupplierForm.contactPerson.trim() || null,
          phone: editSupplierForm.phone.trim(),
          email: editSupplierForm.email.trim() || null,
          paymentTermsDays: Number(editSupplierForm.paymentTermsDays || 14),
        }),
      });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Supplier updated." });
      setEditSupplier(null);
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to update supplier",
      }),
  });

  const createPoMutation = useMutation({
    mutationFn: () =>
      apiRequest("/inventory/purchase-orders", {
        method: "POST",
        body: JSON.stringify({
          branchId: activeBranchId || profile?.branches?.[0]?.id,
          supplierId: poForm.supplierId,
          notes: poForm.notes.trim() || null,
          items: [
            {
              productId: poForm.productId,
              quantityOrdered: Number(poForm.quantityOrdered),
              unitCost: Number(poForm.unitCost),
            },
          ],
        }),
      }),
    onSuccess: async () => {
      setFeedback({
        type: "ok",
        text: "Purchase Order created. Stock will update only when Goods Receiving (GRN) is recorded.",
      });
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Failed to create purchase order",
      }),
  });

  const receivePoMutation = useMutation({
    mutationFn: (po: PurchaseOrderItem) =>
      apiRequest(`/inventory/purchase-orders/${po.id}/receive`, {
        method: "POST",
        body: JSON.stringify({
          items: (po.items ?? [])
            .filter((i) => i.remainingToReceive > 0)
            .map((i) => ({
              purchaseOrderItemId: i.id,
              quantityReceivedNow: i.remainingToReceive,
            })),
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Goods Received Note (GRN) posted and branch stock updated." });
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "GRN failed",
      }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (target: { kind: "product" | "supplier" | "po"; id: string }) => {
      const endpoint =
        target.kind === "product"
          ? `/inventory/products/${target.id}`
          : target.kind === "supplier"
          ? `/inventory/suppliers/${target.id}`
          : `/inventory/purchase-orders/${target.id}`;
      return apiRequest(endpoint, { method: "DELETE" });
    },
    onSuccess: async () => {
      setFeedback({ type: "ok", text: "Record deleted." });
      setDeleteConfirm(null);
      broadcastSync();
      await invalidateAll();
    },
    onError: (err) =>
      setFeedback({
        type: "err",
        text: err instanceof ApiClientError ? err.message : "Could not delete record",
      }),
  });

  const openEditProduct = (p: RetailProduct) => {
    setEditProduct(p);
    setEditProdForm({
      sku: p.sku || "",
      name: p.name || "",
      category: p.category || "Supplements",
      brand: p.brand || "",
      costPrice: String(p.costPrice ?? 0),
      sellingPrice: String(p.sellingPrice ?? 0),
      reorderLevel: String(p.reorderLevel ?? 5),
      imageUrl: p.imageUrl || "",
    });
  };

  const openEditSupplier = (s: SupplierItem) => {
    setEditSupplier(s);
    setEditSupplierForm({
      name: s.name || "",
      contactPerson: s.contactPerson || "",
      phone: s.phone || "",
      email: s.email || "",
      paymentTermsDays: String(s.paymentTermsDays ?? 14),
    });
  };

  const products = productsQuery.data ?? [];
  const suppliers = suppliersQuery.data ?? [];
  const pos = posQuery.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-mavora-navy">
            Retail Inventory, Suppliers &amp; Procurement
          </h2>
          <p className="text-sm text-slate-500">
            Manage gym supplements &amp; gear, immutable stock movements, purchase orders, and GRN receiving.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
          {[
            { id: "products", label: "Products & Stock" },
            { id: "movements", label: "Stock Ledger" },
            { id: "suppliers", label: "Suppliers" },
            { id: "procurement", label: "POs & Receiving" },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold ${
                tab === t.id ? "bg-mavora-blue text-white" : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss"
            className="cursor-pointer rounded p-1 hover:bg-black/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* TAB 1: PRODUCTS & STOCK */}
      {tab === "products" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createProdMutation.mutate();
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="text-xs font-bold text-mavora-navy">
              Add Retail Product{" "}
              <span className="font-normal text-slate-500">
                (<span className="font-semibold text-rose-600">*</span> required)
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  SKU Code <span className="text-rose-600">*</span>
                </label>
                <input
                  required
                  placeholder="e.g. WHEY-2KG"
                  value={prodForm.sku}
                  onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Product Name <span className="text-rose-600">*</span>
                </label>
                <input
                  required
                  placeholder="e.g. Gold Whey Protein 2kg"
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Category
                </label>
                <input
                  placeholder="e.g. Supplements, Gear"
                  value={prodForm.category}
                  onChange={(e) => setProdForm({ ...prodForm, category: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Cost Price ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Unit purchase cost"
                  value={prodForm.costPrice}
                  onChange={(e) => setProdForm({ ...prodForm, costPrice: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Selling Price ({currency}) <span className="text-rose-600">*</span>
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Customer retail price"
                  value={prodForm.sellingPrice}
                  onChange={(e) => setProdForm({ ...prodForm, sellingPrice: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Reorder Alert Level
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="Low-stock threshold"
                  value={prodForm.reorderLevel}
                  onChange={(e) => setProdForm({ ...prodForm, reorderLevel: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Opening Stock (Units)
                </label>
                <input
                  type="number"
                  min={0}
                  placeholder="Initial count on hand"
                  value={prodForm.openingStock}
                  onChange={(e) => setProdForm({ ...prodForm, openingStock: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              {/* Upload Product Image */}
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                  Product Image (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <label className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-mavora-blue hover:bg-blue-50/40">
                    <Upload className="h-3.5 w-3.5 text-mavora-blue" />
                    <span className="truncate">
                      {prodForm.imageUrl ? "Change Photo" : "Upload Photo"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) =>
                        void handleImageChange(e, (url) =>
                          setProdForm((prev) => ({ ...prev, imageUrl: url }))
                        )
                      }
                      className="hidden"
                    />
                  </label>
                  {prodForm.imageUrl && (
                    <>
                      <img
                        src={prodForm.imageUrl}
                        alt="Preview"
                        className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => setProdForm((prev) => ({ ...prev, imageUrl: "" }))}
                        aria-label="Remove uploaded image"
                        className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={createProdMutation.isPending}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white hover:bg-mavora-bright"
              >
                <Plus className="h-3.5 w-3.5" />
                {createProdMutation.isPending ? "Saving..." : "Add Product"}
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Selling Price</th>
                  <th className="px-4 py-3">On Hand</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      No retail products in this branch yet.
                    </td>
                  </tr>
                ) : (
                  products.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <ProductThumbnail product={p} />
                          <div>
                            <div className="font-semibold text-mavora-navy">{p.name}</div>
                            {p.brand && <div className="text-[11px] text-slate-400">{p.brand}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold">{p.sku}</td>
                      <td className="px-4 py-3">{p.category}</td>
                      <td className="px-4 py-3 font-semibold">
                        {currency} {Number(p.sellingPrice).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-bold">{p.currentStock}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            p.isLowStock
                              ? "bg-amber-100 text-amber-800"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {p.isLowStock ? "Low Stock" : "Healthy"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInspectProduct(p)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5 text-mavora-blue" /> Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-mavora-navy hover:bg-slate-50"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteConfirm({ kind: "product", id: p.id, label: p.name })
                            }
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: STOCK LEDGER */}
      {tab === "movements" && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Delta</th>
                <th className="px-4 py-3">Balance After</th>
                <th className="px-4 py-3">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(movementsQuery.data?.data ?? []).map((m: any) => (
                <tr key={m.id}>
                  <td className="px-4 py-3">{new Date(m.createdAt).toLocaleString()}</td>
                  <td className="px-4 py-3 font-semibold text-mavora-navy">
                    {m.productName} ({m.sku})
                  </td>
                  <td className="px-4 py-3 font-mono">{m.movementType}</td>
                  <td
                    className={`px-4 py-3 font-bold ${
                      m.quantityDelta > 0 ? "text-emerald-700" : "text-red-700"
                    }`}
                  >
                    {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                  </td>
                  <td className="px-4 py-3 font-semibold">{m.balanceAfter}</td>
                  <td className="px-4 py-3 text-slate-500">{m.reason || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 3: SUPPLIERS */}
      {tab === "suppliers" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createSupplierMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Supplier Name <span className="text-rose-600">*</span>
              </label>
              <input
                required
                placeholder="Company or vendor name"
                value={supplierForm.name}
                onChange={(e) => setSupplierForm({ ...supplierForm, name: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Contact Person
              </label>
              <input
                placeholder="Sales rep or manager"
                value={supplierForm.contactPerson}
                onChange={(e) =>
                  setSupplierForm({ ...supplierForm, contactPerson: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Phone Number <span className="text-rose-600">*</span>
              </label>
              <input
                required
                placeholder="e.g. +254 7XX XXX XXX"
                value={supplierForm.phone}
                onChange={(e) => setSupplierForm({ ...supplierForm, phone: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Email Address
              </label>
              <input
                type="email"
                placeholder="orders@supplier.com"
                value={supplierForm.email}
                onChange={(e) => setSupplierForm({ ...supplierForm, email: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white hover:bg-mavora-bright"
              >
                <Truck className="h-3.5 w-3.5" /> Add Supplier
              </button>
            </div>
          </form>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3">Contact</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Terms</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {suppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-semibold text-mavora-navy">{s.name}</td>
                    <td className="px-4 py-3">{s.contactPerson || "—"}</td>
                    <td className="px-4 py-3">{s.phone}</td>
                    <td className="px-4 py-3">Net {s.paymentTermsDays ?? 14} days</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditSupplier(s)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-mavora-navy hover:bg-slate-50"
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteConfirm({ kind: "supplier", id: s.id, label: s.name })
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: POs & RECEIVING */}
      {tab === "procurement" && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createPoMutation.mutate();
            }}
            className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
          >
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Supplier <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={poForm.supplierId}
                onChange={(e) => setPoForm({ ...poForm, supplierId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select Supplier</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Product <span className="text-rose-600">*</span>
              </label>
              <select
                required
                value={poForm.productId}
                onChange={(e) => setPoForm({ ...poForm, productId: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Select Product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Quantity Ordered <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={1}
                placeholder="Units to order"
                value={poForm.quantityOrdered}
                onChange={(e) => setPoForm({ ...poForm, quantityOrdered: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-700">
                Unit Cost ({currency}) <span className="text-rose-600">*</span>
              </label>
              <input
                required
                type="number"
                min={0}
                step="0.01"
                placeholder="Cost per unit"
                value={poForm.unitCost}
                onChange={(e) => setPoForm({ ...poForm, unitCost: e.target.value })}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>

            <div className="flex items-end">
              <button
                type="submit"
                disabled={createPoMutation.isPending}
                className="inline-flex w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-mavora-blue px-4 py-2 text-xs font-semibold text-white hover:bg-mavora-bright"
              >
                <Boxes className="h-3.5 w-3.5" /> Issue PO
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {pos.map((po) => (
              <div
                key={po.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs"
              >
                <div>
                  <div className="font-mono font-bold text-mavora-navy">
                    {po.poNumber} — {po.supplierName}
                  </div>
                  <div className="text-slate-500">
                    Total: {currency} {Number(po.totalCost).toLocaleString()} • Status:{" "}
                    <strong className="uppercase">{po.status}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setInspectPo(po)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Eye className="h-3.5 w-3.5 text-mavora-blue" /> Inspect
                  </button>
                  {po.status !== "received" && po.status !== "cancelled" && (
                    <button
                      type="button"
                      onClick={() => receivePoMutation.mutate(po)}
                      disabled={receivePoMutation.isPending}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-700"
                    >
                      <PackageCheck className="h-3.5 w-3.5" /> Receive Goods (GRN)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteConfirm({ kind: "po", id: po.id, label: po.poNumber })}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* INSPECT PRODUCT MODAL */}
      {inspectProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-mavora-navy">Product Details</h3>
              <button
                type="button"
                onClick={() => setInspectProduct(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              <ProductThumbnail product={inspectProduct} sizeClass="h-16 w-16" />
              <div>
                <div className="text-sm font-bold text-mavora-navy">{inspectProduct.name}</div>
                <div className="font-mono text-xs text-slate-500">{inspectProduct.sku}</div>
                <div className="text-xs text-slate-500">
                  {inspectProduct.category || "Retail"}
                  {inspectProduct.brand ? ` • ${inspectProduct.brand}` : ""}
                </div>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Cost Price</dt>
                <dd className="font-mono font-bold text-slate-700">
                  {currency} {Number(inspectProduct.costPrice ?? 0).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Selling Price</dt>
                <dd className="font-mono font-bold text-mavora-blue">
                  {currency} {Number(inspectProduct.sellingPrice ?? 0).toLocaleString()}
                </dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Stock On Hand</dt>
                <dd className="font-bold text-mavora-navy">{inspectProduct.currentStock}</dd>
              </div>
              <div>
                <dt className="text-[10px] font-bold uppercase text-slate-400">Reorder Level</dt>
                <dd className="font-semibold text-slate-700">{inspectProduct.reorderLevel}</dd>
              </div>
            </dl>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectProduct(null)}
                className="cursor-pointer rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* EDIT PRODUCT MODAL */}
      {editProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateProdMutation.mutate();
            }}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-mavora-navy">Edit Product</h3>
              <button
                type="button"
                onClick={() => setEditProduct(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">SKU *</label>
                <input
                  required
                  value={editProdForm.sku}
                  onChange={(e) => setEditProdForm({ ...editProdForm, sku: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Name *</label>
                <input
                  required
                  value={editProdForm.name}
                  onChange={(e) => setEditProdForm({ ...editProdForm, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Category</label>
                <input
                  value={editProdForm.category}
                  onChange={(e) => setEditProdForm({ ...editProdForm, category: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Reorder Level
                </label>
                <input
                  type="number"
                  min={0}
                  value={editProdForm.reorderLevel}
                  onChange={(e) =>
                    setEditProdForm({ ...editProdForm, reorderLevel: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Cost Price ({currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={editProdForm.costPrice}
                  onChange={(e) => setEditProdForm({ ...editProdForm, costPrice: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Selling Price ({currency}) *
                </label>
                <input
                  required
                  type="number"
                  min={0}
                  step="0.01"
                  value={editProdForm.sellingPrice}
                  onChange={(e) =>
                    setEditProdForm({ ...editProdForm, sellingPrice: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Product Image
              </label>
              <div className="flex items-center gap-3">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-mavora-blue">
                  <Upload className="h-3.5 w-3.5 text-mavora-blue" /> Upload / Replace Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) =>
                      void handleImageChange(e, (url) =>
                        setEditProdForm((prev) => ({ ...prev, imageUrl: url }))
                      )
                    }
                    className="hidden"
                  />
                </label>
                {editProdForm.imageUrl && (
                  <img
                    src={editProdForm.imageUrl}
                    alt="Preview"
                    className="h-11 w-11 rounded-lg border border-slate-200 object-cover"
                  />
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditProduct(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateProdMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white"
              >
                {updateProdMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* EDIT SUPPLIER MODAL */}
      {editSupplier && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSupplierMutation.mutate();
            }}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-mavora-navy">Edit Supplier</h3>
              <button
                type="button"
                onClick={() => setEditSupplier(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Supplier Name *
                </label>
                <input
                  required
                  value={editSupplierForm.name}
                  onChange={(e) =>
                    setEditSupplierForm({ ...editSupplierForm, name: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Contact Person
                </label>
                <input
                  value={editSupplierForm.contactPerson}
                  onChange={(e) =>
                    setEditSupplierForm({ ...editSupplierForm, contactPerson: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Phone *</label>
                <input
                  required
                  value={editSupplierForm.phone}
                  onChange={(e) =>
                    setEditSupplierForm({ ...editSupplierForm, phone: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  value={editSupplierForm.email}
                  onChange={(e) =>
                    setEditSupplierForm({ ...editSupplierForm, email: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditSupplier(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateSupplierMutation.isPending}
                className="cursor-pointer rounded-xl bg-mavora-blue px-4 py-2 text-xs font-bold text-white"
              >
                {updateSupplierMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* INSPECT PO MODAL */}
      {inspectPo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-mavora-navy">{inspectPo.poNumber}</h3>
                <p className="text-xs text-slate-500">{inspectPo.supplierName}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectPo(null)}
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className="font-bold uppercase text-mavora-navy">{inspectPo.status}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Cost</span>
                <span className="font-mono font-bold text-mavora-blue">
                  {currency} {Number(inspectPo.totalCost).toLocaleString()}
                </span>
              </div>
              {(inspectPo.items ?? []).length > 0 && (
                <div className="border-t border-slate-100 pt-2 space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-400">Line Items</div>
                  {inspectPo.items!.map((line) => (
                    <div key={line.id} className="flex justify-between text-slate-700">
                      <span>{line.productName || line.productId || "Item"}</span>
                      <span className="font-mono">
                        Qty: {line.quantityOrdered} @ {currency}{" "}
                        {Number(line.unitCost).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInspectPo(null)}
                className="cursor-pointer rounded-xl bg-mavora-navy px-4 py-2 text-xs font-bold text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 className="text-base font-extrabold text-mavora-navy">Confirm Deletion</h3>
            <p className="text-xs text-slate-600">
              Are you sure you want to delete <strong>{deleteConfirm.label}</strong>? This action
              cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="cursor-pointer rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() =>
                  deleteMutation.mutate({ kind: deleteConfirm.kind, id: deleteConfirm.id })
                }
                className="cursor-pointer rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700"
              >
                {deleteMutation.isPending ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}