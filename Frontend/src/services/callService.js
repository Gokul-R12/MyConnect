import { apiRequest, buildQueryString } from "./api";

export const CALL_DIRECTION_LIST = Object.freeze([
    { value: "OUTGOING", label: "Outgoing" },
    { value: "INCOMING", label: "Incoming" },
]);

export const CALL_STATUS_LIST = Object.freeze([
    { value: "INITIATED", label: "Initiated" },
    { value: "RINGING", label: "Ringing" },
    { value: "ANSWERED", label: "Answered" },
    { value: "COMPLETED", label: "Completed" },
    { value: "MISSED", label: "Missed" },
    { value: "BUSY", label: "Busy" },
    { value: "REJECTED", label: "Rejected" },
    { value: "FAILED", label: "Failed" },
]);

export const CALL_OUTCOME_LIST = Object.freeze([
    { value: "INTERESTED", label: "Interested" },
    { value: "NOT_INTERESTED", label: "Not Interested" },
    { value: "CALLBACK_REQUESTED", label: "Callback Requested" },
    { value: "NO_RESPONSE", label: "No Response" },
    { value: "WRONG_NUMBER", label: "Wrong Number" },
    { value: "CONVERTED", label: "Converted" },
    { value: "FOLLOW_UP_REQUIRED", label: "Follow-up Required" },
    { value: "OTHER", label: "Other" },
]);

export const CALL_SOURCE_LIST = Object.freeze([
    { value: "MANUAL", label: "Manual" },
    { value: "TELEPHONY_PROVIDER", label: "Telephony Provider" },
]);

export const CALLBACK_STATUS_LIST = Object.freeze([
    { value: "PENDING", label: "Pending" },
    { value: "OVERDUE", label: "Overdue" },
    { value: "COMPLETED", label: "Completed" },
    { value: "CANCELLED", label: "Cancelled" },
]);

export const formatDurationSeconds = (seconds) => {
    if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) {
        return "—";
    }
    const total = Math.max(0, Math.round(Number(seconds)));
    const hrs = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (hrs > 0) {
        return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
};

export const getCallDashboard = async (params) => {
    const res = await apiRequest(`/api/call-dashboard${buildQueryString(params)}`);
    return res?.data || null;
};

export const listCalls = (params) =>
    apiRequest(`/api/calls${buildQueryString(params)}`);

export const getCall = (id) =>
    apiRequest(`/api/calls/${id}`);

export const createCall = (payload) =>
    apiRequest("/api/calls", { method: "POST", body: payload });

export const updateCall = (id, payload) =>
    apiRequest(`/api/calls/${id}`, { method: "PUT", body: payload });

export const updateCallStatus = (id, payload) =>
    apiRequest(`/api/calls/${id}/status`, { method: "PATCH", body: payload });

export const transferCall = (id, payload) =>
    apiRequest(`/api/calls/${id}/transfer`, { method: "POST", body: payload });

export const getRecordingStreamUrl = (id, { download = false } = {}) => {
    const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
    return `${base}/api/calls/${id}/recording${download ? "?download=1" : ""}`;
};

export const getCallsByLead = (leadId, params) =>
    apiRequest(`/api/calls/lead/${leadId}${buildQueryString(params)}`);

export const getCallsByEmployee = (employeeId, params) =>
    apiRequest(`/api/calls/employee/${employeeId}${buildQueryString(params)}`);

export const exportCallsCsv = async (params) => {
    const base = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
    const response = await fetch(`${base}/api/calls/export${buildQueryString(params)}`, {
        method: "GET",
        credentials: "include",
    });

    if (!response.ok) {
        const errPayload = await response.json().catch(() => null);
        throw new Error(errPayload?.message || "Failed to export call records.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "my_connect_calls_export.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

export const listFollowUps = (params) =>
    apiRequest(`/api/call-followups${buildQueryString(params)}`);

export const getUpcomingFollowUps = async (limit = 10) => {
    const res = await apiRequest(`/api/call-followups/upcoming${buildQueryString({ limit })}`);
    return res?.data || [];
};

export const getFollowUp = (id) =>
    apiRequest(`/api/call-followups/${id}`);

export const createFollowUp = (payload) =>
    apiRequest("/api/call-followups", { method: "POST", body: payload });

export const updateFollowUp = (id, payload) =>
    apiRequest(`/api/call-followups/${id}`, { method: "PUT", body: payload });

export const completeFollowUp = (id, notes) =>
    apiRequest(`/api/call-followups/${id}/complete`, {
        method: "PATCH",
        body: notes ? { notes } : {},
    });

export const cancelFollowUp = (id, notes) =>
    apiRequest(`/api/call-followups/${id}/cancel`, {
        method: "PATCH",
        body: notes ? { notes } : {},
    });
