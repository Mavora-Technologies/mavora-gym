"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Sparkles,
  Plug,
  UserCircle,
  Users,
  CreditCard,
  Repeat,
  ScanLine,
  ClipboardCheck,
  Dumbbell,
  Activity,
  CalendarDays,
  ShoppingCart,
  Boxes,
  Truck,
  Building2,
  ShieldCheck,
  FileSearch,
  LogOut,
  Menu,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Wallet,
  MessageSquareHeart,
  BarChart3,
  Bell,
  Settings,
} from "lucide-react";

import { useAuth } from "@/context/AuthContext";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  requiredPermission?: string;
}

interface NavGroup {
  id: string;
  sectionLabel: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  directHref?: string;
  requiredPermission?: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "gym-ops",
    sectionLabel: "GYM OPERATIONS & DESK",
    title: "Overview & POS",
    icon: LayoutDashboard,
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      {
        label: "Gym POS",
        href: "/dashboard/pos",
        icon: ShoppingCart,
        requiredPermission: "pos.sell",
      },
      {
        label: "Front-Desk Workspace",
        href: "/dashboard/reception-desk",
        icon: ScanLine,
        requiredPermission: "attendance.checkin",
      },
      {
        label: "Reception Desk",
        href: "/dashboard/reception",
        icon: ScanLine,
        requiredPermission: "attendance.checkin",
      },
      {
        label: "Attendance & Access",
        href: "/dashboard/attendance",
        icon: ClipboardCheck,
        requiredPermission: "attendance.view",
      },
    ],
  },
  {
    id: "memberships",
    sectionLabel: "MEMBERS & TRAINING",
    title: "Members & Plans",
    icon: Users,
    items: [
      {
        label: "Members",
        href: "/dashboard/members",
        icon: Users,
        requiredPermission: "members.view",
      },
      {
        label: "Membership Plans",
        href: "/dashboard/membership-plans",
        icon: CreditCard,
        requiredPermission: "members.view",
      },
      {
        label: "Subscriptions",
        href: "/dashboard/subscriptions",
        icon: Repeat,
        requiredPermission: "members.view",
      },
      {
        label: "Trainers & PT",
        href: "/dashboard/trainers",
        icon: Dumbbell,
        requiredPermission: "branches.view",
      },
      {
        label: "Workouts & Assessments",
        href: "/dashboard/fitness",
        icon: Activity,
        requiredPermission: "branches.view",
      },
      {
        label: "Classes & Bookings",
        href: "/dashboard/classes",
        icon: CalendarDays,
        requiredPermission: "branches.view",
      },
      {
        label: "CRM & Engagement",
        href: "/dashboard/crm",
        icon: MessageSquareHeart,
        requiredPermission: "members.view",
      },
      {
        label: "Member Portal",
        href: "/dashboard/portal",
        icon: UserCircle,
      },
    ],
  },
  {
    id: "inventory-facilities",
    sectionLabel: "STOCK, EQUIPMENT & FACILITIES",
    title: "Inventory & Zones",
    icon: Boxes,
    items: [
      {
        label: "Inventory & Procurement",
        href: "/dashboard/inventory",
        icon: Boxes,
        requiredPermission: "inventory.manage",
      },
      {
        label: "Procurement & Expenses",
        href: "/dashboard/procurement-ops",
        icon: Truck,
        requiredPermission: "inventory.manage",
      },
      {
        label: "Equipment & Zones",
        href: "/dashboard/equipment",
        icon: Dumbbell,
        requiredPermission: "branches.view",
      },
      {
        label: "Branch Management",
        href: "/dashboard/branches",
        icon: Building2,
        requiredPermission: "branches.view",
      },
    ],
  },
  {
    id: "finance-analytics",
    sectionLabel: "FINANCE, AI & ANALYTICS",
    title: "Finance & Reports",
    icon: Wallet,
    items: [
      {
        label: "Finance & Shifts",
        href: "/dashboard/finance",
        icon: Wallet,
        requiredPermission: "reports.view",
      },
      {
        label: "Reports & Analytics",
        href: "/dashboard/reports",
        icon: BarChart3,
        requiredPermission: "reports.view",
      },
      {
        label: "AI Copilot",
        href: "/dashboard/ai-copilot",
        icon: Sparkles,
        requiredPermission: "dashboard.view",
      },
    ],
  },
  {
    id: "org-settings",
    sectionLabel: "ORGANIZATION & SETTINGS",
    title: "Organization & Settings",
    icon: Settings,
    items: [
      {
        label: "Staff & Roles",
        href: "/dashboard/staff-roles",
        icon: ShieldCheck,
        requiredPermission: "employees.view",
      },
      {
        label: "Integrations",
        href: "/dashboard/integrations",
        icon: Plug,
        requiredPermission: "settings.manage",
      },
      {
        label: "Audit Logs",
        href: "/dashboard/audit-logs",
        icon: FileSearch,
        requiredPermission: "audit_logs.view",
      },
      {
        label: "Notifications",
        href: "/dashboard/notifications",
        icon: Bell,
      },
      {
        label: "Gym Settings",
        href: "/dashboard/settings/business",
        icon: Settings,
        requiredPermission: "settings.manage",
      },
    ],
  },
];

