"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dumbbell, AlertCircle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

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

export default function RegisterOrganizationPage() {
  const router = useRouter();
  const { loginWithTokens } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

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
    <div className="flex min-h-screen w-full items-center justify-center bg-mavora-bg px-4 py-10">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="mb-6 flex items-center gap-3 border-b border-slate-100 pb-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-mavora-navy text-white">
            <Dumbbell className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-mavora-navy">
              Provision Gym Organization — Fitness By Mavora
            </h1>
            <p className="text-sm text-slate-500">
              Creates your isolated tenant, primary HQ branch, RBAC roles, and owner account in one atomic transaction.
            </p>
          </div>
        </div>

        {serverError && (
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
          {/* Organization Details */}
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-mavora-teal">
              1. Gym Business Details
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Gym / Organization Name *
                </label>
                <input
                  {...register("organizationName")}
                  placeholder="e.g. Kilimani Apex Fitness"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.organizationName && (
                  <p className="mt-1 text-xs text-red-600">{errors.organizationName.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Business Email *
                </label>
                <input
                  type="email"
                  {...register("organizationEmail")}
                  placeholder="info@apexfitness.co.ke"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.organizationEmail && (
                  <p className="mt-1 text-xs text-red-600">{errors.organizationEmail.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Business Phone *
                </label>
                <input
                  {...register("organizationPhone")}
                  placeholder="+254712345678"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.organizationPhone && (
                  <p className="mt-1 text-xs text-red-600">{errors.organizationPhone.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  KRA PIN (Optional)
                </label>
                <input
                  {...register("kraPin")}
                  placeholder="P051234567X"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Primary Branch */}
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-mavora-teal">
              2. Initial Headquarters Branch
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Branch Name *
                </label>
                <input
                  {...register("branchName")}
                  placeholder="e.g. Kilimani Main Branch"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.branchName && (
                  <p className="mt-1 text-xs text-red-600">{errors.branchName.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Branch Code *
                </label>
                <input
                  {...register("branchCode")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-mavora-blue focus:outline-none"
                />
                {errors.branchCode && (
                  <p className="mt-1 text-xs text-red-600">{errors.branchCode.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">City</label>
                <input
                  {...register("branchCity")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Street Address
                </label>
                <input
                  {...register("branchAddress")}
                  placeholder="Wood Avenue, Kilimani"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Owner Account */}
          <div>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-mavora-teal">
              3. Gym Owner Account
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  First Name *
                </label>
                <input
                  {...register("ownerFirstName")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.ownerFirstName && (
                  <p className="mt-1 text-xs text-red-600">{errors.ownerFirstName.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Last Name *
                </label>
                <input
                  {...register("ownerLastName")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.ownerLastName && (
                  <p className="mt-1 text-xs text-red-600">{errors.ownerLastName.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Owner Email *
                </label>
                <input
                  type="email"
                  {...register("ownerEmail")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.ownerEmail && (
                  <p className="mt-1 text-xs text-red-600">{errors.ownerEmail.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Owner Phone *
                </label>
                <input
                  {...register("ownerPhone")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
                />
                {errors.ownerPhone && (
                  <p className="mt-1 text-xs text-red-600">{errors.ownerPhone.message}</p>
                )}
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Password (min 10 chars, upper, lower, number) *
                </label>
                <input
                  type="password"
                  {...register("password")}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-mavora-blue focus:outline-none"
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
            className="w-full cursor-pointer rounded-lg bg-mavora-blue py-3 text-sm font-semibold text-white transition-colors hover:bg-mavora-bright disabled:opacity-60"
          >
            {isSubmitting ? "Creating Tenant Workspace..." : "Create Gym Organization"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Already registered?{" "}
          <Link href="/auth/login" className="font-semibold text-mavora-blue hover:underline">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}