import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
    getBranchAnalytics,
    getCallAnalytics,
    getEmployeeAnalytics,
    getLeadAnalytics,
} from "../services/analyticsService";
import { ROLE_LABELS, ROLES } from "../services/authService";
import { getCallDashboard } from "../services/callService";
import { getDashboardStats } from "../services/dashboardService";
import AppLayout from "./AppLayout";
import AnalyticsChart from "./analytics/AnalyticsChart";
import {
    IconAlertCircle,
    IconBarChart,
    IconBuilding,
    IconClock,
    IconGitBranch,
    IconPhoneCall,
    IconTarget,
    IconTrendingUp,
    IconUserCheck,
    IconUsers,
} from "./common/Icons";

const STAT_CARDS = [
    { key: "totalOrganizations", label: "Organizations", icon: IconBuilding, tone: "primary" },
    { key: "totalBranches", label: "Branches", icon: IconGitBranch, tone: "info" },
    { key: "totalTeams", label: "Teams", icon: IconUsers, tone: "purple" },
    { key: "totalEmployees", label: "Total Employees", icon: IconUserCheck, tone: "neutral" },
    { key: "activeEmployees", label: "Active Staff", icon: IconUserCheck, tone: "success" },
    { key: "inactiveEmployees", label: "Inactive Staff", icon: IconUsers, tone: "muted" },
];

const getQuickActionsForRole = (role) => {
    if (role === ROLES.SUPER_ADMIN) {
        return [
            { label: "Organizations", to: "/organizations", icon: IconBuilding, primary: true },
            { label: "Branches", to: "/branches", icon: IconGitBranch },
            { label: "Employees", to: "/employees", icon: IconUserCheck },
            { label: "Leads", to: "/crm/leads", icon: IconTarget },
            { label: "Call Dashboard", to: "/calls/dashboard", icon: IconPhoneCall },
            { label: "Analytics", to: "/analytics", icon: IconBarChart },
        ];
    }
    if (role === ROLES.BRANCH_ADMIN) {
        return [
            { label: "My Branch", to: "/branches", icon: IconGitBranch, primary: true },
            { label: "Teams", to: "/teams", icon: IconUsers },
            { label: "Employees", to: "/employees", icon: IconUserCheck },
            { label: "Leads", to: "/crm/leads", icon: IconTarget },
            { label: "Call Dashboard", to: "/calls/dashboard", icon: IconPhoneCall },
        ];
    }
    if (role === ROLES.TEAM_LEADER) {
        return [
            { label: "My Team", to: "/teams", icon: IconUsers, primary: true },
            { label: "Team Employees", to: "/employees", icon: IconUserCheck },
            { label: "Leads", to: "/crm/leads", icon: IconTarget },
            { label: "Call Dashboard", to: "/calls/dashboard", icon: IconPhoneCall },
        ];
    }
    return [
        { label: "My Leads", to: "/crm/leads", icon: IconTarget, primary: true },
        { label: "Call Dashboard", to: "/calls/dashboard", icon: IconPhoneCall },
        { label: "My Tasks", to: "/tasks/my", icon: IconClock },
        { label: "My Analytics", to: "/analytics", icon: IconBarChart },
    ];
};

