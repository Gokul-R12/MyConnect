import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import AnalyticsChart from "../../components/analytics/AnalyticsChart";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import AnalyticsKpiCard from "../../components/analytics/AnalyticsKpiCard";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import { useAuth } from "../../context/AuthContext";
import { getFollowUpAnalytics } from "../../services/analyticsService";
import { ROLES } from "../../services/authService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function FollowUpAnalyticsPage() {
    const { user } = useAuth();
    const role = user?.role;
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

    useEffect(() => {
        let cancelled = false;
        getFollowUpAnalytics(filters)
            .then((res) => {
                if (!cancelled) {
                    setData(res?.data || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load follow-up analytics.");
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
    }, [filters]);

    const handleFilterChange = (next) => {
        setLoading(true);
        setFilters(next);
    };

    const summary = data?.summary || {};

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <h1 className="mc-page-title">Follow-up & Task Analytics</h1>
                    <p className="mc-page-subtitle">
                        Combined operational visibility across Tasks and Call Callbacks without double counting.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType="followups" filters={filters} label="Export Follow-ups CSV" />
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
            />

            {error ? (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            ) : null}

            <div className="mc-stats-grid mc-analytics-kpi-grid">
                <AnalyticsKpiCard label="Total Tasks" value={summary.totalTasks} tone="primary" />
                <AnalyticsKpiCard
                    label="Completed Tasks"
                    value={summary.completedTasks}
                    subtitle={`Completion rate: ${summary.completionRate || 0}%`}
                    tone="success"
                />
                <AnalyticsKpiCard
                    label="Pending / In Progress"
                    value={(summary.pendingTasks || 0) + (summary.inProgressTasks || 0)}
                    subtitle={`Pending: ${summary.pendingTasks || 0}, In Progress: ${summary.inProgressTasks || 0}`}
                    tone="info"
                />
                <AnalyticsKpiCard label="Overdue Tasks" value={summary.overdueTasks} tone="danger" />
                <AnalyticsKpiCard
                    label="Avg Task Completion"
                    value={`${summary.avgTaskCompletionMinutes || 0} min`}
                    subtitle={`Combined rate: ${summary.combinedCompletionRate || 0}%`}
                    tone="neutral"
                />
                <AnalyticsKpiCard label="Upcoming Callbacks" value={summary.upcomingCallbacks} tone="primary" />
                <AnalyticsKpiCard label="Completed Callbacks" value={summary.completedCallbacks} tone="success" />
                <AnalyticsKpiCard label="Overdue Callbacks" value={summary.overdueCallbacks} tone="warning" />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Daily Follow-up Completions"
                    subtitle="Completed tasks vs completed call callbacks"
                    type="line"
                    data={data?.dailyCompletionTrends || []}
                    labelKey="date"
                    valueKey="completedTasks"
                    secondaryKey="completedCallbacks"
                    primaryLabel="Tasks Completed"
                    secondaryLabel="Callbacks Completed"
                    tone="success"
                />
                <AnalyticsChart
                    title="Open Follow-up Workload by Employee"
                    subtitle="Pending tasks + active callbacks currently assigned"
                    type="bar"
                    data={data?.employeeWorkload || []}
                    labelKey="name"
                    valueKey="totalOpen"
                    primaryLabel="Open Follow-ups"
                    tone="warning"
                />
            </div>

            <AnalyticsDataTable
                title="Employee Follow-up Workload & Overdue Items"
                columns={[
                    { key: "name", header: "Employee" },
                    { key: "openTasks", header: "Open Tasks", align: "right" },
                    { key: "overdueTasks", header: "Overdue Tasks", align: "right" },
                    { key: "openCallbacks", header: "Open Callbacks", align: "right" },
                    { key: "overdueCallbacks", header: "Overdue Callbacks", align: "right" },
                    { key: "totalOpen", header: "Total Open", align: "right" },
                ]}
                rows={data?.employeeWorkload || []}
                loading={loading}
                rowKey="employeeId"
            />
        </AppLayout>
    );
}
