import { CALL_STATUS_LIST } from "../../services/callService";
import { getLabelFromList } from "../../services/leadService";

export default function CallStatusBadge({ status }) {
    const label = getLabelFromList(CALL_STATUS_LIST, status);
    return (
        <span className={`mc-lead-badge mc-call-status-${String(status || "").toLowerCase()}`}>
            {label}
        </span>
    );
}
