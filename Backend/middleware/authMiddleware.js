const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const { getPrismaClient } = require("../config/db");
const { USER_SAFE_SELECT } = require("../utils/userHelpers");

const AUTH_COOKIE_NAME = "mc_token";
const CSRF_COOKIE_NAME = "mc_csrf";
const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Parses the Cookie header into a plain key-value map.
 */
const parseCookies = (cookieHeader) => {
    const cookies = {};
    if (!cookieHeader || typeof cookieHeader !== "string") {
        return cookies;
    }

    for (const pair of cookieHeader.split(";")) {
        const idx = pair.indexOf("=");
        if (idx <= 0) {
            continue;
        }
        const key = pair.slice(0, idx).trim();
        const rawValue = pair.slice(idx + 1).trim();
        try {
            cookies[key] = decodeURIComponent(rawValue);
        } catch {
            cookies[key] = rawValue;
        }
    }

    return cookies;
};

/**
 * Compares two strings in constant time to prevent timing attacks.
 */
const safeCompare = (a, b) => {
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

/**
 * Enforces double-submit CSRF protection on state-changing requests authenticated via cookies.
 */
const verifyCsrf = (req, res, next) => {
    if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
        return next();
    }

    const cookies = parseCookies(req.headers.cookie);
    const hasAuthCookie = Boolean(cookies[AUTH_COOKIE_NAME]);

    if (!hasAuthCookie) {
        return next();
    }

    const csrfCookie = cookies[CSRF_COOKIE_NAME];
    const csrfHeader = req.headers["x-csrf-token"];

    if (!csrfCookie || !csrfHeader || !safeCompare(csrfCookie, String(csrfHeader))) {
        return res.status(403).json({
            success: false,
            message: "Invalid or missing CSRF token.",
        });
    }

    return next();
};

/**
 * Validates the JWT from the HttpOnly cookie or Authorization Bearer header
 * and loads the user's current role and active status from MySQL via Prisma.
 */
const protect = async (req, res, next) => {
    const cookies = parseCookies(req.headers.cookie);
    let token = cookies[AUTH_COOKIE_NAME] || null;
    let authSource = token ? "cookie" : null;

    if (!token && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
        token = req.headers.authorization.slice(7).trim();
        authSource = "bearer";
    }

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Not authorized. Authentication token is missing.",
        });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret || !secret.trim()) {
        return res.status(500).json({
            success: false,
            message: "Server authentication configuration error.",
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, secret);
    } catch {
        return res.status(401).json({
            success: false,
            message: "Not authorized. Invalid or expired token.",
        });
    }

    const userId = Number(decoded.id);
    if (!Number.isInteger(userId) || userId <= 0) {
        return res.status(401).json({
            success: false,
            message: "Not authorized. Invalid token subject.",
        });
    }

    const prisma = getPrismaClient();
    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: USER_SAFE_SELECT,
    });

    if (!user) {
        return res.status(401).json({
            success: false,
            message: "Not authorized. Account not found.",
        });
    }

    if (!user.isActive) {
        return res.status(403).json({
            success: false,
            message: "Account is deactivated. Please contact your administrator.",
        });
    }

    req.user = user;
    req.authSource = authSource;
    return next();
};

/**
 * Restricts route access to users whose database-verified role is in the allowed list.
 */
const authorize = (...allowedRoles) => {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({
                success: false,
                message: "Not authorized.",
            });
        }

        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                message: "Access denied. You do not have permission to perform this action.",
            });
        }

        return next();
    };
};

module.exports = {
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    parseCookies,
    verifyCsrf,
    protect,
    authorize,
};
