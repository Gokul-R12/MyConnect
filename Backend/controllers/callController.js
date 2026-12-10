const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const { getTelephonyProvider, fetchRecordingAudio } = require("../services/telephony/telephonyProvider");
const { createNotification, NOTIFICATION_TYPES } = require("../services/notifications/notificationService");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    normalizeOptionalString,
} = require("../utils/queryHelpers");
const {
    LEAD_ACTIVITY_TYPES,
    LEAD_USER_SAFE_SELECT,
    normalizePhone,
    parseLeadEnum,
    assertLeadAccess,
    recordLeadActivity,
} = require("../utils/leadHelpers");
const {
    CALL_DIRECTIONS,
    CALL_STATUSES,
    CALL_SOURCES,
    CALLBACK_STATUSES,
    VALID_DIRECTION_SET,
    VALID_CALL_STATUS_SET,
    VALID_OUTCOME_SET,
    VALID_CALL_SOURCE_SET,
    CALL_INCLUDE,
    generateCallNumber,
    parseCallDate,
    computeDurationAndValidateTimes,
    validateRecordingUrl,
    serializeCall,
    buildCallScopeWhere,
    assertCallAccess,
    sanitizeCsvCell,
} = require("../utils/callHelpers");

const ALLOWED_SORT_FIELDS = new Set([
    "startedAt",
    "createdAt",
    "durationSeconds",
    "status",
    "callNumber",
]);

const parseDateFilter = (value, { endOfDay = false } = {}) => {
    if (!value || typeof value !== "string") return undefined;
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
        throw new AppError(`Invalid date filter: ${value}.`, 400);
    }
    if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        parsed.setUTCHours(23, 59, 59, 999);
    }
    return parsed;
};

const buildCallListWhere = (req) => {
    const scopeWhere = buildCallScopeWhere(req.user);

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const direction = req.query.direction
        ? parseLeadEnum(req.query.direction, VALID_DIRECTION_SET, "direction")
        : undefined;
    const status = req.query.status
        ? parseLeadEnum(req.query.status, VALID_CALL_STATUS_SET, "status")
        : undefined;
    const outcome = req.query.outcome
        ? parseLeadEnum(req.query.outcome, VALID_OUTCOME_SET, "outcome")
        : undefined;
    const source = req.query.source
        ? parseLeadEnum(req.query.source, VALID_CALL_SOURCE_SET, "source")
        : undefined;

    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(req.query.teamId, "teamId");
    const requestedEmployeeId = parseOptionalPositiveInt(req.query.employeeId, "employeeId");
    const requestedLeadId = parseOptionalPositiveInt(req.query.leadId, "leadId");

    if (requestedBranchId && req.user.role !== ROLES.SUPER_ADMIN && requestedBranchId !== req.user.branchId) {
        throw new AppError("Access denied. Branch is outside your scope.", 403);
    }
    if (
        requestedTeamId &&
        (req.user.role === ROLES.TEAM_LEADER || req.user.role === ROLES.EMPLOYEE) &&
        requestedTeamId !== req.user.teamId
    ) {
        throw new AppError("Access denied. Team is outside your scope.", 403);
    }
    if (requestedEmployeeId && req.user.role === ROLES.EMPLOYEE && requestedEmployeeId !== req.user.id) {
        throw new AppError("Access denied. Employees cannot query other employees' calls.", 403);
    }

    const dateFrom = parseDateFilter(req.query.dateFrom);
    const dateTo = parseDateFilter(req.query.dateTo, { endOfDay: true });
    const startedAtFilter =
        dateFrom || dateTo
            ? {
                  startedAt: {
                      ...(dateFrom ? { gte: dateFrom } : {}),
                      ...(dateTo ? { lte: dateTo } : {}),
                  },
              }
            : {};

    return {
        AND: [
            scopeWhere,
            ...(direction ? [{ direction }] : []),
            ...(status ? [{ status }] : []),
            ...(outcome ? [{ outcome }] : []),
            ...(source ? [{ source }] : []),
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedTeamId ? [{ teamId: requestedTeamId }] : []),
            ...(requestedEmployeeId ? [{ employeeId: requestedEmployeeId }] : []),
            ...(requestedLeadId ? [{ leadId: requestedLeadId }] : []),
            ...(startedAtFilter.startedAt ? [startedAtFilter] : []),
            ...(search
                ? [
                      {
                          OR: [
                              { callNumber: { contains: search } },
                              { phoneNumber: { contains: search } },
                              { notes: { contains: search } },
                              { lead: { firstName: { contains: search } } },
                              { lead: { lastName: { contains: search } } },
                              { lead: { leadNumber: { contains: search } } },
                          ],
                      },
                  ]
                : []),
        ],
    };
};

