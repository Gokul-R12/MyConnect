const AppError = require("./apiError");
const { EMAIL_REGEX } = require("./userHelpers");

const parsePositiveInt = (value, fieldName = "id") => {
    const num = Number(value);
    if (!Number.isInteger(num) || num <= 0) {
        throw new AppError(`Invalid ${fieldName}. Must be a positive integer.`, 400);
    }
    return num;
};

const parseOptionalPositiveInt = (value, fieldName) => {
    if (value === undefined || value === null || value === "") {
        return null;
    }
    return parsePositiveInt(value, fieldName);
};

const parsePagination = (query = {}) => {
    const rawPage = Number(query.page);
    const rawLimit = Number(query.limit);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 10;
    const skip = (page - 1) * limit;

    const buildMeta = (total) => {
        const totalPages = Math.max(1, Math.ceil(total / limit));
        return {
            page,
            limit,
            total,
            totalPages,
            hasNextPage: page < totalPages,
            hasPrevPage: page > 1,
        };
    };

    return { page, limit, skip, buildMeta };
};

const parseBooleanFilter = (value) => {
    if (value === undefined || value === null || value === "") {
        return undefined;
    }
    if (value === true || value === "true") {
        return true;
    }
    if (value === false || value === "false") {
        return false;
    }
    throw new AppError("Invalid boolean filter value.", 400);
};

const requireBooleanField = (value, fieldName = "isActive") => {
    if (typeof value !== "boolean") {
        throw new AppError(`${fieldName} must be a boolean.`, 400);
    }
    return value;
};

const normalizeRequiredString = (value, fieldName, maxLength = 150) => {
    if (typeof value !== "string" || !value.trim()) {
        throw new AppError(`${fieldName} is required.`, 400);
    }
    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
        throw new AppError(`${fieldName} cannot exceed ${maxLength} characters.`, 400);
    }
    return trimmed;
};

const normalizeOptionalString = (value, fieldName, maxLength = 255) => {
    if (value === undefined || value === null) {
        return null;
    }
    if (typeof value !== "string") {
        throw new AppError(`${fieldName} must be a string.`, 400);
    }
    const trimmed = value.trim();
    if (!trimmed) {
        return null;
    }
    if (trimmed.length > maxLength) {
        throw new AppError(`${fieldName} cannot exceed ${maxLength} characters.`, 400);
    }
    return trimmed;
};

const normalizeCode = (value, fieldName = "code") => {
    const str = normalizeRequiredString(value, fieldName, 50).toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(str)) {
        throw new AppError(`${fieldName} may only contain letters, numbers, hyphens, and underscores.`, 400);
    }
    return str;
};

const normalizeOptionalEmail = (value, fieldName = "email") => {
    const email = normalizeOptionalString(value, fieldName, 255);
    if (!email) {
        return null;
    }
    const lower = email.toLowerCase();
    if (!EMAIL_REGEX.test(lower)) {
        throw new AppError(`Please provide a valid ${fieldName}.`, 400);
    }
    return lower;
};

const normalizeRequiredEmail = (value, fieldName = "email") => {
    const str = normalizeRequiredString(value, fieldName, 255).toLowerCase();
    if (!EMAIL_REGEX.test(str)) {
        throw new AppError(`Please provide a valid ${fieldName}.`, 400);
    }
    return str;
};

/**
 * Validates organization -> branch -> team relational integrity so cross-org
 * and cross-branch assignments are impossible.
 */
const ensureValidHierarchy = async (db, { organizationId, branchId, teamId }) => {
    let organization = null;
    let branch = null;
    let team = null;

    if (organizationId !== null && organizationId !== undefined) {
        organization = await db.organization.findUnique({ where: { id: organizationId } });
        if (!organization) {
            throw new AppError("Selected organization was not found.", 404);
        }
    }

    if (branchId !== null && branchId !== undefined) {
        branch = await db.branch.findUnique({ where: { id: branchId } });
        if (!branch) {
            throw new AppError("Selected branch was not found.", 404);
        }
        if (organizationId !== null && organizationId !== undefined && branch.organizationId !== organizationId) {
            throw new AppError("Selected branch does not belong to the specified organization.", 400);
        }
        if (!organization) {
            organization = await db.organization.findUnique({ where: { id: branch.organizationId } });
        }
    }

    if (teamId !== null && teamId !== undefined) {
        team = await db.team.findUnique({ where: { id: teamId } });
        if (!team) {
            throw new AppError("Selected team was not found.", 404);
        }
        if (branchId !== null && branchId !== undefined && team.branchId !== branchId) {
            throw new AppError("Selected team does not belong to the specified branch.", 400);
        }
        if (organizationId !== null && organizationId !== undefined && team.organizationId !== organizationId) {
            throw new AppError("Selected team does not belong to the specified organization.", 400);
        }
    }

    return { organization, branch, team };
};

module.exports = {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    parseBooleanFilter,
    requireBooleanField,
    normalizeRequiredString,
    normalizeOptionalString,
    normalizeCode,
    normalizeOptionalEmail,
    normalizeRequiredEmail,
    ensureValidHierarchy,
};