export default function DashboardShell({ title, subtitle, scopeDescription }) {
    const { user } = useAuth();
    const role = user?.role;
    const isAdmin = role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN;
    const canSeeEmployees = role !== ROLES.EMPLOYEE;

    const [stats, setStats] = useState(null);
    const [callStats, setCallStats] = useState(null);
    const [chartsData, setChartsData] = useState({
        callTrends: [],
        leadTrends: [],
        leadStatuses: [],
        branches: [],
        employees: [],
        conversionRate: 0,
    });
    const [statsLoading, setStatsLoading] = useState(true);
    const [chartsLoading, setChartsLoading] = useState(true);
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

        const analyticsParams = { preset: "last_30_days" };
        Promise.all([
            getCallAnalytics(analyticsParams).catch(() => null),
            getLeadAnalytics(analyticsParams).catch(() => null),
            isAdmin ? getBranchAnalytics(analyticsParams).catch(() => null) : Promise.resolve(null),
            canSeeEmployees
                ? getEmployeeAnalytics({ ...analyticsParams, page: 1, limit: 6 }).catch(() => null)
                : Promise.resolve(null),
        ])
            .then(([callRes, leadRes, branchRes, empRes]) => {
                if (!cancelled) {
                    setChartsData({
                        callTrends: callRes?.data?.dailyTrends || [],
                        leadTrends: leadRes?.data?.dailyTrends || [],
                        leadStatuses: leadRes?.data?.statusDistribution || [],
                        branches: branchRes?.data || [],
                        employees: empRes?.data || [],
                        conversionRate: leadRes?.data?.summary?.conversionRate ?? 0,
                    });
                }
            })
            .finally(() => {
                if (!cancelled) {
                    setChartsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [isAdmin, canSeeEmployees]);

    const roleLabel = ROLE_LABELS[role] || role || "Authenticated User";
    const quickActions = getQuickActionsForRole(role);

    return (
        <AppLayout>
            {/* Compact Welcome Header */}
            <section className="mc-welcome-banner">
                <div className="mc-welcome-banner-main">
                    <div className="mc-welcome-eyebrow">
                        <span className="mc-pill">{roleLabel} Workspace</span>
                        {scopeDescription && <span className="mc-welcome-scope">{scopeDescription}</span>}
                    </div>
                    <h1 className="mc-welcome-title">{title}</h1>
                    <p className="mc-welcome-subtitle">{subtitle}</p>
                </div>

                {quickActions.length > 0 && (
                    <div className="mc-quick-actions">
                        {quickActions.map((action) => {
                            const Icon = action.icon;
                            return (
                                <Link
                                    key={action.to}
                                    to={action.to}
                                    className={`mc-quick-action-btn ${
                                        action.primary ? "mc-quick-action-primary" : ""
                                    }`}
                                >
                                    <Icon size={15} />
                                    <span>{action.label}</span>
                                </Link>
                            );
                        })}
                    </div>
                )}
            </section>

            {/* Primary KPI Grid */}
            <section className="mc-section" aria-label="Organization and calling statistics">
                {statsError ? (
                    <div className="mc-alert mc-alert-error" role="alert">
                        {statsError}
                    </div>
                ) : (
                    <>
                        <div className="mc-kpi-grid">
                            {STAT_CARDS.map((card) => {
                                const Icon = card.icon;
                                return (
                                    <article key={card.key} className="mc-kpi-card">
                                        <div className="mc-kpi-top">
                                            <span className="mc-kpi-label">{card.label}</span>
                                            <span className={`mc-kpi-icon mc-kpi-icon-${card.tone}`}>
                                                <Icon size={16} />
                                            </span>
                                        </div>
                                        <strong className={`mc-kpi-value mc-kpi-value-${card.tone}`}>
                                            {statsLoading ? (
                                                <span className="mc-skeleton-num" aria-hidden="true" />
                                            ) : (
                                                stats?.[card.key] ?? 0
                                            )}
                                        </strong>
                                    </article>
                                );
                            })}
                        </div>

                        {callStats && (
                            <div className="mc-kpi-grid mc-kpi-grid-5">
                                <article className="mc-kpi-card">
                                    <div className="mc-kpi-top">
                                        <span className="mc-kpi-label">Total Calls</span>
                                        <span className="mc-kpi-icon mc-kpi-icon-primary">
                                            <IconPhoneCall size={16} />
                                        </span>
                                    </div>
                                    <strong className="mc-kpi-value">{callStats.totalCalls ?? 0}</strong>
                                    <span className="mc-kpi-hint">All logged calls</span>
                                </article>

                                <article className="mc-kpi-card">
                                    <div className="mc-kpi-top">
                                        <span className="mc-kpi-label">Calls Today</span>
                                        <span className="mc-kpi-icon mc-kpi-icon-info">
                                            <IconTrendingUp size={16} />
                                        </span>
                                    </div>
                                    <strong className="mc-kpi-value mc-kpi-value-info">
                                        {callStats.callsToday ?? 0}
                                    </strong>
                                    <span className="mc-kpi-hint">Active today</span>
                                </article>

                                <article className="mc-kpi-card">
                                    <div className="mc-kpi-top">
                                        <span className="mc-kpi-label">Pending Callbacks</span>
                                        <span className="mc-kpi-icon mc-kpi-icon-warning">
                                            <IconClock size={16} />
                                        </span>
                                    </div>
                                    <strong className="mc-kpi-value mc-kpi-value-warning">
                                        {callStats.pendingCallbacks ?? 0}
                                    </strong>
                                    <span className="mc-kpi-hint">Scheduled follow-ups</span>
                                </article>

                                <article className="mc-kpi-card">
                                    <div className="mc-kpi-top">
                                        <span className="mc-kpi-label">Overdue Callbacks</span>
                                        <span
                                            className={`mc-kpi-icon ${
                                                (callStats.overdueCallbacks ?? 0) > 0
                                                    ? "mc-kpi-icon-danger"
                                                    : "mc-kpi-icon-muted"
                                            }`}
                                        >
                                            <IconAlertCircle size={16} />
                                        </span>
                                    </div>
                                    <strong
                                        className={`mc-kpi-value ${
                                            (callStats.overdueCallbacks ?? 0) > 0
                                                ? "mc-kpi-value-danger"
                                                : ""
                                        }`}
                                    >
                                        {callStats.overdueCallbacks ?? 0}
                                    </strong>
                                    <span className="mc-kpi-hint">Requires attention</span>
                                </article>

                                <article className="mc-kpi-card">
                                    <div className="mc-kpi-top">
                                        <span className="mc-kpi-label">Lead Conversion</span>
                                        <span className="mc-kpi-icon mc-kpi-icon-success">
                                            <IconTarget size={16} />
                                        </span>
                                    </div>
                                    <strong className="mc-kpi-value mc-kpi-value-success">
                                        {chartsLoading ? "…" : `${chartsData.conversionRate}%`}
                                    </strong>
                                    <span className="mc-kpi-hint">Last 30 days</span>
                                </article>
                            </div>
                        )}
                    </>
                )}
            </section>

            {/* Data Visualizations */}
            <section className="mc-section" aria-label="Performance visualizations">
                <div className="mc-section-header">
                    <div>
                        <h2 className="mc-section-title">Operational Insights</h2>
                        <p className="mc-section-subtitle">
                            Live 30-day call activity, lead conversion, and team productivity
                        </p>
                    </div>
                    <Link to="/analytics" className="mc-btn-secondary mc-btn-sm mc-link-btn">
                        Open Full Analytics
                    </Link>
                </div>

                {chartsLoading ? (
                    <div className="mc-analytics-grid-2">
                        <div className="mc-card mc-chart-skeleton" />
                        <div className="mc-card mc-chart-skeleton" />
                    </div>
                ) : (
                    <div className="mc-analytics-grid-2">
                        <AnalyticsChart
                            title="Call Activity"
                            subtitle="Daily call volume over the last 30 days"
                            type="line"
                            data={chartsData.callTrends}
                            labelKey="date"
                            valueKey="totalCalls"
                            primaryLabel="Calls"
                            tone="primary"
                            emptyMessage="No calls recorded in the last 30 days."
                        />

                        <AnalyticsChart
                            title="Lead Conversion Trend"
                            subtitle="New leads vs converted deals (last 30 days)"
                            type="line"
                            data={chartsData.leadTrends}
                            labelKey="date"
                            valueKey="count"
                            secondaryKey="converted"
                            primaryLabel="New Leads"
                            secondaryLabel="Converted"
                            tone="success"
                            emptyMessage="No lead activity recorded in the last 30 days."
                        />

                        {isAdmin ? (
                            <AnalyticsChart
                                title="Branch Performance"
                                subtitle="Leads generated across active branches"
                                type="bar"
                                data={chartsData.branches}
                                labelKey="name"
                                valueKey="leadsGenerated"
                                primaryLabel="Leads"
                                tone="info"
                                emptyMessage="No branch performance data available yet."
                            />
                        ) : (
                            <AnalyticsChart
                                title="Lead Pipeline Distribution"
                                subtitle="Leads grouped by current stage"
                                type="bar"
                                data={chartsData.leadStatuses}
                                labelKey="status"
                                valueKey="count"
                                primaryLabel="Leads"
                                tone="info"
                                emptyMessage="No pipeline leads available yet."
                            />
                        )}

                        {canSeeEmployees ? (
                            <AnalyticsChart
                                title="Employee Productivity"
                                subtitle="Calls handled by top team members (last 30 days)"
                                type="bar"
                                data={chartsData.employees}
                                labelKey="name"
                                valueKey="callsMade"
                                primaryLabel="Calls Made"
                                tone="purple"
                                emptyMessage="No employee call activity recorded yet."
                            />
                        ) : (
                            <AnalyticsChart
                                title="Lead Pipeline Distribution"
                                subtitle="Your assigned leads by stage"
                                type="bar"
                                data={chartsData.leadStatuses}
                                labelKey="status"
                                valueKey="count"
                                primaryLabel="Leads"
                                tone="purple"
                                emptyMessage="No leads assigned yet."
                            />
                        )}
                    </div>
                )}
            </section>

            {/* Compact Session Scope Card */}
            <section className="mc-panel mc-session-card">
                <div className="mc-panel-head">
                    <h2>Session &amp; Access Scope</h2>
                    <span className="mc-status-badge mc-status-active">
                        {user?.isActive ? "Active Session" : "Inactive"}
                    </span>
                </div>
                <dl className="mc-detail-list mc-detail-list-inline">
                    <div>
                        <dt>Account</dt>
                        <dd>{user?.name || "—"}</dd>
                    </div>
                    <div>
                        <dt>Email</dt>
                        <dd>{user?.email || "—"}</dd>
                    </div>
                    <div>
                        <dt>Role</dt>
                        <dd>{roleLabel}</dd>
                    </div>
                    <div>
                        <dt>Organization ID</dt>
                        <dd>{user?.organizationId ?? "Global"}</dd>
                    </div>
                    <div>
                        <dt>Branch ID</dt>
                        <dd>{user?.branchId ?? "All Branches"}</dd>
                    </div>
                    <div>
                        <dt>Extension</dt>
                        <dd>{user?.extension || "Not assigned"}</dd>
                    </div>
                </dl>
            </section>
        </AppLayout>
    );
}
