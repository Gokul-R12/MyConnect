import { apiRequest, buildQueryString } from "./api";

export const listTeams = (params) =>
    apiRequest(`/api/teams${buildQueryString(params)}`);

export const getTeam = (id) =>
    apiRequest(`/api/teams/${id}`);

export const createTeam = (payload) =>
    apiRequest("/api/teams", { method: "POST", body: payload });

export const updateTeam = (id, payload) =>
    apiRequest(`/api/teams/${id}`, { method: "PUT", body: payload });

export const updateTeamStatus = (id, isActive) =>
    apiRequest(`/api/teams/${id}/status`, {
        method: "PATCH",
        body: { isActive },
    });

export const assignTeamLeader = (id, teamLeaderId) =>
    apiRequest(`/api/teams/${id}/leader`, {
        method: "PATCH",
        body: { teamLeaderId },
    });
