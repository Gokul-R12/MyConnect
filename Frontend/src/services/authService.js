import { apiRequest } from "./api";

export const ROLES = Object.freeze({
    SUPER_ADMIN: "SUPER_ADMIN",
    BRANCH_ADMIN: "BRANCH_ADMIN",
    TEAM_LEADER: "TEAM_LEADER",
    EMPLOYEE: "EMPLOYEE",
});

export const ROLE_DASHBOARD_PATHS = Object.freeze({
    [ROLES.SUPER_ADMIN]: "/dashboard/super-admin",
    [ROLES.BRANCH_ADMIN]: "/dashboard/branch-admin",
    [ROLES.TEAM_LEADER]: "/dashboard/team-leader",
    [ROLES.EMPLOYEE]: "/dashboard/employee",
});

export const ROLE_LABELS = Object.freeze({
    [ROLES.SUPER_ADMIN]: "Super Admin",
    [ROLES.BRANCH_ADMIN]: "Branch Admin",
    [ROLES.TEAM_LEADER]: "Team Leader",
    [ROLES.EMPLOYEE]: "Employee",
});

export const getDashboardPathForRole = (role) => {
    return ROLE_DASHBOARD_PATHS[role] || "/unauthorized";
};

export const loginUser = async ({ email, password, rememberMe = false }) => {
    const response = await apiRequest("/api/auth/login", {
        method: "POST",
        body: { email, password, rememberMe },
    });
    return response?.data?.user || null;
};

export const getCurrentUser = async () => {
    const response = await apiRequest("/api/auth/me", {
        method: "GET",
    });
    return response?.data?.user || null;
};

export const logoutUser = async () => {
    return apiRequest("/api/auth/logout", {
        method: "POST",
    });
};
