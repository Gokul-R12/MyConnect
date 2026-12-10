const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    normalizeOptionalString,
} = require("../utils/queryHelpers");
const {
    LEAD_ACTIVITY_TYPES,
    parseLeadEnum,
    assertLeadAccess,
    resolveAssigneeForScope,
    recordLeadActivity,
} = require("../utils/leadHelpers");
const {
    CALLBACK_STATUSES,
    VALID_CALLBACK_STATUS_SET,
    FOLLOWUP_INCLUDE,
    parseCallDate,
    serializeFollowUp,
    buildFollowUpScopeWhere,
    assertFollowUpAccess,
} = require("../utils/callHelpers");
const {
    createNotification,
    NOTIFICATION_TYPES,
} = require("../services/notifications/notificationService");

const buildStatusFilterCondition = (status) => {
    const now = new Date();
    if (status === CALLBACK_STATUSES.OVERDUE) {
        return {
            OR: [
                { status: CALLBACK_STATUSES.OVERDUE },
                { status: CALLBACK_STATUSES.PENDING, scheduledAt: { lt: now } },
            ],
        };
    }
    if (status === CALLBACK_STATUSES.PENDING) {
        return {
            status: CALLBACK_STATUSES.PENDING,
            scheduledAt: { gte: now },
        };
    }
    return { status };
};

/**
 * GET /api/call-followups
 */
const getFollowUps = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const scopeWhere = buildFollowUpScopeWhere(req.user);

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status = req.query.status
        ? parseLeadEnum(req.query.status, VALID_CALLBACK_STATUS_SET, "status")
        : undefined;
    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const requestedAssignedToId = parseOptionalPositiveInt(req.query.assignedToId, "assignedToId");
    const requestedLeadId = parseOptionalPositiveInt(req.query.leadId, "leadId");

    if (requestedBranchId && req.user.role !== ROLES.SUPER_ADMIN && requestedBranchId !== req.user.branchId) {
        throw new AppError("Access denied. Branch is outside your scope.", 403);
    }
    if (requestedAssignedToId && req.user.role === ROLES.EMPLOYEE && requestedAssignedToId !== req.user.id) {
        throw new AppError("Access denied. Employees cannot view other employees' callbacks.", 403);
    }

    const where = {
        AND: [
            scopeWhere,
            ...(status ? [buildStatusFilterCondition(status)] : []),
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedAssignedToId ? [{ assignedToId: requestedAssignedToId }] : []),
            ...(requestedLeadId ? [{ leadId: requestedLeadId }] : []),
            ...(search
                ? [
                      {
                          OR: [
                              { notes: { contains: search } },
                              { lead: { firstName: { contains: search } } },
                              { lead: { lastName: { contains: search } } },
                              { lead: { phone: { contains: search } } },
                              { lead: { leadNumber: { contains: search } } },
                          ],
                      },
                  ]
                : []),
        ],
    };

    const [items, total] = await Promise.all([
        prisma.callFollowUp.findMany({
            where,
            include: FOLLOWUP_INCLUDE,
            orderBy: { scheduledAt: "asc" },
            skip,
            take: limit,
        }),
        prisma.callFollowUp.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeFollowUp),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/call-followups/upcoming
 */
const getUpcomingFollowUps = async (req, res) => {
    const prisma = getPrismaClient();
    const scopeWhere = buildFollowUpScopeWhere(req.user);
    const rawLimit = Number(req.query.limit);
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 50) : 10;

    const items = await prisma.callFollowUp.findMany({
        where: {
            AND: [
                scopeWhere,
                {
                    status: { in: [CALLBACK_STATUSES.PENDING, CALLBACK_STATUSES.OVERDUE] },
                },
            ],
        },
        include: FOLLOWUP_INCLUDE,
        orderBy: { scheduledAt: "asc" },
        take: limit,
    });

    return res.status(200).json({
        success: true,
        data: items.map(serializeFollowUp),
    });
};

/**
 * GET /api/call-followups/:id
 */
const getFollowUpById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "follow-up id");

    const followUp = await prisma.callFollowUp.findUnique({
        where: { id },
        include: FOLLOWUP_INCLUDE,
    });

    assertFollowUpAccess(req.user, followUp);

    return res.status(200).json({
        success: true,
        data: serializeFollowUp(followUp),
    });
};

/**
 * POST /api/call-followups
 */
