"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { TokenBundle, UserProfile } from "@unitracker/shared";
import { api, API_BASE_URL, webTokenStorage } from "@/lib/api";
import { disableDemoMode, enableDemoMode, isDemoMode } from "@/lib/demo";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  demo: boolean;
  noLogin: boolean;
  setSession: (bundle: TokenBundle) => void;
  startDemo: () => Promise<void>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside Providers");
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 20_000, retry: 1, refetchOnWindowFocus: true },
        },
      })
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(false);
  const [noLogin, setNoLogin] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  // With login switched off, the sign-in and admin screens have no purpose
  useEffect(() => {
    if (noLogin && /^\/(login|register|admin)(\/|$)/.test(pathname)) router.replace("/");
  }, [noLogin, pathname, router]);

  const refreshUser = async () => {
    const config = await fetch(`${API_BASE_URL}/auth/config`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (config?.auth_disabled) {
      disableDemoMode();
      webTokenStorage.clearTokens();
      setNoLogin(true);
      try {
        setUser(await api.get<UserProfile>("/me"));
      } finally {
        setLoading(false);
      }
      return;
    }
    if (isDemoMode()) {
      setDemo(true);
      const me = await api.get<UserProfile>("/me");
      setUser(me);
      setLoading(false);
      return;
    }
    const token = webTokenStorage.getAccessToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const me = await api.get<UserProfile>("/me");
      setUser(me);
    } catch {
      webTokenStorage.clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  const setSession = (bundle: TokenBundle) => {
    disableDemoMode();
    setDemo(false);
    webTokenStorage.setTokens(bundle.access_token, bundle.refresh_token);
    setUser(bundle.user);
    setLoading(false);
  };

  const startDemo = async () => {
    enableDemoMode();
    setDemo(true);
    queryClient.clear();
    const me = await api.get<UserProfile>("/me");
    setUser(me);
    setLoading(false);
  };

  const logout = async () => {
    if (!isDemoMode()) {
      const rt = webTokenStorage.getRefreshToken();
      if (rt) {
        try {
          await api.post("/auth/logout", { refresh_token: rt });
        } catch {
          // ignore network errors on logout
        }
      }
    }
    disableDemoMode();
    setDemo(false);
    webTokenStorage.clearTokens();
    setUser(null);
    queryClient.clear();
  };

  return (
    <QueryClientProvider client={queryClient}>
      <AuthContext.Provider value={{ user, loading, demo, noLogin, setSession, startDemo, refreshUser, logout }}>
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
