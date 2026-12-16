"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Dumbbell,
  Printer,
  X,
  ChevronUp,
  Wallet,
  Building2,
  ShieldCheck,
  RotateCcw,
  Receipt,
  Package,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const GYM_SYNC_CHANNEL = "mavora-gym-pos-sync";

type ServiceKind =
  | "membership"
  | "renewal"
  | "personal_training"
  | "group_class"
  | "daily_pass";

type PaymentMethod = "mpesa" | "cash" | "card" | "bank_transfer";

interface CartLine {
  lineId: string;
  kind: "product" | ServiceKind;
  referenceId?: string;
  name: string;
  sku?: string;
  unitPrice: number;
  quantity: number;
  maxStock?: number;
}

interface GymProduct {
  id: string;
  tenantId?: string;
  branchId?: string;
  name: string;
  sku?: string;
  barcode?: string;
  category?: string;
  sellingPrice?: number;
  currentStock?: number;
}

interface GymMember {
  id: string;
  tenantId?: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  phone?: string | null;
  status?: string;
}

interface RegisterOption {
  id: string;
  name: string;
  code?: string;
  isActive?: boolean;
  activeShift?: {
    id: string;
    status: string;
    openingFloatCents?: number;
  } | null;
}

interface ReceiptSnapshot {
  receiptNumber: string;
  items: CartLine[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  change: number;
  paymentMethod: PaymentMethod;
  paymentReference?: string;
  isRefund: boolean;
  date: string;
  time: string;
  operatorName: string;
  memberName: string;
  memberPhone?: string | null;
  businessName: string;
  branchName: string;
  currency: string;
}

const SERVICE_PRESETS: Array<{
  kind: ServiceKind;
  label: string;
  defaultName: string;
  defaultPrice: number;
}> = [
  {
    kind: "membership",
    label: "New Membership",
    defaultName: "Gym Membership Fee",
    defaultPrice: 4500,
  },
  {
    kind: "renewal",
    label: "Renewal",
    defaultName: "Membership Renewal",
    defaultPrice: 4000,
  },
  {
    kind: "personal_training",
    label: "PT Session",
    defaultName: "Personal Training Session",
    defaultPrice: 1500,
  },
  {
    kind: "group_class",
    label: "Fitness Class",
    defaultName: "Studio Class Pass",
    defaultPrice: 800,
  },
  {
    kind: "daily_pass",
    label: "Day Pass",
    defaultName: "Daily Gym Entry Pass",
    defaultPrice: 1000,
  },
];

function getProductImageCandidates(name: string): string[] {
  const clean = name.trim();
  const slug = clean.toLowerCase().replace(/\s+/g, "-");
  return Array.from(
    new Set([`/${clean}.jpg`, `/${slug}.jpg`, `/${encodeURIComponent(clean)}.jpg`])
  );
}

function ProductImage({
  name,
  className = "h-28 w-full object-cover",
}: {
  name: string;
  className?: string;
}) {
  const candidates = useMemo(() => getProductImageCandidates(name), [name]);
  const [idx, setIdx] = useState(0);
  const [failedAll, setFailedAll] = useState(false);

  useEffect(() => {
    setIdx(0);
    setFailedAll(false);
  }, [name]);

  if (failedAll || !candidates[idx]) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg bg-slate-100 text-slate-400 ${className}`}
      >
        <Package className="h-6 w-6" />
      </div>
    );
  }

  return (
    <img
      src={candidates[idx]}
      alt={name}
      loading="lazy"
      onError={() => {
        if (idx + 1 < candidates.length) {
          setIdx((prev) => prev + 1);
        } else {
          setFailedAll(true);
        }
      }}
      className={`rounded-lg bg-slate-100 ${className}`}
    />
  );
}

export default function GymPosPage() {
  const queryClient = useQueryClient();
  const { profile, activeBranchId, hasPermission } = useAuth();

  const tenantId = profile?.tenant?.id || "";
  const currency = profile?.tenant?.currency || "KES";
  const businessName = profile?.tenant?.name || "Fitness By Mavora";
  const operatorName =
    [profile?.user?.firstName, profile?.user?.lastName].filter(Boolean).join(" ") ||
    profile?.user?.email ||
    "Staff";

  const primaryRole = profile?.roles?.[0];
  const operatorRole = (
    typeof primaryRole === "string"
      ? primaryRole
      : primaryRole?.name || primaryRole?.slug || "STAFF"
  )
    .replace(/_/g, " ")
    .toUpperCase();

  // Strictly scope to an authorized branch (never "All Branches" in checkout)
  const targetBranchId = activeBranchId || profile?.branches?.[0]?.id || "";
  const activeBranchName =
    profile?.branches?.find((b) => b.id === targetBranchId)?.name || "Branch";

  const [selectedRegisterId, setSelectedRegisterId] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("ALL");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discountAmount, setDiscountAmount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("mpesa");
  const [amountTendered, setAmountTendered] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [isRefundMode, setIsRefundMode] = useState(false);
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptSnapshot | null>(null);
  const [paperSize, setPaperSize] = useState<"80mm" | "58mm">("80mm");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [customService, setCustomService] = useState({
    kind: "membership" as ServiceKind,
    name: "Monthly Gym Membership",
    price: "4500",
  });

  const searchInputRef = useRef<HTMLInputElement>(null);

  const branchQuery = targetBranchId
    ? `?branchId=${encodeURIComponent(targetBranchId)}`
    : "";

  // 1. Live Products (tenant + branch scoped)
  const productsQuery = useQuery({
    queryKey: ["gym-pos", "products", tenantId, targetBranchId],
    enabled: Boolean(tenantId && targetBranchId),
    queryFn: async () => {
      const res = await apiRequest<{ success: boolean; data?: GymProduct[] }>(
        `/inventory/products${branchQuery}`
      );
      const list = Array.isArray(res?.data) ? res.data : [];
      return list.filter(
        (p) =>
          (!p.tenantId || p.tenantId === tenantId) &&
          (!p.branchId || p.branchId === targetBranchId)
      );
    },
  });

  // 2. Live Members (tenant scoped)
  const membersQuery = useQuery({
    queryKey: ["gym-pos", "members", tenantId, targetBranchId],
    enabled: Boolean(tenantId && hasPermission("members.view")),
    queryFn: async () => {
      try {
        const res = await apiRequest<{ success: boolean; data?: GymMember[] }>(
          `/members${branchQuery}`
        );
        const list = Array.isArray(res?.data) ? res.data : [];
        return list.filter((m) => !m.tenantId || m.tenantId === tenantId);
      } catch {
        return [];
      }
    },
  });

  // 3. Live Cash Registers & Open Shifts for this branch
  const registersQuery = useQuery({
    queryKey: ["gym-pos", "registers", tenantId, targetBranchId],
    enabled: Boolean(tenantId && targetBranchId),
    queryFn: async () => {
      try {
        const res = await apiRequest<{ success: boolean; data?: RegisterOption[] }>(
          `/pos/registers${branchQuery}`
        );
        return Array.isArray(res?.data) ? res.data : [];
      } catch {
        return [];
      }
    },
  });

  useEffect(() => {
    const regs = registersQuery.data ?? [];
    if (regs.length === 0) {
      setSelectedRegisterId("");
      return;
    }
    setSelectedRegisterId((prev) => {
      if (prev && regs.some((r) => r.id === prev)) return prev;
      return regs.find((r) => r.activeShift?.status === "open")?.id || regs[0].id;
    });
  }, [registersQuery.data]);

  // Clear cart & member if tenant or branch changes so cross-branch/cross-tenant state never leaks
  const prevScopeRef = useRef({ tenantId, targetBranchId });
  useEffect(() => {
    if (
      prevScopeRef.current.tenantId !== tenantId ||
      prevScopeRef.current.targetBranchId !== targetBranchId
    ) {
      prevScopeRef.current = { tenantId, targetBranchId };
      setCart([]);
      setSelectedMemberId("");
      setSelectedCategory("ALL");
      setFeedback(null);
    }
  }, [tenantId, targetBranchId]);

  const broadcastSync = useCallback(
    (eventType: "GYM_SALE_CREATED" | "GYM_SALE_UPDATED") => {
      if (!tenantId || !targetBranchId) return;
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        const ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
        ch.postMessage({
          type: eventType,
          tenantId,
          branchId: targetBranchId,
          at: Date.now(),
        });
        ch.close();
      }
    },
    [tenantId, targetBranchId]
  );

  const syncAllRelatedQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["gym-pos"] }),
      queryClient.invalidateQueries({ queryKey: ["gym-dashboard"] }),
      queryClient.invalidateQueries({ queryKey: ["fin-summary"] }),
      queryClient.invalidateQueries({ queryKey: ["fin-expenses"] }),
      queryClient.invalidateQueries({ queryKey: ["gym-report"] }),
      queryClient.invalidateQueries({ queryKey: ["inventory"] }),
    ]);
  }, [queryClient]);

  // Bidirectional live sync across tabs & focus
  useEffect(() => {
    if (!tenantId || typeof window === "undefined") return;

    let ch: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      ch = new BroadcastChannel(GYM_SYNC_CHANNEL);
      ch.onmessage = (ev: MessageEvent) => {
        const msg = ev.data;
        if (!msg || msg.tenantId !== tenantId) return;
        if (msg.branchId && targetBranchId && msg.branchId !== targetBranchId) return;
        if (
          msg.type === "GYM_SALE_CREATED" ||
          msg.type === "GYM_SALE_UPDATED" ||
          msg.type === "INVENTORY_UPDATED"
        ) {
          void syncAllRelatedQueries();
        }
      };
    }

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void syncAllRelatedQueries();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      ch?.close();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [tenantId, targetBranchId, syncAllRelatedQueries]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    (productsQuery.data ?? []).forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    return ["ALL", ...Array.from(set).sort((a, b) => a.localeCompare(b))];
  }, [productsQuery.data]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (productsQuery.data ?? []).filter((p) => {
      if (selectedCategory !== "ALL" && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q)) ||
        (p.barcode && p.barcode.toLowerCase().includes(q)) ||
        (p.category && p.category.toLowerCase().includes(q))
      );
    });
  }, [productsQuery.data, selectedCategory, searchQuery]);

  const selectedRegister = useMemo(
    () => (registersQuery.data ?? []).find((r) => r.id === selectedRegisterId) || null,
    [registersQuery.data, selectedRegisterId]
  );

  const selectedMember = useMemo(
    () => (membersQuery.data ?? []).find((m) => m.id === selectedMemberId) || null,
    [membersQuery.data, selectedMemberId]
  );

  const memberDisplayName = selectedMember
    ? selectedMember.fullName ||
      `${selectedMember.firstName ?? ""} ${selectedMember.lastName ?? ""}`.trim() ||
      selectedMember.id.slice(0, 8)
    : "Walk-In / Guest";

  const addProductToCart = (prod: GymProduct) => {
    const stock = Number(prod.currentStock ?? 0);
    const price = Number(prod.sellingPrice ?? 0);
    if (stock <= 0 && !isRefundMode) {
      setFeedback({ type: "err", text: `${prod.name} is currently out of stock.` });
      return;
    }
    setFeedback(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.kind === "product" && c.referenceId === prod.id);
      if (existing) {
        if (existing.quantity >= stock && !isRefundMode) {
          setFeedback({ type: "err", text: `Only ${stock} units available for ${prod.name}.` });
          return prev;
        }
        return prev.map((c) =>
          c.lineId === existing.lineId ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [
        ...prev,
        {
          lineId: `prod-${prod.id}`,
          kind: "product",
          referenceId: prod.id,
          name: prod.name,
          sku: prod.sku,
          unitPrice: price,
          quantity: 1,
          maxStock: stock,
        },
      ];
    });
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const exact = (productsQuery.data ?? []).find(
        (p) => p.barcode?.toLowerCase() === q || p.sku?.toLowerCase() === q
      );
      if (exact) {
        e.preventDefault();
        addProductToCart(exact);
        setSearchQuery("");
      }
    }
  };

  const addServiceToCart = (e: React.FormEvent) => {
    e.preventDefault();
    const price = Number(customService.price);
    if (!customService.name.trim() || Number.isNaN(price) || price <= 0) {
      setFeedback({ type: "err", text: "Enter a valid gym service name and price." });
      return;
    }
    setFeedback(null);
    setCart((prev) => [
      ...prev,
      {
        lineId: `srv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: customService.kind,
        name: customService.name.trim(),
        unitPrice: price,
        quantity: 1,
      },
    ]);
  };

  const updateQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.lineId !== lineId) return line;
          const nextQty = line.quantity + delta;
          if (nextQty <= 0) return null;
          if (line.maxStock !== undefined && nextQty > line.maxStock && !isRefundMode) {
            return line;
          }
          return { ...line, quantity: nextQty };
        })
        .filter(Boolean) as CartLine[]
    );
  };

  const removeLine = (lineId: string) => {
    setCart((prev) => prev.filter((l) => l.lineId !== lineId));
  };

  const subtotal = useMemo(
    () => cart.reduce((sum, l) => sum + l.unitPrice * l.quantity, 0),
    [cart]
  );

  const discount = useMemo(() => {
    const raw = Number(discountAmount || 0);
    if (Number.isNaN(raw) || raw < 0) return 0;
    return Math.min(raw, subtotal);
  }, [discountAmount, subtotal]);

  const netTotal = Math.max(0, subtotal - discount);
  const tendered = parseFloat(amountTendered) || 0;
  const effectivePaid = amountTendered.trim() === "" ? netTotal : Math.max(0, tendered);
  const cashShort = paymentMethod === "cash" && !isRefundMode && effectivePaid < netTotal - 0.01;
  const changeDue =
    paymentMethod === "cash" && !isRefundMode && effectivePaid > netTotal
      ? effectivePaid - netTotal
      : 0;
  const totalUnits = cart.reduce((sum, l) => sum + l.quantity, 0);

  const primaryRevenueCategory = useMemo(() => {
    const serviceLine = cart.find((l) => l.kind !== "product");
    return serviceLine ? serviceLine.kind : "supplements_gear";
  }, [cart]);

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !targetBranchId) {
        throw new Error("Tenant and active branch context are required for checkout.");
      }
      if (cart.length === 0) {
        throw new Error("Add at least one item before completing checkout.");
      }
      if (cashShort) {
        throw new Error("Cash tendered is less than the net total.");
      }

      const idempotencyKey = `fbm-pos-${tenantId}-${targetBranchId}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      const res = await apiRequest<{ success: boolean; data?: any }>("/pos/sales", {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          tenantId,
          branchId: targetBranchId,
          registerId: selectedRegister?.id || undefined,
          shiftId: selectedRegister?.activeShift?.id || undefined,
          memberId: selectedMemberId || null,
          revenueCategory: primaryRevenueCategory,
          subtotal,
          discount,
          total: netTotal,
          paid: effectivePaid,
          balanceDue: Math.max(0, netTotal - effectivePaid),
          paymentMethod,
          paymentReference: paymentReference.trim() || null,
          isRefund: isRefundMode,
          items: cart.map((line) => ({
            kind: line.kind,
            productId: line.kind === "product" ? line.referenceId : undefined,
            name: line.name,
            sku: line.sku ?? null,
            unitPrice: line.unitPrice,
            quantity: isRefundMode ? -Math.abs(line.quantity) : line.quantity,
            lineTotal: line.unitPrice * line.quantity,
          })),
        }),
      });

      return res?.data;
    },
    onSuccess: async (savedSale) => {
      const now = new Date();
      setReceipt({
        receiptNumber:
          savedSale?.receiptNumber ||
          savedSale?.orderNumber ||
          `FBM-${now.getTime().toString().slice(-6)}`,
        items: [...cart],
        subtotal,
        discount,
        total: netTotal,
        paid: effectivePaid,
        change: changeDue,
        paymentMethod,
        paymentReference: paymentReference.trim() || undefined,
        isRefund: isRefundMode,
        date: now.toLocaleDateString("en-GB"),
        time: now.toLocaleTimeString("en-US", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
        }),
        operatorName,
        memberName: memberDisplayName,
        memberPhone: selectedMember?.phone,
        businessName,
        branchName: activeBranchName,
        currency,
      });

      setFeedback({
        type: "ok",
        text: isRefundMode
          ? "Refund processed and synced across POS, stock & finance."
          : "Checkout completed and synced across POS, stock & finance.",
      });

      setCart([]);
      setDiscountAmount("0");
      setAmountTendered("");
      setPaymentReference("");
      setSelectedMemberId("");
      setIsRefundMode(false);
      setIsMobileCartOpen(false);

      broadcastSync("GYM_SALE_CREATED");
      await syncAllRelatedQueries();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: "err",
        text:
          err instanceof ApiClientError
            ? err.message
            : (err as Error).message || "Checkout failed.",
      });
    },
  });

  const isBusy =
    productsQuery.isFetching || membersQuery.isFetching || registersQuery.isFetching;

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              @page { margin: 0; }
              html, body { background: white; height: auto !important; overflow: visible !important; }
              #gym-pos-workspace { display: none !important; }
              #gym-pos-receipt {
                display: block !important;
                margin: 0 auto !important;
                width: ${paperSize === "80mm" ? "80mm" : "58mm"} !important;
                max-width: ${paperSize === "80mm" ? "80mm" : "58mm"} !important;
                box-shadow: none !important;
                font-family: monospace;
              }
            }
          `,
        }}
      />

      <div
        id="gym-pos-workspace"
        className="flex h-[calc(100dvh-4.5rem)] w-full flex-col overflow-hidden bg-slate-50/80 print:hidden"
      >
        {/* Top Operational Bar */}
        <div className="shrink-0 space-y-2 px-3 pt-3 pb-2 sm:px-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              {/* Active Tenant & Branch */}
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                <Building2 className="h-4 w-4 shrink-0 text-mavora-blue" />
                <div>
                  <span className="block text-[9px] font-bold uppercase leading-none text-slate-400">
                    {businessName}
                  </span>
                  <span className="text-xs font-extrabold text-mavora-navy">
                    {activeBranchName} ({currency})
                  </span>
                </div>
              </div>

              {/* Register & Shift Status */}
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5">
                <Wallet className="h-4 w-4 shrink-0 text-mavora-blue" />
                <div>
                  <span className="block text-[9px] font-bold uppercase leading-none text-slate-400">
                    REGISTER &amp; SHIFT
                  </span>
                  {(registersQuery.data ?? []).length === 0 ? (
                    <span className="text-xs font-bold text-slate-500">No Register Configured</span>
                  ) : (
                    <select
                      value={selectedRegisterId}
                      onChange={(e) => setSelectedRegisterId(e.target.value)}
                      aria-label="Select cash register"
                      className="cursor-pointer bg-transparent text-xs font-extrabold text-mavora-navy outline-none"
                    >
                      {(registersQuery.data ?? []).map((reg) => (
                        <option key={reg.id} value={reg.id}>
                          {reg.name} •{" "}
                          {reg.activeShift?.status === "open" ? "SHIFT OPEN" : "NO OPEN SHIFT"}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Operator */}
              <div className="hidden items-center gap-1.5 rounded-xl border border-blue-100 bg-blue-50/60 px-3 py-2 text-xs xl:flex">
                <ShieldCheck className="h-3.5 w-3.5 text-mavora-blue" />
                <span className="font-bold text-mavora-navy">{operatorName}</span>
                <span className="text-[10px] font-bold uppercase text-mavora-blue">
                  ({operatorRole})
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsRefundMode((v) => !v);
                  setFeedback(null);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                  isRefundMode
                    ? "border-rose-300 bg-rose-50 text-rose-700"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                {isRefundMode ? "Refund Mode: ON" : "Standard Sale"}
              </button>

              <button
                type="button"
                onClick={() => void syncAllRelatedQueries()}
                disabled={isBusy}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-mavora-navy transition hover:bg-slate-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 text-mavora-blue ${isBusy ? "animate-spin" : ""}`}
                />
                Sync
              </button>
            </div>
          </div>

          {!targetBranchId && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>Select an authorized gym branch to load stock and process POS sales.</span>
            </div>
          )}

          {feedback && (
            <div
              className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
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
                aria-label="Dismiss message"
                className="rounded p-0.5 hover:bg-black/5"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Main Split Workspace */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row">
          {/* Left Panel: Services, Search, Dynamic Categories & Products */}
          <div className="flex h-full w-full flex-1 flex-col overflow-hidden border-blue-100 bg-white lg:border-r">
            <div className="shrink-0 space-y-2.5 border-b border-slate-100 bg-white p-3 sm:p-4">
              {/* Service Line Quick Adder */}
              <form
                onSubmit={addServiceToCart}
                className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 p-2.5 sm:grid-cols-12"
              >
                <div className="flex flex-wrap items-center gap-1 sm:col-span-12">
                  <span className="mr-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-mavora-blue">
                    <Dumbbell className="h-3 w-3" /> Services:
                  </span>
                  {SERVICE_PRESETS.map((sp) => (
                    <button
                      key={sp.kind}
                      type="button"
                      onClick={() =>
                        setCustomService({
                          kind: sp.kind,
                          name: sp.defaultName,
                          price: String(sp.defaultPrice),
                        })
                      }
                      className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-bold transition ${
                        customService.kind === sp.kind
                          ? "bg-mavora-navy text-white"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>

                <select
                  value={customService.kind}
                  onChange={(e) =>
                    setCustomService({ ...customService, kind: e.target.value as ServiceKind })
                  }
                  aria-label="Service type"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-mavora-navy sm:col-span-3"
                >
                  <option value="membership">Membership</option>
                  <option value="renewal">Renewal</option>
                  <option value="personal_training">Personal Training</option>
                  <option value="group_class">Fitness Class</option>
                  <option value="daily_pass">Day Pass</option>
                </select>

                <input
                  required
                  placeholder="Service / Plan name *"
                  value={customService.name}
                  onChange={(e) => setCustomService({ ...customService, name: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-5"
                />

                <input
                  required
                  type="number"
                  min={1}
                  placeholder={currency}
                  value={customService.price}
                  onChange={(e) => setCustomService({ ...customService, price: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-2"
                />

                <button
                  type="submit"
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-mavora-blue px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 sm:col-span-2"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </form>

              {/* Barcode / SKU / Name Search */}
              <div className="relative">
                <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search retail product by name, SKU, or scan barcode (Enter to add)..."
                  className="w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 pr-9 pl-10 text-xs font-medium text-mavora-navy outline-none focus:border-mavora-blue focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Dynamic Category Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {categories.map((cat) => {
                  const active = selectedCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[11px] font-bold transition ${
                        active
                          ? "bg-mavora-navy text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {cat === "ALL" ? "All Products" : cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Grid */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4">
              {productsQuery.isLoading ? (
                <div className="flex h-48 items-center justify-center text-xs text-slate-400">
                  Loading branch retail stock...
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                  <p>No retail items found for {activeBranchName}.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredProducts.map((prod) => {
                    const stock = Number(prod.currentStock ?? 0);
                    const price = Number(prod.sellingPrice ?? 0);
                    const outOfStock = stock <= 0 && !isRefundMode;

                    return (
                      <button
                        key={prod.id}
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProductToCart(prod)}
                        className="flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-3 text-left transition hover:border-mavora-blue hover:shadow-xs disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <div className="space-y-2">
                          <ProductImage name={prod.name} className="h-28 w-full object-cover" />
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-mavora-navy">{prod.name}</span>
                            <span className="shrink-0 rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-bold text-mavora-blue">
                              {currency} {price.toLocaleString()}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {prod.category || "Retail"}
                            {prod.sku ? ` • ${prod.sku}` : ""}
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] font-semibold">
                          <span className="text-slate-500">On Hand</span>
                          <span
                            className={
                              stock <= 0
                                ? "text-rose-600"
                                : stock <= 5
                                ? "text-amber-700"
                                : "text-emerald-700"
                            }
                          >
                            {stock}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Cart, Member & Checkout */}
          <div
            className={`fixed inset-x-0 bottom-14 z-30 flex max-h-[82vh] flex-col rounded-t-3xl border-t border-slate-200 bg-white shadow-2xl transition-transform lg:static lg:z-auto lg:h-full lg:max-h-none lg:w-[400px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:shadow-none xl:w-[440px] ${
              isMobileCartOpen ? "translate-y-0" : "translate-y-[120%] lg:translate-y-0"
            }`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-mavora-blue" />
                <span className="text-sm font-extrabold text-mavora-navy">
                  {isRefundMode ? "Refund Cart" : "Checkout Cart"} ({totalUnits})
                </span>
              </div>
              <div className="flex items-center gap-2">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="cursor-pointer text-xs font-bold text-rose-600 hover:underline"
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(false)}
                  aria-label="Close cart"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 lg:hidden"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Member Selector */}
            {hasPermission("members.view") && (
              <div className="shrink-0 border-b border-slate-100 px-4 py-2.5">
                <label className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <UserCheck className="h-3.5 w-3.5 text-mavora-blue" /> Member Account
                </label>
                <select
                  value={selectedMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-mavora-navy outline-none focus:border-mavora-blue"
                >
                  <option value="">Walk-In / Guest Customer</option>
                  {(membersQuery.data ?? []).map((m) => {
                    const label =
                      m.fullName ||
                      `${m.firstName ?? ""} ${m.lastName ?? ""}`.trim() ||
                      m.id.slice(0, 8);
                    return (
                      <option key={m.id} value={m.id}>
                        {label} {m.phone ? `(${m.phone})` : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Cart Lines */}
            <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
              {cart.length === 0 ? (
                <div className="flex h-36 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-400">
                  <p>Cart is empty.</p>
                  <p className="mt-0.5 text-[11px]">
                    Select a retail item or add a gym service.
                  </p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.lineId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 text-xs"
                  >
                    {item.kind === "product" && (
                      <ProductImage name={item.name} className="h-11 w-11 shrink-0 object-cover" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-mavora-navy">{item.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {item.kind.replace(/_/g, " ")} • {currency}{" "}
                        {item.unitPrice.toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateQty(item.lineId, -1)}
                        aria-label="Decrease quantity"
                        className="cursor-pointer rounded-md border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-mono font-bold">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.lineId, 1)}
                        aria-label="Increase quantity"
                        className="cursor-pointer rounded-md border border-slate-300 bg-white p-1 text-slate-700 hover:bg-slate-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLine(item.lineId)}
                        aria-label="Remove item"
                        className="ml-1 cursor-pointer rounded-md p-1 text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Totals & Payment */}
            <div className="shrink-0 space-y-2.5 border-t border-slate-200 bg-slate-50/60 p-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-mono font-bold text-mavora-navy">
                  {currency} {subtotal.toLocaleString()}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="text-slate-600">Discount ({currency})</label>
                <input
                  type="number"
                  min={0}
                  value={discountAmount}
                  onChange={(e) => setDiscountAmount(e.target.value)}
                  className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-right font-mono text-xs"
                />
              </div>

              <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-black text-mavora-navy">
                <span>{isRefundMode ? "Refund Total" : "Net Total"}</span>
                <span className="font-mono text-mavora-blue">
                  {currency} {netTotal.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-mavora-navy"
                  >
                    <option value="mpesa">M-Pesa</option>
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                    Amount Paid ({currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    placeholder={String(netTotal)}
                    value={amountTendered}
                    onChange={(e) => setAmountTendered(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                  Reference Code (Optional)
                </label>
                <input
                  type="text"
                  placeholder="M-Pesa transaction code or slip ref"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>

              {changeDue > 0 && (
                <div className="flex justify-between rounded-lg bg-emerald-50 px-3 py-1.5 font-mono text-xs font-bold text-emerald-800">
                  <span>Change Due</span>
                  <span>
                    {currency} {changeDue.toLocaleString()}
                  </span>
                </div>
              )}

              <button
                type="button"
                disabled={
                  checkoutMutation.isPending ||
                  cart.length === 0 ||
                  !tenantId ||
                  !targetBranchId ||
                  cashShort
                }
                onClick={() => checkoutMutation.mutate()}
                className={`flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-bold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  isRefundMode
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-mavora-navy hover:bg-slate-800"
                }`}
              >
                {checkoutMutation.isPending ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Processing...
                  </>
                ) : (
                  <>
                    <Receipt className="h-4 w-4" />
                    {isRefundMode
                      ? `Issue Refund (${currency} ${netTotal.toLocaleString()})`
                      : `Complete Checkout (${currency} ${netTotal.toLocaleString()})`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile Cart Sticky Bar */}
        <div className="sticky inset-x-0 bottom-0 z-20 flex items-center justify-between border-t border-slate-200 bg-white px-4 py-2.5 lg:hidden">
          <button
            type="button"
            onClick={() => setIsMobileCartOpen((v) => !v)}
            className="flex items-center gap-2 text-xs font-extrabold text-mavora-navy"
          >
            <ShoppingCart className="h-4 w-4 text-mavora-blue" />
            <span>
              {totalUnits} {totalUnits === 1 ? "item" : "items"} • {currency}{" "}
              {netTotal.toLocaleString()}
            </span>
            <ChevronUp className="h-4 w-4 text-slate-400" />
          </button>
        </div>
      </div>

      {/* Receipt Modal + Thermal Print Container */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 print:static print:bg-transparent print:p-0">
          <div
            id="gym-pos-receipt"
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-start justify-between border-b border-dashed border-slate-300 pb-3 print:hidden">
              <div className="flex items-center gap-2">
                <select
                  value={paperSize}
                  onChange={(e) => setPaperSize(e.target.value as "80mm" | "58mm")}
                  aria-label="Receipt paper width"
                  className="rounded border border-slate-300 px-2 py-1 text-xs font-semibold"
                >
                  <option value="80mm">80mm Thermal</option>
                  <option value="58mm">58mm Thermal</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-mavora-navy px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
                <button
                  type="button"
                  onClick={() => setReceipt(null)}
                  aria-label="Close receipt"
                  className="cursor-pointer rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mt-3 space-y-2 font-mono text-xs text-slate-800">
              <div className="text-center">
                <div className="text-sm font-black">{receipt.businessName}</div>
                <div className="text-[11px] text-slate-500">{receipt.branchName}</div>
                <div className="mt-1 font-bold uppercase">
                  {receipt.isRefund ? "REFUND RECEIPT" : "OFFICIAL RECEIPT"}
                </div>
                <div className="text-[11px]">{receipt.receiptNumber}</div>
                <div className="text-[11px] text-slate-500">
                  {receipt.date} • {receipt.time}
                </div>
              </div>

              <div className="border-t border-dashed border-slate-300 pt-2 text-[11px]">
                <div>Member/Client: {receipt.memberName}</div>
                {receipt.memberPhone && <div>Phone: {receipt.memberPhone}</div>}
                <div>Cashier: {receipt.operatorName}</div>
              </div>

              <div className="space-y-1.5 border-t border-dashed border-slate-300 pt-2">
                {receipt.items.map((line) => (
                  <div key={line.lineId} className="flex justify-between gap-2">
                    <span className="truncate">
                      {line.quantity}x {line.name}
                    </span>
                    <span className="shrink-0 font-bold">
                      {receipt.currency} {(line.unitPrice * line.quantity).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1 border-t border-dashed border-slate-300 pt-2 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>
                    {receipt.currency} {receipt.subtotal.toLocaleString()}
                  </span>
                </div>
                {receipt.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span>
                      -{receipt.currency} {receipt.discount.toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-black">
                  <span>TOTAL</span>
                  <span>
                    {receipt.currency} {receipt.total.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Paid ({receipt.paymentMethod.toUpperCase()})</span>
                  <span>
                    {receipt.currency} {receipt.paid.toLocaleString()}
                  </span>
                </div>
                {receipt.change > 0 && (
                  <div className="flex justify-between font-bold">
                    <span>Change</span>
                    <span>
                      {receipt.currency} {receipt.change.toLocaleString()}
                    </span>
                  </div>
                )}
                {receipt.paymentReference && <div>Ref: {receipt.paymentReference}</div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}