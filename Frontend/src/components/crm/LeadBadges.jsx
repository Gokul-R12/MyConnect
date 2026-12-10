import {
    getLabelFromList,
    LEAD_PRIORITY_LIST,
    LEAD_STATUS_LIST,
} from "../../services/leadService";

export function LeadStatusBadge({ status }) {
    const label = getLabelFromList(LEAD_STATUS_LIST, status);
    return (
        <span className={`mc-lead-badge mc-lead-status-${String(status || "").toLowerCase()}`}>
            {label}
        </span>
    );
}

export function LeadPriorityBadge({ priority }) {
    const label = getLabelFromList(LEAD_PRIORITY_LIST, priority);
    return (
        <span className={`mc-lead-badge mc-lead-priority-${String(priority || "").toLowerCase()}`}>
            {label}
        </span>
    );
}
