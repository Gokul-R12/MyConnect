import { apiRequest, buildQueryString } from "./api";

export const listEmployees = (params) =>
    apiRequest(`/api/employees${buildQueryString(params)}`);

export const getEmployee = (id) =>
    apiRequest(`/api/employees/${id}`);

export const createEmployee = (payload) =>
    apiRequest("/api/employees", { method: "POST", body: payload });

export const updateEmployee = (id, payload) =>
    apiRequest(`/api/employees/${id}`, { method: "PUT", body: payload });

export const updateEmployeeStatus = (id, isActive) =>
    apiRequest(`/api/employees/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });

export const updateEmployeeAssignment = (id, payload) =>
    apiRequest(`/api/employees/${id}/assignment`, {
        method: "PATCH",
        body: payload,
    });
