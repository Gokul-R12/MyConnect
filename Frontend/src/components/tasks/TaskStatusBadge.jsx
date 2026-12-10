import { getLabelFromList } from "../../services/leadService";
import { TASK_STATUS_LIST } from "../../services/taskService";

export default function TaskStatusBadge({ status, isOverdue = false }) {
    const label = getLabelFromList(TASK_STATUS_LIST, status);
    return (
        <span className="mc-inline-badges">
            <span className={`mc-lead-badge mc-task-status-${String(status || "").toLowerCase()}`}>
                {label}
            </span>
            {isOverdue && status !== "COMPLETED" && status !== "CANCELLED" && (
                <span className="mc-lead-badge mc-callback-status-overdue">Overdue</span>
            )}
        </span>
    );
}
