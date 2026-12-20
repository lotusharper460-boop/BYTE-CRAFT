import { safeLocalStorage } from "./browser";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api/v1";

/** API root without the versioned path, used to resolve /api/v1/media/:id. */
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v\d+\/?$/, "");

/**
 * Question figures are returned as API-relative paths (/api/v1/media/:id) so
 * the backend never hard-codes a host. Rendered with <img>, not next/image, so
 * the API host does not need adding to images.remotePatterns.
 */
export function mediaSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
  return `${API_ORIGIN}${url.startsWith("/") ? "" : "/"}${url}`;
}

export type ApiError = {
  status?: number;
  code?: string;
  message?: string;
  details?: unknown;
};

const getToken = () => safeLocalStorage.getItem("accessToken");

let refreshing: Promise<string | null> | null = null;
function refreshAccessToken(): Promise<string | null> {
  refreshing ??= (async () => {
    try {
      const storedRefresh = safeLocalStorage.getItem("refreshToken");
      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "ngrok-skip-browser-warning": "true",
          ...(storedRefresh ? { "x-refresh-token": storedRefresh } : {}),
        },
        body: JSON.stringify({ refreshToken: storedRefresh }),
        credentials: "include",
      });
      if (!res.ok) return null;
      const json = await res.json().catch(() => ({}));
      const token = json?.data?.accessToken as string | undefined;
      const nextRefresh = json?.data?.refreshToken as string | undefined;
      if (token) {
        safeLocalStorage.setItem("accessToken", token);
        if (nextRefresh) safeLocalStorage.setItem("refreshToken", nextRefresh);
      }
      return token ?? null;
    } catch {
      return null;
    } finally {
      setTimeout(() => {
        refreshing = null;
      }, 0);
    }
  })();
  return refreshing;
}

function endSession() {
  if (typeof window === "undefined") return;
  // Never redirect candidates out of an ongoing examination attempt on transient auth issues
  if (window.location.pathname.startsWith("/student/quiz")) {
    return;
  }
  safeLocalStorage.removeItem("accessToken");
  safeLocalStorage.removeItem("refreshToken");
  if (!window.location.pathname.startsWith("/login")) window.location.assign("/session-ended");
}

async function request(endpoint: string, options: RequestInit, canRetry = true): Promise<Response> {
  const headers = new Headers(options.headers);
  headers.set("ngrok-skip-browser-warning", "true");
  if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${endpoint}`, { ...options, headers, credentials: "include" });
  } catch {
    throw {
      status: 0,
      code: "NETWORK_ERROR",
      message: "Unable to reach the server. Please check your internet connection and try again.",
    } satisfies ApiError;
  }

  // Access token expired: refresh once, then retry. Never for /auth/* calls.
  if (res.status === 401 && canRetry && !endpoint.startsWith("/auth/")) {
    // If another concurrent request already refreshed the token in safeLocalStorage, retry with it
    const currentToken = getToken();
    if (currentToken && currentToken !== token) {
      return request(endpoint, options, false);
    }

    const fresh = await refreshAccessToken();
    if (fresh) return request(endpoint, options, false);
    endSession();
  }
  return res;
}

const FRIENDLY_STATUS_MESSAGE: Record<number, string> = {
  400: "Please check the information you entered and try again.",
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "The requested item could not be found.",
  409: "This action conflicts with existing data.",
  413: "The uploaded file is too large.",
  422: "Please check the highlighted fields and try again.",
  429: "Too many requests. Please wait a moment and try again.",
  500: "Something went wrong on the server. Please try again in a moment.",
  502: "The server is temporarily unavailable. Please try again shortly.",
  503: "The service is temporarily unavailable. Please try again shortly.",
  504: "The request took too long. Please try again.",
};

const toError = async (res: Response): Promise<ApiError> => {
  const json = await res.json().catch(() => ({}));
  return {
    status: res.status,
    code: json.error?.code,
    message: json.error?.message || FRIENDLY_STATUS_MESSAGE[res.status] || "Something went wrong. Please try again.",
    details: json.error?.details,
  };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function apiClient<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const res = await request(endpoint, options);
  if (!res.ok) throw await toError(res);
  return (await res.json().catch(() => ({}))) as T;
}

/** Fetches a file (CSV etc.) with auth and triggers a cross-browser download. */
export async function apiDownload(endpoint: string, filename: string) {
  const res = await request(endpoint, {});
  if (!res.ok) throw await toError(res);
  const blob = await res.blob();
  if (typeof window !== "undefined" && (window.navigator as any).msSaveBlob) {
    (window.navigator as any).msSaveBlob(blob, filename);
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
