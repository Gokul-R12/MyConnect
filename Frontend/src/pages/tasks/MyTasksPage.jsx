import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import DataTable from "../../components/common/DataTable";
import Pagination from "../../components/common/Pagination";
import TaskDetailsModal from "../../components/tasks/TaskDetailsModal";
import TaskFormModal from "../../components/tasks/TaskFormModal";
import TaskPriorityBadge from "../../components/tasks/TaskPriorityBadge";
import TaskStatusBadge from "../../components/tasks/TaskStatusBadge";
import { useToast } from "../../context/ToastContext";
import { getLabelFromList } from "../../services/leadService";
import {
    listMyTasks,
    TASK_PRIORITY_LIST,
    TASK_TYPE_LIST,
    updateTaskStatus,
} from "../../services/taskService";

const MY_TASK_BUCKETS = [
    { key: "pending", label: "Pending" },
    { key: "in_progress", label: "In Progress" },
    { key: "today", label: "Today" },
    { key: "overdue", label: "Overdue" },
    { key: "upcoming", label: "Upcoming" },
    { key: "completed", label: "Completed" },
    { key: "", label: "All My Tasks" },
];

export default function MyTasksPage() {
    const { showToast } = useToast();

    const [tasks, setTasks] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [bucket, setBucket] = useState("pending");
    const [search, setSearch] = useState("");
    const [priorityFilter, setPriorityFilter] = useState("");
    const [page, setPage] = useState(1);
    const [refreshKey, setRefreshKey] = useState(0);

    const [formOpen, setFormOpen] = useState(false);
    const [editingTask, setEditingTask] = useState(null);
    const [detailTask, setDetailTask] = useState(null);

    useEffect(() => {
        let cancelled = false;

        listMyTasks({
            page,
            limit: 10,
            bucket,
            search: search.trim(),
            priority: priorityFilter,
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
                    setError(err.message || "Failed to load your tasks.");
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
    }, [page, bucket, search, priorityFilter, refreshKey]);

    const reload = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const handleQuickStatus = async (task, nextStatus) => {
        try {
            await updateTaskStatus(task.id, nextStatus);
            showToast(`Task "${task.title}" updated to ${nextStatus}.`);
            reload();
        } catch (err) {
            showToast(err.message || "Failed to update task status.", "error");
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
                        Details
                    </button>
                    {row.status === "PENDING" && (
                        <button
                            type="button"
                            className="mc-btn-link"
                            onClick={() => handleQuickStatus(row, "IN_PROGRESS")}
                        >
                            Start
                        </button>
                    )}
                    {(row.status === "PENDING" || row.status === "IN_PROGRESS") && (
                        <>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => handleQuickStatus(row, "COMPLETED")}
                            >
                                Complete
                            </button>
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
                    <span className="mc-pill">Workspace · Tasks</span>
                    <h1>My Tasks</h1>
                    <p>Manage your assigned follow-ups, customer meetings, and internal tasks.</p>
                </div>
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

            <div className="mc-tabs" role="tablist" aria-label="Task buckets">
                {MY_TASK_BUCKETS.map((tab) => (
                    <button
                        key={tab.key || "all"}
                        type="button"
                        role="tab"
                        aria-selected={bucket === tab.key}
                        className={`mc-tab-btn ${bucket === tab.key ? "mc-tab-btn-active" : ""}`}
                        onClick={() => {
                            setLoading(true);
                            setBucket(tab.key);
                            setPage(1);
                        }}
                    >
                        {tab.label}
                    </button>
                ))}
            </div>

            <section className="mc-panel">
                <div className="mc-toolbar">
                    <input
                        type="search"
                        className="mc-search-input"
                        placeholder="Search my tasks..."
                        value={search}
                        onChange={(e) => {
                            setLoading(true);
                            setSearch(e.target.value);
                            setPage(1);
                        }}
                    />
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
                </div>

                <DataTable
                    columns={columns}
                    rows={tasks}
                    loading={loading}
                    error={error}
                    emptyMessage="No tasks in this view."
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
        </AppLayout>
    );
}
