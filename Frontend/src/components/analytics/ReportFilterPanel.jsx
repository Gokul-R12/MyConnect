import { REPORT_TYPE_OPTIONS } from "../../services/reportService";
import { DATE_PRESET_OPTIONS } from "../../services/analyticsService";
import { LEAD_STATUS_LIST } from "../../services/leadService";
import { CALL_OUTCOME_LIST } from "../../services/callService";

export default function ReportFilterPanel({
    reportType,
    onReportTypeChange,
    filters,
    onFiltersChange,
    canViewBranches = false,
    branches = [],
    teams = [],
    employees = [],
    showBranchFilter = false,
    showTeamFilter = false,
    showEmployeeFilter = false,
}) {
    const visibleReportTypes = REPORT_TYPE_OPTIONS.filter((opt) => !opt.adminOnly || canViewBranches);

    const updateFilter = (key, value) => {
        if (key === "preset" && value !== "custom") {
            onFiltersChange({ ...filters, preset: value, dateFrom: "", dateTo: "", page: 1 });
            return;
        }
        onFiltersChange({ ...filters, [key]: value, page: 1 });
    };

    return (
        <div className="mc-card mc-report-filter-panel">
            <div className="mc-report-filter-grid">
                <div className="mc-filter-group">
                    <label className="mc-filter-label" htmlFor="report-type-select">
                        Report Type
                    </label>
                    <select
                        id="report-type-select"
                        className="mc-select"
                        value={reportType}
                        onChange={(e) => onReportTypeChange(e.target.value)}
                    >
                        {visibleReportTypes.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

                <div className="mc-filter-group">
                    <label className="mc-filter-label" htmlFor="report-preset-select">
                        Date Range
                    </label>
                    <select
                        id="report-preset-select"
                        className="mc-select"
                        value={filters.preset || "last_30_days"}
                        onChange={(e) => updateFilter("preset", e.target.value)}
                    >
                        {DATE_PRESET_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>

                {filters.preset === "custom" ? (
                    <>
                        <div className="mc-filter-group">
                            <label className="mc-filter-label" htmlFor="report-date-from">
                                From
                            </label>
                            <input
                                id="report-date-from"
                                type="date"
                                className="mc-input"
                                value={filters.dateFrom || ""}
                                onChange={(e) => updateFilter("dateFrom", e.target.value)}
                            />
                        </div>
                        <div className="mc-filter-group">
                            <label className="mc-filter-label" htmlFor="report-date-to">
                                To
                            </label>
                            <input
                                id="report-date-to"
                                type="date"
                                className="mc-input"
                                value={filters.dateTo || ""}
                                onChange={(e) => updateFilter("dateTo", e.target.value)}
                            />
                        </div>
                    </>
                ) : null}

                {showBranchFilter ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="report-branch">
                            Branch
                        </label>
                        <select
                            id="report-branch"
                            className="mc-select"
                            value={filters.branchId || ""}
                            onChange={(e) =>
                                onFiltersChange({
                                    ...filters,
                                    branchId: e.target.value,
                                    teamId: "",
                                    employeeId: "",
                                    page: 1,
                                })
                            }
                        >
                            <option value="">All Branches</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : null}

                {showTeamFilter ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="report-team">
                            Team
                        </label>
                        <select
                            id="report-team"
                            className="mc-select"
                            value={filters.teamId || ""}
                            onChange={(e) =>
                                onFiltersChange({
                                    ...filters,
                                    teamId: e.target.value,
                                    employeeId: "",
                                    page: 1,
                                })
                            }
                        >
                            <option value="">All Teams</option>
                            {teams
                                .filter((t) => !filters.branchId || String(t.branchId) === String(filters.branchId))
                                .map((t) => (
                                    <option key={t.id} value={t.id}>
                                        {t.name}
                                    </option>
                                ))}
                        </select>
                    </div>
                ) : null}

                {showEmployeeFilter ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="report-employee">
                            Employee
                        </label>
                        <select
                            id="report-employee"
                            className="mc-select"
                            value={filters.employeeId || ""}
                            onChange={(e) => updateFilter("employeeId", e.target.value)}
                        >
                            <option value="">All Employees</option>
                            {employees
                                .filter((emp) => {
                                    if (filters.branchId && String(emp.branchId) !== String(filters.branchId)) {
                                        return false;
                                    }
                                    if (filters.teamId && String(emp.teamId) !== String(filters.teamId)) {
                                        return false;
                                    }
                                    return true;
                                })
                                .map((emp) => (
                                    <option key={emp.id} value={emp.id}>
                                        {emp.name}
                                    </option>
                                ))}
                        </select>
                    </div>
                ) : null}

                {reportType === "leads" ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="report-lead-status">
                            Lead Status
                        </label>
                        <select
                            id="report-lead-status"
                            className="mc-select"
                            value={filters.leadStatus || ""}
                            onChange={(e) => updateFilter("leadStatus", e.target.value)}
                        >
                            <option value="">All Statuses</option>
                            {LEAD_STATUS_LIST.map((s) => (
                                <option key={s.value} value={s.value}>
                                    {s.label}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : null}

                {reportType === "calls" ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="report-call-outcome">
                            Call Outcome
                        </label>
                        <select
                            id="report-call-outcome"
                            className="mc-select"
                            value={filters.callOutcome || ""}
                            onChange={(e) => updateFilter("callOutcome", e.target.value)}
                        >
                            <option value="">All Outcomes</option>
                            {CALL_OUTCOME_LIST.map((o) => (
                                <option key={o.value} value={o.value}>
                                    {o.label}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : null}

                <div className="mc-filter-group">
                    <label className="mc-filter-label" htmlFor="report-sort-order">
                        Sort Order
                    </label>
                    <select
                        id="report-sort-order"
                        className="mc-select"
                        value={filters.sortOrder || "desc"}
                        onChange={(e) => updateFilter("sortOrder", e.target.value)}
                    >
                        <option value="desc">Newest / Highest First</option>
                        <option value="asc">Oldest / Lowest First</option>
                    </select>
                </div>
            </div>
        </div>
    );
}
