import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import ScheduleCallbackModal from "../../components/calling/ScheduleCallbackModal";
import FollowUpSummaryCards from "../../components/followups/FollowUpSummaryCards";
import TaskDetailsModal from "../../components/tasks/TaskDetailsModal";
import TaskFormModal from "../../components/tasks/TaskFormModal";
import TaskPriorityBadge from "../../components/tasks/TaskPriorityBadge";
import TaskStatusBadge from "../../components/tasks/TaskStatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLE_LABELS, ROLES } from "../../services/authService";
import { getFollowUpDashboard } from "../../services/followUpService";

export default function FollowUpsDashboardPage() {
    const { user } = useAuth();
    const { showToast } = useToast();
    const canManageTeamTasks = user?.role !== ROLES.EMPLOYEE;

    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [dateFrom, setDateFrom] = useState("");
    const [dateTo, setDateTo] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    const [taskModalOpen, setTaskModalOpen] = useState(false);
    const [cbModalOpen, setCbModalOpen] = useState(false);
    const [selectedTask, setSelectedTask] = useState(null);

    useEffect(() => {
        let cancelled = false;

        getFollowUpDashboard({ dateFrom, dateTo })
            .then((result) => {
                if (!cancelled) {
                    setData(result);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load follow-up dashboard.");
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
    }, [dateFrom, dateTo, refreshKey]);

    const reload = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const upcomingTasksList = data?.upcomingTasksList || [];
    const overdueTasksList = data?.overdueTasksList || [];
    const upcomingCallbacksList = data?.upcomingCallbacksList || [];
    const employeeWorkload = data?.employeeWorkload || [];
    const recentFollowUpActivity = data?.recentFollowUpActivity || [];

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <span className="mc-pill">Follow-up Hub</span>
                    <h1>Unified Follow-ups &amp; Tasks Dashboard</h1>
                    <p>
                        Combined view of non-call tasks and scheduled call callbacks scoped to{" "}
                        {ROLE_LABELS[user?.role] || user?.role}.
                    </p>
                </div>
                <div className="mc-quick-actions">
                    <Link to="/tasks/my" className="mc-btn-secondary mc-link-btn">
                        My Tasks
                    </Link>
                    {canManageTeamTasks && (
                        <Link to="/tasks" className="mc-btn-secondary mc-link-btn">
                            All Tasks
                        </Link>
                    )}
                    <Link to="/calls/follow-ups" className="mc-btn-secondary mc-link-btn">
                        Callbacks
                    </Link>
                    <Link to="/analytics/followups" className="mc-btn-secondary mc-link-btn">
                        Follow-up Analytics
                    </Link>
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={() => setCbModalOpen(true)}
                    >
                        + Schedule Callback
                    </button>
                    <button
                        type="button"
                        className="mc-btn-primary mc-btn-inline"
                        onClick={() => setTaskModalOpen(true)}
                    >
                        + New Task
                    </button>
                </div>
            </div>

            <section className="mc-panel mc-filter-bar">
                <div className="mc-toolbar mc-toolbar-compact">
                    <input
                        type="date"
                        className="mc-select"
                        value={dateFrom}
                        onChange={(e) => {
                            setLoading(true);
                            setDateFrom(e.target.value);
                        }}
                        aria-label="Filter from date"
                    />
                    <input
                        type="date"
                        className="mc-select"
                        value={dateTo}
                        onChange={(e) => {
                            setLoading(true);
                            setDateTo(e.target.value);
                        }}
                        aria-label="Filter to date"
                    />
                    {(dateFrom || dateTo) && (
                        <button
                            type="button"
                            className="mc-btn-secondary mc-btn-sm"
                            onClick={() => {
                                setLoading(true);
                                setDateFrom("");
                                setDateTo("");
                            }}
                        >
                            Clear Dates
                        </button>
                    )}
                </div>
            </section>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            <FollowUpSummaryCards summary={data?.summary} loading={loading} />

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Overdue Tasks ({overdueTasksList.length})</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading overdue tasks...</p>
                    ) : overdueTasksList.length === 0 ? (
                        <p className="mc-text-muted">No overdue tasks.</p>
                    ) : (
                        <ul className="mc-timeline">
                            {overdueTasksList.map((task) => (
                                <li key={task.id} className="mc-timeline-item">
                                    <div className="mc-timeline-head">
                                        <TaskStatusBadge status={task.status} isOverdue={task.isOverdue} />
                                        <TaskPriorityBadge priority={task.priority} />
                                        <button
                                            type="button"
                                            className="mc-btn-link"
                                            onClick={() => setSelectedTask(task)}
                                        >
                                            {task.title}
                                        </button>
                                    </div>
                                    <span className="mc-timeline-meta">
                                        {task.assignedTo?.name || "—"} · Due:{" "}
                                        {new Date(task.dueAt).toLocaleString()}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="mc-panel">
                    <h2>Upcoming &amp; Overdue Callbacks ({upcomingCallbacksList.length})</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading callbacks...</p>
                    ) : upcomingCallbacksList.length === 0 ? (
                        <p className="mc-text-muted">No pending or overdue callbacks.</p>
                    ) : (
                        <ul className="mc-timeline">
                            {upcomingCallbacksList.map((cb) => (
                                <li key={cb.id} className="mc-timeline-item">
                                    <div className="mc-timeline-head">
                                        <span className={`mc-lead-badge mc-callback-status-${cb.status.toLowerCase()}`}>
                                            {cb.status}
                                        </span>
                                        {cb.lead && (
                                            <Link to={`/crm/leads/${cb.lead.id}`} className="mc-timeline-lead">
                                                {cb.lead.firstName} {cb.lead.lastName} ({cb.lead.phone})
                                            </Link>
                                        )}
                                    </div>
                                    <p className="mc-timeline-desc">{cb.notes || "Scheduled callback"}</p>
                                    <span className="mc-timeline-meta">
                                        {cb.assignedTo?.name || "—"} ·{" "}
                                        {new Date(cb.scheduledAt).toLocaleString()}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </section>

            <section className="mc-grid-two">
                <div className="mc-panel">
                    <h2>Employee Follow-up Workload</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading workload...</p>
                    ) : employeeWorkload.length === 0 ? (
                        <p className="mc-text-muted">No active workload records.</p>
                    ) : (
                        <div className="mc-table-wrapper">
                            <table className="mc-table">
                                <thead>
                                    <tr>
                                        <th>Employee</th>
                                        <th>Open Tasks</th>
                                        <th>Overdue Tasks</th>
                                        <th>Open Callbacks</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {employeeWorkload.map((emp) => (
                                        <tr key={emp.employeeId}>
                                            <td>
                                                <div className="mc-cell-stack">
                                                    <strong>{emp.name}</strong>
                                                    <span className="mc-text-muted">{emp.email}</span>
                                                </div>
                                            </td>
                                            <td>{emp.openTasks}</td>
                                            <td className={emp.overdueTasks > 0 ? "mc-text-danger" : ""}>
                                                {emp.overdueTasks}
                                            </td>
                                            <td>{emp.openCallbacks}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                <div className="mc-panel">
                    <h2>Recent Follow-up Activity</h2>
                    {loading ? (
                        <p className="mc-text-muted">Loading recent activity...</p>
                    ) : recentFollowUpActivity.length === 0 ? (
                        <p className="mc-text-muted">No recent tasks or callbacks.</p>
                    ) : (
                        <ul className="mc-timeline">
                            {recentFollowUpActivity.map((act) => (
                                <li key={`${act.kind}-${act.id}`} className="mc-timeline-item">
                                    <div className="mc-timeline-head">
                                        <span className="mc-code-chip">{act.kind}</span>
                                        <strong>{act.title}</strong>
                                        <span className="mc-code-chip">{act.status}</span>
                                    </div>
                                    <span className="mc-timeline-meta">
                                        {act.assigneeName} · Target:{" "}
                                        {new Date(act.dueOrScheduledAt).toLocaleString()}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            </section>

            <section className="mc-panel">
                <h2>Upcoming Tasks ({upcomingTasksList.length})</h2>
                {loading ? (
                    <p className="mc-text-muted">Loading upcoming tasks...</p>
                ) : upcomingTasksList.length === 0 ? (
                    <p className="mc-text-muted">No upcoming tasks scheduled.</p>
                ) : (
                    <div className="mc-table-wrapper">
                        <table className="mc-table">
                            <thead>
                                <tr>
                                    <th>Title</th>
                                    <th>Priority</th>
                                    <th>Status</th>
                                    <th>Assignee</th>
                                    <th>Due At</th>
                                </tr>
                            </thead>
                            <tbody>
                                {upcomingTasksList.map((task) => (
                                    <tr key={task.id}>
                                        <td>
                                            <button
                                                type="button"
                                                className="mc-btn-link"
                                                onClick={() => setSelectedTask(task)}
                                            >
                                                {task.title}
                                            </button>
                                        </td>
                                        <td>
                                            <TaskPriorityBadge priority={task.priority} />
                                        </td>
                                        <td>
                                            <TaskStatusBadge status={task.status} isOverdue={task.isOverdue} />
                                        </td>
                                        <td>{task.assignedTo?.name || "—"}</td>
                                        <td>{new Date(task.dueAt).toLocaleString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>

            <TaskFormModal
                isOpen={taskModalOpen}
                onClose={() => setTaskModalOpen(false)}
                onSaved={() => {
                    showToast("Task created.");
                    reload();
                }}
            />

            <ScheduleCallbackModal
                isOpen={cbModalOpen}
                onClose={() => setCbModalOpen(false)}
                onSaved={() => {
                    showToast("Callback scheduled.");
                    reload();
                }}
            />

            <TaskDetailsModal
                isOpen={Boolean(selectedTask)}
                task={selectedTask}
                onClose={() => setSelectedTask(null)}
                onStatusUpdated={() => {
                    showToast("Task status updated.");
                    reload();
                }}
            />
        </AppLayout>
    );
}
