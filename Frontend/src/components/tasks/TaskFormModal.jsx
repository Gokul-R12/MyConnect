import { useEffect, useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { ROLES } from "../../services/authService";
import { listEmployees } from "../../services/employeeService";
import { listLeads } from "../../services/leadService";
import {
    createTask,
    TASK_PRIORITY_LIST,
    TASK_TYPE_LIST,
    updateTask,
} from "../../services/taskService";
import Modal from "../common/Modal";

const toLocalDatetimeInput = (value) => {
    const d = value ? new Date(value) : new Date(Date.now() + 2 * 3600 * 1000);
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
        d.getHours()
    )}:${pad(d.getMinutes())}`;
};

function TaskFormBody({ task, preselectedLead, onClose, onSaved }) {
    const { user } = useAuth();
    const canAssignOther = user?.role !== ROLES.EMPLOYEE;

    const [title, setTitle] = useState(task?.title || "");
    const [description, setDescription] = useState(task?.description || "");
    const [taskType, setTaskType] = useState(
        task?.taskType || (preselectedLead ? "LEAD_FOLLOW_UP" : "GENERAL")
    );
    const [priority, setPriority] = useState(task?.priority || "MEDIUM");
    const [dueAt, setDueAt] = useState(() => toLocalDatetimeInput(task?.dueAt));
    const [leadId, setLeadId] = useState(
        task?.leadId
            ? String(task.leadId)
            : preselectedLead?.id
              ? String(preselectedLead.id)
              : ""
    );
    const [assignedToId, setAssignedToId] = useState(
        task?.assignedToId
            ? String(task.assignedToId)
            : user?.id
              ? String(user.id)
              : ""
    );
    const [leadSearch, setLeadSearch] = useState("");
    const [leads, setLeads] = useState(preselectedLead ? [preselectedLead] : []);
    const [employees, setEmployees] = useState([]);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (preselectedLead) {
            return;
        }
        let cancelled = false;
        listLeads({ page: 1, limit: 30, search: leadSearch.trim(), isArchived: false })
            .then((res) => {
                if (!cancelled) setLeads(res?.data || []);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [leadSearch, preselectedLead]);

    useEffect(() => {
        if (!canAssignOther) {
            return;
        }
        let cancelled = false;
        listEmployees({ page: 1, limit: 100, isActive: true })
            .then((res) => {
                if (!cancelled) setEmployees(res?.data || []);
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, [canAssignOther]);

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");

        if (!title.trim()) {
            setError("Task title is required.");
            return;
        }

        setSaving(true);
        try {
            const payload = {
                title: title.trim(),
                description: description.trim() || null,
                taskType,
                priority,
                dueAt: new Date(dueAt).toISOString(),
                leadId: leadId ? Number(leadId) : null,
                ...(canAssignOther && !task && assignedToId
                    ? { assignedToId: Number(assignedToId) }
                    : {}),
            };

            const res = task ? await updateTask(task.id, payload) : await createTask(payload);
            onSaved(res?.data, Boolean(task));
            onClose();
        } catch (err) {
            setError(err.message || "Failed to save task.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <>
            {error && <div className="mc-alert mc-alert-error">{error}</div>}
            <form className="mc-form" onSubmit={handleSubmit}>
                <div className="mc-field">
                    <label htmlFor="task-title">Title *</label>
                    <input
                        id="task-title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="e.g. Collect KYC documents from customer"
                        required
                        disabled={saving}
                    />
                </div>

                <div className="mc-form-grid">
                    <div className="mc-field">
                        <label htmlFor="task-type">Task Type</label>
                        <select
                            id="task-type"
                            value={taskType}
                            onChange={(e) => setTaskType(e.target.value)}
                            disabled={saving}
                        >
                            {TASK_TYPE_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="mc-field">
                        <label htmlFor="task-priority">Priority</label>
                        <select
                            id="task-priority"
                            value={priority}
                            onChange={(e) => setPriority(e.target.value)}
                            disabled={saving}
                        >
                            {TASK_PRIORITY_LIST.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="mc-field">
                        <label htmlFor="task-due-at">Due Date &amp; Time *</label>
                        <input
                            id="task-due-at"
                            type="datetime-local"
                            value={dueAt}
                            onChange={(e) => setDueAt(e.target.value)}
                            required
                            disabled={saving}
                        />
                    </div>

                    {canAssignOther && !task && (
                        <div className="mc-field">
                            <label htmlFor="task-assignee">Assign To</label>
                            <select
                                id="task-assignee"
                                value={assignedToId}
                                onChange={(e) => setAssignedToId(e.target.value)}
                                disabled={saving}
                            >
                                {user?.organizationId && user?.branchId && (
                                    <option value={user.id}>Self ({user.name})</option>
                                )}
                                {employees
                                    .filter((e) => e.id !== user?.id && e.organizationId && e.branchId)
                                    .map((emp) => (
                                        <option key={emp.id} value={emp.id}>
                                            {emp.name} ({emp.role})
                                        </option>
                                    ))}
                            </select>
                        </div>
                    )}

                    {!preselectedLead && (
                        <div className="mc-field">
                            <label htmlFor="task-lead-search">Search Lead</label>
                            <input
                                id="task-lead-search"
                                value={leadSearch}
                                onChange={(e) => setLeadSearch(e.target.value)}
                                placeholder="Filter leads by name or phone..."
                                disabled={saving}
                            />
                        </div>
                    )}

                    <div className="mc-field">
                        <label htmlFor="task-lead-select">Associated Lead (Optional)</label>
                        <select
                            id="task-lead-select"
                            value={leadId}
                            onChange={(e) => setLeadId(e.target.value)}
                            disabled={saving || Boolean(preselectedLead)}
                        >
                            <option value="">No lead linked</option>
                            {leads.map((l) => (
                                <option key={l.id} value={l.id}>
                                    {l.leadNumber} · {l.firstName} {l.lastName} ({l.phone})
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="mc-field">
                    <label htmlFor="task-description">Description</label>
                    <textarea
                        id="task-description"
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Add instructions or context..."
                        disabled={saving}
                    />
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
                        {saving ? "Saving..." : task ? "Save Task" : "Create Task"}
                    </button>
                </div>
            </form>
        </>
    );
}

export default function TaskFormModal({
    isOpen,
    task = null,
    preselectedLead = null,
    onClose,
    onSaved,
}) {
    return (
        <Modal
            isOpen={isOpen}
            title={task ? `Edit Task · ${task.title}` : "Create Task"}
            subtitle="Tasks trigger notifications for assignees and lead-linked completions update Lead Activity."
            onClose={onClose}
        >
            {isOpen && (
                <TaskFormBody
                    key={task ? `edit-task-${task.id}-${task.updatedAt}` : `new-task-${preselectedLead?.id || "none"}`}
                    task={task}
                    preselectedLead={preselectedLead}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            )}
        </Modal>
    );
}
