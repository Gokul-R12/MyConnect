import { apiRequest, buildQueryString } from "./api";

export const listBranches = (params) =>
    apiRequest(`/api/branches${buildQueryString(params)}`);

export const getBranch = (id) =>
    apiRequest(`/api/branches/${id}`);

export const createBranch = (payload) =>
    apiRequest("/api/branches", { method: "POST", body: payload });

export const updateBranch = (id, payload) =>
    apiRequest(`/api/branches/${id}`, { method: "PUT", body: payload });

export const updateBranchStatus = (id, isActive) =>
    apiRequest(`/api/branches/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });
