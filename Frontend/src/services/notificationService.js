import { apiRequest, buildQueryString } from "./api";

export const NOTIFICATION_TYPE_LIST = Object.freeze([
    { value: "LEAD_ASSIGNED", label: "Lead Assigned" },
    { value: "LEAD_REASSIGNED", label: "Lead Reassigned" },
    { value: "TASK_ASSIGNED", label: "Task Assigned" },
    { value: "TASK_DUE", label: "Task Due Soon" },
    { value: "TASK_OVERDUE", label: "Task Overdue" },
    { value: "CALLBACK_REMINDER", label: "Callback Reminder" },
    { value: "CALLBACK_OVERDUE", label: "Callback Overdue" },
    { value: "CALL_LOGGED", label: "Call Logged" },
    { value: "SYSTEM_ALERT", label: "System Alert" },
]);

export const listNotifications = (params) =>
    apiRequest(`/api/notifications${buildQueryString(params)}`);

export const getUnreadNotificationCount = async () => {
    const res = await apiRequest("/api/notifications/unread-count");
    return res?.data?.unreadCount ?? 0;
};

export const markNotificationRead = (id) =>
    apiRequest(`/api/notifications/${id}/read`, { method: "PATCH" });

export const markAllNotificationsRead = () =>
    apiRequest("/api/notifications/read-all", { method: "PATCH" });

export const deleteNotification = (id) =>
    apiRequest(`/api/notifications/${id}`, { method: "DELETE" });

export const getNotificationPreferences = async () => {
    const res = await apiRequest("/api/notifications/preferences");
    return res?.data || null;
};

export const updateNotificationPreferences = async (payload) => {
    const res = await apiRequest("/api/notifications/preferences", {
        method: "PUT",
        body: payload,
    });
    return res?.data || null;
};
