import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import AnalyticsDataTable from "../../components/analytics/AnalyticsDataTable";
import ExportReportButton from "../../components/analytics/ExportReportButton";
import ReportFilterPanel from "../../components/analytics/ReportFilterPanel";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import Modal from "../../components/common/Modal";
import StatusBadge from "../../components/common/StatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import { formatDurationSeconds } from "../../services/callService";
import {
    createScheduledReport,
    deleteScheduledReport,
    fetchReport,
    listScheduledReports,
    REPORT_FREQUENCY_OPTIONS,
    REPORT_TYPE_OPTIONS,
    toggleScheduledReportStatus,
} from "../../services/reportService";
import { useScopeFilterOptions } from "../../services/useScopeFilterOptions";

const VALID_TABS = new Set(["summary", "leads", "calls", "employees", "branches", "followups"]);

export default function ReportsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const role = user?.role;
    const isAdmin = role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN;
    const scopeOptions = useScopeFilterOptions(role);

    const [searchParams] = useSearchParams();
    const initialTypeRaw = (searchParams.get("type") || "leads").toLowerCase();
    const initialType =
        VALID_TABS.has(initialTypeRaw) && (initialTypeRaw !== "branches" || isAdmin)
            ? initialTypeRaw
            : "leads";

    const [reportType, setReportType] = useState(initialType);
    const [filters, setFilters] = useState({
        preset: "last_30_days",
        dateFrom: "",
        dateTo: "",
        branchId: "",
        teamId: "",
        employeeId: "",
        leadStatus: "",
        callOutcome: "",
        sortOrder: "desc",
        page: 1,
        limit: 20,
    });
    const [reportResult, setReportResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [schedules, setSchedules] = useState([]);
    const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [scheduleSaving, setScheduleSaving] = useState(false);
    const [scheduleRefreshKey, setScheduleRefreshKey] = useState(0);

    useEffect(() => {
        let cancelled = false;
        fetchReport(reportType, filters)
            .then((res) => {
                if (!cancelled) {
                    setReportResult(res || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load report.");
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
    }, [reportType, filters]);

    useEffect(() => {
        if (!isAdmin) return undefined;
        let cancelled = false;

        listScheduledReports()
            .then((res) => {
                if (!cancelled) {
                    setSchedules(res?.data || []);
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setSchedules([]);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [isAdmin, scheduleRefreshKey]);

    const handleTypeChange = (nextType) => {
        setLoading(true);
        setReportType(nextType);
        setFilters((prev) => ({
            ...prev,
            leadStatus: "",
            callOutcome: "",
            page: 1,
        }));
    };

    const handleFiltersChange = (next) => {
        setLoading(true);
        setFilters(next);
    };

    const handleToggleSchedule = async (item) => {
        try {
            await toggleScheduledReportStatus(item.id, !item.isEnabled);
            showToast(
                `Scheduled report ${!item.isEnabled ? "enabled" : "paused"}.`,
                "success"
            );
            setScheduleRefreshKey((k) => k + 1);
        } catch (err) {
            showToast(err.message || "Failed to update schedule.", "error");
        }
    };

    const handleConfirmDeleteSchedule = async () => {
        if (!deleteTarget) return;
        setScheduleSaving(true);
        try {
            await deleteScheduledReport(deleteTarget.id);
            showToast("Scheduled report deleted.", "success");
            setDeleteTarget(null);
            setScheduleRefreshKey((k) => k + 1);
        } catch (err) {
            showToast(err.message || "Failed to delete schedule.", "error");
        } finally {
            setScheduleSaving(false);
        }
    };

    const columns = getColumnsForReportType(reportType);
    const rows = reportType === "summary" ? reportResult?.rows || [] : reportResult?.data || [];
    const pagination = reportType === "summary" ? null : reportResult?.pagination || null;
    const emailConfigured = schedules.some((s) => s.emailDeliveryAvailable);

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <h1 className="mc-page-title">Enterprise Reports & CSV Exports</h1>
                    <p className="mc-page-subtitle">
                        Generate scoped reports with formula-safe CSV downloads and automated digest schedules.
                    </p>
                </div>
                <div className="mc-page-actions">
                    <ExportReportButton reportType={reportType} format="csv" filters={filters} label="Export CSV" />
                    <ExportReportButton reportType={reportType} format="xlsx" filters={filters} label="Export Excel (.xlsx)" />
                    <ExportReportButton reportType={reportType} format="pdf" filters={filters} label="Export PDF" />
                    {isAdmin ? (
                        <button
                            type="button"
                            className="mc-btn mc-btn-primary"
                            onClick={() => setScheduleModalOpen(true)}
                        >
                            New Scheduled Report
                        </button>
                    ) : null}
                </div>
            </div>

            <ReportFilterPanel
                reportType={reportType}
                onReportTypeChange={handleTypeChange}
                filters={filters}
                onFiltersChange={handleFiltersChange}
                canViewBranches={isAdmin}
                branches={scopeOptions.branches}
                teams={scopeOptions.teams}
                employees={scopeOptions.employees}
                showBranchFilter={role === ROLES.SUPER_ADMIN}
                showTeamFilter={role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN}
                showEmployeeFilter={role !== ROLES.EMPLOYEE && reportType !== "branches"}
            />

            <AnalyticsDataTable
                title={`${REPORT_TYPE_OPTIONS.find((o) => o.value === reportType)?.label || "Report"} Preview`}
                subtitle={
                    reportResult?.metadata?.generatedAt
                        ? `Generated at ${new Date(reportResult.metadata.generatedAt).toLocaleString()}`
                        : ""
                }
                columns={columns}
                rows={rows}
                loading={loading}
                error={error}
                rowKey={getRowKeyForReportType(reportType)}
                pagination={pagination}
                onPageChange={(page) => {
                    setLoading(true);
                    setFilters((prev) => ({ ...prev, page }));
                }}
            />

            {isAdmin ? (
                <section className="mc-card mc-scheduled-reports-section">
                    <div className="mc-card-header mc-analytics-table-header">
                        <div>
                            <h3 className="mc-card-title">Scheduled Report Digests</h3>
                            <p className="mc-chart-subtitle">
                                In-app digest notifications are active via the backend scheduler.{" "}
                                {emailConfigured
                                    ? "SMTP email delivery is configured."
                                    : "SMTP email delivery is inactive until SMTP environment credentials are set."}
                            </p>
                        </div>
                    </div>

                    <AnalyticsDataTable
                        columns={[
                            { key: "name", header: "Schedule Name" },
                            { key: "reportType", header: "Type" },
                            { key: "frequency", header: "Frequency" },
                            {
                                key: "scope",
                                header: "Scope",
                                render: (s) =>
                                    s.branch?.name || s.organization?.name || "All Permitted",
                            },
                            {
                                key: "recipients",
                                header: "Recipients",
                                render: (s) =>
                                    `${(s.recipientUserIds || []).length} user(s), ${(s.recipientEmails || []).length} email(s)`,
                            },
                            {
                                key: "nextRunAt",
                                header: "Next Run",
                                render: (s) => new Date(s.nextRunAt).toLocaleString(),
                            },
                            {
                                key: "isEnabled",
                                header: "Status",
                                render: (s) => (
                                    <StatusBadge
                                        active={s.isEnabled}
                                        activeLabel="Enabled"
                                        inactiveLabel="Paused"
                                    />
                                ),
                            },
                            {
                                key: "actions",
                                header: "Actions",
                                render: (s) => (
                                    <div className="mc-table-actions">
                                        <button
                                            type="button"
                                            className="mc-btn mc-btn-sm mc-btn-secondary"
                                            onClick={() => handleToggleSchedule(s)}
                                        >
                                            {s.isEnabled ? "Pause" : "Enable"}
                                        </button>
                                        <button
                                            type="button"
                                            className="mc-btn mc-btn-sm mc-btn-danger"
                                            onClick={() => setDeleteTarget(s)}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                ),
                            },
                        ]}
                        rows={schedules}
                        loading={false}
                        emptyMessage="No scheduled reports configured yet."
                        rowKey="id"
                    />
                </section>
            ) : null}

            {scheduleModalOpen ? (
                <ScheduleReportModal
                    isOpen={scheduleModalOpen}
                    onClose={() => setScheduleModalOpen(false)}
                    branches={scopeOptions.branches}
                    employees={scopeOptions.employees}
                    user={user}
                    onCreated={() => {
                        setScheduleModalOpen(false);
                        setScheduleRefreshKey((k) => k + 1);
                    }}
                />
            ) : null}

            <ConfirmDialog
                isOpen={Boolean(deleteTarget)}
                title="Delete Scheduled Report"
                message={`Delete scheduled report "${deleteTarget?.name || ""}"? Historical notifications will remain intact.`}
                confirmLabel="Delete Schedule"
                confirmTone="danger"
                loading={scheduleSaving}
                onConfirm={handleConfirmDeleteSchedule}
                onCancel={() => setDeleteTarget(null)}
            />
        </AppLayout>
    );
}

function ScheduleReportModal({ isOpen, onClose, branches, employees, user, onCreated }) {
    const { showToast } = useToast();
    const [name, setName] = useState("");
    const [reportType, setReportType] = useState("SUMMARY");
    const [frequency, setFrequency] = useState("DAILY");
    const [branchId, setBranchId] = useState(
        user?.role === ROLES.BRANCH_ADMIN ? String(user.branchId || "") : ""
    );
    const [selectedUserId, setSelectedUserId] = useState(String(user?.id || ""));
    const [emailsText, setEmailsText] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError("");
        setSubmitting(true);
        try {
            const recipientUserIds = selectedUserId ? [Number(selectedUserId)] : [];
            const recipientEmails = emailsText
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);

            await createScheduledReport({
                name: name.trim(),
                reportType,
                frequency,
                ...(branchId ? { branchId: Number(branchId) } : {}),
                recipientUserIds,
                recipientEmails,
            });
            showToast("Scheduled report created.", "success");
            onCreated();
        } catch (err) {
            setError(err.message || "Failed to create scheduled report.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            isOpen={isOpen}
            title="Schedule Recurring Report"
            subtitle="Configure automated daily, weekly, or monthly summary notifications."
            onClose={onClose}
        >
            <form onSubmit={handleSubmit} className="mc-form">
                {error ? (
                    <div className="mc-alert mc-alert-error" role="alert">
                        {error}
                    </div>
                ) : null}

                <div className="mc-field">
                    <label htmlFor="sched-name">Schedule Name</label>
                    <input
                        id="sched-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g., Daily Executive Lead Digest"
                    />
                </div>

                <div className="mc-form-row">
                    <div className="mc-field">
                        <label htmlFor="sched-type">Report Type</label>
                        <select
                            id="sched-type"
                            value={reportType}
                            onChange={(e) => setReportType(e.target.value)}
                        >
                            {REPORT_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.enumValue} value={opt.enumValue}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="mc-field">
                        <label htmlFor="sched-freq">Frequency</label>
                        <select
                            id="sched-freq"
                            value={frequency}
                            onChange={(e) => setFrequency(e.target.value)}
                        >
                            {REPORT_FREQUENCY_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {user?.role === ROLES.SUPER_ADMIN && branches.length > 0 ? (
                    <div className="mc-field">
                        <label htmlFor="sched-branch">Branch Scope (Optional)</label>
                        <select
                            id="sched-branch"
                            value={branchId}
                            onChange={(e) => setBranchId(e.target.value)}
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

                <div className="mc-field">
                    <label htmlFor="sched-user">Primary In-App Recipient</label>
                    <select
                        id="sched-user"
                        value={selectedUserId}
                        onChange={(e) => setSelectedUserId(e.target.value)}
                    >
                        {user?.id ? <option value={user.id}>{user.name} (Me)</option> : null}
                        {employees
                            .filter((emp) => emp.id !== user?.id)
                            .map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                    {emp.name} ({emp.role})
                                </option>
                            ))}
                    </select>
                </div>

                <div className="mc-field">
                    <label htmlFor="sched-emails">Recipient Emails (Optional, comma-separated)</label>
                    <input
                        id="sched-emails"
                        type="text"
                        value={emailsText}
                        onChange={(e) => setEmailsText(e.target.value)}
                        placeholder="manager@company.com, ops@company.com"
                    />
                </div>

                <div className="mc-modal-actions">
                    <button type="button" className="mc-btn-secondary" onClick={onClose}>
                        Cancel
                    </button>
                    <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={submitting}>
                        {submitting ? "Saving..." : "Create Schedule"}
                    </button>
                </div>
            </form>
        </Modal>
    );
}

function getRowKeyForReportType(type) {
    if (type === "employees") return "employeeId";
    if (type === "followups") return "recordKey";
    if (type === "summary") return "metric";
    return "id";
}

function getColumnsForReportType(type) {
    switch (type) {
        case "summary":
            return [
                { key: "section", header: "Category" },
                { key: "metric", header: "Metric" },
                { key: "value", header: "Value", align: "right" },
            ];
        case "calls":
            return [
                { key: "callNumber", header: "Call #" },
                { key: "direction", header: "Direction" },
                { key: "status", header: "Status" },
                { key: "outcome", header: "Outcome" },
                { key: "phoneNumber", header: "Phone" },
                { key: "employeeName", header: "Employee" },
                { key: "leadReference", header: "Lead" },
                {
                    key: "durationSeconds",
                    header: "Duration",
                    align: "right",
                    render: (r) => formatDurationSeconds(r.durationSeconds),
                },
                {
                    key: "startedAt",
                    header: "Started At",
                    render: (r) => (r.startedAt ? new Date(r.startedAt).toLocaleString() : "—"),
                },
            ];
        case "employees":
            return [
                { key: "name", header: "Employee" },
                { key: "branchName", header: "Branch" },
                { key: "leadsAssigned", header: "Leads", align: "right" },
                { key: "leadsConverted", header: "Converted", align: "right" },
                {
                    key: "conversionRate",
                    header: "Conv %",
                    align: "right",
                    render: (r) => `${r.conversionRate}%`,
                },
                { key: "callsMade", header: "Calls", align: "right" },
                { key: "completedTasks", header: "Tasks Done", align: "right" },
                {
                    key: "followUpCompletionRate",
                    header: "Follow-up %",
                    align: "right",
                    render: (r) => `${r.followUpCompletionRate}%`,
                },
            ];
        case "branches":
            return [
                { key: "name", header: "Branch" },
                { key: "code", header: "Code" },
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
                { key: "overdueFollowUps", header: "Overdue", align: "right" },
            ];
        case "followups":
            return [
                { key: "recordType", header: "Type" },
                { key: "title", header: "Title / Notes" },
                { key: "status", header: "Status" },
                { key: "priority", header: "Priority" },
                { key: "assignedToName", header: "Assignee" },
                { key: "leadReference", header: "Lead" },
                {
                    key: "dueAt",
                    header: "Due / Scheduled",
                    render: (r) => (r.dueAt ? new Date(r.dueAt).toLocaleString() : "—"),
                },
            ];
        case "leads":
        default:
            return [
                { key: "leadNumber", header: "Lead #" },
                { key: "customerName", header: "Customer" },
                { key: "phone", header: "Phone" },
                { key: "source", header: "Source" },
                { key: "status", header: "Status" },
                { key: "priority", header: "Priority" },
                { key: "branchName", header: "Branch" },
                { key: "assignedToName", header: "Assigned To" },
                {
                    key: "createdAt",
                    header: "Created",
                    render: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : "—"),
                },
            ];
    }
}
