const crypto = require("crypto");
const AppError = require("../../utils/apiError");
const { CALL_DIRECTIONS, CALL_OUTCOMES, CALL_STATUSES, validateRecordingUrl } = require("../../utils/callHelpers");

const safeTimingEqual = (a, b) => {
    if (typeof a !== "string" || typeof b !== "string") {
        return false;
    }
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) {
        return false;
    }
    return crypto.timingSafeEqual(bufA, bufB);
};

const mapProviderStatus = (rawStatus) => {
    const normalized = String(rawStatus || "").trim().toLowerCase();
    switch (normalized) {
        case "queued":
        case "initiated":
            return CALL_STATUSES.INITIATED;
        case "ringing":
            return CALL_STATUSES.RINGING;
        case "in-progress":
        case "answered":
            return CALL_STATUSES.ANSWERED;
        case "completed":
            return CALL_STATUSES.COMPLETED;
        case "no-answer":
        case "missed":
            return CALL_STATUSES.MISSED;
        case "busy":
            return CALL_STATUSES.BUSY;
        case "canceled":
        case "cancelled":
        case "rejected":
            return CALL_STATUSES.REJECTED;
        case "failed":
            return CALL_STATUSES.FAILED;
        default:
            return CALL_STATUSES.INITIATED;
    }
};

const mapProviderDirection = (rawDirection) => {
    const normalized = String(rawDirection || "").trim().toLowerCase();
    if (normalized.includes("in")) {
        return CALL_DIRECTIONS.INCOMING;
    }
    return CALL_DIRECTIONS.OUTGOING;
};

const mapAutoOutcome = ({ rawDisposition, status }) => {
    if (rawDisposition) {
        const d = String(rawDisposition).trim().toUpperCase().replace(/[\s-]+/g, "_");
        if (CALL_OUTCOMES[d]) {
            return CALL_OUTCOMES[d];
        }
        if (d === "1" || d.includes("INTEREST")) return CALL_OUTCOMES.INTERESTED;
        if (d === "2" || d.includes("CALLBACK")) return CALL_OUTCOMES.CALLBACK_REQUESTED;
        if (d === "3" || d.includes("NOT_INTEREST")) return CALL_OUTCOMES.NOT_INTERESTED;
        if (d.includes("WRONG")) return CALL_OUTCOMES.WRONG_NUMBER;
        if (d.includes("FOLLOW")) return CALL_OUTCOMES.FOLLOW_UP_REQUIRED;
        if (d.includes("CONVERT")) return CALL_OUTCOMES.CONVERTED;
        if (d.includes("NO_ANS") || d.includes("NO_RESP")) return CALL_OUTCOMES.NO_RESPONSE;
    }

    if (status === CALL_STATUSES.MISSED || status === CALL_STATUSES.BUSY || status === CALL_STATUSES.REJECTED) {
        return CALL_OUTCOMES.NO_RESPONSE;
    }
    return null;
};

const isPrivateOrLoopbackHost = (hostname) => {
    const h = String(hostname || "").toLowerCase();
    if (!h) return true;
    if (h === "localhost" || h === "::1" || h.endsWith(".local")) return true;
    if (/^127\./.test(h) || /^10\./.test(h) || /^169\.254\./.test(h) || /^192\.168\./.test(h)) {
        return true;
    }
    const match172 = h.match(/^172\.(\d+)\./);
    if (match172) {
        const oct = Number(match172[1]);
        if (oct >= 16 && oct <= 31) return true;
    }
    return false;
};

const buildProviderAuthHeader = (providerName, parsedUrl) => {
    const host = parsedUrl.hostname.toLowerCase();
    if (providerName === "twilio" && host.endsWith("twilio.com")) {
        const sid = process.env.TWILIO_ACCOUNT_SID;
        const token = process.env.TWILIO_AUTH_TOKEN;
        if (sid && token) {
            return `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`;
        }
    }
    if (providerName === "exotel" && host.endsWith("exotel.com")) {
        const key = process.env.EXOTEL_API_KEY;
        const token = process.env.EXOTEL_API_TOKEN;
        if (key && token) {
            return `Basic ${Buffer.from(`${key}:${token}`).toString("base64")}`;
        }
    }
    return null;
};

/**
 * Fetches recording audio server-side without ever exposing provider secrets to browsers.
 */
