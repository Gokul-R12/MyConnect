import { getLabelFromList } from "../../services/leadService";
import { TASK_PRIORITY_LIST } from "../../services/taskService";

export default function TaskPriorityBadge({ priority }) {
    const label = getLabelFromList(TASK_PRIORITY_LIST, priority);
    return (
        <span className={`mc-lead-badge mc-lead-priority-${String(priority || "").toLowerCase()}`}>
            {label}
        </span>
    );
}
