import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole, ROLE_LABELS } from "../services/authService";

export default function UnauthorizedPage() {
    const { user, isAuthenticated, logout } = useAuth();
    const navigate = useNavigate();

    const handleGoToDashboard = () => {
        if (user?.role) {
            navigate(getDashboardPathForRole(user.role), { replace: true });
        } else {
            navigate("/login", { replace: true });
        }
    };

    const handleSignOut = async () => {
        await logout();
        navigate("/login", { replace: true });
    };

    return (
        <main className="mc-status-screen">
            <div className="mc-status-card">
                <span className="mc-pill mc-pill-warning">403 · Access Restricted</span>
                <h1>Unauthorized Access</h1>
                <p>
                    Your account does not have permission to view the requested workspace.
                    {isAuthenticated && user?.role
                        ? ` You are signed in as ${ROLE_LABELS[user.role] || user.role}.`
                        : ""}
                </p>

                <div className="mc-status-actions">
                    <button type="button" className="mc-btn-primary" onClick={handleGoToDashboard}>
                        {isAuthenticated ? "Return to My Dashboard" : "Go to Sign In"}
                    </button>
                    {isAuthenticated && (
                        <button type="button" className="mc-btn-secondary" onClick={handleSignOut}>
                            Sign Out
                        </button>
                    )}
                </div>
            </div>
        </main>
    );
}
