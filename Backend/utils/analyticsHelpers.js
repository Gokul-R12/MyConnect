const { Prisma } = require("@prisma/client");
const AppError = require("./apiError");
const { ROLES } = require("./userHelpers");
const { parseOptionalPositiveInt } = require("./queryHelpers");
const { sanitizeCsvCell } = require("./callHelpers");

const VALID_DATE_PRESETS = new Set([
    "today",
    "yesterday",
    "last_7_days",
    "last_30_days",
    "this_month",
    "last_month",
    "this_quarter",
    "this_year",
    "custom",
    "all",
]);

const calcPercentage = (part, total) => {
    if (!total || total <= 0) return 0;
    return Number(((part / total) * 100).toFixed(2));
};

const parseTimezoneOffset = (rawOffset) => {
    if (rawOffset === undefined || rawOffset === null || rawOffset === "") {
        return 0;
    }
    const offset = Number(rawOffset);
    if (!Number.isInteger(offset) || offset < -840 || offset > 840) {
        throw new AppError("tzOffsetMinutes must be an integer between -840 and 840.", 400);
    }
    return offset;
};

const toShiftedDayStartUtc = (year, month, day, offsetMinutes) => {
    const utcMs = Date.UTC(year, month, day, 0, 0, 0, 0) - offsetMinutes * 60 * 1000;
    return new Date(utcMs);
};

const toShiftedDayEndUtc = (year, month, day, offsetMinutes) => {
    const utcMs = Date.UTC(year, month, day, 23, 59, 59, 999) - offsetMinutes * 60 * 1000;
    return new Date(utcMs);
};

const parseCalendarDate = (value, { endOfDay = false, offsetMinutes = 0 } = {}) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return null;
    }
    const trimmed = String(value).trim();
    const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (ymdMatch) {
        const y = Number(ymdMatch[1]);
        const m = Number(ymdMatch[2]) - 1;
        const d = Number(ymdMatch[3]);
        const check = new Date(Date.UTC(y, m, d));
        if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m || check.getUTCDate() !== d) {
            throw new AppError(`Invalid calendar date: ${value}.`, 400);
        }
        return endOfDay
            ? toShiftedDayEndUtc(y, m, d, offsetMinutes)
            : toShiftedDayStartUtc(y, m, d, offsetMinutes);
    }

    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
        throw new AppError(`Invalid date value: ${value}.`, 400);
    }
    return parsed;
};

/**
 * Resolves consistent UTC date boundaries from preset or explicit custom dates.
 */
