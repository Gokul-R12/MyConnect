import { apiRequest, buildQueryString } from "./api";

export const getFollowUpDashboard = async (params) => {
    const res = await apiRequest(`/api/followups/dashboard${buildQueryString(params)}`);
    return res?.data || null;
};
