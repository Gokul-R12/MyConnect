import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from "../services/authService";
import {
    IconBarChart,
    IconBriefcase,
    IconBuilding,
    IconCheckSquare,
    IconChevronDown,
    IconChevronRight,
    IconClock,
    IconFileText,
    IconGitBranch,
    IconHistory,
    IconKanban,
    IconLayoutDashboard,
    IconListChecks,
    IconLogOut,
    IconMenu,
    IconPanelLeft,
    IconPhoneCall,
    IconSearch,
    IconSettings,
    IconTarget,
    IconUpload,
    IconUserCheck,
    IconUsers,
    IconX,
} from "./common/Icons";
import NotificationBell from "./notifications/NotificationBell";

const SIDEBAR_STORAGE_KEY = "mc_sidebar_collapsed";

const getNavGroupsForRole = (role) => {
    const dashboardPath = getDashboardPathForRole(role);

    const groups = [
        {
            id: "overview",
            label: "Overview",
            items: [{ label: "Dashboard", to: dashboardPath, icon: IconLayoutDashboard, end: true }],
        },
    ];

    const orgItems = [];
    if (role === ROLES.SUPER_ADMIN) {
        orgItems.push(
            { label: "Organizations", to: "/organizations", icon: IconBuilding },
            { label: "Branches", to: "/branches", icon: IconGitBranch },
            { label: "Teams", to: "/teams", icon: IconUsers },
            { label: "Employees", to: "/employees", icon: IconUserCheck }
        );
    } else if (role === ROLES.BRANCH_ADMIN) {
        orgItems.push(
            { label: "My Branch", to: "/branches", icon: IconGitBranch },
            { label: "Teams", to: "/teams", icon: IconUsers },
            { label: "Employees", to: "/employees", icon: IconUserCheck }
        );
    } else if (role === ROLES.TEAM_LEADER) {
        orgItems.push(
            { label: "My Team", to: "/teams", icon: IconUsers },
            { label: "Team Employees", to: "/employees", icon: IconUserCheck }
        );
    }
    if (orgItems.length > 0) {
        groups.push({ id: "organization", label: "Organization", items: orgItems });
    }

    const crmItems = [
        { label: "CRM Dashboard", to: "/crm/dashboard", icon: IconBriefcase },
        { label: role === ROLES.EMPLOYEE ? "My Leads" : "All Leads", to: "/crm/leads", icon: IconTarget },
        { label: "Lead Pipeline", to: "/crm/pipeline", icon: IconKanban },
    ];
    if (role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN) {
        crmItems.push({ label: "Import Leads", to: "/crm/import", icon: IconUpload });
    }
    groups.push({ id: "crm", label: "CRM", items: crmItems });

    groups.push({
        id: "calling",
        label: "Calling",
        items: [
            { label: "Call Dashboard", to: "/calls/dashboard", icon: IconPhoneCall },
            { label: role === ROLES.EMPLOYEE ? "My Calls" : "Call History", to: "/calls", icon: IconHistory, end: true },
            { label: "Callbacks", to: "/calls/follow-ups", icon: IconClock },
            { label: "Telephony", to: "/calls/settings", icon: IconSettings },
        ],
    });

    const productivityItems = [
        { label: "Follow-up Hub", to: "/followups/dashboard", icon: IconClock },
        { label: "My Tasks", to: "/tasks/my", icon: IconCheckSquare },
    ];
    if (role !== ROLES.EMPLOYEE) {
        productivityItems.push({
            label: role === ROLES.TEAM_LEADER ? "Team Tasks" : "All Tasks",
            to: "/tasks",
            icon: IconListChecks,
            end: true,
        });
    }
    groups.push({ id: "productivity", label: "Productivity", items: productivityItems });

    groups.push({
        id: "analytics",
        label: "Analytics",
        items: [
            { label: "Analytics", to: "/analytics", icon: IconBarChart, end: false },
            { label: "Reports", to: "/reports", icon: IconFileText },
        ],
    });

    return groups;
};

