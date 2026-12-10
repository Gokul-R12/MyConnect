const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const CSRF_COOKIE_NAME = "mc_csrf";

let unauthorizedHandler = null;
let memoryCsrfToken = null;

export const registerUnauthorizedHandler = (handler) => {
    unauthorizedHandler = handler;
};

export class ApiError extends Error {
    constructor(message, status, data = null) {
        super(message);
        this.name = "ApiError";
        this.status = status;
        this.data = data;
    }
}

const getCookieValue = (name) => {
    if (typeof document === "undefined") {
        return null;
    }
    const prefix = `${name}=`;
    const parts = document.cookie.split(";");
    for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(prefix)) {
            return decodeURIComponent(trimmed.slice(prefix.length));
        }
    }
    return null;
};

const ensureCsrfToken = async () => {
    const existing = getCookieValue(CSRF_COOKIE_NAME) || memoryCsrfToken;
    if (existing) {
        return existing;
    }

    const response = await fetch(`${API_BASE_URL}/api/auth/csrf`, {
        method: "GET",
        credentials: "include",
    });

    if (!response.ok) {
        return null;
    }

    const payload = await response.json().catch(() => null);
    const token = getCookieValue(CSRF_COOKIE_NAME) || payload?.data?.csrfToken || null;
    if (token) {
        memoryCsrfToken = token;
    }
    return token;
};

/**
 * Builds a clean URL query string omitting empty/null/undefined values.
 */
export const buildQueryString = (params = {}) => {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            searchParams.set(key, String(value));
        }
    }
    const qs = searchParams.toString();
    return qs ? `?${qs}` : "";
};

/**
 * Reusable fetch wrapper configured for credentialed HttpOnly-cookie requests.
 */
export const apiRequest = async (endpoint, options = {}) => {
    const method = (options.method || "GET").toUpperCase();
    const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers = {
        Accept: "application/json",
        ...(options.body !== undefined && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
    };

    if (STATE_CHANGING_METHODS.has(method)) {
        const csrfToken = await ensureCsrfToken();
        if (csrfToken) {
            headers["X-CSRF-Token"] = csrfToken;
        }
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        method,
        headers,
        credentials: "include",
        body:
            options.body !== undefined && !isFormData && typeof options.body !== "string"
                ? JSON.stringify(options.body)
                : options.body,
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
        ? await response.json().catch(() => null)
        : await response.text().catch(() => null);

    if (!response.ok) {
        if (response.status === 401 && endpoint !== "/api/auth/login" && unauthorizedHandler) {
            memoryCsrfToken = null;
            unauthorizedHandler();
        }
        const message =
            (data && typeof data === "object" && data.message) ||
            `Request failed with status ${response.status}`;
        throw new ApiError(message, response.status, data);
    }

    if (data && typeof data === "object" && data.data?.csrfToken) {
        memoryCsrfToken = data.data.csrfToken;
    }
    if (endpoint === "/api/auth/logout") {
        memoryCsrfToken = null;
    }

    return data;
};
