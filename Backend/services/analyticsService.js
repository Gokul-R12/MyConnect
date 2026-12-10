const { Prisma } = require("@prisma/client");
const { getPrismaClient } = require("../config/db");
const { ROLES } = require("../utils/userHelpers");
const { parsePagination } = require("../utils/queryHelpers");
const {
    calcPercentage,
    resolveDateRange,
    buildScopedFilters,
    buildLeadWhereFromScope,
    buildCallWhereFromScope,
    buildTaskWhereFromScope,
    buildCallbackWhereFromScope,
    buildRawScopeConditions,
} = require("../utils/analyticsHelpers");

const ORDERED_LEAD_STATUSES = [
    "NEW",
    "CONTACTED",
    "INTERESTED",
    "FOLLOW_UP",
    "CONVERTED",
    "LOST",
];

/**
 * GET /api/analytics/overview
 */
const getOverviewAnalytics = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);

    const orgWhere = scope.organizationId ? { id: scope.organizationId } : {};
    const branchWhere = {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { id: scope.branchId } : {}),
    };
    const userWhere = {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { id: scope.employeeId } : {}),
    };

    const leadWhere = buildLeadWhereFromScope(scope, dateRange);
    const callWhere = buildCallWhereFromScope(scope, dateRange);
    const taskWhere = buildTaskWhereFromScope(scope, dateRange);
    const callbackWhere = buildCallbackWhereFromScope(scope, dateRange);
    const now = new Date();

    const [
        totalOrganizations,
        activeOrganizations,
        totalBranches,
        activeBranches,
        totalEmployees,
        activeEmployees,
        totalLeads,
        convertedLeads,
        totalCalls,
        callDurationAgg,
        pendingTasks,
        overdueTasks,
        pendingCallbacks,
    ] = await Promise.all([
        prisma.organization.count({ where: orgWhere }),
        prisma.organization.count({ where: { ...orgWhere, isActive: true } }),
        prisma.branch.count({ where: branchWhere }),
        prisma.branch.count({ where: { ...branchWhere, isActive: true } }),
        prisma.user.count({ where: userWhere }),
        prisma.user.count({ where: { ...userWhere, isActive: true } }),
        prisma.lead.count({ where: leadWhere }),
        prisma.lead.count({ where: { ...leadWhere, status: "CONVERTED" } }),
        prisma.callLog.count({ where: callWhere }),
        prisma.callLog.aggregate({ where: callWhere, _sum: { durationSeconds: true } }),
        prisma.task.count({
            where: { ...taskWhere, status: { in: ["PENDING", "IN_PROGRESS"] } },
        }),
        prisma.task.count({
            where: {
                ...taskWhere,
                status: { in: ["PENDING", "IN_PROGRESS"] },
                dueAt: { lt: now },
            },
        }),
        prisma.callFollowUp.count({
            where: { ...callbackWhere, status: { in: ["PENDING", "OVERDUE"] } },
        }),
    ]);

    let organizationComparison = [];
    if (user.role === ROLES.SUPER_ADMIN && user.organizationId === null && !scope.organizationId) {
        const [orgs, branchGroups, empGroups, leadGroups, convertedGroups, callGroups] =
            await Promise.all([
                prisma.organization.findMany({
                    select: { id: true, name: true, code: true, isActive: true },
                    orderBy: { name: "asc" },
                }),
                prisma.branch.groupBy({ by: ["organizationId"], _count: { _all: true } }),
                prisma.user.groupBy({
                    by: ["organizationId"],
                    where: { organizationId: { not: null } },
                    _count: { _all: true },
                }),
                prisma.lead.groupBy({
                    by: ["organizationId"],
                    where: leadWhere,
                    _count: { _all: true },
                }),
                prisma.lead.groupBy({
                    by: ["organizationId"],
                    where: { ...leadWhere, status: "CONVERTED" },
                    _count: { _all: true },
                }),
                prisma.callLog.groupBy({
                    by: ["organizationId"],
                    where: callWhere,
                    _count: { _all: true },
                    _sum: { durationSeconds: true },
                }),
            ]);

        const brMap = new Map(branchGroups.map((g) => [g.organizationId, g._count._all]));
        const empMap = new Map(empGroups.map((g) => [g.organizationId, g._count._all]));
        const ldMap = new Map(leadGroups.map((g) => [g.organizationId, g._count._all]));
        const cvMap = new Map(convertedGroups.map((g) => [g.organizationId, g._count._all]));
        const clMap = new Map(
            callGroups.map((g) => [
                g.organizationId,
                { count: g._count._all, duration: g._sum.durationSeconds || 0 },
            ])
        );

        organizationComparison = orgs.map((org) => {
            const orgLeads = ldMap.get(org.id) || 0;
            const orgConv = cvMap.get(org.id) || 0;
            const orgCalls = clMap.get(org.id) || { count: 0, duration: 0 };
            return {
                organizationId: org.id,
                name: org.name,
                code: org.code,
                isActive: org.isActive,
                branches: brMap.get(org.id) || 0,
                employees: empMap.get(org.id) || 0,
                totalLeads: orgLeads,
                convertedLeads: orgConv,
                conversionRate: calcPercentage(orgConv, orgLeads),
                totalCalls: orgCalls.count,
                totalCallDuration: orgCalls.duration,
            };
        });
    }

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        summary: {
            totalOrganizations,
            activeOrganizations,
            totalBranches,
            activeBranches,
            totalEmployees,
            activeEmployees,
            totalLeads,
            convertedLeads,
            conversionRate: calcPercentage(convertedLeads, totalLeads),
            totalCalls,
            totalCallDuration: callDurationAgg._sum.durationSeconds || 0,
            pendingTasks,
            overdueTasks,
            pendingCallbacks,
        },
        organizationComparison,
    };
};

