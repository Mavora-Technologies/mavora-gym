"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dumbbell,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
} from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const LOGO_CANDIDATES = [
  "/fitness-logo.png",
  "/fitness-logo.svg",
  "/fitness-logo.webp",
  "/fitness-logo.jpg",
  "/app/public/fitness-logo",
];

const GYM_REGISTER_PHOTO =
  "https://images.unsplash.com/photo-1571902943202-507ec263e3e0?auto=format&fit=crop&w=1600&q=80";

const registerSchema = z.object({
  organizationName: z.string().trim().min(2, "Gym name is required"),
  organizationEmail: z.string().trim().email("Valid business email required"),
  organizationPhone: z.string().trim().min(7, "Business phone required"),
  kraPin: z.string().trim().optional(),
  branchName: z.string().trim().min(2, "Primary branch name required"),
  branchCode: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9_-]+$/i, "Use letters, numbers, hyphens, or underscores"),
  branchCity: z.string().trim().optional(),
  branchAddress: z.string().trim().optional(),
  ownerFirstName: z.string().trim().min(2, "First name required"),
  ownerLastName: z.string().trim().min(2, "Last name required"),
  ownerEmail: z.string().trim().email("Valid owner email required"),
  ownerPhone: z.string().trim().min(7, "Owner phone required"),
  password: z
    .string()
    .min(10, "At least 10 characters")
    .regex(/[A-Z]/, "Must contain an uppercase letter")
    .regex(/[a-z]/, "Must contain a lowercase letter")
    .regex(/[0-9]/, "Must contain a number"),
});

type RegisterValues = z.infer<typeof registerSchema>;