/**
 * GET /api/calls
 */
const getCalls = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const where = buildCallListWhere(req);

    const sortBy =
        typeof req.query.sortBy === "string" && ALLOWED_SORT_FIELDS.has(req.query.sortBy)
            ? req.query.sortBy
            : "startedAt";
    const sortOrder = req.query.sortOrder === "asc" ? "asc" : "desc";

    const [items, total] = await Promise.all([
        prisma.callLog.findMany({
            where,
            include: CALL_INCLUDE,
            orderBy: { [sortBy]: sortOrder },
            skip,
            take: limit,
        }),
        prisma.callLog.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeCall),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/calls/:id
 */
const getCallById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "call id");

    const call = await prisma.callLog.findUnique({
        where: { id },
        include: CALL_INCLUDE,
    });

    assertCallAccess(req.user, call);

    let relatedLeadActivities = [];
    if (call.leadId) {
        relatedLeadActivities = await prisma.leadActivity.findMany({
            where: {
                leadId: call.leadId,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
            },
            include: { user: { select: LEAD_USER_SAFE_SELECT } },
            orderBy: { createdAt: "desc" },
            take: 20,
        });
    }

    return res.status(200).json({
        success: true,
        data: {
            ...serializeCall(call),
            relatedLeadActivities,
        },
    });
};

/**
 * POST /api/calls
 */
