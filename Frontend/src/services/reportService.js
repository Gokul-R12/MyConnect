import { apiRequest, buildQueryString } from "./api";
import { withTimezoneParams } from "./analyticsService";

export const REPORT_TYPE_OPTIONS = Object.freeze([
    { value: "summary", label: "Executive Summary", enumValue: "SUMMARY" },
    { value: "leads", label: "Leads Report", enumValue: "LEADS" },
    { value: "calls", label: "Calls Report", enumValue: "CALLS" },
    { value: "employees", label: "Employee Performance", enumValue: "EMPLOYEES" },
    { value: "branches", label: "Branch Comparison", enumValue: "BRANCHES", adminOnly: true },
    { value: "followups", label: "Follow-ups & Tasks", enumValue: "FOLLOWUPS" },
]);

export const REPORT_FREQUENCY_OPTIONS = Object.freeze([
    { value: "DAILY", label: "Daily" },
    { value: "WEEKLY", label: "Weekly" },
    { value: "MONTHLY", label: "Monthly" },
]);

export const fetchReport = (reportType, params = {}) =>
    apiRequest(`/api/reports/${reportType}${buildQueryString(withTimezoneParams(params))}`);

export const exportReportFile = async (reportType, format = "csv", params = {}) => {
    const normalizedFormat = String(format || "csv").toLowerCase();
    const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
    const qs = buildQueryString(withTimezoneParams({ ...params, format: normalizedFormat }));
    const response = await fetch(`${base}/api/reports/${reportType}${qs}`, {
        method: "GET",
        credentials: "include",
    });

    if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(
            errPayload?.message || `Failed to export ${reportType} report (${normalizedFormat.toUpperCase()}).`
        );
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `my-connect-${reportType}-report.${normalizedFormat}`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

export const exportReportCsv = (reportType, params = {}) =>
    exportReportFile(reportType, "csv", params);

export const listScheduledReports = () => apiRequest("/api/reports/schedules");

export const createScheduledReport = (payload) =>
    apiRequest("/api/reports/schedules", { method: "POST", body: payload });

export const updateScheduledReport = (id, payload) =>
    apiRequest(`/api/reports/schedules/${id}`, { method: "PUT", body: payload });

export const toggleScheduledReportStatus = (id, isEnabled) =>
    apiRequest(`/api/reports/schedules/${id}/status`, {
        method: "PATCH",
        body: { isEnabled },
    });

export const deleteScheduledReport = (id) =>
    apiRequest(`/api/reports/schedules/${id}`, { method: "DELETE" });