/**
 * GET /api/analytics/leads
 */
const getLeadAnalytics = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const leadWhere = buildLeadWhereFromScope(scope, dateRange);

    const archivedWhere = { ...leadWhere, isArchived: true };
    const leadSqlWhere = buildRawScopeConditions({
        scope,
        dateRange,
        dateColumn: "created_at",
        assigneeColumn: "assigned_to_id",
    });

    const [
        totalLeads,
        archivedLeads,
        unassignedLeads,
        statusGroups,
        sourceGroups,
        priorityGroups,
        pipelineValueAgg,
        convertedValueAgg,
        branchGroups,
        branchConvGroups,
        teamGroups,
        teamConvGroups,
        employeeGroups,
        employeeConvGroups,
        dailyTrendRows,
        monthlyTrendRows,
        assignmentTrendRows,
    ] = await Promise.all([
        prisma.lead.count({ where: leadWhere }),
        prisma.lead.count({ where: archivedWhere }),
        prisma.lead.count({ where: { ...leadWhere, assignedToId: null } }),
        prisma.lead.groupBy({ by: ["status"], where: leadWhere, _count: { _all: true } }),
        prisma.lead.groupBy({ by: ["source"], where: leadWhere, _count: { _all: true } }),
        prisma.lead.groupBy({ by: ["priority"], where: leadWhere, _count: { _all: true } }),
        prisma.lead.aggregate({ where: leadWhere, _sum: { estimatedValue: true } }),
        prisma.lead.aggregate({
            where: { ...leadWhere, status: "CONVERTED" },
            _sum: { estimatedValue: true },
        }),
        prisma.lead.groupBy({ by: ["branchId"], where: leadWhere, _count: { _all: true } }),
        prisma.lead.groupBy({
            by: ["branchId"],
            where: { ...leadWhere, status: "CONVERTED" },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["teamId"],
            where: { ...leadWhere, teamId: { not: null } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["teamId"],
            where: { ...leadWhere, teamId: { not: null }, status: "CONVERTED" },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...leadWhere, assignedToId: { not: null } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...leadWhere, assignedToId: { not: null }, status: "CONVERTED" },
            _count: { _all: true },
        }),
        prisma.$queryRaw`
            SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS bucket,
                   COUNT(*) AS totalCount,
                   SUM(CASE WHEN status = 'CONVERTED' THEN 1 ELSE 0 END) AS convertedCount
            FROM leads
            WHERE is_archived = false AND ${leadSqlWhere}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
        prisma.$queryRaw`
            SELECT DATE_FORMAT(created_at, '%Y-%m') AS bucket,
                   COUNT(*) AS totalCount,
                   SUM(CASE WHEN status = 'CONVERTED' THEN 1 ELSE 0 END) AS convertedCount
            FROM leads
            WHERE is_archived = false AND ${leadSqlWhere}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
        prisma.$queryRaw`
            SELECT DATE_FORMAT(h.created_at, '%Y-%m-%d') AS bucket,
                   COUNT(*) AS assignmentCount
            FROM lead_assignment_history h
            INNER JOIN leads l ON l.id = h.lead_id
            WHERE l.is_archived = false
              ${scope.organizationId ? Prisma.sql`AND l.organization_id = ${scope.organizationId}` : Prisma.empty}
              ${scope.branchId ? Prisma.sql`AND l.branch_id = ${scope.branchId}` : Prisma.empty}
              ${scope.teamId ? Prisma.sql`AND l.team_id = ${scope.teamId}` : Prisma.empty}
              ${scope.employeeId ? Prisma.sql`AND h.new_assigned_to_id = ${scope.employeeId}` : Prisma.empty}
              ${dateRange.from ? Prisma.sql`AND h.created_at >= ${dateRange.from}` : Prisma.empty}
              ${dateRange.to ? Prisma.sql`AND h.created_at <= ${dateRange.to}` : Prisma.empty}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
    ]);

    const statusMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));
    const convertedLeads = statusMap.get("CONVERTED") || 0;

    const branchIds = branchGroups.map((g) => g.branchId);
    const teamIds = teamGroups.map((g) => g.teamId).filter(Boolean);
    const empIds = employeeGroups.map((g) => g.assignedToId).filter(Boolean);

    const [branches, teams, employees] = await Promise.all([
        branchIds.length
            ? prisma.branch.findMany({
                  where: { id: { in: branchIds } },
                  select: { id: true, name: true, code: true },
              })
            : [],
        teamIds.length
            ? prisma.team.findMany({
                  where: { id: { in: teamIds } },
                  select: { id: true, name: true, code: true },
              })
            : [],
        empIds.length
            ? prisma.user.findMany({
                  where: { id: { in: empIds } },
                  select: { id: true, name: true, email: true },
              })
            : [],
    ]);

    const brMap = new Map(branches.map((b) => [b.id, b]));
    const brConvMap = new Map(branchConvGroups.map((g) => [g.branchId, g._count._all]));
    const tmMap = new Map(teams.map((t) => [t.id, t]));
    const tmConvMap = new Map(teamConvGroups.map((g) => [g.teamId, g._count._all]));
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const empConvMap = new Map(employeeConvGroups.map((g) => [g.assignedToId, g._count._all]));

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        conversionFormula: "convertedLeads / totalNonArchivedLeads * 100",
        summary: {
            totalLeads,
            newLeads: statusMap.get("NEW") || 0,
            contactedLeads: statusMap.get("CONTACTED") || 0,
            interestedLeads: statusMap.get("INTERESTED") || 0,
            followUpLeads: statusMap.get("FOLLOW_UP") || 0,
            convertedLeads,
            lostLeads: statusMap.get("LOST") || 0,
            unassignedLeads,
            archivedLeads,
            conversionRate: calcPercentage(convertedLeads, totalLeads),
            estimatedPipelineValue: Number(pipelineValueAgg._sum.estimatedValue || 0),
            convertedValue: Number(convertedValueAgg._sum.estimatedValue || 0),
        },
        statusDistribution: ORDERED_LEAD_STATUSES.map((st) => ({
            status: st,
            count: statusMap.get(st) || 0,
        })),
        sourceDistribution: sourceGroups.map((g) => ({ source: g.source, count: g._count._all })),
        priorityDistribution: priorityGroups.map((g) => ({
            priority: g.priority,
            count: g._count._all,
        })),
        dailyTrends: dailyTrendRows.map((r) => ({
            date: r.bucket,
            count: Number(r.totalCount),
            converted: Number(r.convertedCount || 0),
        })),
        monthlyTrends: monthlyTrendRows.map((r) => ({
            month: r.bucket,
            count: Number(r.totalCount),
            converted: Number(r.convertedCount || 0),
        })),
        assignmentTrends: assignmentTrendRows.map((r) => ({
            date: r.bucket,
            count: Number(r.assignmentCount),
        })),
        branchGeneration:
            user.role === ROLES.SUPER_ADMIN || user.role === ROLES.BRANCH_ADMIN
                ? branchGroups.map((g) => {
                      const b = brMap.get(g.branchId);
                      const total = g._count._all;
                      const conv = brConvMap.get(g.branchId) || 0;
                      return {
                          branchId: g.branchId,
                          branchName: b?.name || `Branch #${g.branchId}`,
                          branchCode: b?.code || "",
                          totalLeads: total,
                          convertedLeads: conv,
                          conversionRate: calcPercentage(conv, total),
                      };
                  })
                : [],
        teamGeneration:
            user.role !== ROLES.EMPLOYEE
                ? teamGroups.map((g) => {
                      const t = tmMap.get(g.teamId);
                      const total = g._count._all;
                      const conv = tmConvMap.get(g.teamId) || 0;
                      return {
                          teamId: g.teamId,
                          teamName: t?.name || `Team #${g.teamId}`,
                          teamCode: t?.code || "",
                          totalLeads: total,
                          convertedLeads: conv,
                          conversionRate: calcPercentage(conv, total),
                      };
                  })
                : [],
        employeeGeneration: employeeGroups.map((g) => {
            const e = empMap.get(g.assignedToId);
            const total = g._count._all;
            const conv = empConvMap.get(g.assignedToId) || 0;
            return {
                employeeId: g.assignedToId,
                name: e?.name || `User #${g.assignedToId}`,
                email: e?.email || "",
                totalLeads: total,
                convertedLeads: conv,
                conversionRate: calcPercentage(conv, total),
            };
        }),
    };
};

