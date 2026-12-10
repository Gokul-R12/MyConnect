const express = require("express");
const {
    handleTelephonyWebhook,
    handleIncomingCallRouting,
} = require("../controllers/telephonyWebhookController");

const router = express.Router();

/**
 * Preserves the exact raw request buffer for provider HMAC signature verification
 * and parses JSON or URL-encoded payloads cleanly.
 */
const captureRawAndParseBody = (req, res, next) => {
    express.raw({ type: "*/*", limit: "256kb" })(req, res, (err) => {
        if (err) {
            return next(err);
        }

        const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
        req.rawBody = rawBuf;
        const text = rawBuf.toString("utf8");
        const contentType = (req.headers["content-type"] || "").toLowerCase();

        if (!text.trim()) {
            req.body = {};
            return next();
        }

        if (contentType.includes("application/x-www-form-urlencoded")) {
            req.body = Object.fromEntries(new URLSearchParams(text).entries());
            return next();
        }

        try {
            req.body = JSON.parse(text);
        } catch {
            req.body = {};
        }
        return next();
    });
};

// Narrowly scoped webhook endpoints: browser CSRF is replaced by cryptographic signature verification.
router.post("/telephony/:provider", captureRawAndParseBody, handleTelephonyWebhook);
router.post("/telephony/:provider/route", captureRawAndParseBody, handleIncomingCallRouting);

module.exports = router;
