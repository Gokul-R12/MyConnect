import { CALL_OUTCOME_LIST } from "../../services/callService";
import { getLabelFromList } from "../../services/leadService";

export default function CallOutcomeBadge({ outcome }) {
    if (!outcome) {
        return <span className="mc-text-muted">—</span>;
    }
    const label = getLabelFromList(CALL_OUTCOME_LIST, outcome);
    return (
        <span className={`mc-lead-badge mc-call-outcome-${String(outcome).toLowerCase()}`}>
            {label}
        </span>
    );
}