const createCall = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    if (body.employeeId !== undefined && body.employeeId !== null && Number(body.employeeId) !== req.user.id) {
        throw new AppError("Access denied. You cannot log calls on behalf of another employee.", 403);
    }

    const direction = parseLeadEnum(body.direction, VALID_DIRECTION_SET, "direction");
    if (!direction) {
        throw new AppError("direction is required (INCOMING or OUTGOING).", 400);
    }

    const status = parseLeadEnum(body.status, VALID_CALL_STATUS_SET, "status", CALL_STATUSES.COMPLETED);
    const outcome = parseLeadEnum(body.outcome, VALID_OUTCOME_SET, "outcome", null);
    const phoneNumber = normalizePhone(body.phoneNumber, "phoneNumber", { required: true });
    const notes = normalizeOptionalString(body.notes, "notes", 2000);
    const recordingUrl = validateRecordingUrl(body.recordingUrl);
    const leadId = parseOptionalPositiveInt(body.leadId, "leadId");
    const requestedBranchId = parseOptionalPositiveInt(body.branchId, "branchId");

    const { startedAt, endedAt, durationSeconds } = computeDurationAndValidateTimes({
        startedAt: body.startedAt,
        endedAt: body.endedAt,
        durationSeconds: body.durationSeconds,
    });

    const callbackConfig = body.callback && typeof body.callback === "object" ? body.callback : null;
    const scheduleCallback = Boolean(body.scheduleCallback) || Boolean(callbackConfig?.scheduledAt);
    let callbackScheduledAt = null;
    let callbackNotes = null;

    if (scheduleCallback) {
        if (!leadId) {
            throw new AppError("A lead must be linked in order to schedule a callback.", 400);
        }
        callbackScheduledAt = parseCallDate(
            callbackConfig?.scheduledAt ?? body.callbackScheduledAt,
            "callback scheduledAt",
            { required: true }
        );
        callbackNotes = normalizeOptionalString(
            callbackConfig?.notes ?? body.callbackNotes,
            "callback notes",
            1000
        );
    }

    const createdCall = await prisma.$transaction(async (tx) => {
        let linkedLead = null;
        if (leadId) {
            linkedLead = await tx.lead.findUnique({ where: { id: leadId } });
            assertLeadAccess(req.user, linkedLead);
        }

        let organizationId = req.user.organizationId;
        let branchId = req.user.branchId;
        const teamId = req.user.teamId;

        if (!organizationId || !branchId) {
            if (req.user.role !== ROLES.SUPER_ADMIN) {
                throw new AppError("Your account must belong to an organization and branch to log calls.", 403);
            }
            if (linkedLead) {
                organizationId = linkedLead.organizationId;
                branchId = linkedLead.branchId;
            } else if (requestedBranchId) {
                const branch = await tx.branch.findUnique({ where: { id: requestedBranchId } });
                if (!branch) {
                    throw new AppError("Selected branch was not found.", 404);
                }
                if (req.user.organizationId !== null && branch.organizationId !== req.user.organizationId) {
                    throw new AppError("Access denied. Branch belongs to another organization.", 403);
                }
                organizationId = branch.organizationId;
                branchId = branch.id;
            } else {
                throw new AppError("A lead or branchId is required to log a call from a global admin account.", 400);
            }
        }

        if (linkedLead && linkedLead.organizationId !== organizationId) {
            throw new AppError("Access denied. Lead belongs to another organization.", 403);
        }

        const callNumber = await generateCallNumber(tx);

        const call = await tx.callLog.create({
            data: {
                callNumber,
                direction,
                status,
                outcome,
                phoneNumber,
                startedAt,
                endedAt,
                durationSeconds,
                notes,
                organizationId,
                branchId,
                teamId: linkedLead ? linkedLead.teamId : teamId,
                employeeId: req.user.id,
                leadId: linkedLead ? linkedLead.id : null,
                createdById: req.user.id,
                source: CALL_SOURCES.MANUAL,
                recordingUrl,
            },
        });

        if (linkedLead) {
            const durationText =
                durationSeconds !== null ? `${durationSeconds}s` : "duration unrecorded";
            const outcomeText = outcome ? `, outcome ${outcome}` : "";
            await recordLeadActivity(tx, {
                leadId: linkedLead.id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                description: `${direction} call ${call.callNumber} to ${phoneNumber} (${status}${outcomeText}, ${durationText}).${notes ? ` Notes: ${notes}` : ""}`,
                newValue: call.callNumber,
            });
        }

        if (scheduleCallback && linkedLead) {
            await tx.callFollowUp.create({
                data: {
                    callId: call.id,
                    leadId: linkedLead.id,
                    assignedToId: req.user.id,
                    createdById: req.user.id,
                    organizationId,
                    branchId,
                    teamId: linkedLead.teamId ?? teamId,
                    scheduledAt: callbackScheduledAt,
                    status: CALLBACK_STATUSES.PENDING,
                    notes: callbackNotes || notes,
                },
            });

            await recordLeadActivity(tx, {
                leadId: linkedLead.id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
                description: `Follow-up callback scheduled for ${callbackScheduledAt.toISOString()} from call ${call.callNumber}.`,
            });
        }

        return tx.callLog.findUnique({
            where: { id: call.id },
            include: CALL_INCLUDE,
        });
    });

    return res.status(201).json({
        success: true,
        message: "Call logged successfully.",
        data: serializeCall(createdCall),
    });
};

/**
 * PUT /api/calls/:id
 */
