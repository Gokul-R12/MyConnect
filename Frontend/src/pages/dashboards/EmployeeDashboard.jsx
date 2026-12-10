import DashboardShell from "../../components/DashboardShell";

export default function EmployeeDashboard() {
    return (
        <DashboardShell
            title="Telecaller Agent Workspace"
            subtitle="Assigned lead queue, call disposition logging, and follow-up schedule."
            scopeDescription="Access scope: Scoped strictly to your assigned leads, calls, and personal schedule."
            plannedModules={[
                "Assigned Lead Call Queue",
                "Softphone & Extension Controls",
                "Call Disposition & Notes Entry",
                "Scheduled Follow-ups & Callbacks",
            ]}
        />
    );
}
