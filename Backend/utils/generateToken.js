const jwt = require("jsonwebtoken");

/**
 * Parses duration strings like "1d", "12h", "30m", "60s" or numeric seconds into milliseconds.
 */
const parseDurationToMs = (durationValue, fallbackMs = 24 * 60 * 60 * 1000) => {
    if (typeof durationValue === "number" && Number.isFinite(durationValue) && durationValue > 0) {
        return durationValue * 1000;
    }

    if (typeof durationValue !== "string") {
        return fallbackMs;
    }

    const trimmed = durationValue.trim();
    if (/^\d+$/.test(trimmed)) {
        return Number(trimmed) * 1000;
    }

    const match = trimmed.match(/^(\d+)\s*([smhd])$/i);
    if (!match) {
        return fallbackMs;
    }

    const amount = Number(match[1]);
    const unit = match[2].toLowerCase();
    const multipliers = {
        s: 1000,
        m: 60 * 1000,
        h: 60 * 60 * 1000,
        d: 24 * 60 * 60 * 1000,
    };

    return amount * multipliers[unit];
};

/**
 * Signs a JWT containing only the user's database ID.
 * Role and status are always resolved fresh from the database on each request.
 */
const generateToken = (userId) => {
    const secret = process.env.JWT_SECRET;
    if (!secret || !secret.trim()) {
        throw new Error("JWT_SECRET environment variable is not configured.");
    }

    const expiresIn = (process.env.JWT_EXPIRES_IN || "1d").trim();

    return jwt.sign({ id: String(userId) }, secret, {
        expiresIn,
    });
};

module.exports = generateToken;
module.exports.parseDurationToMs = parseDurationToMs;
