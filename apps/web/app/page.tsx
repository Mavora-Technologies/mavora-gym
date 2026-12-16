// apps/web/app/page.tsx
"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Dumbbell,
  QrCode,
  CalendarCheck,
  CreditCard,
  Building2,
  BarChart3,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Send,
  Menu,
  X,
} from "lucide-react";

const LOGO_CANDIDATES = [
  "/fitness-logo.png",
  "/fitness-logo.svg",
  "/fitness-logo.webp",
  "/fitness-logo.jpg",
  "/app/public/fitness-logo",
];

function BrandLogo({
  className = "h-9 w-9 sm:h-10 sm:w-10",
  imgClassName = "h-full w-full object-contain",
}: {
  className?: string;
  imgClassName?: string;
}) {
  const [candidateIdx, setCandidateIdx] = useState(0);
  const exhausted = candidateIdx >= LOGO_CANDIDATES.length;

  if (exhausted) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-[#041F56] text-white shadow-sm ${className}`}
        aria-hidden="true"
      >
        <Dumbbell className="h-1/2 w-1/2 text-[#05BBBB]" />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/95 ring-1 ring-slate-200/80 ${className}`}
    >
      <img
        src={LOGO_CANDIDATES[candidateIdx]}
        alt="Mavora Gym Logo"
        className={imgClassName}
        onError={() => setCandidateIdx((prev) => prev + 1)}
      />
    </span>
  );
}

const FEATURE_PILLARS = [
  {
    icon: Dumbbell,
    title: "Memberships & Lifecycle",
    desc: "Configurable plans, renewals, freezes, suspensions, expiries, and balance tracking without hardcoded tiers.",
  },
  {
    icon: QrCode,
    title: "QR Check-In & Access",
    desc: "Server-validated member check-in, live occupancy counts, access logs, and branch-scoped entry rules.",
  },
  {
    icon: CalendarCheck,
    title: "Classes & Trainers",
    desc: "Group class schedules, capacity & waitlist enforcement, personal training packages, and trainer commissions.",
  },
  {
    icon: CreditCard,
    title: "Gym POS & M-Pesa",
    desc: "Combined membership & retail checkout for supplements, gear, and drinks with atomic stock deductions.",
  },
  {
    icon: Building2,
    title: "Multi-Branch Isolation",
    desc: "Independent branch operations, cash registers, shift reconciliation, and strict tenant isolation.",
  },
  {
    icon: BarChart3,
    title: "Alerts, Reports & AI Copilot",
    desc: "Real-time operational inbox, 7-day expiry/maintenance sweeps, financial reports, and decision support.",
  },
];

const HARDWARE_ITEMS = [
  {
    title: "Front-Desk POS & Receipt Printers",
    detail: "Fast member & retail checkout with 80mm / 58mm thermal receipt support and M-Pesa references.",
  },
  {
    title: "QR Scanners & Turnstile Ready",
    detail: "Tokenized member QR validation and integration layer for access gates and reception tablets.",
  },
  {
    title: "Cash Registers & Shift Tills",
    detail: "Opening float, cash inflows/outflows, expected vs. actual cash count, and variance tracking.",
  },
];

const PLANS = [
  {
    name: "Single Club",
    badge: "Starter Gym",
    price: "KES 6,500",
    cadence: "/ month",
    points: [
      "1 Gym Branch & Front-Desk POS",
      "Memberships, QR Check-In & Attendance",
      "Retail Stock & Operational Alert Inbox",
    ],
    cta: "Start Free Trial",
    href: "/register?plan=single",
    featured: false,
  },
  {
    name: "Multi-Branch Pro",
    badge: "Most Popular",
    price: "KES 14,500",
    cadence: "/ month",
    points: [
      "Multiple Branches & Branch Isolation",
      "Classes, Waitlists, Trainers & Commissions",
      "M-Pesa Callback Reconciliation & Sweeps",
    ],
    cta: "Request a Live Demo",
    href: "#contact",
    featured: true,
  },
  {
    name: "Enterprise Health Club",
    badge: "Full Suite",
    price: "Custom",
    cadence: "tailored rollout",
    points: [
      "Custom Roles, Permissions & Audit Controls",
      "Procurement, GRNs, Shifts & Financial Reports",
      "Dedicated Onboarding & Hardware Integration",
    ],
    cta: "Talk to Sales",
    href: "#contact",
    featured: false,
  },
];

const NAV_LINKS = [
  { href: "#features", label: "Features" },
  { href: "#hardware", label: "Hardware" },
  { href: "#pricing", label: "Pricing" },
  { href: "#contact", label: "Contact" },
];

export default function GymLandingPage() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoForm, setDemoForm] = useState({
    gymName: "",
    contactName: "",
    phoneOrEmail: "",
    branches: "1–2 Branches",
    notes: "",
  });
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const handleDemoSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
  };

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#F5F8FE] text-[#041F56]">
      {/* Edge-to-Edge Top Navbar */}
      <header className="sticky top-0 z-40 w-full border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="flex w-full items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-10 2xl:px-16">
          <Link href="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <BrandLogo className="h-9 w-9 p-1 sm:h-10 sm:w-10" />
            <div className="min-w-0">
              <div className="truncate text-sm font-extrabold tracking-tight text-[#041F56] sm:text-base">
                MAVORA GYM
              </div>
              <div className="hidden truncate text-[10px] font-bold uppercase tracking-wider text-[#0554F4] sm:block">
                Gym Management &amp; Fitness POS
              </div>
            </div>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-xs font-bold text-slate-600 md:flex lg:gap-8 lg:text-sm"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="whitespace-nowrap transition-colors hover:text-[#0554F4]"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="hidden items-center gap-2.5 md:flex">
            <Link
              href="/login"
              className="whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-[#041F56] transition hover:bg-slate-50"
            >
              Sign In
            </Link>
            <Link
              href="/register"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#0554F4] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#0C88FB]"
            >
              Start Free Trial <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <Link
              href="/login"
              className="whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-[#041F56]"
            >
              Sign In
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-[#041F56] hover:bg-slate-50"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Menu */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 md:hidden">
            <div className="flex flex-col space-y-2 text-sm font-bold text-slate-700">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-xl px-3 py-2.5 hover:bg-[#F5F8FE] hover:text-[#0554F4]"
                >
                  {link.label}
                </a>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2.5 border-t border-slate-100 pt-3">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-bold text-[#041F56]"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center justify-center gap-1 rounded-xl bg-[#0554F4] px-3 py-2.5 text-xs font-bold text-white"
                >
                  Start Free Trial <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="w-full">
        {/* Edge-to-Edge Hero Section */}
        <section className="w-full px-4 pb-10 pt-8 sm:px-6 sm:pt-12 lg:px-10 lg:pb-14 2xl:px-16">
          <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10 xl:gap-12">
            {/* Left Hero Copy */}
            <div className="min-w-0 space-y-5 lg:col-span-6 xl:col-span-6">
              <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-blue-200/90 bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#0554F4] shadow-2xs sm:text-xs">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#05BBBB]" />
                <span className="truncate">
                  MAVORA GYM &bull; Fitness Membership, QR Access &amp; POS
                </span>
              </div>

              <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-[#041F56] sm:text-4xl lg:text-5xl 2xl:text-6xl">
                Complete Gym &amp;{" "}
                <span className="text-[#0554F4]">Fitness Operations.</span>{" "}
                All in One Platform.
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base lg:text-[17px]">
                Run your gym, fitness studio, or multi-branch health club with confidence. Connect
                member subscriptions, QR check-in, class bookings, personal training, supplement
                &amp; gear POS, M-Pesa reconciliation, and live operational alerts.
              </p>

              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <a
                  href="#contact"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#0554F4] px-5 py-3 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0C88FB] sm:text-sm"
                >
                  Request a Live Demo <ArrowRight className="h-4 w-4" />
                </a>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-xs font-extrabold text-[#041F56] transition hover:bg-slate-50 sm:text-sm"
                >
                  Open Gym Workspace
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-2.5 pt-2 text-xs font-semibold text-slate-700 sm:grid-cols-2 sm:gap-x-6 sm:gap-y-2.5 sm:pt-3 sm:text-[13px]">
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#05BBBB]" />
                  <span>Safaricom M-Pesa Reconciliation</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#0554F4]" />
                  <span>QR Check-In &amp; Live Occupancy</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#05BBBB]" />
                  <span>Multi-Branch &amp; Shift Control</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#0554F4]" />
                  <span>Supplements, Gear &amp; Membership POS</span>
                </div>
              </div>
            </div>

            {/* Right Live Gym Terminal Preview Card */}
            <div className="min-w-0 lg:col-span-6 xl:col-span-6">
              <div className="w-full overflow-hidden rounded-2xl border border-slate-200/90 bg-[#041F56] text-white shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-400" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-300" />
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" />
                    <span className="ml-2 truncate font-mono text-[11px] text-slate-300">
                      gym.mavoratechnologies.com &bull; Front-Desk POS &amp; Alerts
                    </span>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#05BBBB]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#05BBBB]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#05BBBB]" /> Live Gym Suite
                  </span>
                </div>

                <div className="space-y-4 bg-white p-4 text-[#041F56] sm:p-6">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-slate-200/90 bg-[#F5F8FE] p-3.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Active Members
                      </div>
                      <div className="mt-1 text-base font-extrabold text-[#041F56] sm:text-lg">
                        Tenant Live
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-[#176E84]">
                        Branch Scoped
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200/90 bg-[#F5F8FE] p-3.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Front-Desk POS
                      </div>
                      <div className="mt-1 text-base font-extrabold text-[#0554F4] sm:text-lg">
                        Plans &amp; Retail
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                        Stock Synced
                      </div>
                    </div>
                    <div className="rounded-xl border border-slate-200/90 bg-[#F5F8FE] p-3.5">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Alert Inbox
                      </div>
                      <div className="mt-1 text-base font-extrabold text-[#176E84] sm:text-lg">
                        7-Day Sweep
                      </div>
                      <div className="mt-0.5 text-[11px] font-semibold text-slate-500">
                        Expiry &amp; Maint.
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-[#041F56] p-5 text-center text-white sm:p-6">
                    <div className="mx-auto mb-2.5 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#0554F4]">
                      <Smartphone className="h-5 w-5 text-white" />
                    </div>
                    <div className="text-sm font-extrabold sm:text-base">
                      Front-Desk POS, Member Check-In &amp; Settings
                    </div>
                    <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-300 sm:text-[13px]">
                      Sign in to manage branches, sell memberships &amp; supplements, monitor low
                      stock, and reconcile M-Pesa callbacks.
                    </p>
                    <div className="mt-4 flex flex-col justify-center gap-2.5 sm:flex-row sm:items-center">
                      <Link
                        href="/login"
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#0554F4] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#0C88FB]"
                      >
                        Sign In to Gym Terminal <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <a
                        href="#features"
                        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-white/20 px-4 py-2 text-xs font-bold text-slate-200 transition hover:bg-white/10"
                      >
                        View Modules
                      </a>
                    </div>
                  </div>

                  <div className="flex flex-col items-start justify-between gap-1.5 border-t border-slate-100 pt-3 text-[11px] font-semibold text-slate-500 sm:flex-row sm:items-center">
                    <span>Multi-Tenant &bull; Branch-Isolated &bull; Audit-Tracked</span>
                    <span className="font-bold text-[#0554F4]">Mavora Technologies</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Edge-to-Edge Quick Strip Cards */}
          <div className="mt-8 grid w-full grid-cols-1 gap-3 sm:mt-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {[
              { label: "M-Pesa Callback Engine", sub: "Idempotent payment matching" },
              { label: "Multi-Branch Operations", sub: "Isolated branch & register state" },
              { label: "Real-Time Stock & POS", sub: "Atomic retail & service checkout" },
              { label: "Operational Alert Inbox", sub: "POS, low-stock & audit alerts" },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
              >
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#0554F4]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-[#041F56] sm:text-sm">
                    {item.label}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 sm:text-xs">{item.sub}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Edge-to-Edge Features Section */}
        <section id="features" className="w-full px-4 py-10 sm:px-6 lg:px-10 lg:py-14 2xl:px-16">
          <div className="max-w-3xl">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#0554F4]">
              Platform Capabilities
            </div>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#041F56] sm:text-3xl lg:text-4xl">
              Built for Commercial Gyms, Not Generic Retail
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm lg:text-base">
              Every workflow connects memberships, member attendance, trainers, classes, retail
              inventory, and front-desk billing under tenant and branch controls.
            </p>
          </div>

          <div className="mt-6 grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:mt-8 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-6">
            {FEATURE_PILLARS.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 transition hover:border-[#0C88FB]"
                >
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-[#0554F4]">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-sm font-extrabold text-[#041F56] sm:text-base">
                      {f.title}
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                      {f.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Edge-to-Edge Hardware Section */}
        <section id="hardware" className="w-full px-4 py-6 sm:px-6 lg:px-10 lg:py-8 2xl:px-16">
          <div className="w-full rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 lg:p-8">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#176E84]">
              Front-Desk &amp; Facility Hardware
            </div>
            <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[#041F56] sm:text-2xl lg:text-3xl">
              Ready for Reception Counters, Scanners &amp; Tills
            </h2>

            <div className="mt-5 grid w-full grid-cols-1 gap-4 md:grid-cols-3 lg:gap-5">
              {HARDWARE_ITEMS.map((h) => (
                <div
                  key={h.title}
                  className="rounded-xl border border-slate-200/90 bg-[#F5F8FE] p-4 sm:p-5"
                >
                  <div className="text-xs font-extrabold text-[#041F56] sm:text-sm">{h.title}</div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
                    {h.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Edge-to-Edge Pricing Section */}
        <section id="pricing" className="w-full px-4 py-10 sm:px-6 lg:px-10 lg:py-14 2xl:px-16">
          <div className="max-w-3xl">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#0554F4]">
              Gym Plans
            </div>
            <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#041F56] sm:text-3xl lg:text-4xl">
              Simple Packages That Scale With Your Club
            </h2>
          </div>

          <div className="mt-6 grid w-full grid-cols-1 gap-5 lg:mt-8 lg:grid-cols-3 lg:gap-6">
            {PLANS.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-2xl border p-6 sm:p-7 ${
                  plan.featured
                    ? "border-[#0554F4] bg-[#041F56] text-white shadow-lg"
                    : "border-slate-200/90 bg-white text-[#041F56]"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold sm:text-base">{plan.name}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        plan.featured
                          ? "bg-[#05BBBB]/20 text-[#05BBBB]"
                          : "bg-blue-50 text-[#0554F4]"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-baseline gap-1.5">
                    <span className="text-2xl font-extrabold sm:text-3xl">{plan.price}</span>
                    <span
                      className={`text-xs sm:text-sm ${
                        plan.featured ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {plan.cadence}
                    </span>
                  </div>

                  <ul className="mt-5 space-y-2.5 text-xs sm:text-[13px]">
                    {plan.points.map((pt) => (
                      <li key={pt} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className={`mt-0.5 h-4 w-4 shrink-0 ${
                            plan.featured ? "text-[#05BBBB]" : "text-[#0554F4]"
                          }`}
                        />
                        <span className={plan.featured ? "text-slate-200" : "text-slate-600"}>
                          {pt}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6">
                  {plan.href.startsWith("#") ? (
                    <a
                      href={plan.href}
                      className={`inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition sm:text-sm ${
                        plan.featured
                          ? "bg-[#0554F4] text-white hover:bg-[#0C88FB]"
                          : "bg-[#041F56] text-white hover:opacity-95"
                      }`}
                    >
                      {plan.cta} <ArrowRight className="h-4 w-4" />
                    </a>
                  ) : (
                    <Link
                      href={plan.href}
                      className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0554F4] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0C88FB] sm:text-sm"
                    >
                      {plan.cta} <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Edge-to-Edge Contact / Live Demo Request Section */}
        <section
          id="contact"
          className="w-full px-4 pb-14 pt-2 sm:px-6 lg:px-10 lg:pb-16 2xl:px-16"
        >
          <div className="grid w-full grid-cols-1 gap-6 rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-7 lg:grid-cols-12 lg:gap-8 lg:p-10">
            <div className="space-y-3 lg:col-span-5">
              <div className="text-xs font-extrabold uppercase tracking-wider text-[#0554F4]">
                Book a Walkthrough
              </div>
              <h2 className="text-2xl font-extrabold tracking-tight text-[#041F56] sm:text-3xl">
                See Mavora Gym on Your Workflow
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 sm:text-sm lg:text-base">
                Share your gym details or log directly into your workspace if your tenant account is
                already provisioned.
              </p>
              <div className="space-y-1 pt-2 text-xs text-slate-600 sm:text-[13px]">
                <div>
                  <strong className="text-[#041F56]">HQ:</strong> Wood Garden Road, off Wood
                  Avenue, Kilimani, Nairobi
                </div>
                <div>
                  <strong className="text-[#041F56]">Provider:</strong> Mavora Technologies Ltd
                </div>
              </div>
            </div>

            <form onSubmit={handleDemoSubmit} className="space-y-4 lg:col-span-7">
              {submitted && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800 sm:text-sm">
                  Demo request noted for {demoForm.gymName || "your gym"}. You can also jump
                  straight to{" "}
                  <Link href="/login" className="underline">
                    Sign In
                  </Link>{" "}
                  if your workspace is ready.
                </div>
              )}

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <input
                  required
                  placeholder="Gym / Fitness Club Name *"
                  value={demoForm.gymName}
                  onChange={(e) => setDemoForm({ ...demoForm, gymName: e.target.value })}
                  className="min-h-11 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs text-[#041F56] sm:text-sm"
                />
                <input
                  required
                  placeholder="Your Name *"
                  value={demoForm.contactName}
                  onChange={(e) => setDemoForm({ ...demoForm, contactName: e.target.value })}
                  className="min-h-11 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs text-[#041F56] sm:text-sm"
                />
                <input
                  required
                  placeholder="Phone or Email *"
                  value={demoForm.phoneOrEmail}
                  onChange={(e) => setDemoForm({ ...demoForm, phoneOrEmail: e.target.value })}
                  className="min-h-11 rounded-xl border border-slate-300 px-3.5 py-2.5 text-xs text-[#041F56] sm:text-sm"
                />
                <select
                  value={demoForm.branches}
                  onChange={(e) => setDemoForm({ ...demoForm, branches: e.target.value })}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs text-[#041F56] sm:text-sm"
                >
                  <option value="1 Branch">1 Branch</option>
                  <option value="1–2 Branches">1–2 Branches</option>
                  <option value="3–5 Branches">3–5 Branches</option>
                  <option value="6+ Branches">6+ Branches</option>
                </select>
              </div>

              <textarea
                rows={3}
                placeholder="Any specific priorities (QR check-in, M-Pesa, retail stock, classes, multi-branch)?"
                value={demoForm.notes}
                onChange={(e) => setDemoForm({ ...demoForm, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-300 p-3.5 text-xs text-[#041F56] sm:text-sm"
              />

              <div className="flex flex-col items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                <Link
                  href="/login"
                  className="text-xs font-bold text-[#0554F4] hover:underline sm:text-sm"
                >
                  Already have a gym account? Sign In &rarr;
                </Link>
                <button
                  type="submit"
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#0554F4] px-5 py-2.5 text-xs font-extrabold text-white transition hover:bg-[#0C88FB] sm:text-sm"
                >
                  <Send className="h-4 w-4" /> Request Demo
                </button>
              </div>
            </form>
          </div>
        </section>
      </main>

      {/* Edge-to-Edge Footer with Logo */}
      <footer className="w-full border-t border-slate-200 bg-white py-6 text-xs text-slate-500">
        <div className="flex w-full flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-10 2xl:px-16">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-9 w-9 p-1" />
            <div>
              <div className="text-xs font-extrabold text-[#041F56] sm:text-sm">MAVORA GYM</div>
              <div>
                &copy; {new Date().getFullYear()} Mavora Technologies Ltd. All rights reserved.
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-semibold text-slate-600">
            <a href="#features" className="hover:text-[#041F56]">
              Features
            </a>
            <a href="#pricing" className="hover:text-[#041F56]">
              Pricing
            </a>
            <Link href="/login" className="hover:text-[#041F56]">
              Sign In
            </Link>
            <Link href="/register" className="hover:text-[#041F56]">
              Register Gym
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}