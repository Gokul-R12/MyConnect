import { apiRequest, buildQueryString } from "./api";
import { ROLES } from "./authService";
import { listBranches } from "./branchService";
import { listTeams } from "./teamService";
import { listEmployees } from "./employeeService";

export const DATE_PRESET_OPTIONS = Object.freeze([
    { value: "today", label: "Today" },
    { value: "yesterday", label: "Yesterday" },
    { value: "last_7_days", label: "Last 7 Days" },
    { value: "last_30_days", label: "Last 30 Days" },
    { value: "this_month", label: "This Month" },
    { value: "last_month", label: "Last Month" },
    { value: "this_quarter", label: "This Quarter" },
    { value: "this_year", label: "This Year" },
    { value: "all", label: "All Time" },
    { value: "custom", label: "Custom Range" },
]);

export const withTimezoneParams = (params = {}) => ({
    tzOffsetMinutes: typeof Date !== "undefined" ? -new Date().getTimezoneOffset() : 0,
    ...params,
});

export const formatCurrencyInr = (value) => {
    const num = Number(value || 0);
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0,
    }).format(num);
};

export const getOverviewAnalytics = (params) =>
    apiRequest(`/api/analytics/overview${buildQueryString(withTimezoneParams(params))}`);

export const getLeadAnalytics = (params) =>
    apiRequest(`/api/analytics/leads${buildQueryString(withTimezoneParams(params))}`);

export const getCallAnalytics = (params) =>
    apiRequest(`/api/analytics/calls${buildQueryString(withTimezoneParams(params))}`);

export const getEmployeeAnalytics = (params) =>
    apiRequest(`/api/analytics/employees${buildQueryString(withTimezoneParams(params))}`);

export const getBranchAnalytics = (params) =>
    apiRequest(`/api/analytics/branches${buildQueryString(withTimezoneParams(params))}`);

export const getTeamAnalytics = (params) =>
    apiRequest(`/api/analytics/teams${buildQueryString(withTimezoneParams(params))}`);

export const getFollowUpAnalytics = (params) =>
    apiRequest(`/api/analytics/followups${buildQueryString(withTimezoneParams(params))}`);

/**
 * Loads permitted branch, team, and employee options for filter dropdowns based on role.
 */
export const loadAnalyticsScopeOptions = async (role) => {
    const canBranch = role === ROLES.SUPER_ADMIN;
    const canTeam = role === ROLES.SUPER_ADMIN || role === ROLES.BRANCH_ADMIN;
    const canEmployee =
        role === ROLES.SUPER_ADMIN ||
        role === ROLES.BRANCH_ADMIN ||
        role === ROLES.TEAM_LEADER;

    const [bRes, tRes, eRes] = await Promise.all([
        canBranch ? listBranches({ limit: 100 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        canTeam ? listTeams({ limit: 100 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        canEmployee ? listEmployees({ limit: 100 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
    ]);

    return {
        branches: bRes?.data || [],
        teams: tRes?.data || [],
        employees: eRes?.data || [],
    };
};