const createFollowUp = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const leadId = parsePositiveInt(body.leadId, "leadId");
    const callId = parseOptionalPositiveInt(body.callId, "callId");
    const scheduledAt = parseCallDate(body.scheduledAt, "scheduledAt", { required: true });
    const notes = normalizeOptionalString(body.notes, "notes", 2000);
    const requestedAssignedToId = parseOptionalPositiveInt(body.assignedToId, "assignedToId");

    if (
        req.user.role === ROLES.EMPLOYEE &&
        requestedAssignedToId &&
        requestedAssignedToId !== req.user.id
    ) {
        throw new AppError("Access denied. Employees can only schedule callbacks for themselves.", 403);
    }

    const created = await prisma.$transaction(async (tx) => {
        const lead = await tx.lead.findUnique({ where: { id: leadId } });
        assertLeadAccess(req.user, lead);

        if (callId) {
            const call = await tx.callLog.findUnique({ where: { id: callId } });
            if (!call) {
                throw new AppError("Referenced call log was not found.", 404);
            }
            if (call.organizationId !== lead.organizationId || (call.leadId && call.leadId !== lead.id)) {
                throw new AppError("Referenced call does not match the selected lead.", 400);
            }
        }

        let assigneeId = req.user.id;
        let assigneeTeamId = lead.teamId ?? req.user.teamId;

        if (requestedAssignedToId && requestedAssignedToId !== req.user.id) {
            const assignee = await resolveAssigneeForScope(tx, {
                actor: req.user,
                assigneeId: requestedAssignedToId,
                targetOrgId: lead.organizationId,
                targetBranchId: lead.branchId,
            });
            assigneeId = assignee.id;
            assigneeTeamId = assignee.teamId ?? lead.teamId;
        }

        const followUp = await tx.callFollowUp.create({
            data: {
                callId,
                leadId: lead.id,
                assignedToId: assigneeId,
                createdById: req.user.id,
                organizationId: lead.organizationId,
                branchId: lead.branchId,
                teamId: assigneeTeamId,
                scheduledAt,
                status: CALLBACK_STATUSES.PENDING,
                notes,
            },
            include: FOLLOWUP_INCLUDE,
        });

        await recordLeadActivity(tx, {
            leadId: lead.id,
            userId: req.user.id,
            activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
            description: `Callback scheduled for ${scheduledAt.toISOString()}.${notes ? ` Notes: ${notes}` : ""}`,
        });

        if (assigneeId !== req.user.id) {
            await createNotification(tx, {
                recipientId: assigneeId,
                organizationId: lead.organizationId,
                branchId: lead.branchId,
                type: NOTIFICATION_TYPES.CALLBACK_REMINDER,
                title: `Callback Scheduled: ${lead.firstName} ${lead.lastName}`,
                message: `${req.user.name} scheduled a callback for ${scheduledAt.toISOString()} with ${lead.firstName} ${lead.lastName}.`,
                relatedEntityType: "CALLBACK",
                relatedEntityId: followUp.id,
                actionUrl: "/calls/follow-ups",
            });
        }

        return followUp;
    });

    return res.status(201).json({
        success: true,
        message: "Callback scheduled successfully.",
        data: serializeFollowUp(created),
    });
};

/**
 * PUT /api/call-followups/:id
 */
const updateFollowUp = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "follow-up id");
    const body = req.body || {};

    const existing = await prisma.callFollowUp.findUnique({
        where: { id },
        include: { lead: { select: { id: true, assignedToId: true, organizationId: true, branchId: true } } },
    });
    assertFollowUpAccess(req.user, existing);

    if (
        existing.status === CALLBACK_STATUSES.COMPLETED ||
        existing.status === CALLBACK_STATUSES.CANCELLED
    ) {
        throw new AppError(`Cannot modify a callback that is already ${existing.status}.`, 400);
    }

    const scheduledAt =
        body.scheduledAt !== undefined
            ? parseCallDate(body.scheduledAt, "scheduledAt", { required: true })
            : existing.scheduledAt;
    const notes =
        body.notes !== undefined ? normalizeOptionalString(body.notes, "notes", 2000) : existing.notes;
    const requestedAssignedToId =
        body.assignedToId !== undefined
            ? parsePositiveInt(body.assignedToId, "assignedToId")
            : existing.assignedToId;

    if (req.user.role === ROLES.EMPLOYEE && requestedAssignedToId !== req.user.id) {
        throw new AppError("Access denied. Employees cannot reassign callbacks to other users.", 403);
    }

    const updated = await prisma.$transaction(async (tx) => {
        let nextTeamId = existing.teamId;
        if (requestedAssignedToId !== existing.assignedToId) {
            const assignee = await resolveAssigneeForScope(tx, {
                actor: req.user,
                assigneeId: requestedAssignedToId,
                targetOrgId: existing.organizationId,
                targetBranchId: existing.branchId,
            });
            nextTeamId = assignee.teamId ?? existing.teamId;
        }

        return tx.callFollowUp.update({
            where: { id },
            data: {
                scheduledAt,
                notes,
                assignedToId: requestedAssignedToId,
                teamId: nextTeamId,
            },
            include: FOLLOWUP_INCLUDE,
        });
    });

    return res.status(200).json({
        success: true,
        message: "Callback updated successfully.",
        data: serializeFollowUp(updated),
    });
};

