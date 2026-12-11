import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole } from "../services/authService";

export default function LoginPage() {
    const { isAuthenticated, user, loading: sessionLoading, login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    if (sessionLoading) {
        return (
            <div className="mc-status-screen" role="status" aria-live="polite">
                <div className="mc-spinner" aria-hidden="true" />
                <p>Checking existing session...</p>
            </div>
        );
    }

    if (isAuthenticated && user) {
        return <Navigate to={getDashboardPathForRole(user.role)} replace />;
    }

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        const trimmedEmail = email.trim();
        if (!trimmedEmail || !password) {
            setError("Please enter both your corporate email and password.");
            return;
        }

        setSubmitting(true);
        try {
            const authenticatedUser = await login({
                email: trimmedEmail,
                password,
                rememberMe,
            });
            const requestedPath = location.state?.from?.pathname;
            const targetPath =
                requestedPath && requestedPath !== "/login"
                    ? requestedPath
                    : getDashboardPathForRole(authenticatedUser?.role);
            navigate(targetPath, { replace: true });
        } catch (err) {
            setError(err.message || "Unable to sign in. Please verify your credentials.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="mc-login-layout">
            <aside className="mc-login-brand-panel">
                <div className="mc-brand-mark">
                    <span className="mc-brand-badge">MC</span>
                    <div>
                        <p className="mc-brand-name">MY CONNECT</p>
                        <p className="mc-brand-sub">Enterprise Telecalling ERP &amp; CRM</p>
                    </div>
                </div>

                <div className="mc-brand-copy">
                    <h1>Unified telecalling operations, branch governance, and role security.</h1>
                    <p>
                        Access is provisioned exclusively by your organization administrator. All
                        sessions are protected with server-verified role permissions.
                    </p>
                </div>

                <ul className="mc-brand-highlights">
                    <li>Role-isolated dashboards for Super Admin, Branch Admin, Team Leader, and Employee</li>
                    <li>HttpOnly cookie session security with CSRF verification</li>
                    <li>Branch and team-scoped access enforcement</li>
                </ul>
            </aside>

            <main className="mc-login-form-panel">
                <div className="mc-login-card">
                    <div className="mc-login-header">
                        <span className="mc-pill">Enterprise Workspace</span>
                        <h2>Sign in to MY CONNECT</h2>
                        <p>Enter your assigned corporate credentials to continue.</p>
                    </div>

                    {error && (
                        <div className="mc-alert mc-alert-error" role="alert">
                            {error}
                        </div>
                    )}

                    <form className="mc-form" onSubmit={handleSubmit} noValidate>
                        <div className="mc-field">
                            <label htmlFor="email">Work Email</label>
                            <input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                placeholder="name@company.com"
                                value={email}
                                onChange={(e) => {
                                    setEmail(e.target.value);
                                    if (error) setError("");
                                }}
                                disabled={submitting}
                                required
                            />
                        </div>

                        <div className="mc-field">
                            <label htmlFor="password">Password</label>
                            <div className="mc-password-wrapper">
                                <input
                                    id="password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autoComplete="current-password"
                                    placeholder="Enter your password"
                                    value={password}
                                    onChange={(e) => {
                                        setPassword(e.target.value);
                                        if (error) setError("");
                                    }}
                                    disabled={submitting}
                                    required
                                />
                                <button
                                    type="button"
                                    className="mc-toggle-password"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    aria-label={showPassword ? "Hide password" : "Show password"}
                                    disabled={submitting}
                                >
                                    {showPassword ? "Hide" : "Show"}
                                </button>
                            </div>
                        </div>

                        <div className="mc-form-options">
                            <label className="mc-checkbox-label">
                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(e) => setRememberMe(e.target.checked)}
                                    disabled={submitting}
                                />
                                <span>Keep me signed in on this browser</span>
                            </label>
                        </div>

                        <button type="submit" className="mc-btn-primary" disabled={submitting}>
                            {submitting ? "Signing in..." : "Sign In"}
                        </button>
                    </form>

                    <div className="mc-demo-box">
                        <div className="mc-demo-box-header">
                            <span>Demo Super Admin Access</span>
                            <button
                                type="button"
                                className="mc-demo-fill-btn"
                                onClick={() => {
                                    setEmail("superadmin@myconnect.test");
                                    setPassword("Test@12345");
                                    if (error) setError("");
                                }}
                                disabled={submitting}
                            >
                                Fill credentials
                            </button>
                        </div>
                        <div className="mc-demo-creds">
                            <span>Email: <code>superadmin@myconnect.test</code></span>
                            <span>Password: <code>Test@12345</code></span>
                        </div>
                    </div>

                    <p className="mc-login-footer">
                        Need access? Contact your Branch Administrator or Super Admin. Self-service
                        registration is disabled.
                    </p>
                </div>
            </main>
        </div>
    );
}
