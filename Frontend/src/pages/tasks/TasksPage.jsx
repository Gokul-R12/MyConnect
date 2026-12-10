import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Pagination from "../../components/common/Pagination";
import TaskDetailsModal from "../../components/tasks/TaskDetailsModal";
import TaskFormModal from "../../components/tasks/TaskFormModal";
import TaskPriorityBadge from "../../components/tasks/TaskPriorityBadge";
import TaskStatusBadge from "../../components/tasks/TaskStatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import { listEmployees } from "../../services/employeeService";
import { getLabelFromList } from "../../services/leadService";
import {
    assignTask,
    deleteTask,
    listTasks,
    TASK_PRIORITY_LIST,
    TASK_STATUS_LIST,
    TASK_TYPE_LIST,
    updateTaskStatus,
} from "../../services/taskService";

function AssignTaskModalBody({ task, employees, onClose, onAssigned }) {
    const [assignedToId, setAssignedToId] = useState(
        task?.assignedToId ? String(task.assignedToId) : ""
    );
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const eligibleEmployees = employees.filter(
        (emp) => emp.isActive && emp.organizationId && emp.branchId
    );

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (!assignedToId) return;
        setError("");
        setSaving(true);
        try {
            const res = await assignTask(task.id, Number(assignedToId));
            onAssigned(res?.data);
            onClose();
        } catch (err) {
            setError(err.message || "Failed to assign task.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                <div className="mc-field">
                    <label htmlFor="assign-task-emp">Assign To *</label>
                    <select
                        id="assign-task-emp"
                        value={assignedToId}
                        onChange={(e) => setAssignedToId(e.target.value)}
                        required
                        disabled={saving}
                    >
                        <option value="">Select active employee</option>
                        {eligibleEmployees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                                {emp.name} · {ROLE_LABELS[emp.role] || emp.role}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="mc-modal-actions">
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={onClose}
                        disabled={saving}
                    >
                        Cancel
                    </button>
                    <button type="submit" className="mc-btn-primary mc-btn-inline" disabled={saving}>
                        {saving ? "Assigning..." : "Save Assignment"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function TasksPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;

    const [tasks, setTasks] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [branches, setBranches] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState("");
    const [priorityFilter, setPriorityFilter] = useState("");
    const [typeFilter, setTypeFilter] = useState("");
    const [branchFilter, setBranchFilter] = useState("");
    const [assigneeFilter, setAssigneeFilter] = useState("");
    const [overdueFilter, setOverdueFilter] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [detailTask, setDetailTask] = useState(null);
    const [assignModalTask, setAssignModalTask] = useState(null);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);

    useEffect(() => {
        let cancelled = false;

        listTasks({
            page,
            limit: 10,
            search: search.trim(),
            status: statusFilter,
            priority: priorityFilter,
            taskType: typeFilter,
            branchId: isSuperAdmin ? branchFilter : "",
            assignedToId: assigneeFilter,
            overdue: overdueFilter,
            dateFrom,
            dateTo,
        })
            .then((res) => {
                if (!cancelled) {
                    setTasks(res?.data || []);
                    setPagination(res?.pagination || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load tasks.");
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
    }, [
        page,
        search,
        statusFilter,
        priorityFilter,
        typeFilter,
        branchFilter,
        assigneeFilter,
        overdueFilter,
        dateFrom,
        dateTo,
        isSuperAdmin,
        refreshKey,
    ]);

    useEffect(() => {
        if (isSuperAdmin) {
            listBranches({ page: 1, limit: 100 })
                .then((res) => setBranches(res?.data || []))
                .catch(() => {});
        }
        listEmployees({ page: 1, limit: 100 })
            .then((res) => setEmployees(res?.data || []))
            .catch(() => {});
    }, [isSuperAdmin]);

    const reload = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const handleReset = () => {
        setLoading(true);
        setSearch("");
        setStatusFilter("");
        setPriorityFilter("");
        setTypeFilter("");
        setBranchFilter("");
        setAssigneeFilter("");
        setOverdueFilter("");
        setDateFrom("");
        setDateTo("");
        setPage(1);
    };

    const handleQuickStatus = async (task, nextStatus) => {
        try {
            await updateTaskStatus(task.id, nextStatus);
            showToast(`Task "${task.title}" marked ${nextStatus}.`);
            reload();
        } catch (err) {
            showToast(err.message || "Failed to update task status.", "error");
        }
    };

    const handleConfirmDelete = async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await deleteTask(deleteTarget.id);
            showToast(`Deleted task "${deleteTarget.title}".`);
            setDeleteTarget(null);
            reload();
        } catch (err) {
            showToast(err.message || "Failed to delete task.", "error");
            setDeleteTarget(null);
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: "title",
            header: "Task",
            render: (row) => (
                <div className="mc-cell-stack">
                    <button
                        type="button"
                        className="mc-btn-link mc-text-left"
                        onClick={() => setDetailTask(row)}
                    >
                        {row.title}
                    </button>
                    <span className="mc-code-chip">
                        {getLabelFromList(TASK_TYPE_LIST, row.taskType)}
                    </span>
                </div>
            ),
        },
        {
            key: "lead",
            header: "Lead",
            render: (row) =>
                row.lead ? (
                    <Link to={`/crm/leads/${row.lead.id}`} className="mc-lead-link">
                        {row.lead.leadNumber} · {row.lead.firstName} {row.lead.lastName}
                    </Link>
                ) : (
                    <span className="mc-text-muted">—</span>
                ),
        },
        {
            key: "assignee",
            header: "Assigned To",
            render: (row) => (
                <div className="mc-cell-stack">
                    <span>{row.assignedTo?.name || "—"}</span>
                    <span className="mc-text-muted">{row.branch?.name || "—"}</span>
                </div>
            ),
        },
        {
            key: "priority",
            header: "Priority",
            render: (row) => <TaskPriorityBadge priority={row.priority} />,
        },
        {
            key: "status",
            header: "Status",
            render: (row) => <TaskStatusBadge status={row.status} isOverdue={row.isOverdue} />,
        },
        {
            key: "dueAt",
            header: "Due At",
            render: (row) => new Date(row.dueAt).toLocaleString(),
        },
        {
            key: "actions",
            header: "Actions",
            align: "right",
            render: (row) => (
                <div className="mc-row-actions">
                    <button
                        type="button"
                        className="mc-btn-link"
                        onClick={() => setDetailTask(row)}
                    >
                        View
                    </button>
                    {row.status !== "COMPLETED" && row.status !== "CANCELLED" && (
                        <>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => {
                                    setEditingTask(row);
                                    setFormOpen(true);
                                }}
                            >
                                Edit
                            </button>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => setAssignModalTask(row)}
                            >
                                Assign
                            </button>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => handleQuickStatus(row, "COMPLETED")}
                            >
                                Complete
                            </button>
                            <button
                                type="button"
                                className="mc-btn-link mc-btn-link-danger"
                                onClick={() => setDeleteTarget(row)}
                            >
                                Delete
                            </button>
                        </>
                    )}
                </div>
            ),
        },
    ];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Management · Tasks</span>
                    <h1>Task Management</h1>
                    <p>
                        Create, assign, monitor, and complete team and branch tasks within your RBAC scope.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <Link to="/followups/dashboard" className="mc-btn-secondary mc-link-btn">
                        Follow-up Hub
                    </Link>
                    <button
                        type="button"
                        className="mc-btn-primary mc-btn-inline"
                        onClick={() => {
                            setEditingTask(null);
                            setFormOpen(true);
                        }}
                    >
                        + New Task
                    </button>
                </div>
            </div>

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search task title, description, or lead..."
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
                        aria-label="Filter by status"
                    >
                        <option value="">All Statuses</option>
                        {TASK_STATUS_LIST.map((s) => (
                            <option key={s.value} value={s.value}>
                                {s.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={priorityFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setPriorityFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by priority"
                    >
                        <option value="">All Priorities</option>
                        {TASK_PRIORITY_LIST.map((p) => (
                            <option key={p.value} value={p.value}>
                                {p.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={typeFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setTypeFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by type"
                    >
                        <option value="">All Types</option>
                        {TASK_TYPE_LIST.map((t) => (
                            <option key={t.value} value={t.value}>
                                {t.label}
                            </option>
                        ))}
                    </select>
                    <select
                        className="mc-select"
                        value={overdueFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setOverdueFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter overdue"
                    >
                        <option value="">Any Due State</option>
                        <option value="true">Overdue Only</option>
                    </select>
                    {isSuperAdmin && (
                        <select
                            className="mc-select"
                            value={branchFilter}
                            onChange={(e) => {
                                setLoading(true);
                                setBranchFilter(e.target.value);
                                setPage(1);
                            }}
                            aria-label="Filter by branch"
                        >
                            <option value="">All Branches</option>
                            {branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                    {b.name}
                                </option>
                            ))}
                        </select>
                    )}
                    <select
                        className="mc-select"
                        value={assigneeFilter}
                        onChange={(e) => {
                            setLoading(true);
                            setAssigneeFilter(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Filter by assignee"
                    >
                        <option value="">All Employees</option>
                        {employees.map((emp) => (
                            <option key={emp.id} value={emp.id}>
                                {emp.name}
                            </option>
                        ))}
                    </select>
                    <input
                        type="date"
                        className="mc-select"
                        value={dateFrom}
                        onChange={(e) => {
                            setLoading(true);
                            setDateFrom(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Due from date"
                    />
                    <input
                        type="date"
                        className="mc-select"
                        value={dateTo}
                        onChange={(e) => {
                            setLoading(true);
                            setDateTo(e.target.value);
                            setPage(1);
                        }}
                        aria-label="Due to date"
                    />
                    <button type="button" className="mc-btn-secondary mc-btn-sm" onClick={handleReset}>
                        Reset
                    </button>
                </div>

                <DataTable
                    columns={columns}
                    rows={tasks}
                    loading={loading}
                    error={error}
                    emptyMessage="No tasks match your current filters."
                />
                <Pagination
                    pagination={pagination}
                    onPageChange={(nextPage) => {
                        setLoading(true);
                        setPage(nextPage);
                    }}
                />
            </section>

            <TaskFormModal
                isOpen={formOpen}
                task={editingTask}
                onClose={() => setFormOpen(false)}
                onSaved={(_, isEdit) => {
                    showToast(isEdit ? "Task updated." : "Task created.");
                    reload();
                }}
            />

            <TaskDetailsModal
                isOpen={Boolean(detailTask)}
                task={detailTask}
                onClose={() => setDetailTask(null)}
                onStatusUpdated={() => {
                    showToast("Task status updated.");
                    reload();
                }}
            />

            <Modal
                isOpen={Boolean(assignModalTask)}
                title={`Assign Task · ${assignModalTask?.title || ""}`}
                onClose={() => setAssignModalTask(null)}
                size="sm"
            >
                {assignModalTask && (
                    <AssignTaskModalBody
                        key={assignModalTask.id}
                        task={assignModalTask}
                        employees={employees}
                        onClose={() => setAssignModalTask(null)}
                        onAssigned={() => {
                            showToast("Task assigned.");
                            reload();
                        }}
                    />
                )}
            </Modal>

            <ConfirmDialog
                isOpen={Boolean(deleteTarget)}
                title="Delete Task"
                message={`Delete unfinished task "${deleteTarget?.title}"? Completed tasks are preserved and cannot be deleted.`}
                confirmLabel="Delete"
                confirmTone="danger"
                loading={deleting}
                onConfirm={handleConfirmDelete}
                onCancel={() => setDeleteTarget(null)}
            />
        </AppLayout>
    );
}
