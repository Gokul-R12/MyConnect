import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import ScheduleCallbackModal from "../../components/calling/ScheduleCallbackModal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import {
    CALLBACK_STATUS_LIST,
    cancelFollowUp,
    completeFollowUp,
    listFollowUps,
} from "../../services/callService";
import { listEmployees } from "../../services/employeeService";

export default function CallFollowUpsPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    const [items, setItems] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [assigneeFilter, setAssigneeFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [scheduleOpen, setScheduleOpen] = useState(false);
    const [actionTarget, setActionTarget] = useState(null); // { item, type: 'complete' | 'cancel' }
    const [actionLoading, setActionLoading] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listFollowUps({
            page,
            limit: 10,
            search: search.trim(),
            status: statusFilter,
            assignedToId: !isEmployee ? assigneeFilter : "",
        })
            .then((res) => {
                if (!cancelled) {
                    setItems(res?.data || []);
                    setPagination(res?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load callbacks.");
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
    }, [page, search, statusFilter, assigneeFilter, isEmployee, refreshKey]);

    useEffect(() => {
        if (isEmployee) {
            return;
        }
        listEmployees({ page: 1, limit: 100 })
            .then((res) => setEmployees(res?.data || []))
            .catch(() => {});
    }, [isEmployee]);

    const handleConfirmAction = async () => {
        if (!actionTarget) return;
        setActionLoading(true);
        try {
            if (actionTarget.type === "complete") {
                await completeFollowUp(actionTarget.item.id);
                showToast("Callback marked completed.");
            } else {
                await cancelFollowUp(actionTarget.item.id);
                showToast("Callback cancelled.");
            }
            setActionTarget(null);
            setLoading(true);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            showToast(err.message || "Action failed.", "error");
            setActionTarget(null);
        } finally {
            setActionLoading(false);
        }
    };

    const columns = [
        {
            key: "lead",
            header: "Lead",
            render: (row) =>
                row.lead ? (
                    <div className="mc-cell-stack">
                        <Link to={`/crm/leads/${row.lead.id}`} className="mc-lead-link">
                            {row.lead.firstName} {row.lead.lastName}
                        </Link>
                        <span className="mc-text-muted">
                            {row.lead.leadNumber} · {row.lead.phone}
                        </span>
                    </div>
                ) : (
                    "—"
                ),
        },
        {
            key: "scheduledAt",
            header: "Scheduled At",
            render: (row) => (
                <div className="mc-cell-stack">
                    <strong>{new Date(row.scheduledAt).toLocaleString()}</strong>
                    {row.completedAt && (
                        <span className="mc-text-muted">
                            Completed: {new Date(row.completedAt).toLocaleString()}
                        </span>
                    )}
                </div>
            ),
        },
        {
            key: "status",
            header: "Status",
            render: (row) => (
                <span className={`mc-lead-badge mc-callback-status-${String(row.status).toLowerCase()}`}>
                    {row.status}
                </span>
            ),
        },
        {
            key: "assignedTo",
            header: "Assigned Employee",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.assignedTo?.name || "—"}</span>
                    <span className="mc-text-muted">{row.branch?.name || "—"}</span>
                </div>
            ),
        },
        {
            key: "notes",
            header: "Notes",
            render: (row) => row.notes || "—",
        },
        {
            key: "actions",
            header: "Actions",
            align: "right",
            render: (row) =>
                row.status === "PENDING" || row.status === "OVERDUE" ? (
                    <div className="mc-row-actions">
                        <button
                            type="button"
                            className="mc-btn-link"
                            onClick={() => setActionTarget({ item: row, type: "complete" })}
                        >
                            Complete
                        </button>
                        <button
                            type="button"
                            className="mc-btn-link mc-btn-link-danger"
                            onClick={() => setActionTarget({ item: row, type: "cancel" })}
                        >
                            Cancel
                        </button>
                    </div>
                ) : (
                    <span className="mc-text-muted">Closed</span>
                ),
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Calling · Follow-ups</span>
                    <h1>Callback Management</h1>
                    <p>
                        Track upcoming, overdue, completed, and cancelled lead callbacks. Overdue status
                        is detected automatically against the scheduled timestamp.
                    </p>
                </div>
                <button
                    type="button"
                    className="mc-btn-primary mc-btn-inline"
                    onClick={() => setScheduleOpen(true)}
                >
                    + Schedule Callback
                </button>
            </div>

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search lead name, phone, lead #, or notes..."
                        value={search}
                        onChange={(e) => {
                            setLoading(true);
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
                    <select
                        className="mc-select"
                        value={statusFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setStatusFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by callback status"
                    >
                        <option value="">All Statuses</option>
                        {CALLBACK_STATUS_LIST.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                    {!isEmployee && (
                        <select
                            className="mc-select"
                            value={assigneeFilter}
                            onChange={(e) => {
                                setLoading(true);
                                setAssigneeFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by employee"
                        >
                            <option value="">All Employees</option>
                            {employees.map((emp) => (
                                <option key={emp.id} value={emp.id}>
                                    {emp.name}
                                </option>
                            ))}
                        </select>
                    )}
                </div>

                <DataTable
                    columns={columns}
                    rows={items}
                    loading={loading}
                    error={error}
                    emptyMessage="No callbacks match your current filters."
                />
                <Pagination
                    pagination={pagination}
                    onPageChange={(nextPage) => {
                        setLoading(true);
                        setPage(nextPage);
                    }}
                />
            </section>

            <ScheduleCallbackModal
                isOpen={scheduleOpen}
                onClose={() => setScheduleOpen(false)}
                onSaved={() => {
                    showToast("Callback scheduled successfully.");
                    setLoading(true);
                    setRefreshKey((k) => k + 1);
                }}
            />

            <ConfirmDialog
                isOpen={Boolean(actionTarget)}
                title={
                    actionTarget?.type === "complete" ? "Complete Callback" : "Cancel Callback"
                }
                message={
                    actionTarget?.type === "complete"
                        ? `Mark callback for ${actionTarget?.item?.lead?.firstName || "lead"} as completed?`
                        : `Cancel scheduled callback for ${actionTarget?.item?.lead?.firstName || "lead"}?`
                }
                confirmLabel={actionTarget?.type === "complete" ? "Mark Completed" : "Cancel Callback"}
                confirmTone={actionTarget?.type === "complete" ? "primary" : "danger"}
                loading={actionLoading}
                onConfirm={handleConfirmAction}
                onCancel={() => setActionTarget(null)}
            />
        </AppLayout>
    );
}
