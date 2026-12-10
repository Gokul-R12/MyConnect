import { useState } from "react";
import { Link } from "react-router-dom";
import { getLabelFromList } from "../../services/leadService";
import { TASK_TYPE_LIST, updateTaskStatus } from "../../services/taskService";
import Modal from "../common/Modal";
import TaskPriorityBadge from "./TaskPriorityBadge";
import TaskStatusBadge from "./TaskStatusBadge";

export default function TaskDetailsModal({ isOpen, task, onClose, onStatusUpdated }) {
    const [notes, setNotes] = useState("");
    const [updating, setUpdating] = useState(false);
    const [error, setError] = useState("");

    const handleStatus = async (nextStatus) => {
        if (!task) return;
        setError("");
        setUpdating(true);
        try {
            const res = await updateTaskStatus(task.id, nextStatus, notes.trim() || undefined);
            setNotes("");
            onStatusUpdated(res?.data);
            onClose();
        } catch (err) {
            setError(err.message || "Failed to update task status.");
        } finally {
            setUpdating(false);
        }
    };

    return (
        <Modal
            isOpen={isOpen && Boolean(task)}
            title={task?.title || "Task Details"}
            subtitle={task ? `Type: ${getLabelFromList(TASK_TYPE_LIST, task.taskType)}` : ""}
            onClose={onClose}
        >
            {task && (
                <div className="mc-detail-wrapper">
                    {error && <div className="mc-alert mc-alert-error">{error}</div>}
                    <dl className="mc-detail-list">
                        <div>
                            <dt>Status</dt>
                            <dd>
                                <TaskStatusBadge status={task.status} isOverdue={task.isOverdue} />
                            </dd>
                        </div>
                        <div>
                            <dt>Priority</dt>
                            <dd>
                                <TaskPriorityBadge priority={task.priority} />
                            </dd>
                        </div>
                        <div>
                            <dt>Due At</dt>
                            <dd>{new Date(task.dueAt).toLocaleString()}</dd>
                        </div>
                        <div>
                            <dt>Completed At</dt>
                            <dd>{task.completedAt ? new Date(task.completedAt).toLocaleString() : "—"}</dd>
                        </div>
                        <div>
                            <dt>Assigned To</dt>
                            <dd>{task.assignedTo?.name || "—"}</dd>
                        </div>
                        <div>
                            <dt>Created By</dt>
                            <dd>{task.createdBy?.name || "—"}</dd>
                        </div>
                        <div>
                            <dt>Branch / Team</dt>
                            <dd>
                                {task.branch?.name || "—"}
                                {task.team?.name ? ` · ${task.team.name}` : ""}
                            </dd>
                        </div>
                        <div>
                            <dt>Linked Lead</dt>
                            <dd>
                                {task.lead ? (
                                    <Link to={`/crm/leads/${task.lead.id}`} className="mc-lead-link" onClick={onClose}>
                                        {task.lead.leadNumber} · {task.lead.firstName} {task.lead.lastName}
                                    </Link>
                                ) : (
                                    "None"
                                )}
                            </dd>
                        </div>
                    </dl>

                    {task.description && (
                        <div className="mc-sublist">
                            <h3>Description</h3>
                            <p className="mc-panel-lead">{task.description}</p>
                        </div>
                    )}

                    {task.status !== "COMPLETED" && task.status !== "CANCELLED" && (
                        <div className="mc-sublist">
                            <div className="mc-field">
                                <label htmlFor="task-status-note">Status / Completion Note (Optional)</label>
                                <input
                                    id="task-status-note"
                                    value={notes}
                                    onChange={(e) => setNotes(e.target.value)}
                                    placeholder="Add a note when updating status..."
                                    disabled={updating}
                                />
                            </div>
                            <div className="mc-modal-actions">
                                {task.status === "PENDING" && (
                                    <button
                                        type="button"
                                        className="mc-btn-secondary"
                                        onClick={() => handleStatus("IN_PROGRESS")}
                                        disabled={updating}
                                    >
                                        Start Task
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="mc-btn-danger"
                                    onClick={() => handleStatus("CANCELLED")}
                                    disabled={updating}
                                >
                                    Cancel Task
                                </button>
                                <button
                                    type="button"
                                    className="mc-btn-primary mc-btn-inline"
                                    onClick={() => handleStatus("COMPLETED")}
                                    disabled={updating}
                                >
                                    {updating ? "Updating..." : "Mark Completed"}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </Modal>
    );
}
