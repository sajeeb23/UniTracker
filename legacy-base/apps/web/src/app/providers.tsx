"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React, { createContext, useContext, useEffect, useState } from "react";
import type { TokenBundle, UserProfile } from "@unitracker/shared";
import { api, webTokenStorage } from "@/lib/api";
import { disableDemoMode, enableDemoMode, isDemoMode } from "@/lib/demo";

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  demo: boolean;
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

  const refreshUser = async () => {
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
      <AuthContext.Provider value={{ user, loading, demo, setSession, startDemo, refreshUser, logout }}>
        {children}
      </AuthContext.Provider>
    </QueryClientProvider>
  );
}
