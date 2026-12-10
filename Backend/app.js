const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
const { getPrismaClient } = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const dashboardRoutes = require("./routes/dashboardRoutes");
const organizationRoutes = require("./routes/organizationRoutes");
const branchRoutes = require("./routes/branchRoutes");
const teamRoutes = require("./routes/teamRoutes");
const employeeRoutes = require("./routes/employeeRoutes");
const leadRoutes = require("./routes/leadRoutes");
const crmRoutes = require("./routes/crmRoutes");
const callRoutes = require("./routes/callRoutes");
const callFollowUpRoutes = require("./routes/callFollowUpRoutes");
const callDashboardRoutes = require("./routes/callDashboardRoutes");
const webhookRoutes = require("./routes/webhookRoutes");
const taskRoutes = require("./routes/taskRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const followUpRoutes = require("./routes/followUpRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const reportRoutes = require("./routes/reportRoutes");
const telephonyRoutes = require("./routes/telephonyRoutes");
const { notFound, errorHandler } = require("./middleware/errorMiddleware");

const app = express();
app.set("trust proxy", 1);

app.use(
    helmet({
        crossOriginResourcePolicy: { policy: "cross-origin" },
    })
);

const allowedOrigins = (
    process.env.CLIENT_URL || "http://localhost:5173,http://127.0.0.1:5173"
)
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(
    cors({
        origin(origin, callback) {
            // Allow requests without an Origin header (same-origin proxy, curl, health checks)
            if (!origin || allowedOrigins.includes(origin)) {
                return callback(null, true);
            }
            return callback(new Error("Not allowed by CORS"));
        },
        credentials: true,
        methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-CSRF-Token"],
    })
);

const defaultJsonParser = express.json({ limit: "10kb" });
app.use((req, res, next) => {
    if (req.path === "/api/leads/import" || req.path.startsWith("/api/webhooks/telephony/")) {
        return next();
    }
    return defaultJsonParser(req, res, next);
});

app.get("/", (req, res) => {
    res.send("MY CONNECT Backend is running!");
});

app.get("/api/health", async (req, res) => {
    try {
        const prisma = getPrismaClient();
        await prisma.$queryRaw`SELECT 1`;
        return res.status(200).json({
            success: true,
            status: "healthy",
            database: "connected",
            uptimeSeconds: Math.round(process.uptime()),
            timestamp: new Date().toISOString(),
        });
    } catch {
        return res.status(503).json({
            success: false,
            status: "unhealthy",
            database: "disconnected",
            timestamp: new Date().toISOString(),
        });
    }
});

const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_MAX || 600),
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.path.startsWith("/webhooks/") || req.path === "/health",
    message: { success: false, message: "Too many requests. Please try again later." },
});

const authLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.AUTH_RATE_LIMIT_MAX || 30),
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: "Too many login attempts. Please wait before retrying." },
});

app.use("/api", apiLimiter);
app.use("/api/auth/login", authLoginLimiter);

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/branches", branchRoutes);
app.use("/api/teams", teamRoutes);
app.use("/api/employees", employeeRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api/crm", crmRoutes);
app.use("/api/calls", callRoutes);
app.use("/api/call-followups", callFollowUpRoutes);
app.use("/api/call-dashboard", callDashboardRoutes);
app.use("/api/telephony", telephonyRoutes);
app.use("/api/webhooks", webhookRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/followups", followUpRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/reports", reportRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