const fetchRecordingAudio = async ({ recordingUrl, providerName }) => {
    const validatedUrl = validateRecordingUrl(recordingUrl);
    if (!validatedUrl) {
        throw new AppError("Call recording URL is not available.", 404);
    }

    const parsed = new URL(validatedUrl);
    const allowLocalTesting = process.env.ALLOW_PRIVATE_RECORDING_URLS === "true";
    if (!allowLocalTesting && isPrivateOrLoopbackHost(parsed.hostname)) {
        throw new AppError("Recording source host is blocked by security policy.", 400);
    }

    const headers = {};
    const authHeader = buildProviderAuthHeader(providerName, parsed);
    if (authHeader) {
        headers.Authorization = authHeader;
    }

    let response;
    try {
        response = await fetch(validatedUrl, {
            method: "GET",
            headers,
            signal: AbortSignal.timeout(15000),
        });
    } catch {
        throw new AppError("Unable to retrieve call recording from provider.", 502);
    }

    if (!response.ok) {
        throw new AppError(`Provider returned HTTP ${response.status} while retrieving recording.`, 502);
    }

    const contentType = response.headers.get("content-type") || "audio/mpeg";
    const arrayBuffer = await response.arrayBuffer();
    return {
        buffer: Buffer.from(arrayBuffer),
        contentType,
    };
};

