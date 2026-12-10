import { DATE_PRESET_OPTIONS } from "../../services/analyticsService";

export default function AnalyticsDateFilter({
    filters,
    onChange,
    branches = [],
    teams = [],
    employees = [],
    showBranch = false,
    showTeam = false,
    showEmployee = false,
    extraSlot = null,
}) {
    const updateField = (key, value) => {
        if (key === "preset" && value !== "custom") {
            onChange({ ...filters, preset: value, dateFrom: "", dateTo: "" });
            return;
        }
        onChange({ ...filters, [key]: value });
    };

    return (
        <div className="mc-toolbar mc-analytics-filter-bar">
            <div className="mc-toolbar-controls mc-analytics-controls">
                <div className="mc-filter-group">
                    <label className="mc-filter-label" htmlFor="analytics-preset">
                        Date Range
                    </label>
                    <select
                        id="analytics-preset"
                        className="mc-select"
                        value={filters.preset || "last_30_days"}
                        onChange={(e) => updateField("preset", e.target.value)}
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
                            <label className="mc-filter-label" htmlFor="analytics-date-from">
                                From
                            </label>
                            <input
                                id="analytics-date-from"
                                type="date"
                                className="mc-input"
                                value={filters.dateFrom || ""}
                                onChange={(e) => updateField("dateFrom", e.target.value)}
                            />
                        </div>
                        <div className="mc-filter-group">
                            <label className="mc-filter-label" htmlFor="analytics-date-to">
                                To
                            </label>
                            <input
                                id="analytics-date-to"
                                type="date"
                                className="mc-input"
                                value={filters.dateTo || ""}
                                onChange={(e) => updateField("dateTo", e.target.value)}
                            />
                        </div>
                    </>
                ) : null}

                {showBranch ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="analytics-branch">
                            Branch
                        </label>
                        <select
                            id="analytics-branch"
                            className="mc-select"
                            value={filters.branchId || ""}
                            onChange={(e) =>
                                onChange({
                                    ...filters,
                                    branchId: e.target.value,
                                    teamId: "",
                                    employeeId: "",
                                })
                            }
                        >
                            <option value="">All Permitted Branches</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    </div>
                ) : null}

                {showTeam ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="analytics-team">
                            Team
                        </label>
                        <select
                            id="analytics-team"
                            className="mc-select"
                            value={filters.teamId || ""}
                            onChange={(e) =>
                                onChange({
                                    ...filters,
                                    teamId: e.target.value,
                                    employeeId: "",
                                })
                            }
                        >
                            <option value="">All Permitted Teams</option>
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

                {showEmployee ? (
                    <div className="mc-filter-group">
                        <label className="mc-filter-label" htmlFor="analytics-employee">
                            Employee
                        </label>
                        <select
                            id="analytics-employee"
                            className="mc-select"
                            value={filters.employeeId || ""}
                            onChange={(e) => updateField("employeeId", e.target.value)}
                        >
                            <option value="">All Permitted Employees</option>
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

                {extraSlot}
            </div>
        </div>
    );
}
