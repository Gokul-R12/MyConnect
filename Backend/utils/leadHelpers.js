const crypto = require("crypto");
const {
    LeadStatus,
    LeadPriority,
    LeadSource,
    LeadActivityType,
} = require("@prisma/client");
const AppError = require("./apiError");
const { ROLES } = require("./userHelpers");
const {
    createNotification,
    NOTIFICATION_TYPES,
} = require("../services/notifications/notificationService");

const LEAD_STATUSES = Object.freeze({ ...LeadStatus });
const LEAD_PRIORITIES = Object.freeze({ ...LeadPriority });
const LEAD_SOURCES = Object.freeze({ ...LeadSource });
const LEAD_ACTIVITY_TYPES = Object.freeze({ ...LeadActivityType });

const VALID_STATUS_SET = new Set(Object.values(LEAD_STATUSES));
const VALID_PRIORITY_SET = new Set(Object.values(LEAD_PRIORITIES));
const VALID_SOURCE_SET = new Set(Object.values(LEAD_SOURCES));

const LEAD_USER_SAFE_SELECT = Object.freeze({
    id: true,
    name: true,
    email: true,
    role: true,
    extension: true,
    isActive: true,
});

const LEAD_INCLUDE = Object.freeze({
    organization: { select: { id: true, name: true, code: true } },
    branch: { select: { id: true, name: true, code: true } },
    team: { select: { id: true, name: true, code: true } },
    assignedTo: { select: LEAD_USER_SAFE_SELECT },
    createdBy: { select: LEAD_USER_SAFE_SELECT },
});

const normalizePhone = (value, fieldName = "phone", { required = true } = {}) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        if (required) {
            throw new AppError(`${fieldName} is required.`, 400);
        }
        return null;
    }

    const cleaned = String(value).trim().replace(/[\s()-]+/g, "");
    if (!/^\+?\d{7,15}$/.test(cleaned)) {
        throw new AppError(
            `${fieldName} must contain 7 to 15 digits (optional leading +).`,
            400
        );
    }
    return cleaned;
};

const parseLeadEnum = (value, validSet, fieldName, fallback) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return fallback;
    }
    const normalized = String(value).trim().toUpperCase().replace(/[\s-]+/g, "_");
    if (!validSet.has(normalized)) {
        throw new AppError(`Invalid ${fieldName} value: ${value}.`, 400);
    }
    return normalized;
};

const parseEstimatedValue = (value) => {
    if (value === undefined || value === null || String(value).trim() === "") {
        return null;
    }
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) {
        throw new AppError("estimatedValue must be a non-negative number.", 400);
    }
    if (num > 9999999999.99) {
        throw new AppError("estimatedValue exceeds maximum allowed amount.", 400);
    }
    return Number(num.toFixed(2));
};

const generateLeadNumber = async (tx) => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = String(now.getUTCDate()).padStart(2, "0");

    for (let attempt = 0; attempt < 5; attempt += 1) {
        const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
        const candidate = `LD-${y}${m}${d}-${suffix}`;
        const exists = await tx.lead.findUnique({
            where: { leadNumber: candidate },
            select: { id: true },
        });
        if (!exists) {
            return candidate;
        }
    }

    throw new AppError("Unable to generate a unique lead number. Please retry.", 500);
};

/**
 * Returns authoritative Prisma `where` conditions isolating leads to the user's RBAC scope.
 */
const buildLeadScopeWhere = (user) => {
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
        assignedToId: user.id,
    };
};

