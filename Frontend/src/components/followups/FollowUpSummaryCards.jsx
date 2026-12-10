export default function FollowUpSummaryCards({ summary, loading = false }) {
    const cards = [
        { label: "Today's Follow-ups", value: summary?.todaysFollowUps ?? 0 },
        { label: "Pending Tasks", value: summary?.pendingTasks ?? 0 },
        { label: "In-Progress Tasks", value: summary?.inProgressTasks ?? 0 },
        { label: "Overdue Tasks", value: summary?.overdueTasks ?? 0, tone: "danger" },
        { label: "Upcoming Tasks", value: summary?.upcomingTasks ?? 0 },
        { label: "Completed Tasks", value: summary?.completedTasks ?? 0, tone: "positive" },
        { label: "Pending Callbacks", value: summary?.pendingCallbacks ?? 0 },
        { label: "Overdue Callbacks", value: summary?.overdueCallbacks ?? 0, tone: "danger" },
    ];

    return (
        <section className="mc-crm-stats-grid" aria-label="Follow-up summary statistics">
            {cards.map((card) => (
                <article key={card.label} className="mc-stat-card">
                    <span className="mc-stat-label">{card.label}</span>
                    <strong className={`mc-stat-value ${card.tone ? `mc-stat-${card.tone}` : ""}`}>
                        {loading ? "…" : card.value}
                    </strong>
                </article>
            ))}
        </section>
    );
}
