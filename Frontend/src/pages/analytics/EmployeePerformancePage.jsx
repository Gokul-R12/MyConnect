import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { getEmployeeAnalytics } from "../../services/analyticsService";
import { ROLES } from "../../services/authService";
import { formatDurationSeconds } from "../../services/callService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function EmployeePerformancePage() {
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
        page: 1,
        limit: 15,
    });
    const [rows, setRows] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        getEmployeeAnalytics(filters)
            .then((res) => {
                if (!cancelled) {
                    setRows(res?.data || []);
                    setPagination(res?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load employee performance.");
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
        setFilters({ ...next, page: 1 });
    };

    const handlePageChange = (page) => {
        setLoading(true);
        setFilters((prev) => ({ ...prev, page }));
    };

    const columns = [
        {
            key: "name",
            header: "Employee",
            render: (r) => (
                <div>
                    <strong>{r.name}</strong>
                    <div className="mc-cell-sub">{r.email}</div>
                </div>
            ),
        },
        { key: "branchName", header: "Branch" },
        { key: "teamName", header: "Team" },
        {
            key: "isActive",
            header: "Status",
            render: (r) => <StatusBadge active={r.isActive} />,
        },
        { key: "leadsAssigned", header: "Assigned", align: "right" },
        { key: "leadsContacted", header: "Contacted", align: "right" },
        { key: "leadsConverted", header: "Converted", align: "right" },
        {
            key: "conversionRate",
            header: "Conv %",
            align: "right",
            render: (r) => `${r.conversionRate}%`,
        },
        { key: "callsMade", header: "Calls", align: "right" },
        { key: "answeredCalls", header: "Answered", align: "right" },
        {
            key: "avgCallDurationSeconds",
            header: "Avg Call",
            align: "right",
            render: (r) => formatDurationSeconds(r.avgCallDurationSeconds),
        },
        { key: "completedTasks", header: "Tasks Done", align: "right" },
        { key: "pendingTasks", header: "Pending", align: "right" },
        { key: "overdueTasks", header: "Overdue", align: "right" },
        { key: "callbacksCompleted", header: "Callbacks Done", align: "right" },
        {
            key: "followUpCompletionRate",
            header: "Follow-up %",
            align: "right",
            render: (r) => `${r.followUpCompletionRate}%`,
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <h1 className="mc-page-title">
                        {role === ROLES.EMPLOYEE ? "My Performance Metrics" : "Employee Performance Analytics"}
                    </h1>
                    <p className="mc-page-subtitle">
                        Transparent component metrics across leads, calls, callbacks, and task execution.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType="employees" filters={filters} label="Export Employee CSV" />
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

            <AnalyticsDataTable
                title="Productivity Breakdown"
                columns={columns}
                rows={rows}
                loading={loading}
                error={error}
                rowKey="employeeId"
                pagination={pagination}
                onPageChange={handlePageChange}
            />
        </AppLayout>
    );
}
