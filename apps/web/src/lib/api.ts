"use client";

import { createApiClient, type ClientStorageAdapter } from "@unitracker/shared";
import { handleDemoRequest, isDemoMode } from "@/lib/demo";

const ACCESS_KEY = "ut_access_token";
const REFRESH_KEY = "ut_refresh_token";

export const webTokenStorage: ClientStorageAdapter = {
  getAccessToken: () => (typeof window === "undefined" ? null : window.localStorage.getItem(ACCESS_KEY)),
  getRefreshToken: () => (typeof window === "undefined" ? null : window.localStorage.getItem(REFRESH_KEY)),
  setTokens: (access: string, refresh: string) => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(ACCESS_KEY, access);
    window.localStorage.setItem(REFRESH_KEY, refresh);
  },
  clearTokens: () => {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(ACCESS_KEY);
    window.localStorage.removeItem(REFRESH_KEY);
  },
};

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "/api/v1";

const realApi = createApiClient(API_BASE_URL, webTokenStorage);

export const api = {
  get: <T>(path: string) =>
    isDemoMode() ? Promise.resolve(handleDemoRequest<T>("GET", path)) : realApi.get<T>(path),
  post: <T>(path: string, body?: unknown) =>
    isDemoMode() ? Promise.resolve(handleDemoRequest<T>("POST", path, body)) : realApi.post<T>(path, body),
  put: <T>(path: string, body?: unknown) =>
    isDemoMode() ? Promise.resolve(handleDemoRequest<T>("PUT", path, body)) : realApi.put<T>(path, body),
  patch: <T>(path: string, body?: unknown) =>
    isDemoMode() ? Promise.resolve(handleDemoRequest<T>("PATCH", path, body)) : realApi.patch<T>(path, body),
  del: <T>(path: string) =>
    isDemoMode() ? Promise.resolve(handleDemoRequest<T>("DELETE", path)) : realApi.del<T>(path),
};
