import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import AnalyticsChart from "../../components/analytics/AnalyticsChart";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import AnalyticsKpiCard from "../../components/analytics/AnalyticsKpiCard";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import { useAuth } from "../../context/AuthContext";
import { formatCurrencyInr, getLeadAnalytics } from "../../services/analyticsService";
import { ROLES } from "../../services/authService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function LeadAnalyticsPage() {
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
        getLeadAnalytics(filters)
            .then((res) => {
                if (!cancelled) {
                    setData(res?.data || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load lead analytics.");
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
                    <h1 className="mc-page-title">Lead Generation & Conversion Analytics</h1>
                    <p className="mc-page-subtitle">
                        Non-archived leads pipeline, conversion rate ({data?.conversionFormula || "CONVERTED / Total * 100"}), and acquisition sources.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType="leads" filters={filters} label="Export Leads CSV" />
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
                <AnalyticsKpiCard label="Total Leads" value={summary.totalLeads} tone="primary" />
                <AnalyticsKpiCard label="New Leads" value={summary.newLeads} tone="info" />
                <AnalyticsKpiCard label="Contacted" value={summary.contactedLeads} tone="neutral" />
                <AnalyticsKpiCard label="Interested" value={summary.interestedLeads} tone="primary" />
                <AnalyticsKpiCard label="Follow-up" value={summary.followUpLeads} tone="warning" />
                <AnalyticsKpiCard
                    label="Converted"
                    value={summary.convertedLeads}
                    subtitle={`Conversion: ${summary.conversionRate || 0}%`}
                    tone="success"
                />
                <AnalyticsKpiCard label="Lost" value={summary.lostLeads} tone="danger" />
                <AnalyticsKpiCard
                    label="Unassigned"
                    value={summary.unassignedLeads}
                    subtitle={`Pipeline: ${formatCurrencyInr(summary.estimatedPipelineValue)}`}
                    tone="warning"
                />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Daily Lead Creation Trend"
                    type="line"
                    data={data?.dailyTrends || []}
                    labelKey="date"
                    valueKey="count"
                    secondaryKey="converted"
                    primaryLabel="Created Leads"
                    secondaryLabel="Converted"
                    tone="primary"
                />
                <AnalyticsChart
                    title="Monthly Lead Trend"
                    type="bar"
                    data={data?.monthlyTrends || []}
                    labelKey="month"
                    valueKey="count"
                    primaryLabel="Leads"
                    tone="info"
                />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Status Distribution"
                    type="bar"
                    data={data?.statusDistribution || []}
                    labelKey="status"
                    valueKey="count"
                    primaryLabel="Leads"
                    tone="success"
                />
                <AnalyticsChart
                    title="Source Distribution"
                    type="bar"
                    data={data?.sourceDistribution || []}
                    labelKey="source"
                    valueKey="count"
                    primaryLabel="Leads"
                    tone="purple"
                />
            </div>

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title="Priority Distribution"
                    type="bar"
                    data={data?.priorityDistribution || []}
                    labelKey="priority"
                    valueKey="count"
                    primaryLabel="Leads"
                    tone="warning"
                />
                <AnalyticsChart
                    title="Assignment Trend (Daily)"
                    type="bar"
                    data={data?.assignmentTrends || []}
                    labelKey="date"
                    valueKey="count"
                    primaryLabel="Assignments"
                    tone="info"
                />
            </div>

            <div className="mc-analytics-grid-2">
                {role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN ? (
                    <AnalyticsDataTable
                        title="Branch-wise Lead Generation"
                        columns={[
                            { key: "branchName", header: "Branch" },
                            { key: "totalLeads", header: "Leads Generated", align: "right" },
                            { key: "convertedLeads", header: "Converted", align: "right" },
                            {
                                key: "conversionRate",
                                header: "Conv %",
                                align: "right",
                                render: (r) => `${r.conversionRate}%`,
                            },
                        ]}
                        rows={data?.branchGeneration || []}
                        loading={loading}
                        rowKey="branchId"
                    />
                ) : null}

                {role !== ROLES.EMPLOYEE ? (
                    <AnalyticsDataTable
                        title="Team-wise Lead Generation"
                        columns={[
                            { key: "teamName", header: "Team" },
                            { key: "totalLeads", header: "Leads Generated", align: "right" },
                            { key: "convertedLeads", header: "Converted", align: "right" },
                            {
                                key: "conversionRate",
                                header: "Conv %",
                                align: "right",
                                render: (r) => `${r.conversionRate}%`,
                            },
                        ]}
                        rows={data?.teamGeneration || []}
                        loading={loading}
                        rowKey="teamId"
                    />
                ) : null}
            </div>

            <AnalyticsDataTable
                title="Employee-wise Lead Assignment & Generation"
                columns={[
                    { key: "name", header: "Employee" },
                    { key: "totalLeads", header: "Leads", align: "right" },
                    { key: "convertedLeads", header: "Converted", align: "right" },
                    {
                        key: "conversionRate",
                        header: "Conv %",
                        align: "right",
                        render: (r) => `${r.conversionRate}%`,
                    },
                ]}
                rows={data?.employeeGeneration || []}
                loading={loading}
                rowKey="employeeId"
            />
        </AppLayout>
    );
}
