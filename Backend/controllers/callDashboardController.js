const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const { parseOptionalPositiveInt } = require("../utils/queryHelpers");
const {
    CALL_DIRECTIONS,
    CALL_STATUSES,
    CALLBACK_STATUSES,
    CALL_INCLUDE,
    FOLLOWUP_INCLUDE,
    buildCallScopeWhere,
    buildFollowUpScopeWhere,
    serializeCall,
    serializeFollowUp,
} = require("../utils/callHelpers");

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
 * GET /api/call-dashboard
 */
const getCallDashboard = async (req, res) => {
    const prisma = getPrismaClient();
    const callScopeWhere = buildCallScopeWhere(req.user);
    const followUpScopeWhere = buildFollowUpScopeWhere(req.user);

    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    if (requestedBranchId && req.user.role !== ROLES.SUPER_ADMIN && requestedBranchId !== req.user.branchId) {
        throw new AppError("Access denied. Branch is outside your scope.", 403);
    }

    const dateFrom = parseDateFilter(req.query.dateFrom);
    const dateTo = parseDateFilter(req.query.dateTo, { endOfDay: true });

    const callBaseWhere = {
        AND: [
            callScopeWhere,
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(dateFrom || dateTo
                ? [
                      {
                          startedAt: {
                              ...(dateFrom ? { gte: dateFrom } : {}),
                              ...(dateTo ? { lte: dateTo } : {}),
                          },
                      },
                  ]
                : []),
        ],
    };

    const followUpBaseWhere = {
        AND: [
            followUpScopeWhere,
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
        ],
    };

    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const dayOfWeek = startOfToday.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const startOfWeek = new Date(startOfToday);
    startOfWeek.setUTCDate(startOfToday.getUTCDate() - diffToMonday);
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    const canViewBranchPerformance =
        req.user.role === ROLES.SUPER_ADMIN || req.user.role === ROLES.BRANCH_ADMIN;
    const canViewOtherEmployees = req.user.role !== ROLES.EMPLOYEE;

    const [
        totalCalls,
        directionGroups,
        statusGroups,
        outcomeGroups,
        durationAgg,
        callsToday,
        callsThisWeek,
        callsThisMonth,
        pendingCallbacks,
        overdueCallbacks,
        employeeGroups,
        employeeDurationGroups,
        branchGroups,
        recentCalls,
        upcomingCallbacks,
    ] = await Promise.all([
        prisma.callLog.count({ where: callBaseWhere }),
        prisma.callLog.groupBy({
            by: ["direction"],
            where: callBaseWhere,
            _count: { _all: true },
        }),
        prisma.callLog.groupBy({
            by: ["status"],
            where: callBaseWhere,
            _count: { _all: true },
        }),
        prisma.callLog.groupBy({
            by: ["outcome"],
            where: callBaseWhere,
            _count: { _all: true },
        }),
        prisma.callLog.aggregate({
            where: callBaseWhere,
            _avg: { durationSeconds: true },
            _sum: { durationSeconds: true },
        }),
        prisma.callLog.count({
            where: { AND: [callBaseWhere, { startedAt: { gte: startOfToday } }] },
        }),
        prisma.callLog.count({
            where: { AND: [callBaseWhere, { startedAt: { gte: startOfWeek } }] },
        }),
        prisma.callLog.count({
            where: { AND: [callBaseWhere, { startedAt: { gte: startOfMonth } }] },
        }),
        prisma.callFollowUp.count({
            where: {
                AND: [
                    followUpBaseWhere,
                    { status: CALLBACK_STATUSES.PENDING, scheduledAt: { gte: now } },
                ],
            },
        }),
        prisma.callFollowUp.count({
            where: {
                AND: [
                    followUpBaseWhere,
                    {
                        OR: [
                            { status: CALLBACK_STATUSES.OVERDUE },
                            { status: CALLBACK_STATUSES.PENDING, scheduledAt: { lt: now } },
                        ],
                    },
                ],
            },
        }),
        prisma.callLog.groupBy({
            by: ["employeeId"],
            where: canViewOtherEmployees
                ? callBaseWhere
                : { AND: [callBaseWhere, { employeeId: req.user.id }] },
            _count: { _all: true },
        }),
        prisma.callLog.groupBy({
            by: ["employeeId"],
            where: canViewOtherEmployees
                ? callBaseWhere
                : { AND: [callBaseWhere, { employeeId: req.user.id }] },
            _avg: { durationSeconds: true },
            _sum: { durationSeconds: true },
        }),
        canViewBranchPerformance
            ? prisma.callLog.groupBy({
                  by: ["branchId"],
                  where: callBaseWhere,
                  _count: { _all: true },
                  _sum: { durationSeconds: true },
              })
            : Promise.resolve([]),
        prisma.callLog.findMany({
            where: callBaseWhere,
            include: CALL_INCLUDE,
            orderBy: { startedAt: "desc" },
            take: 10,
        }),
        prisma.callFollowUp.findMany({
            where: {
                AND: [
                    followUpBaseWhere,
                    { status: { in: [CALLBACK_STATUSES.PENDING, CALLBACK_STATUSES.OVERDUE] } },
                ],
            },
            include: FOLLOWUP_INCLUDE,
            orderBy: { scheduledAt: "asc" },
            take: 10,
        }),
    ]);

    const dirMap = new Map(directionGroups.map((g) => [g.direction, g._count._all]));
    const statusMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));

    const incomingCalls = dirMap.get(CALL_DIRECTIONS.INCOMING) || 0;
    const outgoingCalls = dirMap.get(CALL_DIRECTIONS.OUTGOING) || 0;
    const answeredCalls =
        (statusMap.get(CALL_STATUSES.ANSWERED) || 0) +
        (statusMap.get(CALL_STATUSES.COMPLETED) || 0);
    const missedCalls = statusMap.get(CALL_STATUSES.MISSED) || 0;
    const failedCalls =
        (statusMap.get(CALL_STATUSES.FAILED) || 0) +
        (statusMap.get(CALL_STATUSES.BUSY) || 0) +
        (statusMap.get(CALL_STATUSES.REJECTED) || 0);

    const avgDurationSeconds = Math.round(durationAgg._avg.durationSeconds || 0);
    const totalDurationSeconds = durationAgg._sum.durationSeconds || 0;

    const outcomeDistribution = outcomeGroups.map((g) => ({
        outcome: g.outcome || "UNSPECIFIED",
        count: g._count._all,
    }));

    const statusDistribution = Object.values(CALL_STATUSES).map((st) => ({
        status: st,
        count: statusMap.get(st) || 0,
    }));

    // Hydrate employee performance
    const empIds = employeeGroups.map((g) => g.employeeId);
    const empUsers = empIds.length
        ? await prisma.user.findMany({
              where: { id: { in: empIds } },
              select: { id: true, name: true, email: true, role: true, extension: true },
          })
        : [];
    const empMap = new Map(empUsers.map((u) => [u.id, u]));
    const empDurMap = new Map(
        employeeDurationGroups.map((g) => [
            g.employeeId,
            {
                avgDurationSeconds: Math.round(g._avg.durationSeconds || 0),
                totalDurationSeconds: g._sum.durationSeconds || 0,
            },
        ])
    );

    const empAnsweredGroups = empIds.length
        ? await prisma.callLog.groupBy({
              by: ["employeeId"],
              where: {
                  AND: [
                      callBaseWhere,
                      { employeeId: { in: empIds } },
                      { status: { in: [CALL_STATUSES.ANSWERED, CALL_STATUSES.COMPLETED] } },
                  ],
              },
              _count: { _all: true },
          })
        : [];
    const empAnsweredMap = new Map(empAnsweredGroups.map((g) => [g.employeeId, g._count._all]));

    const employeePerformance = employeeGroups
        .map((g) => {
            const emp = empMap.get(g.employeeId);
            if (!emp) return null;
            const dur = empDurMap.get(g.employeeId) || {
                avgDurationSeconds: 0,
                totalDurationSeconds: 0,
            };
            return {
                employeeId: emp.id,
                name: emp.name,
                email: emp.email,
                role: emp.role,
                extension: emp.extension,
                totalCalls: g._count._all,
                answeredCalls: empAnsweredMap.get(emp.id) || 0,
                avgDurationSeconds: dur.avgDurationSeconds,
                totalDurationSeconds: dur.totalDurationSeconds,
            };
        })
        .filter(Boolean)
        .sort((a, b) => b.totalCalls - a.totalCalls);

    let branchPerformance = [];
    if (canViewBranchPerformance && branchGroups.length > 0) {
        const branchIds = branchGroups.map((b) => b.branchId);
        const [branches, branchAnswered] = await Promise.all([
            prisma.branch.findMany({
                where: { id: { in: branchIds } },
                select: { id: true, name: true, code: true },
            }),
            prisma.callLog.groupBy({
                by: ["branchId"],
                where: {
                    AND: [
                        callBaseWhere,
                        { branchId: { in: branchIds } },
                        { status: { in: [CALL_STATUSES.ANSWERED, CALL_STATUSES.COMPLETED] } },
                    ],
                },
                _count: { _all: true },
            }),
        ]);
        const branchMap = new Map(branches.map((b) => [b.id, b]));
        const branchAnsMap = new Map(branchAnswered.map((b) => [b.branchId, b._count._all]));

        branchPerformance = branchGroups
            .map((g) => {
                const br = branchMap.get(g.branchId);
                return {
                    branchId: g.branchId,
                    branchName: br?.name || `Branch #${g.branchId}`,
                    branchCode: br?.code || "",
                    totalCalls: g._count._all,
                    answeredCalls: branchAnsMap.get(g.branchId) || 0,
                    totalDurationSeconds: g._sum.durationSeconds || 0,
                };
            })
            .sort((a, b) => b.totalCalls - a.totalCalls);
    }

    return res.status(200).json({
        success: true,
        data: {
            summary: {
                totalCalls,
                incomingCalls,
                outgoingCalls,
                answeredCalls,
                missedCalls,
                failedCalls,
                avgDurationSeconds,
                totalDurationSeconds,
                callsToday,
                callsThisWeek,
                callsThisMonth,
                pendingCallbacks,
                overdueCallbacks,
            },
            statusDistribution,
            outcomeDistribution,
            employeePerformance,
            branchPerformance,
            recentCalls: recentCalls.map(serializeCall),
            upcomingCallbacks: upcomingCallbacks.map(serializeFollowUp),
        },
    });
};

module.exports = {
    getCallDashboard,
};