/**
 * GET /api/analytics/calls
 */
const getCallAnalytics = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const callWhere = buildCallWhereFromScope(scope, dateRange);

    const callSqlWhere = buildRawScopeConditions({
        scope,
        dateRange,
        dateColumn: "started_at",
        assigneeColumn: "employee_id",
    });

    const [
        totalCalls,
        directionGroups,
        statusGroups,
        outcomeGroups,
        durationAgg,
        callsWithConvertedLead,
        empGroups,
        empDurGroups,
        branchGroups,
        teamGroups,
        dailyTrendRows,
    ] = await Promise.all([
        prisma.callLog.count({ where: callWhere }),
        prisma.callLog.groupBy({ by: ["direction"], where: callWhere, _count: { _all: true } }),
        prisma.callLog.groupBy({ by: ["status"], where: callWhere, _count: { _all: true } }),
        prisma.callLog.groupBy({ by: ["outcome"], where: callWhere, _count: { _all: true } }),
        prisma.callLog.aggregate({
            where: callWhere,
            _avg: { durationSeconds: true },
            _sum: { durationSeconds: true },
        }),
        prisma.callLog.count({
            where: {
                ...callWhere,
                lead: { status: "CONVERTED", isArchived: false },
            },
        }),
        prisma.callLog.groupBy({ by: ["employeeId"], where: callWhere, _count: { _all: true } }),
        prisma.callLog.groupBy({
            by: ["employeeId"],
            where: callWhere,
            _avg: { durationSeconds: true },
            _sum: { durationSeconds: true },
        }),
        user.role === ROLES.SUPER_ADMIN || user.role === ROLES.BRANCH_ADMIN
            ? prisma.callLog.groupBy({
                  by: ["branchId"],
                  where: callWhere,
                  _count: { _all: true },
                  _sum: { durationSeconds: true },
              })
            : Promise.resolve([]),
        user.role !== ROLES.EMPLOYEE
            ? prisma.callLog.groupBy({
                  by: ["teamId"],
                  where: { ...callWhere, teamId: { not: null } },
                  _count: { _all: true },
                  _sum: { durationSeconds: true },
              })
            : Promise.resolve([]),
        prisma.$queryRaw`
            SELECT DATE_FORMAT(started_at, '%Y-%m-%d') AS bucket,
                   COUNT(*) AS totalCalls,
                   SUM(CASE WHEN direction = 'INCOMING' THEN 1 ELSE 0 END) AS incomingCalls,
                   SUM(CASE WHEN direction = 'OUTGOING' THEN 1 ELSE 0 END) AS outgoingCalls,
                   SUM(CASE WHEN status IN ('ANSWERED', 'COMPLETED') THEN 1 ELSE 0 END) AS answeredCalls
            FROM call_logs
            WHERE ${callSqlWhere}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
    ]);

    const dirMap = new Map(directionGroups.map((g) => [g.direction, g._count._all]));
    const stMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));

    const empIds = empGroups.map((g) => g.employeeId);
    const branchIds = branchGroups.map((g) => g.branchId);
    const teamIds = teamGroups.map((g) => g.teamId).filter(Boolean);

    const [emps, branches, teams, empAnsGroups] = await Promise.all([
        empIds.length
            ? prisma.user.findMany({
                  where: { id: { in: empIds } },
                  select: { id: true, name: true, email: true },
              })
            : [],
        branchIds.length
            ? prisma.branch.findMany({
                  where: { id: { in: branchIds } },
                  select: { id: true, name: true, code: true },
              })
            : [],
        teamIds.length
            ? prisma.team.findMany({
                  where: { id: { in: teamIds } },
                  select: { id: true, name: true, code: true },
              })
            : [],
        empIds.length
            ? prisma.callLog.groupBy({
                  by: ["employeeId"],
                  where: {
                      ...callWhere,
                      employeeId: { in: empIds },
                      status: { in: ["ANSWERED", "COMPLETED"] },
                  },
                  _count: { _all: true },
              })
            : [],
    ]);

    const empMap = new Map(emps.map((e) => [e.id, e]));
    const empDurMap = new Map(empDurGroups.map((g) => [g.employeeId, g]));
    const empAnsMap = new Map(empAnsGroups.map((g) => [g.employeeId, g._count._all]));
    const brMap = new Map(branches.map((b) => [b.id, b]));
    const tmMap = new Map(teams.map((t) => [t.id, t]));

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        summary: {
            totalCalls,
            incomingCalls: dirMap.get("INCOMING") || 0,
            outgoingCalls: dirMap.get("OUTGOING") || 0,
            answeredCalls: (stMap.get("ANSWERED") || 0) + (stMap.get("COMPLETED") || 0),
            missedCalls: stMap.get("MISSED") || 0,
            rejectedCalls: stMap.get("REJECTED") || 0,
            busyCalls: stMap.get("BUSY") || 0,
            failedCalls: stMap.get("FAILED") || 0,
            avgDurationSeconds: Math.round(durationAgg._avg.durationSeconds || 0),
            totalDurationSeconds: durationAgg._sum.durationSeconds || 0,
            callsWithConvertedLead,
            confirmedConversionRate: calcPercentage(callsWithConvertedLead, totalCalls),
        },
        outcomeDistribution: outcomeGroups.map((g) => ({
            outcome: g.outcome || "UNSPECIFIED",
            count: g._count._all,
        })),
        statusDistribution: statusGroups.map((g) => ({
            status: g.status,
            count: g._count._all,
        })),
        dailyTrends: dailyTrendRows.map((r) => ({
            date: r.bucket,
            totalCalls: Number(r.totalCalls),
            incomingCalls: Number(r.incomingCalls || 0),
            outgoingCalls: Number(r.outgoingCalls || 0),
            answeredCalls: Number(r.answeredCalls || 0),
        })),
        callsPerEmployee: empGroups.map((g) => {
            const e = empMap.get(g.employeeId);
            const dur = empDurMap.get(g.employeeId);
            return {
                employeeId: g.employeeId,
                name: e?.name || `User #${g.employeeId}`,
                email: e?.email || "",
                totalCalls: g._count._all,
                answeredCalls: empAnsMap.get(g.employeeId) || 0,
                avgDurationSeconds: Math.round(dur?._avg?.durationSeconds || 0),
                totalDurationSeconds: dur?._sum?.durationSeconds || 0,
            };
        }),
        callsPerBranch: branchGroups.map((g) => {
            const b = brMap.get(g.branchId);
            return {
                branchId: g.branchId,
                branchName: b?.name || `Branch #${g.branchId}`,
                branchCode: b?.code || "",
                totalCalls: g._count._all,
                totalDurationSeconds: g._sum.durationSeconds || 0,
            };
        }),
        callsPerTeam: teamGroups.map((g) => {
            const t = tmMap.get(g.teamId);
            return {
                teamId: g.teamId,
                teamName: t?.name || `Team #${g.teamId}`,
                teamCode: t?.code || "",
                totalCalls: g._count._all,
                totalDurationSeconds: g._sum.durationSeconds || 0,
            };
        }),
    };
};

