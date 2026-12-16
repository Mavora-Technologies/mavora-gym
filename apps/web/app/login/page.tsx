"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Dumbbell,
  Lock,
  Mail,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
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

const GYM_LOGIN_PHOTO =
  "https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80";

const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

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

export default function LoginPage() {
  const router = useRouter();
  const { loginWithTokens } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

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
    <div className="grid min-h-screen w-full grid-cols-1 bg-white lg:grid-cols-12">
      <div className="relative flex min-h-[280px] flex-col justify-between overflow-hidden bg-[#041F56] p-6 text-white sm:p-8 lg:col-span-6 lg:min-h-screen xl:col-span-7 xl:p-12">
        {!heroImgFailed ? (
          <img
            src={GYM_LOGIN_PHOTO}
            alt="Commercial gym strength and conditioning floor"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-55"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#041F56] via-[#041F56]/60 to-[#041F56]/35"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/">
            <BrandMark />
          </Link>
          <span className="hidden rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white backdrop-blur sm:inline-block">
            Mavora Gym OS
          </span>
        </div>

        <div className="relative z-10 mt-8 max-w-xl space-y-3 lg:mt-0">
          <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 text-[11px] font-bold text-[#05BBBB] backdrop-blur">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Enterprise-Grade Gym &amp; POS Security</span>
          </div>

          <h2 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-4xl xl:text-[42px]">
            The intelligent operating system for modern fitness clubs.
          </h2>

          <p className="text-xs leading-relaxed text-slate-200 sm:text-sm">
            Manage your branches, sync memberships and retail stock in real time, and process
            check-ins and POS sales with strict role-based access.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center bg-white px-6 py-10 sm:px-10 lg:col-span-6 xl:col-span-5 xl:px-14">
        <div className="mx-auto w-full max-w-md">
          <Link
            href="/"
            className="mb-6 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#041F56]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Homepage
          </Link>

          <div className="mb-6">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#041F56] sm:text-3xl">
              Sign in to Mavora Gym
            </h1>
            <p className="mt-1.5 text-xs text-slate-500 sm:text-sm">
              Enter your credentials to access your gym workspace.
            </p>
          </div>

          {serverError && (
            <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 sm:text-sm">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[#041F56] sm:text-sm">
                Email address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  {...register("email")}
                  placeholder="owner@yourgym.co.ke"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-xs text-[#041F56] placeholder:text-slate-400 focus:border-[#0554F4] focus:outline-none sm:text-sm"
                />
              </div>
              {errors.email && (
                <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
              )}
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="block text-xs font-bold text-[#041F56] sm:text-sm">
                  Password
                </label>
                <Link
                  href="/register"
                  className="text-xs font-semibold text-[#0554F4] hover:underline"
                >
                  New gym setup?
                </Link>
              </div>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  {...register("password")}
                  placeholder="••••••••••••"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-xs text-[#041F56] placeholder:text-slate-400 focus:border-[#0554F4] focus:outline-none sm:text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-3 top-2.5 cursor-pointer text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0554F4] py-3 text-xs font-extrabold text-white transition hover:bg-[#0C88FB] disabled:opacity-60 sm:text-sm"
            >
              <span>{isSubmitting ? "Authenticating..." : "Sign In to Workspace"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600 sm:text-sm">
            Need to register a new gym?{" "}
            <Link href="/register" className="font-bold text-[#0554F4] hover:underline">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}