function BrandLogo({ size = "md" }: { size?: "sm" | "md" }) {
  const [imgFailed, setImgFailed] = useState(false);
  const dims = size === "sm" ? "h-8 w-8 rounded-lg" : "h-10 w-10 rounded-xl";

  if (imgFailed) {
    return (
      <div
        className={`flex ${dims} shrink-0 items-center justify-center bg-mavora-blue text-white shadow-sm`}
      >
        <Dumbbell className="h-5 w-5" />
      </div>
    );
  }

  return (
    <img
      src="/fitness-logo.jpg"
      alt="Fitness By Mavora Logo"
      onError={() => setImgFailed(true)}
      className={`${dims} shrink-0 bg-white object-cover shadow-sm`}
    />
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { profile, activeBranchId, setActiveBranch, hasPermission, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const filteredGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) => !item.requiredPermission || hasPermission(item.requiredPermission)
    ),
  })).filter((group) => group.items.length > 0);

  const allVisibleItems = filteredGroups.flatMap((g) => g.items);

  const isItemActive = (href: string) =>
    href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(href);

  const currentNav =
    allVisibleItems.find((item) => isItemActive(item.href)) || allVisibleItems[0];

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    NAV_GROUPS.forEach((g, idx) => {
      initial[g.id] = idx < 2 || g.id === "org-settings";
    });
    return initial;
  });

  useEffect(() => {
    const activeGroup = filteredGroups.find((g) =>
      g.items.some((item) => isItemActive(item.href))
    );
    if (activeGroup) {
      setOpenGroups((prev) => ({ ...prev, [activeGroup.id]: true }));
    }
  }, [pathname]);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeBranchObj = profile?.branches?.find((b) => b.id === activeBranchId);

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-mavora-navy text-white">
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo size="md" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-white">
                Fitness By Mavora
              </div>
              <div className="truncate text-[11px] font-medium text-blue-300/90">
                &bull; {activeBranchObj?.name || profile?.tenant?.name || "Gym Platform"}
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="hidden cursor-pointer rounded-lg p-1.5 text-blue-200 transition hover:bg-white/10 hover:text-white lg:block"
          aria-label="Toggle sidebar"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="cursor-pointer rounded-lg p-1.5 text-blue-200 transition hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5">
        {filteredGroups.map((group) => {
          const isOpen = collapsed ? true : Boolean(openGroups[group.id]);
          const hasActiveChild = group.items.some((i) => isItemActive(i.href));

          return (
            <div key={group.id} className="space-y-1">
              {!collapsed && (
                <div className="px-2.5 pt-1 text-[10px] font-bold uppercase tracking-wider text-sky-300/80">
                  {group.sectionLabel}
                </div>
              )}

              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs font-bold transition ${
                    hasActiveChild
                      ? "bg-white/10 text-white"
                      : "text-blue-100/85 hover:bg-white/5 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {React.createElement(group.icon, {
                      className: "h-4 w-4 shrink-0 text-sky-300",
                    })}
                    <span className="truncate">{group.title}</span>
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-blue-300 transition-transform ${
                      isOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              )}

              {isOpen && (
                <div className={`space-y-0.5 ${!collapsed ? "pl-2" : ""}`}>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = isItemActive(item.href);

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? "bg-mavora-blue text-white shadow-xs"
                            : "text-blue-100/80 hover:bg-white/10 hover:text-white"
                        } ${collapsed ? "justify-center px-2" : ""}`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!collapsed && <span className="truncate">{item.label}</span>}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-2.5">
        <button
          type="button"
          onClick={logout}
          title={collapsed ? "Sign Out" : undefined}
          className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 hover:text-white ${
            collapsed ? "justify-center px-2" : ""
          }`}
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-mavora-bg">
      <aside
        className={`hidden shrink-0 transition-all duration-200 lg:block ${
          collapsed ? "w-20" : "w-68"
        }`}
      >
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-72 shrink-0">
            <SidebarContent />
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-mavora-navy hover:bg-slate-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5 lg:hidden">
              <BrandLogo size="sm" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Fitness By Mavora / {currentNav?.label}
              </div>
              <h1 className="text-base font-bold text-mavora-navy sm:text-lg">
                {currentNav?.label}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {profile && profile.branches.length > 0 && (
              <select
                value={activeBranchId || ""}
                onChange={(e) => setActiveBranch(e.target.value || null)}
                className="cursor-pointer rounded-lg border border-slate-300 bg-mavora-bg px-3 py-1.5 text-xs font-semibold text-mavora-navy focus:border-mavora-blue focus:outline-none"
                aria-label="Select branch scope"
              >
                <option value="">All Authorized Branches ({profile.branches.length})</option>
                {profile.branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-mavora-blue text-xs font-bold text-white">
                {profile?.user.firstName?.[0]}
                {profile?.user.lastName?.[0]}
              </div>
              <div className="hidden text-left sm:block">
                <div className="text-xs font-semibold text-mavora-navy">
                  {profile?.user.firstName} {profile?.user.lastName}
                </div>
                <div className="text-[11px] text-slate-500">
                  {profile?.roles.map((r) => r.name).join(", ") || "User"}
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="w-full flex-1 p-4 sm:p-6">{children}</main>
      </div>
    </div>
  );
}