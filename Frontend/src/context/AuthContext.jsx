import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { registerUnauthorizedHandler } from "../services/api";
import { getCurrentUser, loginUser, logoutUser } from "../services/authService";

const AuthContext = createContext(null);

/**
 * Provides authentication state and session lifecycle actions.
 * Authentication uses an HttpOnly cookie managed by the backend, so the raw JWT
 * is intentionally never stored in localStorage or exposed to client JavaScript (`token` stays null).
 */
export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    const restoreSession = useCallback(async () => {
        setLoading(true);
        try {
            const currentUser = await getCurrentUser();
            setUser(currentUser);
            return currentUser;
        } catch {
            setUser(null);
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        registerUnauthorizedHandler(() => {
            setUser(null);
        });
        return () => {
            registerUnauthorizedHandler(null);
        };
    }, []);

    useEffect(() => {
        let cancelled = false;

        getCurrentUser()
            .then((currentUser) => {
                if (!cancelled) {
                    setUser(currentUser);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setUser(null);
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, []);

    const login = useCallback(async (credentials) => {
        const authenticatedUser = await loginUser(credentials);
        setUser(authenticatedUser);
        return authenticatedUser;
    }, []);

    const logout = useCallback(async () => {
        try {
            await logoutUser();
        } finally {
            setUser(null);
        }
    }, []);

    const value = useMemo(
        () => ({
            user,
            token: null,
            isAuthenticated: Boolean(user),
            loading,
            login,
            logout,
            restoreSession,
        }),
        [user, loading, login, logout, restoreSession]
    );

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