/**
 * GET /api/analytics/employees
 */
const getEmployeePerformanceAnalytics = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const { skip, limit, buildMeta } = parsePagination(query);

    const userWhere = {
        ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
        ...(scope.branchId ? { branchId: scope.branchId } : {}),
        ...(scope.teamId ? { teamId: scope.teamId } : {}),
        ...(scope.employeeId ? { id: scope.employeeId } : {}),
    };

    const [employees, total] = await Promise.all([
        prisma.user.findMany({
            where: userWhere,
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                isActive: true,
                branch: { select: { id: true, name: true } },
                team: { select: { id: true, name: true } },
            },
            orderBy: { name: "asc" },
            skip,
            take: limit,
        }),
        prisma.user.count({ where: userWhere }),
    ]);

    const empIds = employees.map((e) => e.id);
    if (empIds.length === 0) {
        return {
            dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
            data: [],
            pagination: buildMeta(total),
        };
    }

    const baseLead = buildLeadWhereFromScope({ ...scope, employeeId: undefined }, dateRange);
    const baseCall = buildCallWhereFromScope({ ...scope, employeeId: undefined }, dateRange);
    const baseTask = buildTaskWhereFromScope({ ...scope, employeeId: undefined }, dateRange);
    const baseCb = buildCallbackWhereFromScope({ ...scope, employeeId: undefined }, dateRange);
    const now = new Date();

    const [
        leadAssigned,
        leadContacted,
        leadConverted,
        callsAll,
        callsAnswered,
        tasksAll,
        tasksCompleted,
        tasksPending,
        tasksOverdue,
        cbAll,
        cbCompleted,
    ] = await Promise.all([
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...baseLead, assignedToId: { in: empIds } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...baseLead, assignedToId: { in: empIds }, status: { not: "NEW" } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...baseLead, assignedToId: { in: empIds }, status: "CONVERTED" },
            _count: { _all: true },
        }),
        prisma.callLog.groupBy({
            by: ["employeeId"],
            where: { ...baseCall, employeeId: { in: empIds } },
            _count: { _all: true },
            _avg: { durationSeconds: true },
            _sum: { durationSeconds: true },
        }),
        prisma.callLog.groupBy({
            by: ["employeeId"],
            where: {
                ...baseCall,
                employeeId: { in: empIds },
                status: { in: ["ANSWERED", "COMPLETED"] },
            },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: { ...baseTask, assignedToId: { in: empIds } },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: { ...baseTask, assignedToId: { in: empIds }, status: "COMPLETED" },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: {
                ...baseTask,
                assignedToId: { in: empIds },
                status: { in: ["PENDING", "IN_PROGRESS"] },
            },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: {
                ...baseTask,
                assignedToId: { in: empIds },
                status: { in: ["PENDING", "IN_PROGRESS"] },
                dueAt: { lt: now },
            },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: ["assignedToId"],
            where: { ...baseCb, assignedToId: { in: empIds } },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: ["assignedToId"],
            where: { ...baseCb, assignedToId: { in: empIds }, status: "COMPLETED" },
            _count: { _all: true },
        }),
    ]);

    const mapCount = (arr, key = "assignedToId") =>
        new Map(arr.map((r) => [r[key], r._count._all]));

    const laMap = mapCount(leadAssigned);
    const lcMap = mapCount(leadContacted);
    const lvMap = mapCount(leadConverted);
    const callMap = new Map(callsAll.map((r) => [r.employeeId, r]));
    const caMap = mapCount(callsAnswered, "employeeId");
    const taMap = mapCount(tasksAll);
    const tcMap = mapCount(tasksCompleted);
    const tpMap = mapCount(tasksPending);
    const toMap = mapCount(tasksOverdue);
    const cbaMap = mapCount(cbAll);
    const cbcMap = mapCount(cbCompleted);

    const rows = employees.map((emp) => {
        const leadsAssigned = laMap.get(emp.id) || 0;
        const leadsConverted = lvMap.get(emp.id) || 0;
        const cInfo = callMap.get(emp.id);
        const totalTasks = taMap.get(emp.id) || 0;
        const completedTasks = tcMap.get(emp.id) || 0;
        const totalCbs = cbaMap.get(emp.id) || 0;
        const callbacksCompleted = cbcMap.get(emp.id) || 0;

        return {
            employeeId: emp.id,
            name: emp.name,
            email: emp.email,
            role: emp.role,
            isActive: emp.isActive,
            branchName: emp.branch?.name || "—",
            teamName: emp.team?.name || "—",
            leadsAssigned,
            leadsContacted: lcMap.get(emp.id) || 0,
            leadsConverted,
            conversionRate: calcPercentage(leadsConverted, leadsAssigned),
            callsMade: cInfo?._count?._all || 0,
            answeredCalls: caMap.get(emp.id) || 0,
            avgCallDurationSeconds: Math.round(cInfo?._avg?.durationSeconds || 0),
            totalCallDurationSeconds: cInfo?._sum?.durationSeconds || 0,
            completedTasks,
            pendingTasks: tpMap.get(emp.id) || 0,
            overdueTasks: toMap.get(emp.id) || 0,
            callbacksCompleted,
            totalCallbacks: totalCbs,
            followUpCompletionRate: calcPercentage(
                completedTasks + callbacksCompleted,
                totalTasks + totalCbs
            ),
        };
    });

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        data: rows,
        pagination: buildMeta(total),
    };
};

