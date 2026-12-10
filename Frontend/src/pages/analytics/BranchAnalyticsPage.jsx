import { useEffect, useState } from "react";
import AppLayout from "../../components/AppLayout";
import AnalyticsChart from "../../components/analytics/AnalyticsChart";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import AnalyticsDateFilter from "../../components/analytics/AnalyticsDateFilter";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { getBranchAnalytics, getTeamAnalytics } from "../../services/analyticsService";
import { ROLES } from "../../services/authService";
import { formatDurationSeconds } from "../../services/callService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

export default function BranchAnalyticsPage() {
    const { user } = useAuth();
    const role = user?.role;
    const isAdmin = role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN;
    const scopeOptions = useScopeFilterOptions(role);

    const [activeTab, setActiveTab] = useState(isAdmin ? "branches" : "teams");
    const [filters, setFilters] = useState({
        preset: "last_30_days",
        dateFrom: "",
        dateTo: "",
        branchId: "",
        teamId: "",
        employeeId: "",
    });
    const [branchRows, setBranchRows] = useState([]);
    const [teamRows, setTeamRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            isAdmin ? getBranchAnalytics(filters) : Promise.resolve({ data: [] }),
            getTeamAnalytics(filters),
        ])
            .then(([bRes, tRes]) => {
                if (!cancelled) {
                    setBranchRows(bRes?.data || []);
                    setTeamRows(tRes?.data || []);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load branch and team analytics.");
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
    }, [filters, isAdmin]);

    const handleFilterChange = (next) => {
        setLoading(true);
        setFilters(next);
    };

    const currentTab = !isAdmin ? "teams" : activeTab;
    const rows = currentTab === "branches" ? branchRows : teamRows;

    const columns = [
        { key: "name", header: currentTab === "branches" ? "Branch" : "Team" },
        { key: "code", header: "Code" },
        ...(currentTab === "teams" ? [{ key: "branchName", header: "Branch" }] : []),
        {
            key: "isActive",
            header: "Status",
            render: (r) => <StatusBadge active={r.isActive} />,
        },
        { key: "totalEmployees", header: "Employees", align: "right" },
        { key: "activeEmployees", header: "Active Staff", align: "right" },
        { key: "leadsGenerated", header: "Leads", align: "right" },
        { key: "leadsConverted", header: "Converted", align: "right" },
        {
            key: "conversionRate",
            header: "Conv %",
            align: "right",
            render: (r) => `${r.conversionRate}%`,
        },
        { key: "callsMade", header: "Calls", align: "right" },
        {
            key: "callDurationSeconds",
            header: "Talk Time",
            align: "right",
            render: (r) => formatDurationSeconds(r.callDurationSeconds),
        },
        { key: "completedTasks", header: "Tasks Done", align: "right" },
        { key: "pendingCallbacks", header: "Pending CB", align: "right" },
        { key: "overdueFollowUps", header: "Overdue", align: "right" },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <h1 className="mc-page-title">
                        {isAdmin ? "Branch & Team Comparison" : "Team Analytics"}
                    </h1>
                    <p className="mc-page-subtitle">
                        Operational output across permitted organizational units.
                    </p>
                </div>
                <div className="mc-page-actions">
                    {isAdmin ? (
                        <ExportReportButton reportType="branches" filters={filters} label="Export Branch CSV" />
                    ) : null}
                </div>
            </div>

            <AnalyticsDateFilter
                filters={filters}
                onChange={handleFilterChange}
                branches={scopeOptions.branches}
                teams={scopeOptions.teams}
                showBranch={role === ROLES.SUPER_ADMIN}
                showTeam={currentTab === "teams" && isAdmin}
            />

            {isAdmin ? (
                <div className="mc-tabs" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={currentTab === "branches"}
                        className={`mc-tab ${currentTab === "branches" ? "mc-tab-active" : ""}`}
                        onClick={() => setActiveTab("branches")}
                    >
                        Branches ({branchRows.length})
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={currentTab === "teams"}
                        className={`mc-tab ${currentTab === "teams" ? "mc-tab-active" : ""}`}
                        onClick={() => setActiveTab("teams")}
                    >
                        Teams ({teamRows.length})
                    </button>
                </div>
            ) : null}

            <div className="mc-analytics-grid-2">
                <AnalyticsChart
                    title={currentTab === "branches" ? "Leads Generated by Branch" : "Leads Generated by Team"}
                    type="bar"
                    data={rows}
                    labelKey="name"
                    valueKey="leadsGenerated"
                    primaryLabel="Leads"
                    tone="primary"
                />
                <AnalyticsChart
                    title={currentTab === "branches" ? "Calls Made by Branch" : "Calls Made by Team"}
                    type="bar"
                    data={rows}
                    labelKey="name"
                    valueKey="callsMade"
                    primaryLabel="Calls"
                    tone="success"
                />
            </div>

            <AnalyticsDataTable
                title={currentTab === "branches" ? "Branch Comparison Table" : "Team Comparison Table"}
                columns={columns}
                rows={rows}
                loading={loading}
                error={error}
                rowKey="id"
            />
        </AppLayout>
    );
}
