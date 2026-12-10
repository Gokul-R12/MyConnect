export default function AnalyticsKpiCard({
    label,
    value,
    subtitle,
    tone = "primary",
}) {
    return (
        <div className={`mc-stat-card mc-kpi-card mc-kpi-${tone}`}>
            <span className="mc-stat-label">{label}</span>
            <strong className="mc-stat-value">{value ?? "0"}</strong>
            {subtitle ? <span className="mc-kpi-subtitle">{subtitle}</span> : null}
        </div>
    );
}