/**
 * Shared branch/team entity comparison builder (avoids duplicating aggregation logic).
 */
const getEntityComparisonAnalytics = async ({ user, query, entityType }) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const groupField = entityType === "branch" ? "branchId" : "teamId";

    const entityWhere =
        entityType === "branch"
            ? {
                  ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
                  ...(scope.branchId ? { id: scope.branchId } : {}),
              }
            : {
                  ...(scope.organizationId ? { organizationId: scope.organizationId } : {}),
                  ...(scope.branchId ? { branchId: scope.branchId } : {}),
                  ...(scope.teamId ? { id: scope.teamId } : {}),
              };

    const entities =
        entityType === "branch"
            ? await prisma.branch.findMany({
                  where: entityWhere,
                  select: {
                      id: true,
                      name: true,
                      code: true,
                      isActive: true,
                      organization: { select: { name: true } },
                  },
                  orderBy: { name: "asc" },
              })
            : await prisma.team.findMany({
                  where: entityWhere,
                  select: {
                      id: true,
                      name: true,
                      code: true,
                      isActive: true,
                      branch: { select: { name: true } },
                      organization: { select: { name: true } },
                  },
                  orderBy: { name: "asc" },
              });

    const ids = entities.map((e) => e.id);
    if (ids.length === 0) {
        return {
            dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
            data: [],
        };
    }

    const baseLead = buildLeadWhereFromScope(scope, dateRange);
    const baseCall = buildCallWhereFromScope(scope, dateRange);
    const baseTask = buildTaskWhereFromScope(scope, dateRange);
    const baseCb = buildCallbackWhereFromScope(scope, dateRange);
    const now = new Date();

    const [
        empAll,
        empActive,
        leadsAll,
        leadsConv,
        callsAll,
        tasksCompleted,
        tasksOverdue,
        cbPending,
        cbOverdue,
    ] = await Promise.all([
        prisma.user.groupBy({
            by: [groupField],
            where: { [groupField]: { in: ids } },
            _count: { _all: true },
        }),
        prisma.user.groupBy({
            by: [groupField],
            where: { [groupField]: { in: ids }, isActive: true },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: [groupField],
            where: { ...baseLead, [groupField]: { in: ids } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: [groupField],
            where: { ...baseLead, [groupField]: { in: ids }, status: "CONVERTED" },
            _count: { _all: true },
        }),
        prisma.callLog.groupBy({
            by: [groupField],
            where: { ...baseCall, [groupField]: { in: ids } },
            _count: { _all: true },
            _sum: { durationSeconds: true },
        }),
        prisma.task.groupBy({
            by: [groupField],
            where: { ...baseTask, [groupField]: { in: ids }, status: "COMPLETED" },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: [groupField],
            where: {
                ...baseTask,
                [groupField]: { in: ids },
                status: { in: ["PENDING", "IN_PROGRESS"] },
                dueAt: { lt: now },
            },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: [groupField],
            where: {
                ...baseCb,
                [groupField]: { in: ids },
                status: "PENDING",
                scheduledAt: { gte: now },
            },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: [groupField],
            where: {
                ...baseCb,
                [groupField]: { in: ids },
                OR: [{ status: "OVERDUE" }, { status: "PENDING", scheduledAt: { lt: now } }],
            },
            _count: { _all: true },
        }),
    ]);

    const toMap = (arr) => new Map(arr.map((g) => [g[groupField], g._count._all]));
    const eaMap = toMap(empAll);
    const eactMap = toMap(empActive);
    const laMap = toMap(leadsAll);
    const lcMap = toMap(leadsConv);
    const callMap = new Map(callsAll.map((g) => [g[groupField], g]));
    const tcMap = toMap(tasksCompleted);
    const toMapOverdue = toMap(tasksOverdue);
    const cbpMap = toMap(cbPending);
    const cboMap = toMap(cbOverdue);

    const data = entities.map((item) => {
        const leadsGenerated = laMap.get(item.id) || 0;
        const leadsConverted = lcMap.get(item.id) || 0;
        const callInfo = callMap.get(item.id);
        return {
            id: item.id,
            name: item.name,
            code: item.code,
            isActive: item.isActive,
            organizationName: item.organization?.name || "—",
            ...(item.branch ? { branchName: item.branch.name } : {}),
            totalEmployees: eaMap.get(item.id) || 0,
            activeEmployees: eactMap.get(item.id) || 0,
            leadsGenerated,
            leadsConverted,
            conversionRate: calcPercentage(leadsConverted, leadsGenerated),
            callsMade: callInfo?._count?._all || 0,
            callDurationSeconds: callInfo?._sum?.durationSeconds || 0,
            completedTasks: tcMap.get(item.id) || 0,
            pendingCallbacks: cbpMap.get(item.id) || 0,
            overdueFollowUps: (toMapOverdue.get(item.id) || 0) + (cboMap.get(item.id) || 0),
        };
    });

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        data,
    };
};

