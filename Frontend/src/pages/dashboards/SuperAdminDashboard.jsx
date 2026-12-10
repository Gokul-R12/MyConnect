import DashboardShell from "../../components/DashboardShell";

export default function SuperAdminDashboard() {
    return (
        <DashboardShell
            title="Super Admin Control Center"
            subtitle="Organization-wide governance, branch administration, and RBAC oversight."
            scopeDescription="Access scope: Global platform administration across organizations, branches, and role policies."
            plannedModules={[
                "Organization & Branch Provisioning",
                "Branch Admin Account Management",
                "Global Telephony & Trunk Configuration",
                "Enterprise Audit & Compliance Logs",
            ]}
        />
    );
}