function BrandMark() {
  const [idx, setIdx] = useState(0);
  const exhausted = idx >= LOGO_CANDIDATES.length;

  return (
    <div className="inline-flex items-center gap-2.5 rounded-xl bg-white/95 px-3 py-2 text-[#041F56] shadow-sm backdrop-blur">
      {exhausted ? (
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#041F56] text-white">
          <Dumbbell className="h-4 w-4 text-[#05BBBB]" />
        </span>
      ) : (
        <img
          src={LOGO_CANDIDATES[idx]}
          alt="Mavora Gym Logo"
          className="h-7 w-7 rounded-md object-contain"
          onError={() => setIdx((prev) => prev + 1)}
        />
      )}
      <span className="text-sm font-extrabold tracking-tight">Mavora Gym</span>
    </div>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const { loginWithTokens } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      branchCode: "HQ-01",
      branchCity: "Nairobi",
    },
  });

  async function onSubmit(values: RegisterValues) {
    setServerError(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        data: { accessToken: string; refreshToken: string };
      }>("/auth/register-organization", {
        method: "POST",
        body: JSON.stringify(values),
      });

      await loginWithTokens(res.data.accessToken, res.data.refreshToken);
      router.push("/dashboard");
    } catch (err) {
      setServerError(
        err instanceof ApiClientError
          ? err.message
          : "Organization provisioning failed. Check API server."
      );
    }
  }

  return (
    <div className="grid min-h-screen w-full grid-cols-1 bg-white lg:grid-cols-12">
      <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden bg-[#041F56] p-6 text-white sm:p-8 lg:col-span-5 lg:min-h-screen xl:col-span-6 xl:p-12">
        {!heroImgFailed ? (
          <img
            src={GYM_REGISTER_PHOTO}
            alt="Modern fitness club interior and training equipment"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-50"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#041F56] via-[#041F56]/65 to-[#041F56]/35"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/">
            <BrandMark />
          </Link>
          <span className="hidden rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white backdrop-blur sm:inline-block">
            Multi-Branch Setup
          </span>
        </div>

        <div className="relative z-10 mt-8 max-w-xl space-y-3 lg:mt-0">
          <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-bold text-[#05BBBB] backdrop-blur">
            <Building2 className="h-3.5 w-3.5" />
            <span>Multi-Branch Gym &amp; Fitness Architecture</span>
          </div>

          <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl xl:text-[42px]">
            Scale your fitness business with precision.
          </h2>

          <p className="text-xs leading-relaxed text-slate-200 sm:text-sm">
            Launch your isolated gym workspace, primary HQ branch, front-desk POS, member plans,
            and staff roles in one atomic step.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center overflow-y-auto bg-white px-5 py-8 sm:px-8 lg:col-span-7 lg:py-10 xl:col-span-6 xl:px-12">
        <div className="mx-auto w-full max-w-2xl">
          <Link
            href="/"
            className="mb-5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#041F56]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Homepage
          </Link>

          <div className="mb-6">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#041F56] sm:text-3xl">
              Create an Account
            </h1>
            <p className="mt-1 text-xs text-slate-500 sm:text-sm">
              Register to launch your isolated Mavora Gym workspace, HQ branch, and owner account.
            </p>
          </div>

          {serverError && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 sm:text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
            <div>
              <h2 className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#176E84]">
                1. Gym Business Details
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Gym / Organization Name *
                  </label>
                  <input
                    {...register("organizationName")}
                    placeholder="e.g. Kilimani Apex Fitness"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.organizationName && (
                    <p className="mt-1 text-xs text-red-600">{errors.organizationName.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Business Email *
                  </label>
                  <input
                    type="email"
                    {...register("organizationEmail")}
                    placeholder="info@apexfitness.co.ke"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.organizationEmail && (
                    <p className="mt-1 text-xs text-red-600">{errors.organizationEmail.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Business Phone *
                  </label>
                  <input
                    {...register("organizationPhone")}
                    placeholder="+254712345678"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.organizationPhone && (
                    <p className="mt-1 text-xs text-red-600">{errors.organizationPhone.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    KRA PIN (Optional)
                  </label>
                  <input
                    {...register("kraPin")}
                    placeholder="P051234567X"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <h2 className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#176E84]">
                2. Initial Headquarters Branch
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Branch Name *
                  </label>
                  <input
                    {...register("branchName")}
                    placeholder="e.g. Kilimani Main Branch"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.branchName && (
                    <p className="mt-1 text-xs text-red-600">{errors.branchName.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Branch Code *
                  </label>
                  <input
                    {...register("branchCode")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs uppercase text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.branchCode && (
                    <p className="mt-1 text-xs text-red-600">{errors.branchCode.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">City</label>
                  <input
                    {...register("branchCity")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Street Address
                  </label>
                  <input
                    {...register("branchAddress")}
                    placeholder="Wood Avenue, Kilimani"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <h2 className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#176E84]">
                3. Gym Owner Account
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    First Name *
                  </label>
                  <input
                    {...register("ownerFirstName")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.ownerFirstName && (
                    <p className="mt-1 text-xs text-red-600">{errors.ownerFirstName.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Last Name *
                  </label>
                  <input
                    {...register("ownerLastName")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.ownerLastName && (
                    <p className="mt-1 text-xs text-red-600">{errors.ownerLastName.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Owner Email *
                  </label>
                  <input
                    type="email"
                    {...register("ownerEmail")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.ownerEmail && (
                    <p className="mt-1 text-xs text-red-600">{errors.ownerEmail.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Owner Phone *
                  </label>
                  <input
                    {...register("ownerPhone")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.ownerPhone && (
                    <p className="mt-1 text-xs text-red-600">{errors.ownerPhone.message}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Password (min 10 chars, upper, lower, number) *
                  </label>
                  <input
                    type="password"
                    {...register("password")}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#041F56] focus:border-[#0554F4] focus:outline-none sm:text-sm"
                  />
                  {errors.password && (
                    <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
                  )}
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0554F4] py-3 text-xs font-extrabold text-white transition hover:bg-[#0C88FB] disabled:opacity-60 sm:text-sm"
            >
              <span>
                {isSubmitting ? "Creating Tenant Workspace..." : "Create Gym Organization"}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600 sm:text-sm">
            Already registered?{" "}
            <Link href="/login" className="font-bold text-[#0554F4] hover:underline">
              Sign in to your workspace
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}