/**
 * GET /api/analytics/followups
 */
const getFollowUpAnalytics = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);

    const taskWhere = buildTaskWhereFromScope(scope, dateRange);
    const cbWhere = buildCallbackWhereFromScope(scope, dateRange);
    const now = new Date();

    const taskSqlWhere = buildRawScopeConditions({
        scope,
        dateRange,
        dateColumn: "completed_at",
        assigneeColumn: "assigned_to_id",
    });
    const cbSqlWhere = buildRawScopeConditions({
        scope,
        dateRange,
        dateColumn: "completed_at",
        assigneeColumn: "assigned_to_id",
    });

    const [
        totalTasks,
        taskStatusGroups,
        overdueTasks,
        avgCompletionRows,
        upcomingCallbacks,
        completedCallbacks,
        cancelledCallbacks,
        overdueCallbacks,
        taskWorkload,
        overdueTaskWorkload,
        cbWorkload,
        overdueCbWorkload,
        dailyTaskCompletions,
        dailyCbCompletions,
    ] = await Promise.all([
        prisma.task.count({ where: taskWhere }),
        prisma.task.groupBy({ by: ["status"], where: taskWhere, _count: { _all: true } }),
        prisma.task.count({
            where: {
                ...taskWhere,
                status: { in: ["PENDING", "IN_PROGRESS"] },
                dueAt: { lt: now },
            },
        }),
        prisma.$queryRaw`
            SELECT AVG(TIMESTAMPDIFF(SECOND, created_at, completed_at)) AS avgSeconds
            FROM tasks
            WHERE status = 'COMPLETED' AND completed_at IS NOT NULL AND ${taskSqlWhere}
        `,
        prisma.callFollowUp.count({
            where: { ...cbWhere, status: "PENDING", scheduledAt: { gte: now } },
        }),
        prisma.callFollowUp.count({ where: { ...cbWhere, status: "COMPLETED" } }),
        prisma.callFollowUp.count({ where: { ...cbWhere, status: "CANCELLED" } }),
        prisma.callFollowUp.count({
            where: {
                ...cbWhere,
                OR: [{ status: "OVERDUE" }, { status: "PENDING", scheduledAt: { lt: now } }],
            },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: { ...taskWhere, status: { in: ["PENDING", "IN_PROGRESS"] } },
            _count: { _all: true },
        }),
        prisma.task.groupBy({
            by: ["assignedToId"],
            where: {
                ...taskWhere,
                status: { in: ["PENDING", "IN_PROGRESS"] },
                dueAt: { lt: now },
            },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: ["assignedToId"],
            where: { ...cbWhere, status: { in: ["PENDING", "OVERDUE"] } },
            _count: { _all: true },
        }),
        prisma.callFollowUp.groupBy({
            by: ["assignedToId"],
            where: {
                ...cbWhere,
                OR: [{ status: "OVERDUE" }, { status: "PENDING", scheduledAt: { lt: now } }],
            },
            _count: { _all: true },
        }),
        prisma.$queryRaw`
            SELECT DATE_FORMAT(completed_at, '%Y-%m-%d') AS bucket, COUNT(*) AS cnt
            FROM tasks
            WHERE status = 'COMPLETED' AND completed_at IS NOT NULL AND ${taskSqlWhere}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
        prisma.$queryRaw`
            SELECT DATE_FORMAT(completed_at, '%Y-%m-%d') AS bucket, COUNT(*) AS cnt
            FROM call_follow_ups
            WHERE status = 'COMPLETED' AND completed_at IS NOT NULL AND ${cbSqlWhere}
            GROUP BY bucket
            ORDER BY bucket ASC
        `,
    ]);

    const tMap = new Map(taskStatusGroups.map((g) => [g.status, g._count._all]));
    const completedTasks = tMap.get("COMPLETED") || 0;
    const pendingTasks = tMap.get("PENDING") || 0;
    const inProgressTasks = tMap.get("IN_PROGRESS") || 0;
    const avgSec = Number(avgCompletionRows?.[0]?.avgSeconds || 0);
    const avgTaskCompletionMinutes = avgSec > 0 ? Math.round(avgSec / 60) : 0;

    const empIds = Array.from(
        new Set([
            ...taskWorkload.map((w) => w.assignedToId),
            ...cbWorkload.map((w) => w.assignedToId),
        ])
    );
    const empUsers = empIds.length
        ? await prisma.user.findMany({
              where: { id: { in: empIds } },
              select: { id: true, name: true, email: true },
          })
        : [];
    const twMap = new Map(taskWorkload.map((g) => [g.assignedToId, g._count._all]));
    const towMap = new Map(overdueTaskWorkload.map((g) => [g.assignedToId, g._count._all]));
    const cwMap = new Map(cbWorkload.map((g) => [g.assignedToId, g._count._all]));
    const cowMap = new Map(overdueCbWorkload.map((g) => [g.assignedToId, g._count._all]));

    const employeeWorkload = empUsers
        .map((emp) => ({
            employeeId: emp.id,
            name: emp.name,
            email: emp.email,
            openTasks: twMap.get(emp.id) || 0,
            overdueTasks: towMap.get(emp.id) || 0,
            openCallbacks: cwMap.get(emp.id) || 0,
            overdueCallbacks: cowMap.get(emp.id) || 0,
            totalOpen: (twMap.get(emp.id) || 0) + (cwMap.get(emp.id) || 0),
        }))
        .sort((a, b) => b.totalOpen - a.totalOpen);

    const trendMap = new Map();
    for (const row of dailyTaskCompletions) {
        trendMap.set(row.bucket, {
            date: row.bucket,
            completedTasks: Number(row.cnt),
            completedCallbacks: 0,
        });
    }
    for (const row of dailyCbCompletions) {
        const current = trendMap.get(row.bucket) || {
            date: row.bucket,
            completedTasks: 0,
            completedCallbacks: 0,
        };
        current.completedCallbacks = Number(row.cnt);
        trendMap.set(row.bucket, current);
    }

    const dailyCompletionTrends = Array.from(trendMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
    );

    const totalCallbacks = upcomingCallbacks + completedCallbacks + cancelledCallbacks + overdueCallbacks;

    return {
        dateRange: { preset: dateRange.preset, from: dateRange.from, to: dateRange.to },
        summary: {
            totalTasks,
            completedTasks,
            pendingTasks,
            inProgressTasks,
            overdueTasks,
            completionRate: calcPercentage(completedTasks, totalTasks),
            avgTaskCompletionMinutes,
            upcomingCallbacks,
            completedCallbacks,
            cancelledCallbacks,
            overdueCallbacks,
            combinedCompletionRate: calcPercentage(
                completedTasks + completedCallbacks,
                totalTasks + totalCallbacks
            ),
        },
        employeeWorkload,
        dailyCompletionTrends,
    };
};

module.exports = {
    getOverviewAnalytics,
    getLeadAnalytics,
    getCallAnalytics,
    getEmployeePerformanceAnalytics,
    getEntityComparisonAnalytics,
    getFollowUpAnalytics,
};