const updateCall = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "call id");
    const body = req.body || {};

    const existing = await prisma.callLog.findUnique({
        where: { id },
        include: { lead: { select: { id: true, assignedToId: true } } },
    });
    assertCallAccess(req.user, existing);

    if (req.user.role === ROLES.EMPLOYEE && existing.employeeId !== req.user.id) {
        throw new AppError("Access denied. Employees can only edit their own call logs.", 403);
    }

    const forbidden = ["organizationId", "branchId", "teamId", "employeeId", "createdById", "callNumber", "source"];
    for (const field of forbidden) {
        if (body[field] !== undefined) {
            throw new AppError(`Modifying ${field} on a historical call record is not permitted.`, 403);
        }
    }

    const nextStatus =
        body.status !== undefined
            ? parseLeadEnum(body.status, VALID_CALL_STATUS_SET, "status")
            : existing.status;
    const nextOutcome =
        body.outcome !== undefined
            ? body.outcome === null || body.outcome === ""
                ? null
                : parseLeadEnum(body.outcome, VALID_OUTCOME_SET, "outcome")
            : existing.outcome;
    const nextNotes =
        body.notes !== undefined ? normalizeOptionalString(body.notes, "notes", 2000) : existing.notes;
    const nextRecordingUrl =
        body.recordingUrl !== undefined
            ? validateRecordingUrl(body.recordingUrl)
            : existing.recordingUrl;

    const { startedAt, endedAt, durationSeconds } = computeDurationAndValidateTimes({
        startedAt: body.startedAt !== undefined ? body.startedAt : existing.startedAt,
        endedAt: body.endedAt !== undefined ? body.endedAt : existing.endedAt,
        durationSeconds:
            body.durationSeconds !== undefined ? body.durationSeconds : existing.durationSeconds,
    });

    const updated = await prisma.callLog.update({
        where: { id },
        data: {
            status: nextStatus,
            outcome: nextOutcome,
            notes: nextNotes,
            recordingUrl: nextRecordingUrl,
            startedAt,
            endedAt,
            durationSeconds,
        },
        include: CALL_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: "Call updated successfully.",
        data: serializeCall(updated),
    });
};

/**
 * PATCH /api/calls/:id/status
 */
const updateCallStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "call id");
    const body = req.body || {};

    const nextStatus = parseLeadEnum(body.status, VALID_CALL_STATUS_SET, "status");
    if (!nextStatus) {
        throw new AppError("status is required.", 400);
    }

    const existing = await prisma.callLog.findUnique({
        where: { id },
        include: { lead: { select: { id: true, assignedToId: true } } },
    });
    assertCallAccess(req.user, existing);

    if (req.user.role === ROLES.EMPLOYEE && existing.employeeId !== req.user.id) {
        throw new AppError("Access denied. Employees can only update their own calls.", 403);
    }

    const nextOutcome =
        body.outcome !== undefined
            ? body.outcome === null || body.outcome === ""
                ? null
                : parseLeadEnum(body.outcome, VALID_OUTCOME_SET, "outcome")
            : existing.outcome;

    const { startedAt, endedAt, durationSeconds } = computeDurationAndValidateTimes({
        startedAt: existing.startedAt,
        endedAt: body.endedAt !== undefined ? body.endedAt : existing.endedAt,
        durationSeconds:
            body.durationSeconds !== undefined ? body.durationSeconds : existing.durationSeconds,
    });

    const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.callLog.update({
            where: { id },
            data: {
                status: nextStatus,
                outcome: nextOutcome,
                startedAt,
                endedAt,
                durationSeconds,
            },
            include: CALL_INCLUDE,
        });

        if (existing.leadId && nextStatus !== existing.status) {
            await recordLeadActivity(tx, {
                leadId: existing.leadId,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                description: `Call ${existing.callNumber} status updated from ${existing.status} to ${nextStatus}.`,
                previousValue: existing.status,
                newValue: nextStatus,
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Call status updated successfully.",
        data: serializeCall(updated),
    });
};

/**
 * GET /api/calls/lead/:leadId
 */