const providers = {
    twilio: {
        name: "twilio",
        missingConfigKeys() {
            return ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_CALLER_ID"].filter(
                (k) => !process.env[k] || !String(process.env[k]).trim()
            );
        },
        isConfigured() {
            return this.missingConfigKeys().length === 0;
        },
        async initiateCall({ toNumber, fromNumber, statusCallbackUrl, recordingEnabled = true }) {
            const missing = this.missingConfigKeys();
            if (missing.length > 0) {
                throw new AppError(
                    `Twilio provider is not configured. Missing env: ${missing.join(", ")}.`,
                    503
                );
            }

            const sid = process.env.TWILIO_ACCOUNT_SID.trim();
            const token = process.env.TWILIO_AUTH_TOKEN.trim();
            const callerId = (fromNumber || process.env.TWILIO_CALLER_ID).trim();

            const form = new URLSearchParams();
            form.set("To", toNumber);
            form.set("From", callerId);
            form.set("Record", recordingEnabled ? "true" : "false");
            if (process.env.TWILIO_TWIML_URL) {
                form.set("Url", process.env.TWILIO_TWIML_URL);
            } else {
                form.set("Twiml", "<Response><Say>Connecting your MY CONNECT call.</Say></Response>");
            }
            if (statusCallbackUrl) {
                form.set("StatusCallback", statusCallbackUrl);
                form.set("StatusCallbackMethod", "POST");
            }

            let resp;
            try {
                resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls.json`, {
                    method: "POST",
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body: form.toString(),
                    signal: AbortSignal.timeout(12000),
                });
            } catch {
                throw new AppError("Failed to reach Twilio API.", 502);
            }

            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.sid) {
                throw new AppError(data?.message || `Twilio call initiation failed (HTTP ${resp.status}).`, 502);
            }

            return {
                providerCallId: data.sid,
                status: mapProviderStatus(data.status || "initiated"),
                fromNumber: callerId,
            };
        },
        async transferCall({ providerCallId, targetNumber }) {
            if (!this.isConfigured() || !providerCallId) {
                return { dispatched: false, reason: "Twilio credentials or active providerCallId unavailable." };
            }
            if (!targetNumber) {
                return { dispatched: false, reason: "Target phone/SIP URI required for live Twilio transfer." };
            }
            const sid = process.env.TWILIO_ACCOUNT_SID.trim();
            const token = process.env.TWILIO_AUTH_TOKEN.trim();
            const form = new URLSearchParams();
            form.set("Twiml", `<Response><Dial>${targetNumber.replace(/[<>&"]/g, "")}</Dial></Response>`);

            const resp = await fetch(
                `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Calls/${encodeURIComponent(providerCallId)}.json`,
                {
                    method: "POST",
                    headers: {
                        Authorization: `Basic ${Buffer.from(`${sid}:${token}`).toString("base64")}`,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                    body: form.toString(),
                    signal: AbortSignal.timeout(10000),
                }
            );
            return { dispatched: resp.ok, status: resp.status };
        },
        verifyWebhookSignature(req) {
            const secret = process.env.TWILIO_AUTH_TOKEN;
            if (!secret || !secret.trim()) {
                throw new AppError("Twilio webhook secret (TWILIO_AUTH_TOKEN) is not configured.", 503);
            }

            const signature = req.headers["x-twilio-signature"];
            if (!signature) {
                return false;
            }

            const fullUrl = `${req.protocol}://${req.get("host")}${req.originalUrl}`;
            let payloadToSign = fullUrl;

            const contentType = (req.headers["content-type"] || "").toLowerCase();
            if (contentType.includes("application/x-www-form-urlencoded") && req.body && typeof req.body === "object") {
                const sortedKeys = Object.keys(req.body).sort();
                for (const key of sortedKeys) {
                    payloadToSign += key + req.body[key];
                }
            } else if (req.rawBody) {
                payloadToSign += req.rawBody.toString("utf8");
            }

            const expected = crypto
                .createHmac("sha1", secret)
                .update(payloadToSign)
                .digest("base64");

            return safeTimingEqual(String(signature), expected);
        },
        parseWebhookEvent(body) {
            const direction = mapProviderDirection(body.Direction || body.direction);
            const status = mapProviderStatus(body.CallStatus || body.status);
            const rawDisposition = body.Disposition || body.CallOutcome || body.Digits || body.outcome || null;
            return {
                providerName: "twilio",
                providerCallId: body.CallSid || body.providerCallId || null,
                direction,
                status,
                fromNumber: body.From || body.from || null,
                toNumber: body.To || body.to || null,
                virtualNumber: body.Called || (direction === CALL_DIRECTIONS.INCOMING ? body.To : body.From) || null,
                durationSeconds:
                    body.CallDuration !== undefined && body.CallDuration !== ""
                        ? Number(body.CallDuration)
                        : body.durationSeconds !== undefined
                          ? Number(body.durationSeconds)
                          : null,
                recordingUrl: body.RecordingUrl || body.recordingUrl || null,
                employeeExtension: body.Extension || body.extension || null,
                transferredToExtension: body.TransferToExtension || body.transferredToExtension || null,
                rawDisposition,
                autoOutcome: mapAutoOutcome({ rawDisposition, status }),
                startedAt: body.Timestamp || body.startedAt || null,
                endedAt: body.EndTime || body.endedAt || null,
            };
        },
    },

    exotel: {
        name: "exotel",
        missingConfigKeys() {
            return ["EXOTEL_API_KEY", "EXOTEL_API_TOKEN", "EXOTEL_SID"].filter(
                (k) => !process.env[k] || !String(process.env[k]).trim()
            );
        },
        isConfigured() {
            return this.missingConfigKeys().length === 0;
        },
        async initiateCall({ toNumber, fromNumber, agentNumber, statusCallbackUrl, recordingEnabled = true }) {
            const missing = this.missingConfigKeys();
            if (missing.length > 0) {
                throw new AppError(
                    `Exotel provider is not configured. Missing env: ${missing.join(", ")}.`,
                    503
                );
            }

            const key = process.env.EXOTEL_API_KEY.trim();
            const token = process.env.EXOTEL_API_TOKEN.trim();
            const sid = process.env.EXOTEL_SID.trim();
            const subdomain = (process.env.EXOTEL_SUBDOMAIN || "api.exotel.com").trim();
            const callerId = (fromNumber || process.env.EXOTEL_CALLER_ID || "").trim();

            if (!agentNumber) {
                throw new AppError("Exotel click-to-call requires an employee phone or registered SIP extension.", 400);
            }

            const form = new URLSearchParams();
            form.set("From", agentNumber);
            form.set("To", toNumber);
            if (callerId) form.set("CallerId", callerId);
            form.set("Record", recordingEnabled ? "true" : "false");
            if (statusCallbackUrl) form.set("StatusCallback", statusCallbackUrl);

            let resp;
            try {
                resp = await fetch(
                    `https://${subdomain}/v1/Accounts/${encodeURIComponent(sid)}/Calls/connect.json`,
                    {
                        method: "POST",
                        headers: {
                            Authorization: `Basic ${Buffer.from(`${key}:${token}`).toString("base64")}`,
                            "Content-Type": "application/x-www-form-urlencoded",
                        },
                        body: form.toString(),
                        signal: AbortSignal.timeout(12000),
                    }
                );
            } catch {
                throw new AppError("Failed to reach Exotel API.", 502);
            }

            const data = await resp.json().catch(() => ({}));
            const callSid = data?.Call?.Sid || data?.Sid || null;
            if (!resp.ok || !callSid) {
                throw new AppError(data?.RestException?.Message || `Exotel call initiation failed (HTTP ${resp.status}).`, 502);
            }

            return {
                providerCallId: callSid,
                status: mapProviderStatus(data?.Call?.Status || "initiated"),
                fromNumber: callerId,
            };
        },
        async transferCall() {
            return { dispatched: false, reason: "Exotel live call leg transfer requires Exotel Flow/Passthru applet configuration." };
        },
        verifyWebhookSignature(req) {
            const secret = process.env.EXOTEL_WEBHOOK_SECRET;
            if (!secret || !secret.trim()) {
                throw new AppError("Exotel webhook secret (EXOTEL_WEBHOOK_SECRET) is not configured.", 503);
            }

            const signature = req.headers["x-exotel-signature"] || req.headers["x-telephony-signature"];
            if (!signature || !req.rawBody) {
                return false;
            }

            const expected = crypto
                .createHmac("sha256", secret)
                .update(req.rawBody)
                .digest("hex");

            return safeTimingEqual(String(signature).toLowerCase(), expected.toLowerCase());
        },
        parseWebhookEvent(body) {
            const direction = mapProviderDirection(body.Direction || body.direction);
            const status = mapProviderStatus(body.Status || body.status);
            const rawDisposition = body.Disposition || body.disposition || body.outcome || null;
            return {
                providerName: "exotel",
                providerCallId: body.CallSid || body.call_sid || body.providerCallId || null,
                direction,
                status,
                fromNumber: body.From || body.from || null,
                toNumber: body.To || body.to || null,
                virtualNumber: body.CallFrom || body.To || body.virtualNumber || null,
                durationSeconds:
                    body.Duration !== undefined && body.Duration !== ""
                        ? Number(body.Duration)
                        : body.durationSeconds !== undefined
                          ? Number(body.durationSeconds)
                          : null,
                recordingUrl: body.RecordingUrl || body.recording_url || body.recordingUrl || null,
                employeeExtension: body.AgentExtension || body.extension || null,
                transferredToExtension: body.TransferToExtension || body.transferredToExtension || null,
                rawDisposition,
                autoOutcome: mapAutoOutcome({ rawDisposition, status }),
                startedAt: body.StartTime || body.startedAt || null,
                endedAt: body.EndTime || body.endedAt || null,
            };
        },
    },

    generic: {
        name: "generic",
        missingConfigKeys() {
            return ["TELEPHONY_WEBHOOK_SECRET"].filter(
                (k) => !process.env[k] || !String(process.env[k]).trim()
            );
        },
        isConfigured() {
            return this.missingConfigKeys().length === 0;
        },
        async initiateCall() {
            throw new AppError(
                "Generic webhook adapter does not support live outbound REST dialing. Configure Twilio or Exotel credentials.",
                503
            );
        },
        async transferCall() {
            return { dispatched: false, reason: "Generic adapter does not perform live SIP transfer." };
        },
        verifyWebhookSignature(req) {
            const secret = process.env.TELEPHONY_WEBHOOK_SECRET;
            if (!secret || !secret.trim()) {
                throw new AppError("TELEPHONY_WEBHOOK_SECRET is not configured.", 503);
            }

            const signature = req.headers["x-telephony-signature"];
            if (!signature || !req.rawBody) {
                return false;
            }

            const expected = crypto
                .createHmac("sha256", secret)
                .update(req.rawBody)
                .digest("hex");

            return safeTimingEqual(String(signature).toLowerCase(), expected.toLowerCase());
        },
        parseWebhookEvent(body) {
            const direction = mapProviderDirection(body.direction);
            const status = mapProviderStatus(body.status);
            const rawDisposition = body.disposition || body.outcome || null;
            return {
                providerName: "generic",
                providerCallId: body.providerCallId || body.callId || null,
                direction,
                status,
                fromNumber: body.from || body.phoneNumber || null,
                toNumber: body.to || body.phoneNumber || null,
                virtualNumber: body.virtualNumber || (direction === CALL_DIRECTIONS.INCOMING ? body.to : body.from) || null,
                durationSeconds:
                    body.durationSeconds !== undefined ? Number(body.durationSeconds) : null,
                recordingUrl: body.recordingUrl || null,
                employeeExtension: body.extension || null,
                transferredToExtension: body.transferredToExtension || null,
                rawDisposition,
                autoOutcome: mapAutoOutcome({ rawDisposition, status }),
                startedAt: body.startedAt || null,
                endedAt: body.endedAt || null,
            };
        },
    },
};

const getTelephonyProvider = (providerName) => {
    const key = String(providerName || "").trim().toLowerCase();
    const provider = providers[key];
    if (!provider) {
        throw new AppError(`Unsupported telephony provider: ${providerName}.`, 400);
    }
    return provider;
};

const getProviderReadinessSummary = () =>
    Object.fromEntries(
        Object.entries(providers).map(([key, adapter]) => [
            key,
            {
                name: adapter.name,
                configured: adapter.isConfigured(),
                missingEnv: adapter.missingConfigKeys(),
            },
        ])
    );

module.exports = {
    getTelephonyProvider,
    getProviderReadinessSummary,
    fetchRecordingAudio,
    mapProviderStatus,
    mapProviderDirection,
    mapAutoOutcome,
};
