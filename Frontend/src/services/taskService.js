import { apiRequest, buildQueryString } from "./api";

export const TASK_TYPE_LIST = Object.freeze([
    { value: "GENERAL", label: "General" },
    { value: "LEAD_FOLLOW_UP", label: "Lead Follow-up" },
    { value: "DOCUMENT_COLLECTION", label: "Document Collection" },
    { value: "CUSTOMER_MEETING", label: "Customer Meeting" },
    { value: "INTERNAL_TASK", label: "Internal Task" },
    { value: "OTHER", label: "Other" },
]);

export const TASK_PRIORITY_LIST = Object.freeze([
    { value: "LOW", label: "Low" },
    { value: "MEDIUM", label: "Medium" },
    { value: "HIGH", label: "High" },
    { value: "URGENT", label: "Urgent" },
]);

export const TASK_STATUS_LIST = Object.freeze([
    { value: "PENDING", label: "Pending" },
    { value: "IN_PROGRESS", label: "In Progress" },
    { value: "COMPLETED", label: "Completed" },
    { value: "CANCELLED", label: "Cancelled" },
]);

export const listTasks = (params) =>
    apiRequest(`/api/tasks${buildQueryString(params)}`);

export const listMyTasks = (params) =>
    apiRequest(`/api/tasks/my${buildQueryString(params)}`);

export const listUpcomingTasks = (params) =>
    apiRequest(`/api/tasks/upcoming${buildQueryString(params)}`);

export const listOverdueTasks = (params) =>
    apiRequest(`/api/tasks/overdue${buildQueryString(params)}`);

export const getTask = (id) =>
    apiRequest(`/api/tasks/${id}`);

export const createTask = (payload) =>
    apiRequest("/api/tasks", { method: "POST", body: payload });

export const updateTask = (id, payload) =>
    apiRequest(`/api/tasks/${id}`, { method: "PUT", body: payload });

export const updateTaskStatus = (id, status, notes) =>
    apiRequest(`/api/tasks/${id}/status`, {
        method: "PATCH",
        body: { status, ...(notes ? { notes } : {}) },
    });

export const assignTask = (id, assignedToId) =>
    apiRequest(`/api/tasks/${id}/assign`, {
        method: "PATCH",
        body: { assignedToId },
    });

export const deleteTask = (id) =>
    apiRequest(`/api/tasks/${id}`, { method: "DELETE" });