/**
 * PATCH /api/call-followups/:id/complete
 */
const completeFollowUp = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "follow-up id");
    const completionNotes = normalizeOptionalString(req.body?.notes, "notes", 2000);

    const existing = await prisma.callFollowUp.findUnique({
        where: { id },
        include: { lead: { select: { id: true, assignedToId: true } } },
    });
    assertFollowUpAccess(req.user, existing);

    if (existing.status === CALLBACK_STATUSES.CANCELLED) {
        throw new AppError("Cancelled callbacks cannot be marked completed.", 400);
    }
    if (existing.status === CALLBACK_STATUSES.COMPLETED) {
        throw new AppError("Callback is already completed.", 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
        const mergedNotes = completionNotes
            ? existing.notes
                ? `${existing.notes}\n[Completed]: ${completionNotes}`
                : completionNotes
            : existing.notes;

        const saved = await tx.callFollowUp.update({
            where: { id },
            data: {
                status: CALLBACK_STATUSES.COMPLETED,
                completedAt: new Date(),
                notes: mergedNotes,
            },
            include: FOLLOWUP_INCLUDE,
        });

        await recordLeadActivity(tx, {
            leadId: existing.leadId,
            userId: req.user.id,
            activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
            description: `Callback #${id} marked completed.${completionNotes ? ` Notes: ${completionNotes}` : ""}`,
        });

        if (existing.createdById !== req.user.id) {
            await createNotification(tx, {
                recipientId: existing.createdById,
                organizationId: existing.organizationId,
                branchId: existing.branchId,
                type: NOTIFICATION_TYPES.CALLBACK_REMINDER,
                title: `Callback Completed: #${id}`,
                message: `${req.user.name} completed callback #${id} for ${saved.lead?.firstName || "lead"}.`,
                relatedEntityType: "CALLBACK",
                relatedEntityId: saved.id,
                actionUrl: "/calls/follow-ups",
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Callback marked as completed.",
        data: serializeFollowUp(updated),
    });
};

/**
 * PATCH /api/call-followups/:id/cancel
 */
const cancelFollowUp = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "follow-up id");
    const cancelNotes = normalizeOptionalString(req.body?.notes, "notes", 2000);

    const existing = await prisma.callFollowUp.findUnique({
        where: { id },
        include: { lead: { select: { id: true, assignedToId: true } } },
    });
    assertFollowUpAccess(req.user, existing);

    if (existing.status === CALLBACK_STATUSES.COMPLETED) {
        throw new AppError("Completed callbacks cannot be cancelled.", 400);
    }
    if (existing.status === CALLBACK_STATUSES.CANCELLED) {
        throw new AppError("Callback is already cancelled.", 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
        const mergedNotes = cancelNotes
            ? existing.notes
                ? `${existing.notes}\n[Cancelled]: ${cancelNotes}`
                : cancelNotes
            : existing.notes;

        const saved = await tx.callFollowUp.update({
            where: { id },
            data: {
                status: CALLBACK_STATUSES.CANCELLED,
                notes: mergedNotes,
            },
            include: FOLLOWUP_INCLUDE,
        });

        await recordLeadActivity(tx, {
            leadId: existing.leadId,
            userId: req.user.id,
            activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
            description: `Callback #${id} cancelled.${cancelNotes ? ` Reason: ${cancelNotes}` : ""}`,
        });

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Callback cancelled.",
        data: serializeFollowUp(updated),
    });
};

module.exports = {
    getFollowUps,
    getUpcomingFollowUps,
    getFollowUpById,
    createFollowUp,
    updateFollowUp,
    completeFollowUp,
    cancelFollowUp,
};
