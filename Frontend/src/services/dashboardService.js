import { apiRequest } from "./api";

export const getDashboardStats = async () => {
    const response = await apiRequest("/api/dashboard/stats", { method: "GET" });
    return response?.data || null;
};
