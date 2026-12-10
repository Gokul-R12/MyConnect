const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const { parseOptionalPositiveInt } = require("../utils/queryHelpers");
const {
    CALLBACK_STATUSES,
    FOLLOWUP_INCLUDE,
    buildFollowUpScopeWhere,
    serializeFollowUp,
} = require("../utils/callHelpers");
const {
    TASK_STATUSES,
    TASK_INCLUDE,
    buildTaskScopeWhere,
    serializeTask,
} = require("../utils/taskHelpers");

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

/**
 * GET /api/followups/dashboard
 * Combines existing CallFollowUp records and Phase 5 Task records without duplication.
 */
const getFollowUpDashboard = async (req, res) => {
    const prisma = getPrismaClient();
    const taskScope = buildTaskScopeWhere(req.user);
    const followUpScope = buildFollowUpScopeWhere(req.user);

    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(req.query.teamId, "teamId");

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

    const dateFrom = parseDateFilter(req.query.dateFrom);
    const dateTo = parseDateFilter(req.query.dateTo, { endOfDay: true });

    const taskBaseWhere = {
        AND: [
            taskScope,
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedTeamId ? [{ teamId: requestedTeamId }] : []),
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
        ],
    };

    const callbackBaseWhere = {
        AND: [
            followUpScope,
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedTeamId ? [{ teamId: requestedTeamId }] : []),
            ...(dateFrom || dateTo
                ? [
                      {
                          scheduledAt: {
                              ...(dateFrom ? { gte: dateFrom } : {}),
                              ...(dateTo ? { lte: dateTo } : {}),
                          },
                      },
                  ]
                : []),
        ],
    };

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

    const canViewOtherWorkload = req.user.role !== ROLES.EMPLOYEE;

    const [
        pendingTasks,
        inProgressTasks,
        overdueTasks,
        upcomingTasks,
        completedTasks,
        pendingCallbacks,
        overdueCallbacks,
        todaysTasksCount,
        todaysCallbacksCount,
        upcomingTasksList,
        overdueTasksList,
        upcomingCallbacksList,
        recentTasks,
        recentCallbacks,
        taskWorkloadGroups,
        overdueTaskWorkloadGroups,
        callbackWorkloadGroups,
    ] = await Promise.all([
        prisma.task.count({ where: { AND: [taskBaseWhere, { status: TASK_STATUSES.PENDING }] } }),
        prisma.task.count({ where: { AND: [taskBaseWhere, { status: TASK_STATUSES.IN_PROGRESS }] } }),
        prisma.task.count({
            where: {
                AND: [
                    taskBaseWhere,
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { lt: now },
                    },
                ],
            },
        }),
        prisma.task.count({
            where: {
                AND: [
                    taskBaseWhere,
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { gte: now },
                    },
                ],
            },
        }),
        prisma.task.count({ where: { AND: [taskBaseWhere, { status: TASK_STATUSES.COMPLETED }] } }),
        prisma.callFollowUp.count({
            where: {
                AND: [
                    callbackBaseWhere,
                    { status: CALLBACK_STATUSES.PENDING, scheduledAt: { gte: now } },
                ],
            },
        }),
        prisma.callFollowUp.count({
            where: {
                AND: [
                    callbackBaseWhere,
                    {
                        OR: [
                            { status: CALLBACK_STATUSES.OVERDUE },
                            { status: CALLBACK_STATUSES.PENDING, scheduledAt: { lt: now } },
                        ],
                    },
                ],
            },
        }),
        prisma.task.count({
            where: {
                AND: [
                    taskBaseWhere,
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { gte: startOfToday, lte: endOfToday },
                    },
                ],
            },
        }),
        prisma.callFollowUp.count({
            where: {
                AND: [
                    callbackBaseWhere,
                    {
                        status: { in: [CALLBACK_STATUSES.PENDING, CALLBACK_STATUSES.OVERDUE] },
                        scheduledAt: { gte: startOfToday, lte: endOfToday },
                    },
                ],
            },
        }),
        prisma.task.findMany({
            where: {
                AND: [
                    taskBaseWhere,
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { gte: now },
                    },
                ],
            },
            include: TASK_INCLUDE,
            orderBy: { dueAt: "asc" },
            take: 10,
        }),
        prisma.task.findMany({
            where: {
                AND: [
                    taskBaseWhere,
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { lt: now },
                    },
                ],
            },
            include: TASK_INCLUDE,
            orderBy: { dueAt: "asc" },
            take: 10,
        }),
        prisma.callFollowUp.findMany({
            where: {
                AND: [
                    callbackBaseWhere,
                    { status: { in: [CALLBACK_STATUSES.PENDING, CALLBACK_STATUSES.OVERDUE] } },
                ],
            },
            include: FOLLOWUP_INCLUDE,
            orderBy: { scheduledAt: "asc" },
            take: 10,
        }),
        prisma.task.findMany({
            where: taskBaseWhere,
            include: TASK_INCLUDE,
            orderBy: { updatedAt: "desc" },
            take: 8,
        }),
        prisma.callFollowUp.findMany({
            where: callbackBaseWhere,
            include: FOLLOWUP_INCLUDE,
            orderBy: { updatedAt: "desc" },
            take: 8,
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: {
                AND: [
                    canViewOtherWorkload ? taskBaseWhere : { AND: [taskBaseWhere, { assignedToId: req.user.id }] },
                    { status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] } },
                ],
            },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: {
                AND: [
                    canViewOtherWorkload ? taskBaseWhere : { AND: [taskBaseWhere, { assignedToId: req.user.id }] },
                    {
                        status: { in: [TASK_STATUSES.PENDING, TASK_STATUSES.IN_PROGRESS] },
                        dueAt: { lt: now },
                    },
                ],
            },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: ["assignedToId"],
            where: {
                AND: [
                    canViewOtherWorkload
                        ? callbackBaseWhere
                        : { AND: [callbackBaseWhere, { assignedToId: req.user.id }] },
                    { status: { in: [CALLBACK_STATUSES.PENDING, CALLBACK_STATUSES.OVERDUE] } },
                ],
            },
            _count: { _all: true },
        }),
    ]);

    const workloadEmpIds = Array.from(
        new Set([
            ...taskWorkloadGroups.map((g) => g.assignedToId),
            ...callbackWorkloadGroups.map((g) => g.assignedToId),
        ])
    );

    const workloadUsers = workloadEmpIds.length
        ? await prisma.user.findMany({
              where: { id: { in: workloadEmpIds } },
              select: { id: true, name: true, email: true, role: true },
          })
        : [];

    const openTaskMap = new Map(taskWorkloadGroups.map((g) => [g.assignedToId, g._count._all]));
    const overdueTaskMap = new Map(
        overdueTaskWorkloadGroups.map((g) => [g.assignedToId, g._count._all])
    );
    const openCbMap = new Map(callbackWorkloadGroups.map((g) => [g.assignedToId, g._count._all]));

    const employeeWorkload = workloadUsers
        .map((emp) => ({
            employeeId: emp.id,
            name: emp.name,
            email: emp.email,
            role: emp.role,
            openTasks: openTaskMap.get(emp.id) || 0,
            overdueTasks: overdueTaskMap.get(emp.id) || 0,
            openCallbacks: openCbMap.get(emp.id) || 0,
            totalWorkload: (openTaskMap.get(emp.id) || 0) + (openCbMap.get(emp.id) || 0),
        }))
        .sort((a, b) => b.totalWorkload - a.totalWorkload);

    const recentFollowUpActivity = [
        ...recentTasks.map((t) => ({
            kind: "TASK",
            id: t.id,
            title: t.title,
            status: t.status,
            priority: t.priority,
            dueOrScheduledAt: t.dueAt,
            updatedAt: t.updatedAt,
            assigneeName: t.assignedTo?.name || "—",
            lead: t.lead,
        })),
        ...recentCallbacks.map((cb) => {
            const normalized = serializeFollowUp(cb);
            return {
                kind: "CALLBACK",
                id: normalized.id,
                title: normalized.lead
                    ? `Callback: ${normalized.lead.firstName} ${normalized.lead.lastName}`
                    : `Callback #${normalized.id}`,
                status: normalized.status,
                priority: normalized.isOverdue ? "URGENT" : "MEDIUM",
                dueOrScheduledAt: normalized.scheduledAt,
                updatedAt: normalized.updatedAt,
                assigneeName: normalized.assignedTo?.name || "—",
                lead: normalized.lead,
            };
        }),
    ]
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
        .slice(0, 12);

    return res.status(200).json({
        success: true,
        data: {
            summary: {
                pendingTasks,
                inProgressTasks,
                overdueTasks,
                upcomingTasks,
                completedTasks,
                pendingCallbacks,
                overdueCallbacks,
                todaysFollowUps: todaysTasksCount + todaysCallbacksCount,
                todaysTasksCount,
                todaysCallbacksCount,
            },
            upcomingTasksList: upcomingTasksList.map(serializeTask),
            overdueTasksList: overdueTasksList.map(serializeTask),
            upcomingCallbacksList: upcomingCallbacksList.map(serializeFollowUp),
            employeeWorkload,
            recentFollowUpActivity,
        },
    });
};

module.exports = {
    getFollowUpDashboard,
};
