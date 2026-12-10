import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AppLayout from "../../components/AppLayout";
import CallDuration from "../../components/calling/CallDuration";
import CallOutcomeBadge from "../../components/calling/CallOutcomeBadge";
import CallStatusBadge from "../../components/calling/CallStatusBadge";
import LogCallModal from "../../components/calling/LogCallModal";
import ScheduleCallbackModal from "../../components/calling/ScheduleCallbackModal";
import ConfirmDialog from "../../components/common/ConfirmDialog";
import AssignLeadModal from "../../components/crm/AssignLeadModal";
import { LeadPriorityBadge, LeadStatusBadge } from "../../components/crm/LeadBadges";
import LeadFormModal from "../../components/crm/LeadFormModal";
import TaskFormModal from "../../components/tasks/TaskFormModal";
import TaskPriorityBadge from "../../components/tasks/TaskPriorityBadge";
import TaskStatusBadge from "../../components/tasks/TaskStatusBadge";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { ROLES } from "../../services/authService";
import { listBranches } from "../../services/branchService";
import { getCallsByLead, listFollowUps } from "../../services/callService";
import { listEmployees } from "../../services/employeeService";
import { listTasks } from "../../services/taskService";
import {
    addLeadNote,
    archiveLead,
    getLabelFromList,
    getLead,
    LEAD_ACTIVITY_LABELS,
    LEAD_PRIORITY_LIST,
    LEAD_SOURCE_LIST,
    LEAD_STATUS_LIST,
    updateLeadPriority,
    updateLeadStatus,
} from "../../services/leadService";

