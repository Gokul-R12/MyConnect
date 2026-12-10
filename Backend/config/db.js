const fs = require("fs");
const { PrismaMariaDb } = require("@prisma/adapter-mariadb");
const { PrismaClient } = require("@prisma/client");

let prismaInstance = null;

/**
 * Parses DATABASE_URL and enables TLS cleanly when connecting to TiDB Cloud Starter
 * or SSL-enabled MySQL hosts while preserving simple local MySQL connection strings.
 */
const buildAdapterConfig = (databaseUrl) => {
    let parsed;
    try {
        parsed = new URL(databaseUrl);
    } catch {
        return databaseUrl;
    }

    const host = parsed.hostname || "";
    const sslParam = (parsed.searchParams.get("ssl") || "").toLowerCase();
    const sslAccept = (parsed.searchParams.get("sslaccept") || "").toLowerCase();
    const sslMode = (parsed.searchParams.get("ssl-mode") || "").toLowerCase();

    const requiresSsl =
        process.env.DB_SSL === "true" ||
        host.endsWith("tidbcloud.com") ||
        sslParam === "true" ||
        sslParam.includes("rejectunauthorized") ||
        sslAccept === "strict" ||
        sslMode === "required" ||
        sslMode === "verify_ca" ||
        sslMode === "verify_identity";

    if (!requiresSsl) {
        return databaseUrl;
    }

    const sslConfig = {
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== "false",
        minVersion: "TLSv1.2",
    };

    if (process.env.DB_SSL_CA_PATH && fs.existsSync(process.env.DB_SSL_CA_PATH)) {
        sslConfig.ca = fs.readFileSync(process.env.DB_SSL_CA_PATH, "utf8");
    }

    return {
        host,
        port: Number(parsed.port) || 3306,
        user: decodeURIComponent(parsed.username || ""),
        password: decodeURIComponent(parsed.password || ""),
        database: parsed.pathname ? decodeURIComponent(parsed.pathname.replace(/^\//, "")) : undefined,
        connectionLimit: Number(process.env.DB_POOL_SIZE || 10),
        ssl: sslConfig,
    };
};

/**
 * Returns the singleton PrismaClient configured with the MySQL/MariaDB adapter.
 */
const getPrismaClient = () => {
    if (prismaInstance) {
        return prismaInstance;
    }

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl || !databaseUrl.trim()) {
        throw new Error("DATABASE_URL is not defined in environment variables.");
    }

    const adapterConfig = buildAdapterConfig(databaseUrl.trim());
    const adapter = new PrismaMariaDb(adapterConfig);
    prismaInstance = new PrismaClient({ adapter });
    return prismaInstance;
};

/**
 * Verifies MySQL 8 / TiDB connectivity via Prisma before Express begins listening.
 */
const connectDB = async () => {
    const prisma = getPrismaClient();
    await prisma.$connect();
    await prisma.$queryRaw`SELECT 1`;
    console.log("MySQL connected via Prisma");
    return prisma;
};

/**
 * Disconnects the singleton Prisma client cleanly.
 */
const disconnectDB = async () => {
    if (prismaInstance) {
        await prismaInstance.$disconnect();
        prismaInstance = null;
    }
};

module.exports = {
    getPrismaClient,
    connectDB,
    disconnectDB,
};