const getCallsByLead = async (req, res) => {
    const prisma = getPrismaClient();
    const leadId = parsePositiveInt(req.params.leadId, "lead id");
    const { skip, limit, buildMeta } = parsePagination(req.query);

    const lead = await prisma.lead.findUnique({ where: { id: leadId } });
    assertLeadAccess(req.user, lead);

    const where = {
        AND: [buildCallScopeWhere(req.user), { leadId }],
    };

    const [items, total] = await Promise.all([
        prisma.callLog.findMany({
            where,
            include: CALL_INCLUDE,
            orderBy: { startedAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.callLog.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeCall),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/calls/employee/:employeeId
 */
const getCallsByEmployee = async (req, res) => {
    const prisma = getPrismaClient();
    const employeeId = parsePositiveInt(req.params.employeeId, "employee id");
    const { skip, limit, buildMeta } = parsePagination(req.query);

    if (req.user.role === ROLES.EMPLOYEE && employeeId !== req.user.id) {
        throw new AppError("Access denied. Employees can only view their own call history.", 403);
    }

    const targetUser = await prisma.user.findUnique({
        where: { id: employeeId },
        select: { id: true, organizationId: true, branchId: true, teamId: true },
    });
    if (!targetUser) {
        throw new AppError("Employee not found.", 404);
    }

    if (req.user.role === ROLES.TEAM_LEADER && targetUser.teamId !== req.user.teamId) {
        throw new AppError("Access denied. Employee belongs to another team.", 403);
    }
    if (req.user.role === ROLES.BRANCH_ADMIN && targetUser.branchId !== req.user.branchId) {
        throw new AppError("Access denied. Employee belongs to another branch.", 403);
    }
    if (
        req.user.role === ROLES.SUPER_ADMIN &&
        req.user.organizationId !== null &&
        targetUser.organizationId !== req.user.organizationId
    ) {
        throw new AppError("Access denied. Employee belongs to another organization.", 403);
    }

    const where = {
        AND: [buildCallScopeWhere(req.user), { employeeId }],
    };

    const [items, total] = await Promise.all([
        prisma.callLog.findMany({
            where,
            include: CALL_INCLUDE,
            orderBy: { startedAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.callLog.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeCall),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/calls/export
 */
const exportCallsCsv = async (req, res) => {
    const prisma = getPrismaClient();
    const where = buildCallListWhere(req);

    const calls = await prisma.callLog.findMany({
        where,
        include: CALL_INCLUDE,
        orderBy: { startedAt: "desc" },
        take: 5000,
    });

    const headers = [
        "Call Number",
        "Direction",
        "Status",
        "Outcome",
        "Phone Number",
        "Lead Number",
        "Lead Name",
        "Employee",
        "Branch",
        "Team",
        "Started At",
        "Ended At",
        "Duration (Seconds)",
        "Source",
        "Notes",
    ];

    const lines = [headers.map(sanitizeCsvCell).join(",")];

    for (const c of calls) {
        const leadName = c.lead ? `${c.lead.firstName} ${c.lead.lastName}` : "";
        const row = [
            c.callNumber,
            c.direction,
            c.status,
            c.outcome || "",
            c.phoneNumber,
            c.lead?.leadNumber || "",
            leadName,
            c.employee?.name || "",
            c.branch?.name || "",
            c.team?.name || "",
            c.startedAt ? new Date(c.startedAt).toISOString() : "",
            c.endedAt ? new Date(c.endedAt).toISOString() : "",
            c.durationSeconds ?? "",
            c.source,
            c.notes || "",
        ];
        lines.push(row.map(sanitizeCsvCell).join(","));
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="my_connect_calls_export.csv"');
    return res.status(200).send(lines.join("\n"));
};

/**
 * POST /api/calls/:id/transfer
 * Transfers a call to another active employee (by targetEmployeeId or targetExtension) within organization/scope.
 */
const transferCall = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "call id");
    const body = req.body || {};

    const call = await prisma.callLog.findUnique({
        where: { id },
        include: CALL_INCLUDE,
    });
    assertCallAccess(req.user, call);

    if (req.user.role === ROLES.EMPLOYEE && call.employeeId !== req.user.id) {
        throw new AppError("Employees can only transfer calls assigned to themselves.", 403);
    }

    const targetEmployeeId = parseOptionalPositiveInt(body.targetEmployeeId, "targetEmployeeId");
    const targetExtension = normalizeOptionalString(body.targetExtension, "targetExtension", 20);
    if (!targetEmployeeId && !targetExtension) {
        throw new AppError("targetEmployeeId or targetExtension is required for transfer.", 400);
    }

    const targetEmployee = await prisma.user.findFirst({
        where: {
            isActive: true,
            organizationId: call.organizationId,
            ...(targetEmployeeId ? { id: targetEmployeeId } : {}),
            ...(targetExtension ? { extension: targetExtension } : {}),
        },
        select: {
            id: true,
            name: true,
            extension: true,
            organizationId: true,
            branchId: true,
            teamId: true,
        },
    });

    if (!targetEmployee) {
        throw new AppError("Active target employee with matching scope/extension not found.", 404);
    }

    if (targetEmployee.id === call.employeeId) {
        throw new AppError("Call is already assigned to this employee.", 400);
    }

    if (req.user.role === ROLES.BRANCH_ADMIN && targetEmployee.branchId !== req.user.branchId) {
        throw new AppError("Branch Admins can only transfer calls within their branch.", 403);
    }
    if (req.user.role === ROLES.TEAM_LEADER && targetEmployee.teamId !== req.user.teamId) {
        throw new AppError("Team Leaders can only transfer calls within their team.", 403);
    }

    let providerTransfer = { dispatched: false, reason: "Manual call transfer logged internally." };
    if (call.source === CALL_SOURCES.TELEPHONY_PROVIDER && call.providerName && call.providerCallId) {
        try {
            const adapter = getTelephonyProvider(call.providerName);
            providerTransfer = await adapter.transferCall({
                providerCallId: call.providerCallId,
                targetExtension: targetEmployee.extension,
                targetNumber: normalizeOptionalString(body.targetNumber, "targetNumber", 30) || targetEmployee.extension,
            });
        } catch (err) {
            providerTransfer = { dispatched: false, reason: err.message };
        }
    }

    const transferReason = normalizeOptionalString(body.reason, "reason", 300);
    const updated = await prisma.$transaction(async (tx) => {
        const nextNotes = transferReason
            ? [call.notes, `[Transferred to ${targetEmployee.name}: ${transferReason}]`]
                  .filter(Boolean)
                  .join("\n")
            : call.notes;

        const savedCall = await tx.callLog.update({
            where: { id: call.id },
            data: {
                employeeId: targetEmployee.id,
                branchId: targetEmployee.branchId || call.branchId,
                teamId: targetEmployee.teamId,
                transferredFromId: call.employeeId,
                transferredToId: targetEmployee.id,
                transferredAt: new Date(),
                notes: nextNotes,
            },
            include: CALL_INCLUDE,
        });

        if (call.leadId) {
            await recordLeadActivity(tx, {
                leadId: call.leadId,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                description: `Transferred call ${call.callNumber} from ${call.employee?.name || call.employeeId} to ${targetEmployee.name}${
                    targetEmployee.extension ? ` (Ext ${targetEmployee.extension})` : ""
                }.`,
                previousValue: String(call.employeeId),
                newValue: String(targetEmployee.id),
            });
        }

        await createNotification(tx, {
            recipientId: targetEmployee.id,
            organizationId: call.organizationId,
            branchId: targetEmployee.branchId || call.branchId,
            type: NOTIFICATION_TYPES.CALL_LOGGED,
            title: `Call Transferred: ${call.callNumber}`,
            message: `${req.user.name} transferred call ${call.callNumber} (${call.phoneNumber}) to you.`,
            relatedEntityType: "CALL",
            relatedEntityId: call.id,
            actionUrl: `/calls/${call.id}`,
        });

        return savedCall;
    });

    return res.status(200).json({
        success: true,
        message: "Call transferred successfully.",
        providerTransfer,
        data: serializeCall(updated),
    });
};

/**
 * GET /api/calls/:id/recording
 * Streams or downloads recording audio strictly after RBAC verification, keeping provider credentials server-side.
 */
const streamCallRecording = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "call id");

    const call = await prisma.callLog.findUnique({
        where: { id },
        include: {
            lead: { select: { id: true, assignedToId: true } },
        },
    });
    assertCallAccess(req.user, call);

    if (!call.recordingUrl) {
        throw new AppError("No recording is available for this call.", 404);
    }

    const { buffer, contentType } = await fetchRecordingAudio({
        recordingUrl: call.recordingUrl,
        providerName: call.providerName,
    });

    const isDownload = String(req.query.download || "") === "1" || String(req.query.download || "") === "true";
    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
        "Content-Disposition",
        `${isDownload ? "attachment" : "inline"}; filename="${call.callNumber}-recording.mp3"`
    );
    return res.status(200).send(buffer);
};

module.exports = {
    getCalls,
    getCallById,
    createCall,
    updateCall,
    updateCallStatus,
    getCallsByLead,
    getCallsByEmployee,
    exportCallsCsv,
    transferCall,
    streamCallRecording,
};