export default function LeadDetailsPage() {
    const { id } = useParams();
    const { user } = useAuth();
    const { showToast } = useToast();

    const isSuperAdmin = user?.role === ROLES.SUPER_ADMIN;
    const isBranchAdmin = user?.role === ROLES.BRANCH_ADMIN;
    const isTeamLeader = user?.role === ROLES.TEAM_LEADER;
    const isEmployee = user?.role === ROLES.EMPLOYEE;

    const canAssign = isSuperAdmin || isBranchAdmin || isTeamLeader;
    const canArchive = isSuperAdmin || isBranchAdmin;
    const canChangePriority = isSuperAdmin || isBranchAdmin || isTeamLeader;

    const [lead, setLead] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [refreshKey, setRefreshKey] = useState(0);

    const [branches, setBranches] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [editOpen, setEditOpen] = useState(false);
    const [assignOpen, setAssignOpen] = useState(false);
    const [archiveOpen, setArchiveOpen] = useState(false);
    const [archiving, setArchiving] = useState(false);

    const [noteText, setNoteText] = useState("");
    const [addingNote, setAddingNote] = useState(false);

    const [leadCalls, setLeadCalls] = useState([]);
    const [leadCallbacks, setLeadCallbacks] = useState([]);
    const [leadTasks, setLeadTasks] = useState([]);
    const [logCallOpen, setLogCallOpen] = useState(false);
    const [scheduleCbOpen, setScheduleCbOpen] = useState(false);
    const [taskModalOpen, setTaskModalOpen] = useState(false);

    useEffect(() => {
        let cancelled = false;

        getLead(id)
            .then((res) => {
                if (!cancelled) {
                    setLead(res?.data || null);
                    setError("");
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err.message || "Failed to load lead details.");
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
    }, [id, refreshKey]);

    useEffect(() => {
        let cancelled = false;
        Promise.all([
            getCallsByLead(id, { page: 1, limit: 20 }),
            listFollowUps({ page: 1, limit: 20, leadId: id }),
            listTasks({ page: 1, limit: 20, leadId: id }),
        ])
            .then(([callsRes, cbRes, tasksRes]) => {
                if (!cancelled) {
                    setLeadCalls(callsRes?.data || []);
                    setLeadCallbacks(cbRes?.data || []);
                    setLeadTasks(tasksRes?.data || []);
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [id, refreshKey]);

    useEffect(() => {
        if (isSuperAdmin || isBranchAdmin) {
            listBranches({ page: 1, limit: 100 })
                .then((res) => setBranches(res?.data || []))
                .catch(() => {});
        }
        if (canAssign) {
            listEmployees({ page: 1, limit: 100, isActive: true })
                .then((res) => setEmployees(res?.data || []))
                .catch(() => {});
        }
    }, [isSuperAdmin, isBranchAdmin, canAssign]);

    const reloadLead = () => {
        setLoading(true);
        setRefreshKey((k) => k + 1);
    };

    const handleStatusChange = async (nextStatus) => {
        if (!lead || nextStatus === lead.status) return;
        try {
            await updateLeadStatus(lead.id, nextStatus);
            showToast(`Status updated to ${nextStatus}.`);
            reloadLead();
        } catch (err) {
            showToast(err.message || "Failed to update status.", "error");
        }
    };

    const handlePriorityChange = async (nextPriority) => {
        if (!lead || nextPriority === lead.priority) return;
        try {
            await updateLeadPriority(lead.id, nextPriority);
            showToast(`Priority updated to ${nextPriority}.`);
            reloadLead();
        } catch (err) {
            showToast(err.message || "Failed to update priority.", "error");
        }
    };

    const handleArchiveConfirm = async () => {
        if (!lead) return;
        setArchiving(true);
        try {
            await archiveLead(lead.id, !lead.isArchived);
            showToast(lead.isArchived ? "Lead restored." : "Lead archived.");
            setArchiveOpen(false);
            reloadLead();
        } catch (err) {
            showToast(err.message || "Failed to update archive state.", "error");
            setArchiveOpen(false);
        } finally {
            setArchiving(false);
        }
    };

    const handleAddNote = async (event) => {
        event.preventDefault();
        if (!lead || !noteText.trim()) return;
        setAddingNote(true);
        try {
            await addLeadNote(lead.id, noteText.trim());
            setNoteText("");
            showToast("Interaction note added.");
            reloadLead();
        } catch (err) {
            showToast(err.message || "Failed to add note.", "error");
        } finally {
            setAddingNote(false);
        }
    };

    return (
        <AppLayout>
            <div className="mc-page-header">
                <div>
                    <Link to="/crm/leads" className="mc-back-link">
                        ← Back to {isEmployee ? "My Leads" : "All Leads"}
                    </Link>
                    <h1>
                        {lead ? `${lead.firstName} ${lead.lastName}` : "Lead Details"}{" "}
                        {lead && <span className="mc-code-chip">{lead.leadNumber}</span>}
                    </h1>
                    {lead && (
                        <div className="mc-badge-row">
                            <LeadStatusBadge status={lead.status} />
                            <LeadPriorityBadge priority={lead.priority} />
                            <span className="mc-code-chip">
                                {getLabelFromList(LEAD_SOURCE_LIST, lead.source)}
                            </span>
                            {lead.isArchived && <span className="mc-pill mc-pill-warning">Archived</span>}
                        </div>
                    )}
                </div>

                {lead && (
                    <div className="mc-quick-actions">
                        <button
                            type="button"
                            className="mc-btn-primary mc-btn-inline"
                            onClick={() => setLogCallOpen(true)}
                        >
                            + Log Call
                        </button>
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setScheduleCbOpen(true)}
                        >
                            + Schedule Callback
                        </button>
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setTaskModalOpen(true)}
                        >
                            + Add Task
                        </button>
                        <button
                            type="button"
                            className="mc-btn-secondary"
                            onClick={() => setEditOpen(true)}
                        >
                            Edit Lead
                        </button>
                        {canAssign && (
                            <button
                                type="button"
                                className="mc-btn-secondary"
                                onClick={() => setAssignOpen(true)}
                            >
                                Assign / Reassign
                            </button>
                        )}
                        {canArchive && (
                            <button
                                type="button"
                                className={lead.isArchived ? "mc-btn-secondary" : "mc-btn-danger"}
                                onClick={() => setArchiveOpen(true)}
                            >
                                {lead.isArchived ? "Restore" : "Archive"}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {error && (
                <div className="mc-alert mc-alert-error" role="alert">
                    {error}
                </div>
            )}

            {loading && !lead ? (
                <div className="mc-table-state">
                    <div className="mc-spinner" aria-hidden="true" />
                    <p>Loading lead details...</p>
                </div>
            ) : lead ? (
                <>
                    <section className="mc-panel mc-lead-action-strip">
                        <div className="mc-field">
                            <label htmlFor="detail-status-select">Pipeline Status</label>
                            <select
                                id="detail-status-select"
                                value={lead.status}
                                onChange={(e) => handleStatusChange(e.target.value)}
                            >
                                {LEAD_STATUS_LIST.map((item) => (
                                    <option key={item.value} value={item.value}>
                                        {item.label}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="mc-field">
                            <label htmlFor="detail-priority-select">Lead Priority</label>
                            <select
                                id="detail-priority-select"
                                value={lead.priority}
                                onChange={(e) => handlePriorityChange(e.target.value)}
                                disabled={!canChangePriority}
                            >
                                {LEAD_PRIORITY_LIST.map((item) => (
                                    <option key={item.value} value={item.value}>
                                        {item.label}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </section>

                    <section className="mc-grid-two">
                        <div className="mc-panel">
                            <h2>Customer &amp; Contact Information</h2>
                            <dl className="mc-detail-list">
                                <div>
                                    <dt>Full Name</dt>
                                    <dd>
                                        {lead.firstName} {lead.lastName}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Lead Number</dt>
                                    <dd>{lead.leadNumber}</dd>
                                </div>
                                <div>
                                    <dt>Phone</dt>
                                    <dd>{lead.phone}</dd>
                                </div>
                                <div>
                                    <dt>Alternate Phone</dt>
                                    <dd>{lead.alternatePhone || "—"}</dd>
                                </div>
                                <div>
                                    <dt>Email</dt>
                                    <dd>{lead.email || "—"}</dd>
                                </div>
                                <div>
                                    <dt>Company Name</dt>
                                    <dd>{lead.companyName || "—"}</dd>
                                </div>
                                <div>
                                    <dt>City / State / Pincode</dt>
                                    <dd>
                                        {[lead.city, lead.state, lead.pincode].filter(Boolean).join(", ") || "—"}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Address</dt>
                                    <dd>{lead.address || "—"}</dd>
                                </div>
                            </dl>
                        </div>

                        <div className="mc-panel">
                            <h2>Qualification &amp; Ownership</h2>
                            <dl className="mc-detail-list">
                                <div>
                                    <dt>Lead Source</dt>
                                    <dd>{getLabelFromList(LEAD_SOURCE_LIST, lead.source)}</dd>
                                </div>
                                <div>
                                    <dt>Estimated Value</dt>
                                    <dd>
                                        {lead.estimatedValue !== null && lead.estimatedValue !== undefined
                                            ? `₹${Number(lead.estimatedValue).toLocaleString()}`
                                            : "—"}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Assigned Employee</dt>
                                    <dd>
                                        {lead.assignedTo
                                            ? `${lead.assignedTo.name} (${lead.assignedTo.email})`
                                            : "Unassigned"}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Branch &amp; Team</dt>
                                    <dd>
                                        {lead.branch?.name || "—"}
                                        {lead.team?.name ? ` · ${lead.team.name}` : ""}
                                    </dd>
                                </div>
                                <div>
                                    <dt>Created By</dt>
                                    <dd>{lead.createdBy?.name || "—"}</dd>
                                </div>
                                <div>
                                    <dt>Created At</dt>
                                    <dd>{new Date(lead.createdAt).toLocaleString()}</dd>
                                </div>
                            </dl>
                            {lead.description && (
                                <div className="mc-sublist">
                                    <h3>Description</h3>
                                    <p className="mc-panel-lead">{lead.description}</p>
                                </div>
                            )}
                        </div>
                    </section>

                    <section className="mc-grid-two">
                        <div className="mc-panel">
                            <h2>Interaction Notes &amp; Activity Timeline</h2>
                            <form className="mc-form mc-note-form" onSubmit={handleAddNote}>
                                <div className="mc-field">
                                    <label htmlFor="lead-note-input">Add Interaction Note</label>
                                    <textarea
                                        id="lead-note-input"
                                        rows={3}
                                        placeholder="Log call summary, customer feedback, or next follow-up plan..."
                                        value={noteText}
                                        onChange={(e) => setNoteText(e.target.value)}
                                        disabled={addingNote}
                                        required
                                    />
                                </div>
                                <div className="mc-modal-actions">
                                    <button
                                        type="submit"
                                        className="mc-btn-primary mc-btn-inline"
                                        disabled={addingNote || !noteText.trim()}
                                    >
                                        {addingNote ? "Saving Note..." : "Add Note"}
                                    </button>
                                </div>
                            </form>

                            {!lead.activities || lead.activities.length === 0 ? (
                                <p className="mc-text-muted">No activities recorded yet.</p>
                            ) : (
                                <ul className="mc-timeline">
                                    {lead.activities.map((act) => (
                                        <li key={act.id} className="mc-timeline-item">
                                            <div className="mc-timeline-head">
                                                <span className="mc-code-chip">
                                                    {LEAD_ACTIVITY_LABELS[act.activityType] || act.activityType}
                                                </span>
                                                {(act.previousValue || act.newValue) && (
                                                    <span className="mc-text-muted">
                                                        {act.previousValue ? `${act.previousValue} → ` : ""}
                                                        {act.newValue || ""}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="mc-timeline-desc">{act.description}</p>
                                            <span className="mc-timeline-meta">
                                                {act.user?.name || "System"} ({act.user?.role || ""}) ·{" "}
                                                {new Date(act.createdAt).toLocaleString()}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div className="mc-panel">
                            <h2>Assignment History</h2>
                            {!lead.assignmentHistory || lead.assignmentHistory.length === 0 ? (
                                <p className="mc-text-muted">No assignment changes recorded yet.</p>
                            ) : (
                                <ul className="mc-timeline">
                                    {lead.assignmentHistory.map((item) => (
                                        <li key={item.id} className="mc-timeline-item">
                                            <p className="mc-timeline-desc">
                                                <strong>
                                                    {item.previousAssignedTo?.name || "Unassigned"}
                                                </strong>{" "}
                                                →{" "}
                                                <strong>
                                                    {item.newAssignedTo?.name || "Unassigned"}
                                                </strong>
                                            </p>
                                            {item.reason && (
                                                <p className="mc-text-muted">Reason: {item.reason}</p>
                                            )}
                                            <span className="mc-timeline-meta">
                                                Assigned by {item.assignedBy?.name || "System"} ·{" "}
                                                {new Date(item.createdAt).toLocaleString()}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    <section className="mc-grid-two">
                        <div className="mc-panel">
                            <div className="mc-panel-header-inline">
                                <h2>Call History ({leadCalls.length})</h2>
                                <button
                                    type="button"
                                    className="mc-btn-link"
                                    onClick={() => setLogCallOpen(true)}
                                >
                                    + Log Call
                                </button>
                            </div>
                            {leadCalls.length === 0 ? (
                                <p className="mc-text-muted">No calls logged for this lead yet.</p>
                            ) : (
                                <div className="mc-table-wrapper">
                                    <table className="mc-table">
                                        <thead>
                                            <tr>
                                                <th>Call</th>
                                                <th>Status</th>
                                                <th>Outcome</th>
                                                <th>Duration</th>
                                                <th>Employee</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {leadCalls.map((c) => (
                                                <tr key={c.id}>
                                                    <td>
                                                        <Link to={`/calls/${c.id}`} className="mc-lead-link">
                                                            {c.callNumber}
                                                        </Link>
                                                        <div className="mc-text-muted">
                                                            {c.direction} · {new Date(c.startedAt).toLocaleString()}
                                                        </div>
                                                    </td>
                                                    <td>
                                                        <CallStatusBadge status={c.status} />
                                                    </td>
                                                    <td>
                                                        <CallOutcomeBadge outcome={c.outcome} />
                                                    </td>
                                                    <td>
                                                        <CallDuration seconds={c.durationSeconds} />
                                                    </td>
                                                    <td>{c.employee?.name || "—"}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>

                        <div className="mc-panel">
                            <div className="mc-panel-header-inline">
                                <h2>Scheduled Callbacks ({leadCallbacks.length})</h2>
                                <button
                                    type="button"
                                    className="mc-btn-link"
                                    onClick={() => setScheduleCbOpen(true)}
                                >
                                    + Schedule
                                </button>
                            </div>
                            {leadCallbacks.length === 0 ? (
                                <p className="mc-text-muted">No callbacks scheduled for this lead.</p>
                            ) : (
                                <ul className="mc-timeline">
                                    {leadCallbacks.map((cb) => (
                                        <li key={cb.id} className="mc-timeline-item">
                                            <div className="mc-timeline-head">
                                                <span className={`mc-lead-badge mc-callback-status-${cb.status.toLowerCase()}`}>
                                                    {cb.status}
                                                </span>
                                                <span className="mc-text-muted">
                                                    {new Date(cb.scheduledAt).toLocaleString()}
                                                </span>
                                            </div>
                                            <p className="mc-timeline-desc">{cb.notes || "Scheduled callback"}</p>
                                            <span className="mc-timeline-meta">
                                                Assigned to {cb.assignedTo?.name || "—"}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </section>

                    <section className="mc-panel">
                        <div className="mc-panel-header-inline">
                            <h2>Tasks &amp; Follow-ups ({leadTasks.length})</h2>
                            <button
                                type="button"
                                className="mc-btn-link"
                                onClick={() => setTaskModalOpen(true)}
                            >
                                + Add Task
                            </button>
                        </div>
                        {leadTasks.length === 0 ? (
                            <p className="mc-text-muted">No tasks linked to this lead yet.</p>
                        ) : (
                            <ul className="mc-timeline">
                                {leadTasks.map((task) => (
                                    <li key={task.id} className="mc-timeline-item">
                                        <div className="mc-timeline-head">
                                            <TaskStatusBadge status={task.status} isOverdue={task.isOverdue} />
                                            <TaskPriorityBadge priority={task.priority} />
                                            <strong>{task.title}</strong>
                                        </div>
                                        {task.description && (
                                            <p className="mc-timeline-desc">{task.description}</p>
                                        )}
                                        <span className="mc-timeline-meta">
                                            Assigned to {task.assignedTo?.name || "—"} · Due{" "}
                                            {new Date(task.dueAt).toLocaleString()}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    <LeadFormModal
                        isOpen={editOpen}
                        lead={lead}
                        branches={branches}
                        employees={employees}
                        onClose={() => setEditOpen(false)}
                        onSaved={() => {
                            showToast("Lead updated successfully.");
                            reloadLead();
                        }}
                    />

                    <AssignLeadModal
                        isOpen={assignOpen}
                        lead={lead}
                        employees={employees}
                        onClose={() => setAssignOpen(false)}
                        onAssigned={() => {
                            showToast("Lead assignment updated.");
                            reloadLead();
                        }}
                    />

                    <ConfirmDialog
                        isOpen={archiveOpen}
                        title={lead.isArchived ? "Restore Lead" : "Archive Lead"}
                        message={`Are you sure you want to ${
                            lead.isArchived ? "restore" : "archive"
                        } ${lead.leadNumber}?`}
                        confirmLabel={lead.isArchived ? "Restore" : "Archive"}
                        confirmTone={lead.isArchived ? "primary" : "danger"}
                        loading={archiving}
                        onConfirm={handleArchiveConfirm}
                        onCancel={() => setArchiveOpen(false)}
                    />

                    <LogCallModal
                        isOpen={logCallOpen}
                        preselectedLead={lead}
                        onClose={() => setLogCallOpen(false)}
                        onSaved={(createdCall) => {
                            showToast(`Call ${createdCall?.callNumber || ""} logged.`);
                            reloadLead();
                        }}
                    />

                    <ScheduleCallbackModal
                        isOpen={scheduleCbOpen}
                        preselectedLead={lead}
                        onClose={() => setScheduleCbOpen(false)}
                        onSaved={() => {
                            showToast("Callback scheduled.");
                            reloadLead();
                        }}
                    />

                    <TaskFormModal
                        isOpen={taskModalOpen}
                        preselectedLead={lead}
                        onClose={() => setTaskModalOpen(false)}
                        onSaved={() => {
                            showToast("Task created for lead.");
                            reloadLead();
                        }}
                    />
                </>
            ) : null}
        </AppLayout>
    );
}
