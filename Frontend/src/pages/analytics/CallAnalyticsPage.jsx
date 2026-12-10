import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import AnalyticsChart from "../../components/analytics/AnalyticsChart";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import AnalyticsKpiCard from "../../components/analytics/AnalyticsKpiCard";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import { useAuth } from "../../context/AuthContext";
import { getCallAnalytics } from "../../services/analyticsService";
import { ROLES } from "../../services/authService";
import { formatDurationSeconds } from "../../services/callService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function CallAnalyticsPage() {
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
        getCallAnalytics(filters)
            .then((res) => {
                if (!cancelled) {
                    setData(res?.data || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load calling analytics.");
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
                    <h1 className="mc-page-title">Calling & Telephony Analytics</h1>
                    <p className="mc-page-subtitle">
                        Call volume, outcomes, talk time duration, and confirmed lead conversion indicators.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType="calls" filters={filters} label="Export Calls CSV" />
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
                <AnalyticsKpiCard label="Total Calls" value={summary.totalCalls} tone="primary" />
                <AnalyticsKpiCard label="Incoming" value={summary.incomingCalls} tone="info" />
                <AnalyticsKpiCard label="Outgoing" value={summary.outgoingCalls} tone="primary" />
                <AnalyticsKpiCard label="Answered / Completed" value={summary.answeredCalls} tone="success" />
                <AnalyticsKpiCard label="Missed" value={summary.missedCalls} tone="warning" />
                <AnalyticsKpiCard
                    label="Busy / Rejected / Failed"
                    value={(summary.busyCalls || 0) + (summary.rejectedCalls || 0) + (summary.failedCalls || 0)}
                    subtitle={`Rejected: ${summary.rejectedCalls || 0}, Busy: ${summary.busyCalls || 0}, Failed: ${summary.failedCalls || 0}`}
                    tone="danger"
                />
                <AnalyticsKpiCard
                    label="Avg Duration"
                    value={formatDurationSeconds(summary.avgDurationSeconds)}
                    subtitle={`Total: ${formatDurationSeconds(summary.totalDurationSeconds)}`}
                    tone="neutral"
                />
                <AnalyticsKpiCard
                    label="Calls on Converted Leads"
                    value={summary.callsWithConvertedLead || 0}
                    subtitle={`${summary.confirmedConversionRate || 0}% confirmed lead conversion`}
                    tone="success"
                />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Daily Call Volume Trend"
                    type="line"
                    data={data?.dailyTrends || []}
                    labelKey="date"
                    valueKey="totalCalls"
                    secondaryKey="answeredCalls"
                    primaryLabel="Total Calls"
                    secondaryLabel="Answered Calls"
                    tone="primary"
                />
                <AnalyticsChart
                    title="Call Outcomes Distribution"
                    type="bar"
                    data={data?.outcomeDistribution || []}
                    labelKey="outcome"
                    valueKey="count"
                    primaryLabel="Calls"
                    tone="success"
                />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Call Status Breakdown"
                    type="bar"
                    data={data?.statusDistribution || []}
                    labelKey="status"
                    valueKey="count"
                    primaryLabel="Calls"
                    tone="info"
                />
                {role !== ROLES.EMPLOYEE ? (
                    <AnalyticsDataTable
                        title="Calls per Team"
                        columns={[
                            { key: "teamName", header: "Team" },
                            { key: "totalCalls", header: "Calls", align: "right" },
                            {
                                key: "totalDurationSeconds",
                                header: "Talk Time",
                                align: "right",
                                render: (r) => formatDurationSeconds(r.totalDurationSeconds),
                            },
                        ]}
                        rows={data?.callsPerTeam || []}
                        loading={loading}
                        rowKey="teamId"
                    />
                ) : null}
            </div>

            <AnalyticsDataTable
                title="Calls per Employee"
                columns={[
                    { key: "name", header: "Employee" },
                    { key: "totalCalls", header: "Calls", align: "right" },
                    { key: "answeredCalls", header: "Answered", align: "right" },
                    {
                        key: "avgDurationSeconds",
                        header: "Avg Duration",
                        align: "right",
                        render: (r) => formatDurationSeconds(r.avgDurationSeconds),
                    },
                    {
                        key: "totalDurationSeconds",
                        header: "Total Talk Time",
                        align: "right",
                        render: (r) => formatDurationSeconds(r.totalDurationSeconds),
                    },
                ]}
                rows={data?.callsPerEmployee || []}
                loading={loading}
                rowKey="employeeId"
            />

            {role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN ? (
                <AnalyticsDataTable
                    title="Calls per Branch"
                    columns={[
                        { key: "branchName", header: "Branch" },
                        { key: "totalCalls", header: "Calls", align: "right" },
                        {
                            key: "totalDurationSeconds",
                            header: "Total Talk Time",
                            align: "right",
                            render: (r) => formatDurationSeconds(r.totalDurationSeconds),
                        },
                    ]}
                    rows={data?.callsPerBranch || []}
                    loading={loading}
                    rowKey="branchId"
                />
            ) : null}
        </AppLayout>
    );
}