const ROUTE_BREADCRUMBS = [
    { match: /^\/dashboard\//, section: "Overview", page: "Dashboard" },
    { match: /^\/organizations/, section: "Organization", page: "Organizations" },
    { match: /^\/branches/, section: "Organization", page: "Branches" },
    { match: /^\/teams/, section: "Organization", page: "Teams" },
    { match: /^\/employees/, section: "Organization", page: "Employees" },
    { match: /^\/crm\/dashboard/, section: "CRM", page: "CRM Dashboard" },
    { match: /^\/crm\/leads\/\d+/, section: "CRM", page: "Lead Details" },
    { match: /^\/crm\/leads/, section: "CRM", page: "Leads" },
    { match: /^\/crm\/pipeline/, section: "CRM", page: "Lead Pipeline" },
    { match: /^\/crm\/import/, section: "CRM", page: "Import Leads" },
    { match: /^\/calls\/dashboard/, section: "Calling", page: "Call Dashboard" },
    { match: /^\/calls\/follow-ups/, section: "Calling", page: "Callbacks" },
    { match: /^\/calls\/settings/, section: "Calling", page: "Telephony Settings" },
    { match: /^\/calls\/\d+/, section: "Calling", page: "Call Details" },
    { match: /^\/calls/, section: "Calling", page: "Call History" },
    { match: /^\/followups\/dashboard/, section: "Productivity", page: "Follow-up Hub" },
    { match: /^\/tasks\/my/, section: "Productivity", page: "My Tasks" },
    { match: /^\/tasks/, section: "Productivity", page: "Tasks" },
    { match: /^\/analytics\/leads/, section: "Analytics", page: "Lead Analytics" },
    { match: /^\/analytics\/calls/, section: "Analytics", page: "Calling Analytics" },
    { match: /^\/analytics\/employees/, section: "Analytics", page: "Employee Performance" },
    { match: /^\/analytics\/branches/, section: "Analytics", page: "Branch & Team Analytics" },
    { match: /^\/analytics\/followups/, section: "Analytics", page: "Follow-up Analytics" },
    { match: /^\/analytics/, section: "Analytics", page: "Overview" },
    { match: /^\/reports/, section: "Analytics", page: "Reports" },
    { match: /^\/notifications\/preferences/, section: "Account", page: "Notification Preferences" },
    { match: /^\/notifications/, section: "Account", page: "Notifications" },
];

const getInitials = (name) => {
    if (!name) return "U";
    const parts = String(name).trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

export default function AppLayout({ children }) {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [collapsed, setCollapsed] = useState(() => {
        try {
            return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "true";
        } catch {
            return false;
        }
    });
    const [mobileOpen, setMobileOpen] = useState(false);
    const [signingOut, setSigningOut] = useState(false);

    const [searchQuery, setSearchQuery] = useState("");
    const [searchOpen, setSearchOpen] = useState(false);
    const [profileOpen, setProfileOpen] = useState(false);

    const searchRef = useRef(null);
    const searchInputRef = useRef(null);
    const profileRef = useRef(null);

    const roleLabel = ROLE_LABELS[user?.role] || user?.role || "User";
    const navGroups = useMemo(() => getNavGroupsForRole(user?.role), [user?.role]);
    const flatNavItems = useMemo(
        () => navGroups.flatMap((g) => g.items.map((item) => ({ ...item, group: g.label }))),
        [navGroups]
    );

    const breadcrumb = useMemo(() => {
        const found = ROUTE_BREADCRUMBS.find((entry) => entry.match.test(location.pathname));
        return found || { section: "Workspace", page: "MY CONNECT" };
    }, [location.pathname]);

    const searchResults = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return flatNavItems.slice(0, 6);
        return flatNavItems.filter(
            (item) =>
                item.label.toLowerCase().includes(q) ||
                item.group.toLowerCase().includes(q)
        );
    }, [flatNavItems, searchQuery]);

    // Persist collapsed preference
    useEffect(() => {
        try {
            window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
        } catch {
            // ignore storage errors
        }
    }, [collapsed]);

    // Keyboard shortcut Cmd/Ctrl + K for global search
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
                e.preventDefault();
                searchInputRef.current?.focus();
                setSearchOpen(true);
            } else if (e.key === "Escape") {
                setSearchOpen(false);
                setProfileOpen(false);
                setMobileOpen(false);
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, []);

    // Outside click for search & profile dropdowns
    useEffect(() => {
        const handleOutside = (event) => {
            if (searchRef.current && !searchRef.current.contains(event.target)) {
                setSearchOpen(false);
            }
            if (profileRef.current && !profileRef.current.contains(event.target)) {
                setProfileOpen(false);
            }
        };
        document.addEventListener("mousedown", handleOutside);
        return () => document.removeEventListener("mousedown", handleOutside);
    }, []);

    const handleLogout = async () => {
        setSigningOut(true);
        try {
            await logout();
            navigate("/login", { replace: true });
        } finally {
            setSigningOut(false);
        }
    };

    const handleSearchSelect = (to) => {
        setSearchQuery("");
        setSearchOpen(false);
        navigate(to);
    };

    return (
        <div className={`mc-shell ${collapsed ? "mc-shell-collapsed" : ""}`}>
            {mobileOpen && (
                <div
                    className="mc-sidebar-backdrop"
                    onClick={() => setMobileOpen(false)}
                    aria-hidden="true"
                />
            )}

            <aside
                className={`mc-sidebar ${mobileOpen ? "mc-sidebar-mobile-open" : ""}`}
                aria-label="Sidebar navigation"
            >
                <div className="mc-sidebar-header">
                    <Link to={getDashboardPathForRole(user?.role)} className="mc-sidebar-brand">
                        <span className="mc-brand-badge mc-brand-badge-sm">MC</span>
                        {!collapsed && (
                            <span className="mc-sidebar-brand-text">
                                <strong>MY CONNECT</strong>
                                <span>Telecalling ERP &amp; CRM</span>
                            </span>
                        )}
                    </Link>

                    <button
                        type="button"
                        className="mc-icon-btn mc-mobile-close-btn"
                        onClick={() => setMobileOpen(false)}
                        aria-label="Close navigation menu"
                    >
                        <IconX size={18} />
                    </button>
                </div>

                <nav className="mc-sidebar-nav">
                    {navGroups.map((group) => (
                        <div key={group.id} className="mc-nav-group">
                            {!collapsed && <div className="mc-nav-group-label">{group.label}</div>}
                            <div className="mc-nav-group-items">
                                {group.items.map((item) => {
                                    const Icon = item.icon;
                                    return (
                                        <NavLink
                                            key={item.to}
                                            to={item.to}
                                            end={Boolean(item.end)}
                                            title={collapsed ? item.label : undefined}
                                            onClick={() => setMobileOpen(false)}
                                            className={({ isActive }) =>
                                                `mc-sidebar-link ${isActive ? "mc-sidebar-link-active" : ""}`
                                            }
                                        >
                                            <span className="mc-sidebar-link-icon">
                                                <Icon size={17} />
                                            </span>
                                            {!collapsed && (
                                                <span className="mc-sidebar-link-label">{item.label}</span>
                                            )}
                                        </NavLink>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </nav>

                <div className="mc-sidebar-footer">
                    {!collapsed && (
                        <div className="mc-sidebar-role-chip">
                            <span className="mc-status-dot" />
                            <span>{roleLabel}</span>
                        </div>
                    )}
                    <button
                        type="button"
                        className="mc-sidebar-collapse-btn"
                        onClick={() => setCollapsed((c) => !c)}
                        title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                    >
                        <IconPanelLeft size={16} />
                        {!collapsed && <span>Collapse</span>}
                    </button>
                </div>
            </aside>

            <div className="mc-shell-body">
                <header className="mc-header">
                    <div className="mc-header-left">
                        <button
                            type="button"
                            className="mc-icon-btn mc-mobile-menu-btn"
                            onClick={() => setMobileOpen(true)}
                            aria-label="Open navigation menu"
                        >
                            <IconMenu size={18} />
                        </button>

                        <nav className="mc-breadcrumbs" aria-label="Breadcrumb">
                            <span className="mc-breadcrumb-section">{breadcrumb.section}</span>
                            <IconChevronRight size={14} className="mc-breadcrumb-sep" />
                            <span className="mc-breadcrumb-page">{breadcrumb.page}</span>
                        </nav>
                    </div>

                    <div className="mc-header-right">
                        <div className="mc-global-search" ref={searchRef}>
                            <IconSearch size={15} className="mc-global-search-icon" />
                            <input
                                ref={searchInputRef}
                                type="search"
                                className="mc-global-search-input"
                                placeholder="Jump to module..."
                                value={searchQuery}
                                onFocus={() => setSearchOpen(true)}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setSearchOpen(true);
                                }}
                                aria-label="Global module search"
                            />
                            <kbd className="mc-kbd">⌘K</kbd>

                            {searchOpen && (
                                <div className="mc-search-popover" role="listbox">
                                    <div className="mc-search-popover-header">
                                        {searchQuery.trim() ? "Matching modules" : "Quick navigation"}
                                    </div>
                                    {searchResults.length === 0 ? (
                                        <div className="mc-search-empty">No matching modules found.</div>
                                    ) : (
                                        searchResults.map((item) => {
                                            const Icon = item.icon;
                                            return (
                                                <button
                                                    key={item.to}
                                                    type="button"
                                                    className="mc-search-item"
                                                    onClick={() => handleSearchSelect(item.to)}
                                                >
                                                    <Icon size={15} />
                                                    <span className="mc-search-item-label">{item.label}</span>
                                                    <span className="mc-search-item-group">{item.group}</span>
                                                </button>
                                            );
                                        })
                                    )}
                                </div>
                            )}
                        </div>

                        <NotificationBell />

                        <div className="mc-profile-menu" ref={profileRef}>
                            <button
                                type="button"
                                className="mc-profile-trigger"
                                onClick={() => setProfileOpen((o) => !o)}
                                aria-expanded={profileOpen}
                                aria-label="User profile menu"
                            >
                                <span className="mc-avatar">{getInitials(user?.name)}</span>
                                <span className="mc-profile-trigger-text">
                                    <span className="mc-profile-name">{user?.name || "User"}</span>
                                    <span className="mc-profile-role">{roleLabel}</span>
                                </span>
                                <IconChevronDown size={14} className="mc-profile-caret" />
                            </button>

                            {profileOpen && (
                                <div className="mc-profile-dropdown" role="menu">
                                    <div className="mc-profile-dropdown-head">
                                        <strong>{user?.name}</strong>
                                        <span>{user?.email}</span>
                                    </div>
                                    <div className="mc-profile-dropdown-divider" />
                                    <Link
                                        to="/notifications/preferences"
                                        className="mc-profile-dropdown-item"
                                        role="menuitem"
                                        onClick={() => setProfileOpen(false)}
                                    >
                                        <IconSettings size={15} />
                                        <span>Notification Preferences</span>
                                    </Link>
                                    <button
                                        type="button"
                                        className="mc-profile-dropdown-item mc-profile-dropdown-danger"
                                        onClick={handleLogout}
                                        disabled={signingOut}
                                        role="menuitem"
                                    >
                                        <IconLogOut size={15} />
                                        <span>{signingOut ? "Signing out..." : "Sign Out"}</span>
                                    </button>
                                </div>
                            )}
                        </div>
                    </div>
                </header>

                <main className="mc-dashboard-main">{children}</main>
            </div>
        </div>
    );
}
