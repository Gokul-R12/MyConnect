const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    parseBooleanFilter,
    normalizeRequiredString,
    normalizeOptionalString,
} = require("../utils/queryHelpers");
const {
    LEAD_ACTIVITY_TYPES,
    parseLeadEnum,
    assertLeadAccess,
    resolveAssigneeForScope,
    recordLeadActivity,
} = require("../utils/leadHelpers");
const { parseCallDate } = require("../utils/callHelpers");
const {
    TASK_TYPES,
    TASK_PRIORITIES,
    TASK_STATUSES,
    VALID_TASK_TYPE_SET,
    VALID_TASK_PRIORITY_SET,
    VALID_TASK_STATUS_SET,
    TASK_INCLUDE,
    serializeTask,
    buildTaskScopeWhere,
    assertTaskAccess,
} = require("../utils/taskHelpers");
const {
    createNotification,
    NOTIFICATION_TYPES,
} = require("../services/notifications/notificationService");

const ALLOWED_SORT_FIELDS = new Set(["dueAt", "createdAt", "priority", "status", "title"]);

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

const buildTaskFilterWhere = (req, baseScope) => {
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const status = req.query.status
        ? parseLeadEnum(req.query.status, VALID_TASK_STATUS_SET, "status")
        : undefined;
    const priority = req.query.priority
        ? parseLeadEnum(req.query.priority, VALID_TASK_PRIORITY_SET, "priority")
        : undefined;
    const taskType = req.query.taskType
        ? parseLeadEnum(req.query.taskType, VALID_TASK_TYPE_SET, "taskType")
        : undefined;
    const overdueOnly = parseBooleanFilter(req.query.overdue);

    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(req.query.teamId, "teamId");
    const requestedAssignedToId = parseOptionalPositiveInt(req.query.assignedToId, "assignedToId");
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
    if (requestedAssignedToId && req.user.role === ROLES.EMPLOYEE && requestedAssignedToId !== req.user.id) {
        throw new AppError("Access denied. Employees cannot view other employees' tasks.", 403);
    }

    const dateFrom = parseDateFilter(req.query.dateFrom);
    const dateTo = parseDateFilter(req.query.dateTo, { endOfDay: true });

    const now = new Date();
    const overdueCondition =
        overdueOnly === true
            ? {
                  status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                  dueAt: { lt: now },
              }
            : {};

    return {
        AND: [
            baseScope,
            ...(status ? [{ status }] : []),
            ...(priority ? [{ priority }] : []),
            ...(taskType ? [{ taskType }] : []),
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedTeamId ? [{ teamId: requestedTeamId }] : []),
            ...(requestedAssignedToId ? [{ assignedToId: requestedAssignedToId }] : []),
            ...(requestedLeadId ? [{ leadId: requestedLeadId }] : []),
            ...(dateFrom || dateTo
                ? [
                      {
                          dueAt: {
                              ...(dateFrom ? { gte: dateFrom } : {}),
                              ...(dateTo ? { lte: dateTo } : {}),
                          },
                      },
                  ]
                : []),
            ...(overdueOnly === true ? [overdueCondition] : []),
            ...(search
                ? [
                      {
                          OR: [
                              { title: { contains: search } },
                              { description: { contains: search } },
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
 * GET /api/tasks
 */
const getTasks = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const where = buildTaskFilterWhere(req, buildTaskScopeWhere(req.user));

    const sortBy =
        typeof req.query.sortBy === "string" && ALLOWED_SORT_FIELDS.has(req.query.sortBy)
            ? req.query.sortBy
            : "dueAt";
    const sortOrder = req.query.sortOrder === "desc" ? "desc" : "asc";

    const [items, total] = await Promise.all([
        prisma.task.findMany({
            where,
            include: TASK_INCLUDE,
            orderBy: { [sortBy]: sortOrder },
            skip,
            take: limit,
        }),
        prisma.task.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeTask),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/tasks/my
 */
const getMyTasks = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const bucket = typeof req.query.bucket === "string" ? req.query.bucket.trim().toLowerCase() : "";

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    let bucketCondition = {};
    if (bucket === "pending") {
        bucketCondition = { status: TASK_STATUSES.PENDING };
    } else if (bucket === "in_progress") {
        bucketCondition = { status: TASK_STATUSES.IN_PROGRESS };
    } else if (bucket === "completed") {
        bucketCondition = { status: TASK_STATUSES.COMPLETED };
    } else if (bucket === "overdue") {
        bucketCondition = {
            status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
            dueAt: { lt: now },
        };
    } else if (bucket === "today") {
        bucketCondition = {
            status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
            dueAt: { gte: startOfToday, lte: endOfToday },
        };
    } else if (bucket === "upcoming") {
        bucketCondition = {
            status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
            dueAt: { gte: now },
        };
    }

    const where = {
        AND: [
            buildTaskFilterWhere(req, { assignedToId: req.user.id }),
            ...(Object.keys(bucketCondition).length > 0 ? [bucketCondition] : []),
        ],
    };

    const [items, total] = await Promise.all([
        prisma.task.findMany({
            where,
            include: TASK_INCLUDE,
            orderBy: { dueAt: "asc" },
            skip,
            take: limit,
        }),
        prisma.task.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeTask),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/tasks/upcoming
 */
const getUpcomingTasks = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const now = new Date();

    const where = {
        AND: [
            buildTaskScopeWhere(req.user),
            {
                status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                dueAt: { gte: now },
            },
        ],
    };

    const [items, total] = await Promise.all([
        prisma.task.findMany({
            where,
            include: TASK_INCLUDE,
            orderBy: { dueAt: "asc" },
            skip,
            take: limit,
        }),
        prisma.task.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeTask),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/tasks/overdue
 */
const getOverdueTasks = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const now = new Date();

    const where = {
        AND: [
            buildTaskScopeWhere(req.user),
            {
                status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                dueAt: { lt: now },
            },
        ],
    };

    const [items, total] = await Promise.all([
        prisma.task.findMany({
            where,
            include: TASK_INCLUDE,
            orderBy: { dueAt: "asc" },
            skip,
            take: limit,
        }),
        prisma.task.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeTask),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/tasks/:id
 */
const getTaskById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "task id");

    const task = await prisma.task.findUnique({
        where: { id },
        include: TASK_INCLUDE,
    });

    assertTaskAccess(req.user, task);

    return res.status(200).json({
        success: true,
        data: serializeTask(task),
    });
};

/**
 * POST /api/tasks
 */
const createTask = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const title = normalizeRequiredString(body.title, "Task title", 200);
    const description = normalizeOptionalString(body.description, "description", 2000);
    const taskType = parseLeadEnum(body.taskType, VALID_TASK_TYPE_SET, "taskType", TASK_TYPES.GENERAL);
    const priority = parseLeadEnum(body.priority, VALID_TASK_PRIORITY_SET, "priority", TASK_PRIORITIES.MEDIUM);
    const dueAt = parseCallDate(body.dueAt, "dueAt", { required: true });
    const leadId = parseOptionalPositiveInt(body.leadId, "leadId");
    const requestedAssigneeId = parseOptionalPositiveInt(body.assignedToId, "assignedToId");

    if (req.user.role === ROLES.EMPLOYEE && requestedAssigneeId && requestedAssigneeId !== req.user.id) {
        throw new AppError("Access denied. Employees can only create tasks assigned to themselves.", 403);
    }

    const createdTask = await prisma.$transaction(async (tx) => {
        let linkedLead = null;
        if (leadId) {
            linkedLead = await tx.lead.findUnique({ where: { id: leadId } });
            assertLeadAccess(req.user, linkedLead);
        }

        let assignee;
        const targetAssigneeId = requestedAssigneeId || req.user.id;

        if (targetAssigneeId === req.user.id) {
            if (!req.user.organizationId || !req.user.branchId) {
                if (!linkedLead) {
                    throw new AppError(
                        "Creating a task from a global admin account requires an assigned branch employee or linked lead.",
                        400
                    );
                }
                assignee = {
                    id: req.user.id,
                    name: req.user.name,
                    organizationId: linkedLead.organizationId,
                    branchId: linkedLead.branchId,
                    teamId: linkedLead.teamId,
                };
            } else {
                assignee = {
                    id: req.user.id,
                    name: req.user.name,
                    organizationId: req.user.organizationId,
                    branchId: req.user.branchId,
                    teamId: req.user.teamId,
                };
            }
        } else {
            assignee = await resolveAssigneeForScope(tx, {
                actor: req.user,
                assigneeId: targetAssigneeId,
                targetOrgId: linkedLead ? linkedLead.organizationId : undefined,
                targetBranchId: linkedLead ? linkedLead.branchId : undefined,
            });
        }

        if (linkedLead && assignee.organizationId !== linkedLead.organizationId) {
            throw new AppError("Task assignee must belong to the same organization as the linked lead.", 400);
        }
        if (
            linkedLead &&
            req.user.role === ROLES.BRANCH_ADMIN &&
            assignee.branchId !== linkedLead.branchId
        ) {
            throw new AppError("Task assignee must belong to the same branch as the linked lead.", 400);
        }

        const task = await tx.task.create({
            data: {
                title,
                description,
                taskType,
                priority,
                status: TASK_STATUSES.PENDING,
                dueAt,
                organizationId: linkedLead ? linkedLead.organizationId : assignee.organizationId,
                branchId: linkedLead ? linkedLead.branchId : assignee.branchId,
                teamId: linkedLead ? linkedLead.teamId : assignee.teamId,
                leadId: linkedLead ? linkedLead.id : null,
                assignedToId: assignee.id,
                createdById: req.user.id,
            },
            include: TASK_INCLUDE,
        });

        if (linkedLead) {
            await recordLeadActivity(tx, {
                leadId: linkedLead.id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
                description: `Task "${title}" created (Due: ${dueAt.toISOString()}, Assigned to: ${task.assignedTo.name}).`,
            });
        }

        if (assignee.id !== req.user.id) {
            await createNotification(tx, {
                recipientId: assignee.id,
                organizationId: task.organizationId,
                branchId: task.branchId,
                type: NOTIFICATION_TYPES.TASK_ASSIGNED,
                title: `New Task Assigned: ${task.title}`,
                message: `${req.user.name} assigned you task "${task.title}" (Due: ${dueAt.toISOString()}).`,
                relatedEntityType: "TASK",
                relatedEntityId: task.id,
                actionUrl: "/tasks/my",
            });
        }

        return task;
    });

    return res.status(201).json({
        success: true,
        message: "Task created successfully.",
        data: serializeTask(createdTask),
    });
};

/**
 * PUT /api/tasks/:id
 */
const updateTask = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "task id");
    const body = req.body || {};

    const existing = await prisma.task.findUnique({ where: { id } });
    assertTaskAccess(req.user, existing);

    if (req.user.role === ROLES.EMPLOYEE) {
        const forbidden = ["organizationId", "branchId", "teamId", "assignedToId"];
        for (const f of forbidden) {
            if (body[f] !== undefined && Number(body[f]) !== existing[f]) {
                throw new AppError(`Employees are not permitted to modify ${f}.`, 403);
            }
        }
    }

    const title =
        body.title !== undefined ? normalizeRequiredString(body.title, "Task title", 200) : existing.title;
    const description =
        body.description !== undefined
            ? normalizeOptionalString(body.description, "description", 2000)
            : existing.description;
    const taskType =
        body.taskType !== undefined
            ? parseLeadEnum(body.taskType, VALID_TASK_TYPE_SET, "taskType")
            : existing.taskType;
    const priority =
        body.priority !== undefined
            ? parseLeadEnum(body.priority, VALID_TASK_PRIORITY_SET, "priority")
            : existing.priority;
    const dueAt =
        body.dueAt !== undefined ? parseCallDate(body.dueAt, "dueAt", { required: true }) : existing.dueAt;
    const nextStatus =
        body.status !== undefined
            ? parseLeadEnum(body.status, VALID_TASK_STATUS_SET, "status")
            : existing.status;

    const nextLeadId =
        body.leadId !== undefined ? parseOptionalPositiveInt(body.leadId, "leadId") : existing.leadId;

    const updated = await prisma.$transaction(async (tx) => {
        if (nextLeadId !== existing.leadId && nextLeadId !== null) {
            const lead = await tx.lead.findUnique({ where: { id: nextLeadId } });
            assertLeadAccess(req.user, lead);
            if (lead.organizationId !== existing.organizationId) {
                throw new AppError("Linked lead must belong to the same organization.", 400);
            }
        }

        const completedAt =
            nextStatus === TASK_STATUSES.COMPLETED
                ? existing.completedAt || new Date()
                : null;

        const saved = await tx.task.update({
            where: { id },
            data: {
                title,
                description,
                taskType,
                priority,
                dueAt,
                status: nextStatus,
                completedAt,
                leadId: nextLeadId,
            },
            include: TASK_INCLUDE,
        });

        if (saved.leadId && nextStatus === TASK_STATUSES.COMPLETED && existing.status !== TASK_STATUSES.COMPLETED) {
            await recordLeadActivity(tx, {
                leadId: saved.leadId,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
                description: `Task "${saved.title}" completed by ${req.user.name}.`,
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Task updated successfully.",
        data: serializeTask(updated),
    });
};

/**
 * PATCH /api/tasks/:id/status
 */
const updateTaskStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "task id");
    const nextStatus = parseLeadEnum(req.body?.status, VALID_TASK_STATUS_SET, "status");
    const completionNotes = normalizeOptionalString(req.body?.notes, "notes", 1000);

    if (!nextStatus) {
        throw new AppError("status is required.", 400);
    }

    const existing = await prisma.task.findUnique({ where: { id } });
    assertTaskAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        const completedAt =
            nextStatus === TASK_STATUSES.COMPLETED
                ? existing.completedAt || new Date()
                : null;

        const nextDesc = completionNotes
            ? existing.description
                ? `${existing.description}\n[Status ${nextStatus}]: ${completionNotes}`
                : completionNotes
            : existing.description;

        const saved = await tx.task.update({
            where: { id },
            data: {
                status: nextStatus,
                completedAt,
                description: nextDesc,
            },
            include: TASK_INCLUDE,
        });

        if (saved.leadId && nextStatus !== existing.status) {
            await recordLeadActivity(tx, {
                leadId: saved.leadId,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
                description: `Task "${saved.title}" status changed from ${existing.status} to ${nextStatus}.${completionNotes ? ` Notes: ${completionNotes}` : ""}`,
                previousValue: existing.status,
                newValue: nextStatus,
            });
        }

        if (
            nextStatus === TASK_STATUSES.COMPLETED &&
            existing.status !== TASK_STATUSES.COMPLETED &&
            existing.createdById !== req.user.id
        ) {
            await createNotification(tx, {
                recipientId: existing.createdById,
                organizationId: existing.organizationId,
                branchId: existing.branchId,
                type: NOTIFICATION_TYPES.TASK_ASSIGNED,
                title: `Task Completed: ${saved.title}`,
                message: `${req.user.name} completed task "${saved.title}".`,
                relatedEntityType: "TASK",
                relatedEntityId: saved.id,
                actionUrl: "/tasks",
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Task status updated successfully.",
        data: serializeTask(updated),
    });
};

/**
 * PATCH /api/tasks/:id/assign
 */
const assignTask = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "task id");
    const assignedToId = parsePositiveInt(req.body?.assignedToId, "assignedToId");

    const existing = await prisma.task.findUnique({ where: { id } });
    assertTaskAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        const assignee = await resolveAssigneeForScope(tx, {
            actor: req.user,
            assigneeId: assignedToId,
            targetOrgId: existing.organizationId,
            targetBranchId: req.user.role === ROLES.BRANCH_ADMIN ? existing.branchId : undefined,
        });

        if (req.user.role === ROLES.TEAM_LEADER && assignee.teamId !== existing.teamId) {
            throw new AppError("Access denied. Team Leaders can only reassign tasks within their team.", 403);
        }

        const saved = await tx.task.update({
            where: { id },
            data: {
                assignedToId: assignee.id,
                branchId: assignee.branchId,
                teamId: assignee.teamId,
            },
            include: TASK_INCLUDE,
        });

        if (saved.leadId) {
            await recordLeadActivity(tx, {
                leadId: saved.leadId,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
                description: `Task "${saved.title}" assigned to ${assignee.name} (${assignee.email}).`,
            });
        }

        if (assignee.id !== req.user.id) {
            await createNotification(tx, {
                recipientId: assignee.id,
                organizationId: saved.organizationId,
                branchId: saved.branchId,
                type: NOTIFICATION_TYPES.TASK_ASSIGNED,
                title: `Task Reassigned: ${saved.title}`,
                message: `${req.user.name} assigned you task "${saved.title}" (Due: ${saved.dueAt.toISOString()}).`,
                relatedEntityType: "TASK",
                relatedEntityId: saved.id,
                actionUrl: "/tasks/my",
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Task assigned successfully.",
        data: serializeTask(updated),
    });
};

/**
 * DELETE /api/tasks/:id
 * Permits deleting only unfinished tasks by authorized managers or the creator.
 */
const deleteTask = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "task id");

    const existing = await prisma.task.findUnique({ where: { id } });
    assertTaskAccess(req.user, existing);

    if (req.user.role === ROLES.EMPLOYEE && existing.createdById !== req.user.id) {
        throw new AppError("Access denied. Employees can only delete unfinished tasks they created.", 403);
    }

    if (existing.status === TASK_STATUSES.COMPLETED) {
        throw new AppError("Completed tasks cannot be deleted for audit preservation.", 400);
    }

    await prisma.task.delete({ where: { id } });

    return res.status(200).json({
        success: true,
        message: "Task deleted successfully.",
    });
};

module.exports = {
    getTasks,
    getMyTasks,
    getUpcomingTasks,
    getOverdueTasks,
    getTaskById,
    createTask,
    updateTask,
    updateTaskStatus,
    assignTask,
    deleteTask,
};
