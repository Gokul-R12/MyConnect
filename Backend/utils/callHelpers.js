const crypto = require("crypto");
const {
    CallDirection,
    CallStatus,
    CallOutcome,
    CallSource,
    CallbackStatus,
} = require("@prisma/client");
const AppError = require("./apiError");
const { ROLES } = require("./userHelpers");
const { LEAD_USER_SAFE_SELECT } = require("./leadHelpers");

const CALL_DIRECTIONS = Object.freeze({ ...CallDirection });
const CALL_STATUSES = Object.freeze({ ...CallStatus });
const CALL_OUTCOMES = Object.freeze({ ...CallOutcome });
const CALL_SOURCES = Object.freeze({ ...CallSource });
const CALLBACK_STATUSES = Object.freeze({ ...CallbackStatus });

const VALID_DIRECTION_SET = new Set(Object.values(CALL_DIRECTIONS));
const VALID_CALL_STATUS_SET = new Set(Object.values(CALL_STATUSES));
const VALID_OUTCOME_SET = new Set(Object.values(CALL_OUTCOMES));
const VALID_CALL_SOURCE_SET = new Set(Object.values(CALL_SOURCES));
const VALID_CALLBACK_STATUS_SET = new Set(Object.values(CALLBACK_STATUSES));

const CALL_INCLUDE = Object.freeze({
    organization: { select: { id: true, name: true, code: true } },
    branch: { select: { id: true, name: true, code: true } },
    team: { select: { id: true, name: true, code: true } },
    employee: { select: LEAD_USER_SAFE_SELECT },
    createdBy: { select: LEAD_USER_SAFE_SELECT },
    transferredFrom: { select: LEAD_USER_SAFE_SELECT },
    transferredTo: { select: LEAD_USER_SAFE_SELECT },
    lead: {
        select: {
            id: true,
            leadNumber: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            status: true,
            assignedToId: true,
        },
    },
    followUps: {
        select: {
            id: true,
            scheduledAt: true,
            status: true,
            notes: true,
            assignedToId: true,
            completedAt: true,
        },
        orderBy: { scheduledAt: "asc" },
    },
});

const FOLLOWUP_INCLUDE = Object.freeze({
    organization: { select: { id: true, name: true, code: true } },
    branch: { select: { id: true, name: true, code: true } },
    team: { select: { id: true, name: true, code: true } },
    assignedTo: { select: LEAD_USER_SAFE_SELECT },
    createdBy: { select: LEAD_USER_SAFE_SELECT },
    lead: {
        select: {
            id: true,
            leadNumber: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
            status: true,
            assignedToId: true,
        },
    },
    call: {
        select: {
            id: true,
            callNumber: true,
            direction: true,
            status: true,
            outcome: true,
            phoneNumber: true,
            startedAt: true,
            durationSeconds: true,
        },
    },
});

const generateCallNumber = async (tx) => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");

    for (let attempt = 0; attempt < 5; attempt += 1) {
        const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
        const candidate = `CL-${y}${m}${d}-${suffix}`;
        const exists = await tx.callLog.findUnique({
            where: { callNumber: candidate },
            select: { id: true },
        });
        if (!exists) {
            return candidate;
        }
    }

    throw new AppError("Unable to generate a unique call number. Please retry.", 500);
};

const parseCallDate = (value, fieldName, { required = false } = {}) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        if (required) {
            throw new AppError(`${fieldName} is required.`, 400);
        }
        return null;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw new AppError(`${fieldName} must be a valid date/time.`, 400);
    }
    return parsed;
};

/**
 * Validates call timestamps and derives durationSeconds on the backend.
 * Rejects negative durations and invalid timestamp sequences (endedAt < startedAt).
 */
const computeDurationAndValidateTimes = ({ startedAt, endedAt, durationSeconds }) => {
    const start = parseCallDate(startedAt, "startedAt") || new Date();
    const end = parseCallDate(endedAt, "endedAt");

    if (end && end.getTime() < start.getTime()) {
        throw new AppError("endedAt cannot be earlier than startedAt.", 400);
    }

    let computedDuration = null;
    if (end) {
        computedDuration = Math.round((end.getTime() - start.getTime()) / 1000);
    } else if (durationSeconds !== undefined && durationSeconds !== null && durationSeconds !== "") {
        const num = Number(durationSeconds);
        if (!Number.isInteger(num) || num < 0) {
            throw new AppError("durationSeconds must be a non-negative integer.", 400);
        }
        if (num > 7 * 86400) {
            throw new AppError("durationSeconds exceeds maximum allowed length.", 400);
        }
        computedDuration = num;
    }

    if (computedDuration !== null && computedDuration < 0) {
        throw new AppError("Call duration cannot be negative.", 400);
    }

    return {
        startedAt: start,
        endedAt: end,
        durationSeconds: computedDuration,
    };
};

const validateRecordingUrl = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return null;
    }
    const trimmed = String(value).trim();
    if (trimmed.length > 500) {
        throw new AppError("recordingUrl cannot exceed 500 characters.", 400);
    }
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new AppError("recordingUrl must be a valid HTTP or HTTPS URL.", 400);
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new AppError("recordingUrl must use http or https protocol.", 400);
    }
    return trimmed;
};

const computeEffectiveCallbackStatus = (followUp) => {
    if (!followUp) return null;
    if (
        followUp.status === CALLBACK_STATUSES.PENDING &&
        new Date(followUp.scheduledAt).getTime() < Date.now()
    ) {
        return CALLBACK_STATUSES.OVERDUE;
    }
    return followUp.status;
};

