export default function StatusBadge({ isActive, activeLabel = "Active", inactiveLabel = "Inactive" }) {
    return (
        <span className={`mc-status-badge ${isActive ? "mc-status-active" : "mc-status-inactive"}`}>
            {isActive ? activeLabel : inactiveLabel}
        </span>
    );
}
