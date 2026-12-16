const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1";

const ACCESS_KEY = "fbm_access_token";
const REFRESH_KEY = "fbm_refresh_token";
const BRANCH_KEY = "fbm_active_branch_id";

export interface ApiErrorPayload {
  code?: string;
  message: string;
  details?: Record<string, string[]>;
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: Record<string, string[]>;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message || "Request failed");
    this.status = status;
    this.code = payload.code;
    this.details = payload.details;
  }
}

export function getStoredTokens() {
  if (typeof window === "undefined") return { accessToken: null, refreshToken: null };
  return {
    accessToken: localStorage.getItem(ACCESS_KEY),
    refreshToken: localStorage.getItem(REFRESH_KEY),
  };
}

export function setStoredTokens(accessToken: string, refreshToken: string) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearStoredTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(BRANCH_KEY);
}

export function getStoredBranchId(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(BRANCH_KEY);
}

export function setStoredBranchId(branchId: string | null) {
  if (!branchId) {
    localStorage.removeItem(BRANCH_KEY);
  } else {
    localStorage.setItem(BRANCH_KEY, branchId);
  }
}

async function tryRefreshTokens(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;

  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }),
  });

  if (!res.ok) {
    clearStoredTokens();
    return null;
  }

  const json = await res.json();
  setStoredTokens(json.data.accessToken, json.data.refreshToken);
  return json.data.accessToken;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retry = true
): Promise<T> {
  const { accessToken } = getStoredTokens();
  const activeBranchId = getStoredBranchId();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }
  if (activeBranchId) {
    headers["X-Branch-Id"] = activeBranchId;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && retry && !path.startsWith("/auth/login")) {
    const newAccess = await tryRefreshTokens();
    if (newAccess) {
      return apiRequest<T>(path, options, false);
    }
  }

  const json = await res.json().catch(() => ({
    success: false,
    error: { message: `HTTP ${res.status}` },
  }));

  if (!res.ok) {
    throw new ApiClientError(res.status, json.error || { message: "Request failed" });
  }

  return json as T;
}