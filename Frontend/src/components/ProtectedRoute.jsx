import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

/**
 * Guards routes by verifying active session authentication and optional allowed RBAC roles.
 */
export default function ProtectedRoute({ allowedRoles }) {
    const { user, isAuthenticated, loading } = useAuth();
    const location = useLocation();

    if (loading) {
        return (
            <div className="mc-status-screen" role="status" aria-live="polite">
                <div className="mc-spinner" aria-hidden="true" />
                <p>Verifying session...</p>
            </div>
        );
    }

    if (!isAuthenticated) {
        return <Navigate to="/login" replace state={{ from: location }} />;
    }

    if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
        if (!allowedRoles.includes(user?.role)) {
            return <Navigate to="/unauthorized" replace />;
        }
    }

    return <Outlet />;
}
