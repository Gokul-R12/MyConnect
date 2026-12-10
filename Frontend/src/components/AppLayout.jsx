import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from "../services/authService";
import NotificationBell from "./notifications/NotificationBell";

const getNavItemsForRole = (role) => {
    const dashboardPath = getDashboardPathForRole(role);
    const items = [{ label: "Dashboard", to: dashboardPath }];

    if (role === ROLES.SUPER_ADMIN) {
        items.push(
            { label: "Organizations", to: "/organizations" },
            { label: "Branches", to: "/branches" },
            { label: "Teams", to: "/teams" },
            { label: "Employees", to: "/employees" }
        );
    } else if (role === ROLES.BRANCH_ADMIN) {
        items.push(
            { label: "My Branch", to: "/branches" },
            { label: "Teams", to: "/teams" },
            { label: "Employees", to: "/employees" }
        );
    } else if (role === ROLES.TEAM_LEADER) {
        items.push(
            { label: "My Team", to: "/teams" },
            { label: "Team Employees", to: "/employees" }
        );
    }

    // CRM navigation (scoped per role)
    items.push(
        { label: "CRM Dashboard", to: "/crm/dashboard" },
        { label: role === ROLES.EMPLOYEE ? "My Leads" : "All Leads", to: "/crm/leads" },
        { label: "Lead Pipeline", to: "/crm/pipeline" }
    );

    if (role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN) {
        items.push({ label: "Import Leads", to: "/crm/import" });
    }

    // Calling & Telephony navigation (scoped per role)
    items.push(
        { label: "Call Dashboard", to: "/calls/dashboard" },
        { label: role === ROLES.EMPLOYEE ? "My Calls" : "Call History", to: "/calls" },
        { label: "Callbacks", to: "/calls/follow-ups" }
    );

    // Follow-ups, Tasks & Notifications navigation
    items.push(
        { label: "Follow-up Hub", to: "/followups/dashboard" },
        { label: "My Tasks", to: "/tasks/my" }
    );

    if (role !== ROLES.EMPLOYEE) {
        items.push({ label: role === ROLES.TEAM_LEADER ? "Team Tasks" : "All Tasks", to: "/tasks" });
    }

    // Advanced Analytics & Reporting (backend scopes each view to the authenticated role)
    items.push(
        { label: "Analytics", to: "/analytics" },
        { label: "Reports", to: "/reports" }
    );

    return items;
};

export default function AppLayout({ children }) {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const [signingOut, setSigningOut] = useState(false);

    const handleLogout = async () => {
        setSigningOut(true);
        try {
            await logout();
            navigate("/login", { replace: true });
        } finally {
            setSigningOut(false);
        }
    };

    const roleLabel = ROLE_LABELS[user?.role] || user?.role || "Authenticated User";
    const navItems = getNavItemsForRole(user?.role);

    return (
        <div className="mc-dashboard">
            <header className="mc-topbar">
                <div className="mc-topbar-left">
                    <div className="mc-topbar-brand">
                        <span className="mc-brand-badge mc-brand-badge-sm">MC</span>
                        <div>
                            <strong>MY CONNECT</strong>
                            <span>Enterprise Telecalling ERP &amp; CRM</span>
                        </div>
                    </div>

                    <nav className="mc-nav" aria-label="Primary navigation">
                        {navItems.map((item) => (
                            <NavLink
                                key={item.to}
                                to={item.to}
                                className={({ isActive }) =>
                                    `mc-nav-link ${isActive ? "mc-nav-link-active" : ""}`
                                }
                            >
                                {item.label}
                            </NavLink>
                        ))}
                    </nav>
                </div>

                <div className="mc-topbar-user">
                    <NotificationBell />
                    <div className="mc-user-meta">
                        <span className="mc-user-name">{user?.name}</span>
                        <span className="mc-user-email">{user?.email}</span>
                    </div>
                    <span className="mc-role-badge">{roleLabel}</span>
                    <button
                        type="button"
                        className="mc-btn-secondary"
                        onClick={handleLogout}
                        disabled={signingOut}
                    >
                        {signingOut ? "Signing out..." : "Sign Out"}
                    </button>
                </div>
            </header>

            <main className="mc-dashboard-main">{children}</main>
        </div>
    );
}
