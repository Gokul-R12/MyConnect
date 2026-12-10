import { apiRequest, buildQueryString } from "./api";

export const TELEPHONY_PROVIDER_OPTIONS = Object.freeze([
    { value: "twilio", label: "Twilio Voice" },
    { value: "exotel", label: "Exotel Cloud Telephony" },
    { value: "generic", label: "Generic Signed Webhook" },
]);

export const ROUTING_STRATEGY_OPTIONS = Object.freeze([
    { value: "LEAD_OWNER_FIRST", label: "Lead Owner First (Fallback Round-Robin)" },
    { value: "ROUND_ROBIN", label: "Round-Robin Active Extensions" },
    { value: "EXTENSION_DIRECT", label: "Strict Extension Direct" },
]);

export const getTelephonyConfig = (params) =>
    apiRequest(`/api/telephony/config${buildQueryString(params)}`);

export const saveTelephonyConfig = (payload) =>
    apiRequest("/api/telephony/config", { method: "PUT", body: payload });

export const listTelephonyExtensions = (params) =>
    apiRequest(`/api/telephony/extensions${buildQueryString(params)}`);

export const initiateProviderDial = (payload) =>
    apiRequest("/api/telephony/dial", { method: "POST", body: payload });
