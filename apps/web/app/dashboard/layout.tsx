"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { DashboardShell } from "@/components/DashboardShell";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { profile, isLoading } = useAuth();

  useEffect(() => {
    if (!isLoading && !profile) {
      router.replace("/auth/login");
    }
  }, [isLoading, profile, router]);

  if (isLoading || !profile) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-mavora-bg">
        <div className="flex items-center gap-3 text-sm font-medium text-mavora-navy">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-mavora-blue border-t-transparent" />
          Verifying session &amp; tenant permissions...
        </div>
      </div>
    );
  }

  return <DashboardShell>{children}</DashboardShell>;
}