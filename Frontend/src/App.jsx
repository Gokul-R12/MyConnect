import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { ToastProvider } from "./context/ToastContext";
import LoginPage from "./pages/LoginPage";
import UnauthorizedPage from "./pages/UnauthorizedPage";
import BranchesPage from "./pages/admin/BranchesPage";
import EmployeesPage from "./pages/admin/EmployeesPage";
import OrganizationsPage from "./pages/admin/OrganizationsPage";
import TeamsPage from "./pages/admin/TeamsPage";
import CrmDashboardPage from "./pages/crm/CrmDashboardPage";
import ImportLeadsPage from "./pages/crm/ImportLeadsPage";
import LeadDetailsPage from "./pages/crm/LeadDetailsPage";
import LeadPipelinePage from "./pages/crm/LeadPipelinePage";
import LeadsPage from "./pages/crm/LeadsPage";
import CallDetailsPage from "./pages/calling/CallDetailsPage";
import CallFollowUpsPage from "./pages/calling/CallFollowUpsPage";
import CallsDashboardPage from "./pages/calling/CallsDashboardPage";
import CallsPage from "./pages/calling/CallsPage";
import TelephonySettingsPage from "./pages/calling/TelephonySettingsPage";
import FollowUpsDashboardPage from "./pages/followups/FollowUpsDashboardPage";
import NotificationPreferencesPage from "./pages/notifications/NotificationPreferencesPage";
import NotificationsPage from "./pages/notifications/NotificationsPage";
import MyTasksPage from "./pages/tasks/MyTasksPage";
import TasksPage from "./pages/tasks/TasksPage";
import AnalyticsDashboardPage from "./pages/analytics/AnalyticsDashboardPage";
import LeadAnalyticsPage from "./pages/analytics/LeadAnalyticsPage";
import CallAnalyticsPage from "./pages/analytics/CallAnalyticsPage";
import EmployeePerformancePage from "./pages/analytics/EmployeePerformancePage";
import BranchAnalyticsPage from "./pages/analytics/BranchAnalyticsPage";
import FollowUpAnalyticsPage from "./pages/analytics/FollowUpAnalyticsPage";
import ReportsPage from "./pages/analytics/ReportsPage";
import BranchAdminDashboard from "./pages/dashboards/BranchAdminDashboard";
import EmployeeDashboard from "./pages/dashboards/EmployeeDashboard";
import SuperAdminDashboard from "./pages/dashboards/SuperAdminDashboard";
import TeamLeaderDashboard from "./pages/dashboards/TeamLeaderDashboard";
import { getDashboardPathForRole, ROLES } from "./services/authService";
import "./App.css";

function HomeRedirect() {
    const { isAuthenticated, user, loading } = useAuth();

    if (loading) {
        return (
            <div className="mc-status-screen" role="status" aria-live="polite">
                <div className="mc-spinner" aria-hidden="true" />
                <p>Loading MY CONNECT...</p>
            </div>
        );
    }

    if (!isAuthenticated || !user) {
        return <Navigate to="/login" replace />;
    }

    return <Navigate to={getDashboardPathForRole(user.role)} replace />;
}

function App() {
    return (
        <BrowserRouter>
            <ToastProvider>
                <AuthProvider>
                    <Routes>
                        <Route path="/" element={<HomeRedirect />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/unauthorized" element={<UnauthorizedPage />} />

                        <Route element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN]} />}>
                            <Route path="/dashboard/super-admin" element={<SuperAdminDashboard />} />
                            <Route path="/organizations" element={<OrganizationsPage />} />
                        </Route>

                        <Route element={<ProtectedRoute allowedRoles={[ROLES.BRANCH_ADMIN]} />}>
                            <Route path="/dashboard/branch-admin" element={<BranchAdminDashboard />} />
                        </Route>

                        <Route
                            element={<ProtectedRoute allowedRoles={[ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN]} />}
                        >
                            <Route path="/branches" element={<BranchesPage />} />
                            <Route path="/crm/import" element={<ImportLeadsPage />} />
                        </Route>

                        <Route element={<ProtectedRoute allowedRoles={[ROLES.TEAM_LEADER]} />}>
                            <Route path="/dashboard/team-leader" element={<TeamLeaderDashboard />} />
                        </Route>

                        <Route
                            element={
                                <ProtectedRoute
                                    allowedRoles={[ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER]}
                                />
                            }
                        >
                            <Route path="/teams" element={<TeamsPage />} />
                            <Route path="/employees" element={<EmployeesPage />} />
                            <Route path="/tasks" element={<TasksPage />} />
                            <Route path="/analytics/branches" element={<BranchAnalyticsPage />} />
                        </Route>

                        <Route element={<ProtectedRoute allowedRoles={[ROLES.EMPLOYEE]} />}>
                            <Route path="/dashboard/employee" element={<EmployeeDashboard />} />
                        </Route>

                        {/* CRM, Calling, Follow-ups & Notifications accessible to all authenticated roles */}
                        <Route element={<ProtectedRoute />}>
                            <Route path="/crm/dashboard" element={<CrmDashboardPage />} />
                            <Route path="/crm/leads" element={<LeadsPage />} />
                            <Route path="/crm/leads/:id" element={<LeadDetailsPage />} />
                            <Route path="/crm/pipeline" element={<LeadPipelinePage />} />
                            <Route path="/calls/dashboard" element={<CallsDashboardPage />} />
                            <Route path="/calls" element={<CallsPage />} />
                            <Route path="/calls/settings" element={<TelephonySettingsPage />} />
                            <Route path="/calls/follow-ups" element={<CallFollowUpsPage />} />
                            <Route path="/calls/:id" element={<CallDetailsPage />} />
                            <Route path="/followups/dashboard" element={<FollowUpsDashboardPage />} />
                            <Route path="/tasks/my" element={<MyTasksPage />} />
                            <Route path="/notifications" element={<NotificationsPage />} />
                            <Route path="/notifications/preferences" element={<NotificationPreferencesPage />} />
                            <Route path="/analytics" element={<AnalyticsDashboardPage />} />
                            <Route path="/analytics/leads" element={<LeadAnalyticsPage />} />
                            <Route path="/analytics/calls" element={<CallAnalyticsPage />} />
                            <Route path="/analytics/employees" element={<EmployeePerformancePage />} />
                            <Route path="/analytics/followups" element={<FollowUpAnalyticsPage />} />
                            <Route path="/reports" element={<ReportsPage />} />
                        </Route>

                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                </AuthProvider>
            </ToastProvider>
        </BrowserRouter>
    );
}

export default App;
