"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Dumbbell, Lock, Mail, AlertCircle } from "lucide-react";
import { apiRequest, ApiClientError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";

const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { loginWithTokens } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      const res = await apiRequest<{
        success: boolean;
        data: { accessToken: string; refreshToken: string };
      }>("/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      });

      await loginWithTokens(res.data.accessToken, res.data.refreshToken);
      router.push("/dashboard");
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : "Unable to sign in. Verify API connection."
      );
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-mavora-bg px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-mavora-navy text-white">
            <Dumbbell className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-bold text-mavora-navy">Fitness By Mavora</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in to your gym organization workspace
          </p>
        </div>

        {serverError && (
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-mavora-navy">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="email"
                {...register("email")}
                placeholder="owner@yourgym.co.ke"
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-mavora-navy focus:border-mavora-blue focus:outline-none"
              />
            </div>
            {errors.email && (
              <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-mavora-navy">
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="password"
                {...register("password")}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-slate-300 py-2.5 pl-10 pr-3 text-sm text-mavora-navy focus:border-mavora-blue focus:outline-none"
              />
            </div>
            {errors.password && (
              <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full cursor-pointer rounded-lg bg-mavora-blue py-2.5 text-sm font-semibold text-white transition-colors hover:bg-mavora-bright disabled:opacity-60"
          >
            {isSubmitting ? "Authenticating..." : "Sign In"}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600">
          Setting up a new commercial gym?{" "}
          <Link
            href="/auth/register"
            className="font-semibold text-mavora-blue hover:underline"
          >
            Register Organization
          </Link>
        </p>
      </div>
    </div>
  );
}