const serializeFollowUp = (followUp) => {
    if (!followUp) return null;
    const effectiveStatus = computeEffectiveCallbackStatus(followUp);
    return {
        ...followUp,
        status: effectiveStatus,
        isOverdue: effectiveStatus === CALLBACK_STATUSES.OVERDUE,
    };
};

const serializeCall = (call) => {
    if (!call) return null;
    return {
        ...call,
        hasRecording: Boolean(call.recordingUrl),
        recordingAccessUrl: call.recordingUrl ? `/api/calls/${call.id}/recording` : null,
        followUps: Array.isArray(call.followUps)
            ? call.followUps.map(serializeFollowUp)
            : call.followUps,
    };
};

const normalizeAndValidateExtension = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return null;
    }
    const trimmed = String(value).trim();
    if (!/^[A-Za-z0-9_-]{2,20}$/.test(trimmed)) {
        throw new AppError(
            "Employee extension must be 2–20 characters (letters, digits, hyphens, or underscores).",
            400
        );
    }
    return trimmed;
};

/**
 * Authoritative Prisma where clause restricting calls to the user's RBAC scope.
 */
const buildCallScopeWhere = (user) => {
    if (user.role === ROLES.SUPER_ADMIN) {
        return user.organizationId !== null ? { organizationId: user.organizationId } : {};
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        return {
            branchId: user.branchId || -1,
            ...(user.organizationId !== null ? { organizationId: user.organizationId } : {}),
        };
    }

    if (user.role === ROLES.TEAM_LEADER) {
        return {
            branchId: user.branchId || -1,
            teamId: user.teamId || -1,
        };
    }

    return {
        OR: [{ employeeId: user.id }, { lead: { assignedToId: user.id } }],
    };
};

const assertCallAccess = (user, call) => {
    if (!call) {
        throw new AppError("Call record not found.", 404);
    }

    if (user.role === ROLES.SUPER_ADMIN) {
        if (user.organizationId !== null && call.organizationId !== user.organizationId) {
            throw new AppError("Access denied. Call belongs to another organization.", 403);
        }
        return;
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (!user.branchId || call.branchId !== user.branchId) {
            throw new AppError("Access denied. Call belongs to another branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.TEAM_LEADER) {
        if (!user.teamId || call.teamId !== user.teamId || call.branchId !== user.branchId) {
            throw new AppError("Access denied. Call belongs to another team.", 403);
        }
        return;
    }

    const isOwnCall = call.employeeId === user.id;
    const isAssignedLeadCall = Boolean(call.lead && call.lead.assignedToId === user.id);
    if (!isOwnCall && !isAssignedLeadCall) {
        throw new AppError("Access denied. You do not have permission to view this call.", 403);
    }
};

const buildFollowUpScopeWhere = (user) => {
    if (user.role === ROLES.SUPER_ADMIN) {
        return user.organizationId !== null ? { organizationId: user.organizationId } : {};
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        return {
            branchId: user.branchId || -1,
            ...(user.organizationId !== null ? { organizationId: user.organizationId } : {}),
        };
    }

    if (user.role === ROLES.TEAM_LEADER) {
        return {
            branchId: user.branchId || -1,
            teamId: user.teamId || -1,
        };
    }

    return {
        OR: [{ assignedToId: user.id }, { lead: { assignedToId: user.id } }],
    };
};

const assertFollowUpAccess = (user, followUp) => {
    if (!followUp) {
        throw new AppError("Follow-up callback not found.", 404);
    }

    if (user.role === ROLES.SUPER_ADMIN) {
        if (user.organizationId !== null && followUp.organizationId !== user.organizationId) {
            throw new AppError("Access denied. Callback belongs to another organization.", 403);
        }
        return;
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (!user.branchId || followUp.branchId !== user.branchId) {
            throw new AppError("Access denied. Callback belongs to another branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.TEAM_LEADER) {
        if (!user.teamId || followUp.teamId !== user.teamId || followUp.branchId !== user.branchId) {
            throw new AppError("Access denied. Callback belongs to another team.", 403);
        }
        return;
    }

    const isAssignee = followUp.assignedToId === user.id;
    const isLeadOwner = Boolean(followUp.lead && followUp.lead.assignedToId === user.id);
    if (!isAssignee && !isLeadOwner) {
        throw new AppError("Access denied. You do not have permission to access this callback.", 403);
    }
};

/**
 * Escapes CSV values and mitigates spreadsheet formula injection.
 */
const sanitizeCsvCell = (value) => {
    if (value === null || value === undefined) {
        return '""';
    }
    let str = String(value);
    if (/^[=@\t\r]/.test(str)) {
        str = `'${str}`;
    }
    return `"${str.replace(/"/g, '""')}"`;
};

module.exports = {
    CALL_DIRECTIONS,
    CALL_STATUSES,
    CALL_OUTCOMES,
    CALL_SOURCES,
    CALLBACK_STATUSES,
    VALID_DIRECTION_SET,
    VALID_CALL_STATUS_SET,
    VALID_OUTCOME_SET,
    VALID_CALL_SOURCE_SET,
    VALID_CALLBACK_STATUS_SET,
    CALL_INCLUDE,
    FOLLOWUP_INCLUDE,
    generateCallNumber,
    parseCallDate,
    computeDurationAndValidateTimes,
    validateRecordingUrl,
    computeEffectiveCallbackStatus,
    serializeFollowUp,
    serializeCall,
    buildCallScopeWhere,
    assertCallAccess,
    buildFollowUpScopeWhere,
    assertFollowUpAccess,
    sanitizeCsvCell,
    normalizeAndValidateExtension,
};
