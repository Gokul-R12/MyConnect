import DashboardShell from "../../components/DashboardShell";

export default function BranchAdminDashboard() {
    return (
        <DashboardShell
            title="Branch Admin Operations"
            subtitle="Branch-level user management, team structuring, and campaign oversight."
            scopeDescription="Access scope: Strictly isolated to records belonging to your assigned branch."
            plannedModules={[
                "Branch Team & User Provisioning",
                "Lead Allocation & Campaign Rules",
                "Branch Call Quality & SLA Monitoring",
                "Branch Reporting & Exports",
            ]}
        />
    );
}
