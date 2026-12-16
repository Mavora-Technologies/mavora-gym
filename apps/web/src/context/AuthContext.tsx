"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  apiRequest,
  getStoredTokens,
  setStoredTokens,
  clearStoredTokens,
  getStoredBranchId,
  setStoredBranchId,
} from "@/lib/api";

export interface BranchSummary {
  id: string;
  name: string;
  code: string;
  isHeadquarters: boolean;
  status: string;
}

export interface AuthProfile {
  user: {
    id: string;
    tenantId: string | null;
    firstName: string;
    lastName: string;
    email: string;
    phone: string | null;
    status: string;
    isPlatformAdmin: boolean;
    lastLoginAt: string | null;
  };
  tenant: {
    id: string;
    name: string;
    slug: string;
    email: string;
    phone: string;
    currency: string;
    timezone: string;
    status: string;
  } | null;
  roles: Array<{ id: string; name: string; slug: string }>;
  permissions: string[];
  branches: BranchSummary[];
}

interface AuthContextValue {
  profile: AuthProfile | null;
  isLoading: boolean;
  activeBranchId: string | null;
  setActiveBranch: (branchId: string | null) => void;
  hasPermission: (code: string) => boolean;
  refreshProfile: () => Promise<void>;
  loginWithTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeBranchId, setActiveBranchIdState] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    const { accessToken } = getStoredTokens();
    if (!accessToken) {
      setProfile(null);
      setIsLoading(false);
      return;
    }

    try {
      const res = await apiRequest<{ success: boolean; data: AuthProfile }>("/auth/me");
      setProfile(res.data);

      const stored = getStoredBranchId();
      const validStored = res.data.branches.some((b) => b.id === stored);
      if (stored && validStored) {
        setActiveBranchIdState(stored);
      } else {
        setStoredBranchId(null);
        setActiveBranchIdState(null);
      }
    } catch {
      clearStoredTokens();
      setProfile(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const setActiveBranch = useCallback((branchId: string | null) => {
    setStoredBranchId(branchId);
    setActiveBranchIdState(branchId);
  }, []);

  const hasPermission = useCallback(
    (code: string) => Boolean(profile?.permissions.includes(code)),
    [profile]
  );

  const loginWithTokens = useCallback(
    async (accessToken: string, refreshToken: string) => {
      setStoredTokens(accessToken, refreshToken);
      setIsLoading(true);
      await refreshProfile();
    },
    [refreshProfile]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } catch {
      // Clear local session even if server token already expired
    } finally {
      clearStoredTokens();
      setProfile(null);
      setActiveBranchIdState(null);
      router.push("/auth/login");
    }
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        profile,
        isLoading,
        activeBranchId,
        setActiveBranch,
        hasPermission,
        refreshProfile,
        loginWithTokens,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}