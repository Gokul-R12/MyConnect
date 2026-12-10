import { formatDurationSeconds } from "../../services/callService";

export default function CallDuration({ seconds }) {
    return <span className="mc-duration-text">{formatDurationSeconds(seconds)}</span>;
}
