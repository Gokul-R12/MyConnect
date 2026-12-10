import { apiRequest, buildQueryString } from "./api";

export const LEAD_STATUSES = Object.freeze({
    NEW: "NEW",
    CONTACTED: "CONTACTED",
    INTERESTED: "INTERESTED",
    FOLLOW_UP: "FOLLOW_UP",
    CONVERTED: "CONVERTED",
    LOST: "LOST",
});

export const LEAD_STATUS_LIST = Object.freeze([
    { value: LEAD_STATUSES.NEW, label: "New" },
    { value: LEAD_STATUSES.CONTACTED, label: "Contacted" },
    { value: LEAD_STATUSES.INTERESTED, label: "Interested" },
    { value: LEAD_STATUSES.FOLLOW_UP, label: "Follow-up" },
    { value: LEAD_STATUSES.CONVERTED, label: "Converted" },
    { value: LEAD_STATUSES.LOST, label: "Lost" },
]);

export const LEAD_PRIORITY_LIST = Object.freeze([
    { value: "LOW", label: "Low" },
    { value: "MEDIUM", label: "Medium" },
    { value: "HIGH", label: "High" },
    { value: "URGENT", label: "Urgent" },
]);

export const LEAD_SOURCE_LIST = Object.freeze([
    { value: "WEBSITE", label: "Website" },
    { value: "FACEBOOK", label: "Facebook" },
    { value: "INSTAGRAM", label: "Instagram" },
    { value: "GOOGLE_ADS", label: "Google Ads" },
    { value: "REFERRAL", label: "Referral" },
    { value: "WALK_IN", label: "Walk-in" },
    { value: "COLD_CALLING", label: "Cold Calling" },
    { value: "OTHER", label: "Other" },
]);

export const LEAD_ACTIVITY_LABELS = Object.freeze({
    LEAD_CREATED: "Lead Created",
    LEAD_UPDATED: "Lead Updated",
    LEAD_ASSIGNED: "Assignment Changed",
    STATUS_CHANGED: "Status Changed",
    PRIORITY_CHANGED: "Priority Changed",
    NOTE_ADDED: "Note Added",
    CALL_LOGGED: "Call Logged",
});

export const getLabelFromList = (list, value) => {
    const match = list.find((item) => item.value === value);
    return match ? match.label : value || "—";
};

export const getCrmDashboard = async () => {
    const response = await apiRequest("/api/crm/dashboard", { method: "GET" });
    return response?.data || null;
};

export const listLeads = (params) =>
    apiRequest(`/api/leads${buildQueryString(params)}`);

export const getLead = (id) =>
    apiRequest(`/api/leads/${id}`);

export const createLead = (payload) =>
    apiRequest("/api/leads", { method: "POST", body: payload });

export const updateLead = (id, payload) =>
    apiRequest(`/api/leads/${id}`, { method: "PUT", body: payload });

export const updateLeadStatus = (id, status) =>
    apiRequest(`/api/leads/${id}/status`, { method: "PATCH", body: { status } });

export const updateLeadPriority = (id, priority) =>
    apiRequest(`/api/leads/${id}/priority`, { method: "PATCH", body: { priority } });

export const assignLead = (id, { assignedToId, reason }) =>
    apiRequest(`/api/leads/${id}/assign`, {
        method: "PATCH",
        body: { assignedToId, reason },
    });

export const bulkAssignLeads = ({ leadIds, assignedToId, reason }) =>
    apiRequest("/api/leads/bulk-assign", {
        method: "POST",
        body: { leadIds, assignedToId, reason },
    });

export const archiveLead = (id, isArchived) =>
    apiRequest(`/api/leads/${id}/archive`, {
        method: "PATCH",
        body: { isArchived },
    });

export const getLeadActivities = (id) =>
    apiRequest(`/api/leads/${id}/activities`);

export const addLeadNote = (id, description) =>
    apiRequest(`/api/leads/${id}/activities`, {
        method: "POST",
        body: { description },
    });

export const importLeadsCsv = ({ file, branchId }) => {
    const formData = new FormData();
    formData.append("file", file);
    if (branchId) {
        formData.append("branchId", String(branchId));
    }
    return apiRequest("/api/leads/import", {
        method: "POST",
        body: formData,
    });
};

export const downloadSampleLeadCsv = () => {
    const sample = [
        "firstName,lastName,phone,email,alternatePhone,companyName,city,state,pincode,source,status,priority,estimatedValue,description,assignedToEmail",
        "Aarav,Sharma,+919876543210,aarav.sharma@example.com,+919876543211,Apex Solutions,Bengaluru,Karnataka,560001,WEBSITE,NEW,HIGH,75000,Interested in enterprise telecalling suite,",
        "Priya,Nair,+919812345678,priya.nair@example.com,,Summit Logistics,Mumbai,Maharashtra,400001,GOOGLE_ADS,CONTACTED,MEDIUM,42000,Requested callback next Tuesday,",
    ].join("\n");

    const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "my_connect_leads_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};
