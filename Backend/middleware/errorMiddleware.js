/**
 * Handles unmatched routes by forwarding a 404 error to the centralized error handler.
 */
const notFound = (req, res, next) => {
    const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
    error.statusCode = 404;
    res.status(404);
    next(error);
};

/**
 * Centralized Express 5 error-handling middleware with Prisma error mapping.
 */
const errorHandler = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    let statusCode = err.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
    let message = err.message || "Internal server error";

    if (err.code === "P2002") {
        statusCode = 409;
        const target = Array.isArray(err.meta?.target)
            ? err.meta.target.join(", ")
            : err.meta?.target || "field";
        message = `A record with this ${target} already exists.`;
    } else if (err.code === "P2025") {
        statusCode = 404;
        message = "Requested record was not found.";
    } else if (err.code === "P2003") {
        statusCode = 400;
        message = "Invalid relational reference provided.";
    } else if (err.name === "PrismaClientValidationError") {
        statusCode = 400;
        message = "Invalid database query parameters.";
    } else if (err.code === "LIMIT_FILE_SIZE") {
        statusCode = 400;
        message = "Uploaded file exceeds the 2MB limit.";
    } else if (err.name === "JsonWebTokenError" || err.name === "TokenExpiredError") {
        statusCode = 401;
        message = "Not authorized. Invalid or expired token.";
    } else if (message === "Not allowed by CORS") {
        statusCode = 403;
    }

    if (statusCode >= 500) {
        console.error(`[Error ${statusCode}] ${req.method} ${req.originalUrl}: ${message}`);
    }

    return res.status(statusCode).json({
        success: false,
        message,
        ...(process.env.NODE_ENV === "development" ? { stack: err.stack } : {}),
    });
};

module.exports = {
    notFound,
    errorHandler,
};