const resolveDateRange = (query = {}) => {
    const offsetMinutes = parseTimezoneOffset(query.tzOffsetMinutes);
    const rawPreset = typeof query.preset === "string" ? query.preset.trim().toLowerCase() : "";

    if (rawPreset && !VALID_DATE_PRESETS.has(rawPreset)) {
        throw new AppError(`Invalid date preset: ${query.preset}.`, 400);
    }

    const nowShifted = new Date(Date.now() + offsetMinutes * 60 * 1000);
    const y = nowShifted.getUTCFullYear();
    const m = nowShifted.getUTCMonth();
    const d = nowShifted.getUTCDate();

    let from = null;
    let to = null;
    let resolvedPreset = rawPreset || "all";

    if (rawPreset === "today") {
        from = toShiftedDayStartUtc(y, m, d, offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "yesterday") {
        const yest = new Date(Date.UTC(y, m, d - 1));
        from = toShiftedDayStartUtc(yest.getUTCFullYear(), yest.getUTCMonth(), yest.getUTCDate(), offsetMinutes);
        to = toShiftedDayEndUtc(yest.getUTCFullYear(), yest.getUTCMonth(), yest.getUTCDate(), offsetMinutes);
    } else if (rawPreset === "last_7_days") {
        const start = new Date(Date.UTC(y, m, d - 6));
        from = toShiftedDayStartUtc(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "last_30_days") {
        const start = new Date(Date.UTC(y, m, d - 29));
        from = toShiftedDayStartUtc(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate(), offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "this_month") {
        from = toShiftedDayStartUtc(y, m, 1, offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "last_month") {
        const firstLastMonth = new Date(Date.UTC(y, m - 1, 1));
        const lastDayPrevMonth = new Date(Date.UTC(y, m, 0));
        from = toShiftedDayStartUtc(firstLastMonth.getUTCFullYear(), firstLastMonth.getUTCMonth(), 1, offsetMinutes);
        to = toShiftedDayEndUtc(
            lastDayPrevMonth.getUTCFullYear(),
            lastDayPrevMonth.getUTCMonth(),
            lastDayPrevMonth.getUTCDate(),
            offsetMinutes
        );
    } else if (rawPreset === "this_quarter") {
        const quarterStartMonth = Math.floor(m / 3) * 3;
        from = toShiftedDayStartUtc(y, quarterStartMonth, 1, offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "this_year") {
        from = toShiftedDayStartUtc(y, 0, 1, offsetMinutes);
        to = toShiftedDayEndUtc(y, m, d, offsetMinutes);
    } else if (rawPreset === "custom" || query.dateFrom || query.dateTo) {
        resolvedPreset = "custom";
        from = parseCalendarDate(query.dateFrom, { endOfDay: false, offsetMinutes });
        to = parseCalendarDate(query.dateTo, { endOfDay: true, offsetMinutes });
    }

    if (from && to && from.getTime() > to.getTime()) {
        throw new AppError("dateFrom cannot be later than dateTo.", 400);
    }

    return {
        preset: resolvedPreset,
        from,
        to,
        tzOffsetMinutes: offsetMinutes,
    };
};

/**
 * Enforces RBAC organization, branch, team, and employee filters without trusting frontend values.
 */
const buildScopedFilters = (user, query = {}) => {
    const requestedOrgId = parseOptionalPositiveInt(query.organizationId, "organizationId");
    const requestedBranchId = parseOptionalPositiveInt(query.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(query.teamId, "teamId");
    const requestedEmployeeId = parseOptionalPositiveInt(query.employeeId, "employeeId");

    if (user.role === ROLES.SUPER_ADMIN) {
        if (user.organizationId !== null && requestedOrgId && requestedOrgId !== user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        return {
            organizationId: user.organizationId !== null ? user.organizationId : requestedOrgId,
            branchId: requestedBranchId,
            teamId: requestedTeamId,
            employeeId: requestedEmployeeId,
        };
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (requestedOrgId && requestedOrgId !== user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        if (requestedBranchId && requestedBranchId !== user.branchId) {
            throw new AppError("Access denied. Branch is outside your scope.", 403);
        }
        return {
            organizationId: user.organizationId || -1,
            branchId: user.branchId || -1,
            teamId: requestedTeamId,
            employeeId: requestedEmployeeId,
        };
    }

    if (user.role === ROLES.TEAM_LEADER) {
        if (requestedOrgId && requestedOrgId !== user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        if (requestedBranchId && requestedBranchId !== user.branchId) {
            throw new AppError("Access denied. Branch is outside your scope.", 403);
        }
        if (requestedTeamId && requestedTeamId !== user.teamId) {
            throw new AppError("Access denied. Team is outside your scope.", 403);
        }
        return {
            organizationId: user.organizationId || -1,
            branchId: user.branchId || -1,
            teamId: user.teamId || -1,
            employeeId: requestedEmployeeId,
        };
    }

    // EMPLOYEE: strictly locked to own records
    if (requestedOrgId && requestedOrgId !== user.organizationId) {
        throw new AppError("Access denied. Organization is outside your scope.", 403);
    }
    if (requestedBranchId && requestedBranchId !== user.branchId) {
        throw new AppError("Access denied. Branch is outside your scope.", 403);
    }
    if (requestedTeamId && requestedTeamId !== user.teamId) {
        throw new AppError("Access denied. Team is outside your scope.", 403);
    }
    if (requestedEmployeeId && requestedEmployeeId !== user.id) {
        throw new AppError("Access denied. Employees can only access their own analytics.", 403);
    }

    return {
        organizationId: user.organizationId || -1,
        branchId: user.branchId || -1,
        teamId: user.teamId,
        employeeId: user.id,
    };
};

const buildDateCondition = (dateRange) => {
    if (!dateRange || (!dateRange.from && !dateRange.to)) {
        return undefined;
    }
    return {
        ...(dateRange.from ? { gte: dateRange.from } : {}),
        ...(dateRange.to ? { lte: dateRange.to } : {}),
    };
};

const buildLeadWhereFromScope = (scope, dateRange) => {
    const createdAt = buildDateCondition(dateRange);
    return {
        isArchived: false,
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { assignedToId: scope.employeeId } : {}),
        ...(createdAt ? { createdAt } : {}),
    };
};

const buildCallWhereFromScope = (scope, dateRange) => {
    const startedAt = buildDateCondition(dateRange);
    return {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { employeeId: scope.employeeId } : {}),
        ...(startedAt ? { startedAt } : {}),
    };
};

const buildTaskWhereFromScope = (scope, dateRange, dateField = "createdAt") => {
    const cond = buildDateCondition(dateRange);
    return {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { assignedToId: scope.employeeId } : {}),
        ...(cond ? { [dateField]: cond } : {}),
    };
};

const buildCallbackWhereFromScope = (scope, dateRange, dateField = "scheduledAt") => {
    const cond = buildDateCondition(dateRange);
    return {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { assignedToId: scope.employeeId } : {}),
        ...(cond ? { [dateField]: cond } : {}),
    };
};

const buildCsvString = (headers, rows) => {
    const lines = [headers.map(sanitizeCsvCell).join(",")];
    for (const row of rows) {
        lines.push(row.map(sanitizeCsvCell).join(","));
    }
    return lines.join("\n");
};

const buildRawScopeConditions = ({ scope, dateRange, dateColumn, assigneeColumn }) => {
    const clauses = [];
    if (scope.organizationId) {
        clauses.push(Prisma.sql`organization_id = ${scope.organizationId}`);
    }
    if (scope.branchId) {
        clauses.push(Prisma.sql`branch_id = ${scope.branchId}`);
    }
    if (scope.teamId) {
        clauses.push(Prisma.sql`team_id = ${scope.teamId}`);
    }
    if (scope.employeeId && assigneeColumn) {
        clauses.push(Prisma.sql`${Prisma.raw(assigneeColumn)} = ${scope.employeeId}`);
    }
    if (dateRange?.from) {
        clauses.push(Prisma.sql`${Prisma.raw(dateColumn)} >= ${dateRange.from}`);
    }
    if (dateRange?.to) {
        clauses.push(Prisma.sql`${Prisma.raw(dateColumn)} <= ${dateRange.to}`);
    }

    if (clauses.length === 0) {
        return Prisma.sql`1 = 1`;
    }
    return Prisma.join(clauses, " AND ");
};

module.exports = {
    VALID_DATE_PRESETS,
    calcPercentage,
    resolveDateRange,
    buildScopedFilters,
    buildDateCondition,
    buildLeadWhereFromScope,
    buildCallWhereFromScope,
    buildTaskWhereFromScope,
    buildCallbackWhereFromScope,
    buildCsvString,
    buildRawScopeConditions,
};
