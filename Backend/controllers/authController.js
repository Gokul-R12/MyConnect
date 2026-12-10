const crypto = require("crypto");
const { getPrismaClient } = require("../config/db");
const generateToken = require("../utils/generateToken");
const { parseDurationToMs } = require("../utils/generateToken");
const { comparePassword, toSafeUserProfile } = require("../utils/userHelpers");
const {
    AUTH_COOKIE_NAME,
    CSRF_COOKIE_NAME,
    parseCookies,
} = require("../middleware/authMiddleware");

const VALID_SAME_SITE = new Set(["lax", "strict", "none"]);

const getBaseCookieOptions = (req) => {
    const isHttps =
        Boolean(req?.secure) ||
        req?.headers?.["x-forwarded-proto"] === "https";

    const rawSameSite = String(process.env.COOKIE_SAME_SITE || "lax").trim().toLowerCase();
    const sameSite = VALID_SAME_SITE.has(rawSameSite) ? rawSameSite : "lax";

    let secure =
        process.env.COOKIE_SECURE === "true"
            ? true
            : process.env.COOKIE_SECURE === "false"
              ? false
              : isHttps;

    // Browsers reject SameSite=None cookies unless Secure=true
    if (sameSite === "none") {
        secure = true;
    }

    return {
        secure,
        sameSite,
        path: "/",
    };
};

/**
 * Issues or refreshes a double-submit CSRF token cookie for browser clients.
 * GET /api/auth/csrf
 */
const getCsrfToken = (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const csrfToken = cookies[CSRF_COOKIE_NAME] || crypto.randomBytes(32).toString("hex");

    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
        ...getBaseCookieOptions(req),
        httpOnly: false,
    });

    return res.status(200).json({
        success: true,
        data: { csrfToken },
    });
};

/**
 * Authenticates a user against MySQL via Prisma, sets an HttpOnly JWT cookie,
 * and returns the sanitized user profile without exposing the token or password hash.
 * POST /api/auth/login
 */
const login = async (req, res) => {
    const { email, password, rememberMe } = req.body || {};

    if (
        typeof email !== "string" ||
        !email.trim() ||
        typeof password !== "string" ||
        !password
    ) {
        return res.status(400).json({
            success: false,
            message: "Email and password are required.",
        });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const prisma = getPrismaClient();

    const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
    });

    if (!user) {
        return res.status(401).json({
            success: false,
            message: "Invalid email or password.",
        });
    }

    const isPasswordValid = await comparePassword(password, user.password);
    if (!isPasswordValid) {
        return res.status(401).json({
            success: false,
            message: "Invalid email or password.",
        });
    }

    if (!user.isActive) {
        return res.status(403).json({
            success: false,
            message: "Account is deactivated. Please contact your administrator.",
        });
    }

    const token = generateToken(user.id);
    const isPersistent = Boolean(rememberMe);
    const maxAge = isPersistent
        ? parseDurationToMs(process.env.JWT_EXPIRES_IN || "1d")
        : undefined;

    const baseCookieOptions = getBaseCookieOptions(req);
    const authCookieOptions = {
        ...baseCookieOptions,
        httpOnly: true,
        ...(maxAge ? { maxAge } : {}),
    };

    const csrfToken = crypto.randomBytes(32).toString("hex");
    const csrfCookieOptions = {
        ...baseCookieOptions,
        httpOnly: false,
        ...(maxAge ? { maxAge } : {}),
    };

    res.cookie(AUTH_COOKIE_NAME, token, authCookieOptions);
    res.cookie(CSRF_COOKIE_NAME, csrfToken, csrfCookieOptions);

    return res.status(200).json({
        success: true,
        message: "Login successful.",
        data: {
            user: toSafeUserProfile(user),
            csrfToken,
        },
    });
};

/**
 * Returns the authenticated user's current database profile.
 * GET /api/auth/me
 */
const getMe = async (req, res) => {
    return res.status(200).json({
        success: true,
        data: {
            user: toSafeUserProfile(req.user),
        },
    });
};

/**
 * Clears authentication and CSRF cookies for the current browser session.
 * Note: Stateless JWTs remain cryptographically valid until expiration unless a revocation store is added.
 * POST /api/auth/logout
 */
const logout = (req, res) => {
    const baseCookieOptions = getBaseCookieOptions(req);

    res.clearCookie(AUTH_COOKIE_NAME, {
        ...baseCookieOptions,
        httpOnly: true,
    });
    res.clearCookie(CSRF_COOKIE_NAME, {
        ...baseCookieOptions,
        httpOnly: false,
    });

    return res.status(200).json({
        success: true,
        message: "Logged out successfully.",
    });
};

module.exports = {
    getCsrfToken,
    login,
    getMe,
    logout,
};
