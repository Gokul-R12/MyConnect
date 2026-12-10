import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import AnalyticsChart from "../../components/analytics/AnalyticsChart";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import AnalyticsKpiCard from "../../components/analytics/AnalyticsKpiCard";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import { useAuth } from "../../context/AuthContext";
import {
    getBranchAnalytics,
    getCallAnalytics,
    getEmployeeAnalytics,
    getFollowUpAnalytics,
    getLeadAnalytics,
    getOverviewAnalytics,
} from "../../services/analyticsService";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { formatDurationSeconds } from "../../services/callService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function AnalyticsDashboardPage() {
    const { user } = useAuth();
    const role = user?.role;
    const isAdmin = role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN;
    const canSeeOrgBranches = role === ROLES.SUPER_ADMIN;
    const scopeOptions = useScopeFilterOptions(role);

    const [filters, setFilters] = useState({
        preset: "last_30_days",
        dateFrom: "",
        dateTo: "",
        branchId: "",
        teamId: "",
        employeeId: "",
    });
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;

        Promise.all([
            getOverviewAnalytics(filters),
            getLeadAnalytics(filters),
            getCallAnalytics(filters),
            getEmployeeAnalytics({ ...filters, page: 1, limit: 8 }),
            getFollowUpAnalytics(filters),
            isAdmin ? getBranchAnalytics(filters) : Promise.resolve({ data: [] }),
        ])
            .then(([overviewRes, leadsRes, callsRes, empRes, followRes, branchRes]) => {
                if (!cancelled) {
                    setData({
                        overview: overviewRes?.data || null,
                        leads: leadsRes?.data || null,
                        calls: callsRes?.data || null,
                        employees: empRes?.data || [],
                        followups: followRes?.data || null,
                        branches: branchRes?.data || [],
                    });
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load analytics dashboard.");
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
    }, [filters, isAdmin, refreshKey]);

    const handleFilterChange = (next) => {
        setLoading(true);
        setFilters(next);
    };

    const overviewSummary = data?.overview?.summary || {};
    const orgComparison = data?.overview?.organizationComparison || [];
    const leadSummary = data?.leads?.summary || {};
    const callSummary = data?.calls?.summary || {};
    const followSummary = data?.followups?.summary || {};

    const employeeColumns = [
        { key: "name", header: "Employee" },
        { key: "branchName", header: "Branch" },
        { key: "leadsAssigned", header: "Assigned Leads", align: "right" },
        { key: "leadsConverted", header: "Converted", align: "right" },
        {
            key: "conversionRate",
            header: "Conversion %",
            align: "right",
            render: (row) => `${row.conversionRate}%`,
        },
        { key: "callsMade", header: "Calls", align: "right" },
        {
            key: "followUpCompletionRate",
            header: "Follow-up %",
            align: "right",
            render: (row) => `${row.followUpCompletionRate}%`,
        },
    ];

    const branchColumns = [
        { key: "name", header: "Branch" },
        { key: "activeEmployees", header: "Active Staff", align: "right" },
        { key: "leadsGenerated", header: "Leads", align: "right" },
        { key: "leadsConverted", header: "Converted", align: "right" },
        {
            key: "conversionRate",
            header: "Conversion %",
            align: "right",
            render: (row) => `${row.conversionRate}%`,
        },
        { key: "callsMade", header: "Calls", align: "right" },
        { key: "overdueFollowUps", header: "Overdue", align: "right" },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <h1 className="mc-page-title">Analytics & Performance Hub</h1>
                    <p className="mc-page-subtitle">
                        Real-time enterprise KPIs scoped for {ROLE_LABELS[role] || role}.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType="summary" filters={filters} label="Export Summary CSV" />
                    <Link to="/reports" className="mc-btn mc-btn-primary">
                        Reports Center
                    </Link>
                </div>
            </div>

            <AnalyticsDateFilter
                filters={filters}
                onChange={handleFilterChange}
                branches={scopeOptions.branches}
                teams={scopeOptions.teams}
                employees={scopeOptions.employees}
                showBranch={role === ROLES.SUPER_ADMIN}
                showTeam={role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN}
                showEmployee={role !== ROLES.EMPLOYEE}
                extraSlot={
                    <button
                        type="button"
                        className="mc-btn mc-btn-secondary"
                        onClick={() => {
                            setLoading(true);
                            setRefreshKey((k) => k + 1);
                        }}
                    >
                        Refresh
                    </button>
                }
            />

            {error ? (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            ) : null}

            <div className="mc-analytics-subnav">
                <Link to="/analytics/leads" className="mc-chip-link">Lead Analytics</Link>
                <Link to="/analytics/calls" className="mc-chip-link">Calling Analytics</Link>
                <Link to="/analytics/employees" className="mc-chip-link">Employee Performance</Link>
                {role !== ROLES.EMPLOYEE ? (
                    <Link to="/analytics/branches" className="mc-chip-link">
                        {isAdmin ? "Branch & Team Analytics" : "Team Analytics"}
                    </Link>
                ) : null}
                <Link to="/analytics/followups" className="mc-chip-link">Follow-up Analytics</Link>
            </div>

            {loading && !data ? (
                <div className="mc-table-state" role="status">
                    <div className="mc-spinner" aria-hidden="true" />
                    <p>Loading analytics...</p>
                </div>
            ) : (
                <>
                    <div className="mc-stats-grid mc-analytics-kpi-grid">
                        {canSeeOrgBranches ? (
                            <>
                                <AnalyticsKpiCard
                                    label="Organizations"
                                    value={overviewSummary.totalOrganizations}
                                    subtitle={`${overviewSummary.activeOrganizations || 0} active`}
                                    tone="primary"
                                />
                                <AnalyticsKpiCard
                                    label="Branches"
                                    value={overviewSummary.totalBranches}
                                    subtitle={`${overviewSummary.activeBranches || 0} active`}
                                    tone="info"
                                />
                            </>
                        ) : null}
                        {role !== ROLES.EMPLOYEE ? (
                            <AnalyticsKpiCard
                                label="Employees"
                                value={overviewSummary.totalEmployees}
                                subtitle={`${overviewSummary.activeEmployees || 0} active`}
                                tone="neutral"
                            />
                        ) : null}
                        <AnalyticsKpiCard
                            label="Total Leads"
                            value={leadSummary.totalLeads}
                            subtitle={`${leadSummary.convertedLeads || 0} converted (${leadSummary.conversionRate || 0}%)`}
                            tone="success"
                        />
                        <AnalyticsKpiCard
                            label="Total Calls"
                            value={callSummary.totalCalls}
                            subtitle={`Avg ${formatDurationSeconds(callSummary.avgDurationSeconds)} | Total ${formatDurationSeconds(callSummary.totalDurationSeconds)}`}
                            tone="primary"
                        />
                        <AnalyticsKpiCard
                            label="Follow-up Rate"
                            value={`${followSummary.completionRate || 0}%`}
                            subtitle={`${overviewSummary.pendingTasks || 0} pending tasks, ${overviewSummary.overdueTasks || 0} overdue`}
                            tone={overviewSummary.overdueTasks > 0 ? "warning" : "success"}
                        />
                        <AnalyticsKpiCard
                            label="Pending Callbacks"
                            value={overviewSummary.pendingCallbacks}
                            subtitle={`${followSummary.overdueCallbacks || 0} overdue callbacks`}
                            tone={followSummary.overdueCallbacks > 0 ? "danger" : "info"}
                        />
                    </div>

                    <div className="mc-analytics-grid-2">
                        <AnalyticsChart
                            title="Lead Generation & Conversion Trend"
                            subtitle="Daily new leads vs converted leads in selected window"
                            type="line"
                            data={data?.leads?.dailyTrends || []}
                            labelKey="date"
                            valueKey="count"
                            secondaryKey="converted"
                            primaryLabel="Leads Created"
                            secondaryLabel="Converted Leads"
                            tone="primary"
                        />
                        <AnalyticsChart
                            title="Daily Calling Activity"
                            subtitle="Call volume over selected date range"
                            type="line"
                            data={data?.calls?.dailyTrends || []}
                            labelKey="date"
                            valueKey="totalCalls"
                            primaryLabel="Total Calls"
                            tone="info"
                        />
                    </div>

                    <div className="mc-analytics-grid-2">
                        <AnalyticsChart
                            title="Lead Source Distribution"
                            subtitle="Leads acquired by marketing/outreach channel"
                            type="bar"
                            data={data?.leads?.sourceDistribution || []}
                            labelKey="source"
                            valueKey="count"
                            primaryLabel="Leads"
                            tone="purple"
                        />
                        <AnalyticsChart
                            title="Lead Status Breakdown"
                            subtitle="Active pipeline stage distribution"
                            type="bar"
                            data={data?.leads?.statusDistribution || []}
                            labelKey="status"
                            valueKey="count"
                            primaryLabel="Leads"
                            tone="success"
                        />
                    </div>

                    {orgComparison.length > 0 ? (
                        <AnalyticsDataTable
                            title="Organization Comparison"
                            subtitle="Cross-organization metrics for Global Super Admin"
                            columns={[
                                { key: "name", header: "Organization" },
                                { key: "code", header: "Code" },
                                { key: "branchesCount", header: "Branches", align: "right" },
                                { key: "employeesCount", header: "Employees", align: "right" },
                                { key: "leadsCount", header: "Leads", align: "right" },
                                { key: "convertedLeads", header: "Converted", align: "right" },
                                {
                                    key: "conversionRate",
                                    header: "Conversion %",
                                    align: "right",
                                    render: (row) => `${row.conversionRate}%`,
                                },
                                { key: "callsCount", header: "Calls", align: "right" },
                            ]}
                            rows={orgComparison}
                            loading={loading}
                            rowKey="id"
                        />
                    ) : null}

                    {isAdmin ? (
                        <AnalyticsDataTable
                            title="Branch Performance Summary"
                            subtitle="Operational comparison across permitted branches"
                            columns={branchColumns}
                            rows={data?.branches || []}
                            loading={loading}
                            rowKey="id"
                            headerAction={
                                <Link to="/analytics/branches" className="mc-btn mc-btn-sm mc-btn-secondary">
                                    Full View
                                </Link>
                            }
                        />
                    ) : null}

                    <AnalyticsDataTable
                        title="Employee Performance Snapshot"
                        subtitle="Component lead, calling, and follow-up metrics"
                        columns={employeeColumns}
                        rows={data?.employees || []}
                        loading={loading}
                        rowKey="employeeId"
                        headerAction={
                            <Link to="/analytics/employees" className="mc-btn mc-btn-sm mc-btn-secondary">
                                Full Leaderboard
                            </Link>
                        }
                    />
                </>
            )}
        </AppLayout>
    );
}