const assertLeadAccess = (user, lead) => {
    if (!lead) {
        throw new AppError("Lead not found.", 404);
    }

    if (user.role === ROLES.SUPER_ADMIN) {
        if (user.organizationId !== null && lead.organizationId !== user.organizationId) {
            throw new AppError("Access denied. Lead belongs to another organization.", 403);
        }
        return;
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (!user.branchId || lead.branchId !== user.branchId) {
            throw new AppError("Access denied. Lead belongs to another branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.TEAM_LEADER) {
        if (!user.teamId || lead.teamId !== user.teamId || lead.branchId !== user.branchId) {
            throw new AppError("Access denied. Lead belongs to another team.", 403);
        }
        return;
    }

    if (lead.assignedToId !== user.id) {
        throw new AppError("Access denied. You can only access leads assigned to you.", 403);
    }
};

/**
 * Validates assignee eligibility, role scope, active status, and derives matching
 * organizationId, branchId, and teamId to prevent cross-org/branch assignments.
 */
const resolveAssigneeForScope = async (tx, { actor, assigneeId, targetOrgId, targetBranchId }) => {
    const assignee = await tx.user.findUnique({
        where: { id: assigneeId },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            isActive: true,
            organizationId: true,
            branchId: true,
            teamId: true,
        },
    });

    if (!assignee) {
        throw new AppError("Selected assignee was not found.", 404);
    }
    if (!assignee.isActive) {
        throw new AppError("Cannot assign a lead to an inactive employee.", 400);
    }
    if (!assignee.organizationId || !assignee.branchId) {
        throw new AppError("Assignee must belong to an organization and branch.", 400);
    }

    if (actor.role === ROLES.SUPER_ADMIN) {
        if (actor.organizationId !== null && assignee.organizationId !== actor.organizationId) {
            throw new AppError("Access denied. Cannot assign leads to employees in another organization.", 403);
        }
    } else if (actor.role === ROLES.BRANCH_ADMIN) {
        if (!actor.branchId || assignee.branchId !== actor.branchId || assignee.organizationId !== actor.organizationId) {
            throw new AppError("Access denied. Branch Admins can only assign leads within their branch.", 403);
        }
    } else if (actor.role === ROLES.TEAM_LEADER) {
        if (!actor.teamId || assignee.teamId !== actor.teamId || assignee.branchId !== actor.branchId) {
            throw new AppError("Access denied. Team Leaders can only assign leads within their team.", 403);
        }
    } else {
        throw new AppError("Access denied. Employees cannot assign leads.", 403);
    }

    if (targetOrgId && assignee.organizationId !== targetOrgId) {
        throw new AppError("Assignee does not belong to the specified organization.", 400);
    }
    if (targetBranchId && assignee.branchId !== targetBranchId) {
        throw new AppError("Assignee does not belong to the specified branch.", 400);
    }

    return assignee;
};

const recordLeadActivity = async (
    tx,
    { leadId, userId, activityType, description, previousValue = null, newValue = null }
) => {
    return tx.leadActivity.create({
        data: {
            leadId,
            userId,
            activityType,
            description,
            previousValue: previousValue !== null && previousValue !== undefined ? String(previousValue) : null,
            newValue: newValue !== null && newValue !== undefined ? String(newValue) : null,
        },
    });
};

/**
 * Performs transactional lead assignment/reassignment and writes both
 * LeadAssignmentHistory and LeadActivity audit records.
 */
const performLeadAssignment = async (tx, { lead, newAssigneeId, actor, reason = null }) => {
    let nextOrganizationId = lead.organizationId;
    let nextBranchId = lead.branchId;
    let nextTeamId = lead.teamId;
    let assigneeName = "Unassigned";

    if (newAssigneeId !== null && newAssigneeId !== undefined) {
        const assignee = await resolveAssigneeForScope(tx, {
            actor,
            assigneeId: newAssigneeId,
        });

        // TEAM_LEADER can only move leads within their own team; BRANCH_ADMIN within their own branch.
        if (actor.role === ROLES.BRANCH_ADMIN && assignee.branchId !== lead.branchId) {
            throw new AppError("Access denied. Cannot move lead to another branch.", 403);
        }
        if (actor.role === ROLES.TEAM_LEADER && assignee.teamId !== lead.teamId) {
            throw new AppError("Access denied. Cannot move lead to another team.", 403);
        }

        nextOrganizationId = assignee.organizationId;
        nextBranchId = assignee.branchId;
        nextTeamId = assignee.teamId;
        assigneeName = `${assignee.name} (${assignee.email})`;
    } else if (actor.role === ROLES.TEAM_LEADER || actor.role === ROLES.EMPLOYEE) {
        throw new AppError("Access denied. You cannot unassign a lead from your scope.", 403);
    }

    const updatedLead = await tx.lead.update({
        where: { id: lead.id },
        data: {
            organizationId: nextOrganizationId,
            branchId: nextBranchId,
            teamId: nextTeamId,
            assignedToId: newAssigneeId ?? null,
        },
        include: LEAD_INCLUDE,
    });

    await tx.leadAssignmentHistory.create({
        data: {
            leadId: lead.id,
            previousAssignedToId: lead.assignedToId ?? null,
            newAssignedToId: newAssigneeId ?? null,
            assignedById: actor.id,
            reason,
        },
    });

    await recordLeadActivity(tx, {
        leadId: lead.id,
        userId: actor.id,
        activityType: LEAD_ACTIVITY_TYPES.LEAD_ASSIGNED,
        description: newAssigneeId
            ? `Lead assigned to ${assigneeName}${reason ? ` (${reason})` : ""}.`
            : `Lead unassigned${reason ? ` (${reason})` : ""}.`,
        previousValue: lead.assignedToId ? String(lead.assignedToId) : null,
        newValue: newAssigneeId ? String(newAssigneeId) : null,
    });

    if (newAssigneeId && newAssigneeId !== actor.id) {
        const isReassignment = Boolean(lead.assignedToId && lead.assignedToId !== newAssigneeId);
        await createNotification(tx, {
            recipientId: newAssigneeId,
            organizationId: updatedLead.organizationId,
            branchId: updatedLead.branchId,
            type: isReassignment ? NOTIFICATION_TYPES.LEAD_REASSIGNED : NOTIFICATION_TYPES.LEAD_ASSIGNED,
            title: isReassignment
                ? `Lead Reassigned: ${updatedLead.leadNumber}`
                : `New Lead Assigned: ${updatedLead.leadNumber}`,
            message: `${actor.name} ${isReassignment ? "reassigned" : "assigned"} lead ${updatedLead.firstName} ${updatedLead.lastName} (${updatedLead.leadNumber}) to you.`,
            relatedEntityType: "LEAD",
            relatedEntityId: updatedLead.id,
            actionUrl: `/crm/leads/${updatedLead.id}`,
        });
    }

    if (updatedLead.teamId && newAssigneeId) {
        const team = await tx.team.findUnique({
            where: { id: updatedLead.teamId },
            select: { id: true, name: true, teamLeaderId: true },
        });
        if (team?.teamLeaderId && team.teamLeaderId !== actor.id && team.teamLeaderId !== newAssigneeId) {
            await createNotification(tx, {
                recipientId: team.teamLeaderId,
                organizationId: updatedLead.organizationId,
                branchId: updatedLead.branchId,
                type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
                title: `Team Lead Received: ${updatedLead.leadNumber}`,
                message: `Lead ${updatedLead.firstName} ${updatedLead.lastName} (${updatedLead.leadNumber}) was assigned to ${assigneeName} in ${team.name}.`,
                relatedEntityType: "LEAD",
                relatedEntityId: updatedLead.id,
                actionUrl: `/crm/leads/${updatedLead.id}`,
            });
        }
    }

    return updatedLead;
};

module.exports = {
    LEAD_STATUSES,
    LEAD_PRIORITIES,
    LEAD_SOURCES,
    LEAD_ACTIVITY_TYPES,
    VALID_STATUS_SET,
    VALID_PRIORITY_SET,
    VALID_SOURCE_SET,
    LEAD_USER_SAFE_SELECT,
    LEAD_INCLUDE,
    normalizePhone,
    parseLeadEnum,
    parseEstimatedValue,
    generateLeadNumber,
    buildLeadScopeWhere,
    assertLeadAccess,
    resolveAssigneeForScope,
    recordLeadActivity,
    performLeadAssignment,
};
