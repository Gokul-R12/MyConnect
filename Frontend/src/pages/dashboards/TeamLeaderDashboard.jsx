import DashboardShell from "../../components/DashboardShell";

export default function TeamLeaderDashboard() {
    return (
        <DashboardShell
            title="Team Leader Workspace"
            subtitle="Real-time team supervision, follow-up tracking, and coaching workflows."
            scopeDescription="Access scope: Scoped to agents, queues, and leads assigned to your team."
            plannedModules={[
                "Team Queue & Lead Distribution",
                "Agent Call Monitoring & Coaching",
                "Escalation & Callback Approvals",
                "Team Daily Disposition Summary",
            ]}
        />
    );
}
