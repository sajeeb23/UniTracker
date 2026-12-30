export interface ClientStorageAdapter {
  getAccessToken: () => Promise<string | null> | string | null;
  getRefreshToken: () => Promise<string | null> | string | null;
  setTokens: (access: string, refresh: string) => Promise<void> | void;
  clearTokens: () => Promise<void> | void;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.status = status;
    this.detail = detail;
  }
}

export function createApiClient(baseUrl: string, storage: ClientStorageAdapter) {
  const normalizedBase = baseUrl.replace(/\/$/, "");

  async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
    const token = await storage.getAccessToken();
    const headers = new Headers(init.headers || {});
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (!(init.body instanceof FormData) && !headers.has("Content-Type") && init.body) {
      headers.set("Content-Type", "application/json");
    }

    const resp = await fetch(`${normalizedBase}${path}`, {
      ...init,
      headers,
    });

    if (resp.status === 401 && retry) {
      const refresh = await storage.getRefreshToken();
      if (refresh) {
        const refreshResp = await fetch(`${normalizedBase}/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh_token: refresh }),
        });
        if (refreshResp.ok) {
          const data = await refreshResp.json();
          await storage.setTokens(data.access_token, data.refresh_token);
          return request<T>(path, init, false);
        }
        await storage.clearTokens();
      }
    }

    if (!resp.ok) {
      let detail = `Request failed (${resp.status})`;
      try {
        const err = await resp.json();
        detail = err.detail || detail;
      } catch {
        // ignore JSON parse error
      }
      throw new ApiError(resp.status, detail);
    }

    if (resp.status === 204) {
      return undefined as T;
    }
    return resp.json() as Promise<T>;
  }

  return {
    get: <T>(path: string) => request<T>(path, { method: "GET" }),
    post: <T>(path: string, body?: unknown) =>
      request<T>(path, {
        method: "POST",
        body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
      }),
    put: <T>(path: string, body?: unknown) =>
      request<T>(path, {
        method: "PUT",
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    patch: <T>(path: string, body?: unknown) =>
      request<T>(path, {
        method: "PATCH",
        body: body !== undefined ? JSON.stringify(body) : undefined,
      }),
    del: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  };
}
