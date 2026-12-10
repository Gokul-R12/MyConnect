import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { ROLE_LABELS, ROLES } from "../services/authService";
import { getCallDashboard } from "../services/callService";
import { getDashboardStats } from "../services/dashboardService";
import AppLayout from "./AppLayout";

const STAT_CARDS = [
    { key: "totalOrganizations", label: "Total Organizations" },
    { key: "totalBranches", label: "Total Branches" },
    { key: "totalTeams", label: "Total Teams" },
    { key: "totalEmployees", label: "Total Employees" },
    { key: "activeEmployees", label: "Active Employees", tone: "positive" },
    { key: "inactiveEmployees", label: "Inactive Employees", tone: "muted" },
];

const getQuickActionsForRole = (role) => {
    if (role === ROLES.SUPER_ADMIN) {
        return [
            { label: "Manage Organizations", to: "/organizations" },
            { label: "Manage Branches", to: "/branches" },
            { label: "Manage Teams", to: "/teams" },
            { label: "Manage Employees", to: "/employees" },
            { label: "Analytics & Reports", to: "/analytics" },
        ];
    }
    if (role === ROLES.BRANCH_ADMIN) {
        return [
            { label: "View My Branch", to: "/branches" },
            { label: "Manage Branch Teams", to: "/teams" },
            { label: "Manage Branch Employees", to: "/employees" },
            { label: "Analytics & Reports", to: "/analytics" },
        ];
    }
    if (role === ROLES.TEAM_LEADER) {
        return [
            { label: "View My Team", to: "/teams" },
            { label: "View Team Employees", to: "/employees" },
            { label: "Analytics & Reports", to: "/analytics" },
        ];
    }
    return [
        { label: "My Analytics", to: "/analytics" },
        { label: "My Reports", to: "/reports" },
    ];
};

export default function DashboardShell({ title, subtitle, scopeDescription, plannedModules = [] }) {
    const { user } = useAuth();
    const [stats, setStats] = useState(null);
    const [callStats, setCallStats] = useState(null);
    const [statsLoading, setStatsLoading] = useState(true);
    const [statsError, setStatsError] = useState("");

    useEffect(() => {
        let cancelled = false;

        Promise.all([getDashboardStats(), getCallDashboard().catch(() => null)])
            .then(([orgData, callData]) => {
                if (!cancelled) {
                    setStats(orgData);
                    setCallStats(callData?.summary || null);
                    setStatsError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setStatsError(err.message || "Unable to load live statistics.");
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setStatsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, []);

    const roleLabel = ROLE_LABELS[user?.role] || user?.role || "Authenticated User";
    const quickActions = getQuickActionsForRole(user?.role);

    return (
        <AppLayout>
            <section className="mc-welcome-card">
                <div>
                    <span className="mc-pill">{roleLabel} Workspace</span>
                    <h1>{title}</h1>
                    <p>{subtitle}</p>
                </div>
                <p className="mc-scope-note">{scopeDescription}</p>
                {quickActions.length > 0 && (
                    <div className="mc-quick-actions">
                        {quickActions.map((action) => (
                            <Link key={action.to} to={action.to} className="mc-btn-secondary mc-link-btn">
                                {action.label}
                            </Link>
                        ))}
                        <Link to="/calls/dashboard" className="mc-btn-secondary mc-link-btn">
                            Calling Dashboard
                        </Link>
                    </div>
                )}
            </section>

            <section aria-label="Scope statistics">
                {statsError ? (
                    <div className="mc-alert mc-alert-error" role="alert">
                        {statsError}
                    </div>
                ) : (
                    <>
                        <div className="mc-stats-grid">
                            {STAT_CARDS.map((card) => (
                                <article key={card.key} className="mc-stat-card">
                                    <span className="mc-stat-label">{card.label}</span>
                                    <strong className={`mc-stat-value ${card.tone ? `mc-stat-${card.tone}` : ""}`}>
                                        {statsLoading ? "…" : stats?.[card.key] ?? 0}
                                    </strong>
                                </article>
                            ))}
                        </div>
                        {callStats && (
                            <div className="mc-stats-grid mc-call-mini-stats">
                                <article className="mc-stat-card">
                                    <span className="mc-stat-label">Total Calls</span>
                                    <strong className="mc-stat-value">{callStats.totalCalls ?? 0}</strong>
                                </article>
                                <article className="mc-stat-card">
                                    <span className="mc-stat-label">Calls Today</span>
                                    <strong className="mc-stat-value">{callStats.callsToday ?? 0}</strong>
                                </article>
                                <article className="mc-stat-card">
                                    <span className="mc-stat-label">Pending Callbacks</span>
                                    <strong className="mc-stat-value">{callStats.pendingCallbacks ?? 0}</strong>
                                </article>
                                <article className="mc-stat-card">
                                    <span className="mc-stat-label">Overdue Callbacks</span>
                                    <strong className="mc-stat-value mc-text-danger">
                                        {callStats.overdueCallbacks ?? 0}
                                    </strong>
                                </article>
                            </div>
                        )}
                    </>
                )}
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Authenticated Session Details</h2>
                    <dl className="mc-detail-list">
                        <div>
                            <dt>Account Name</dt>
                            <dd>{user?.name || "—"}</dd>
                        </div>
                        <div>
                            <dt>Email</dt>
                            <dd>{user?.email || "—"}</dd>
                        </div>
                        <div>
                            <dt>Verified Role</dt>
                            <dd>{user?.role || "—"}</dd>
                        </div>
                        <div>
                            <dt>Account Status</dt>
                            <dd>{user?.isActive ? "Active" : "Inactive"}</dd>
                        </div>
                        <div>
                            <dt>Organization ID</dt>
                            <dd>{user?.organizationId ?? "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Branch ID</dt>
                            <dd>{user?.branchId ?? "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Team ID</dt>
                            <dd>{user?.teamId ?? "Not assigned"}</dd>
                        </div>
                        <div>
                            <dt>Telephony Extension</dt>
                            <dd>{user?.extension || "Not assigned"}</dd>
                        </div>
                    </dl>
                </div>

                <div className="mc-panel">
                    <h2>Role Module Readiness</h2>
                    <p className="mc-panel-lead">
                        Phase 2 enables database-backed Organization, Branch, Team, and Employee
                        administration within your RBAC scope.
                    </p>
                    <ul className="mc-module-list">
                        {plannedModules.map((moduleName) => (
                            <li key={moduleName}>
                                <span>{moduleName}</span>
                                <span className="mc-status-tag">Pending Future Phase</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>
        </AppLayout>
    );
}
