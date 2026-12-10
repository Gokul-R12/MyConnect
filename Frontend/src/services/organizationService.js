import { apiRequest, buildQueryString } from "./api";

export const listOrganizations = (params) =>
    apiRequest(`/api/organizations${buildQueryString(params)}`);

export const getOrganization = (id) =>
    apiRequest(`/api/organizations/${id}`);

export const createOrganization = (payload) =>
    apiRequest("/api/organizations", { method: "POST", body: payload });

export const updateOrganization = (id, payload) =>
    apiRequest(`/api/organizations/${id}`, { method: "PUT", body: payload });

export const updateOrganizationStatus = (id, isActive) =>
    apiRequest(`/api/organizations/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });
