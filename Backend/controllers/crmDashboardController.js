const { getPrismaClient } = require("../config/db");
const { ROLES } = require("../utils/userHelpers");
const {
    LEAD_STATUSES,
    LEAD_USER_SAFE_SELECT,
    buildLeadScopeWhere,
} = require("../utils/leadHelpers");

const ORDERED_STATUSES = [
    LEAD_STATUSES.NEW,
    LEAD_STATUSES.CONTACTED,
    LEAD_STATUSES.INTERESTED,
    LEAD_STATUSES.FOLLOW_UP,
    LEAD_STATUSES.CONVERTED,
    LEAD_STATUSES.LOST,
];

/**
 * Returns role-scoped CRM dashboard analytics from MySQL via Prisma.
 * GET /api/crm/dashboard
 */
const getCrmDashboard = async (req, res) => {
    const prisma = getPrismaClient();
    const scopeWhere = buildLeadScopeWhere(req.user);
    const activeLeadWhere = {
        ...scopeWhere,
        isArchived: false,
    };

    const [
        totalLeads,
        unassignedLeads,
        statusGroups,
        branchGroups,
        branchConvertedGroups,
        employeeGroups,
        employeeConvertedGroups,
        recentActivities,
    ] = await Promise.all([
        prisma.lead.count({ where: activeLeadWhere }),
        prisma.lead.count({ where: { ...activeLeadWhere, assignedToId: null } }),
        prisma.lead.groupBy({
            by: ["status"],
            where: activeLeadWhere,
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["branchId"],
            where: activeLeadWhere,
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["branchId"],
            where: { ...activeLeadWhere, status: LEAD_STATUSES.CONVERTED },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: { ...activeLeadWhere, assignedToId: { not: null } },
            _count: { _all: true },
        }),
        prisma.lead.groupBy({
            by: ["assignedToId"],
            where: {
                ...activeLeadWhere,
                assignedToId: { not: null },
                status: LEAD_STATUSES.CONVERTED,
            },
            _count: { _all: true },
        }),
        prisma.leadActivity.findMany({
            where: {
                lead: activeLeadWhere,
            },
            include: {
                user: { select: LEAD_USER_SAFE_SELECT },
                lead: {
                    select: {
                        id: true,
                        leadNumber: true,
                        firstName: true,
                        lastName: true,
                        status: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            take: 15,
        }),
    ]);

    const statusCountMap = new Map(statusGroups.map((g) => [g.status, g._count._all]));

    const summary = {
        totalLeads,
        newLeads: statusCountMap.get(LEAD_STATUSES.NEW) || 0,
        contactedLeads: statusCountMap.get(LEAD_STATUSES.CONTACTED) || 0,
        interestedLeads: statusCountMap.get(LEAD_STATUSES.INTERESTED) || 0,
        followUpLeads: statusCountMap.get(LEAD_STATUSES.FOLLOW_UP) || 0,
        convertedLeads: statusCountMap.get(LEAD_STATUSES.CONVERTED) || 0,
        lostLeads: statusCountMap.get(LEAD_STATUSES.LOST) || 0,
        unassignedLeads,
    };

    const statusDistribution = ORDERED_STATUSES.map((status) => ({
        status,
        count: statusCountMap.get(status) || 0,
    }));

    const branchIds = branchGroups.map((b) => b.branchId);
    const branches = branchIds.length
        ? await prisma.branch.findMany({
              where: { id: { in: branchIds } },
              select: { id: true, name: true, code: true },
          })
        : [];
    const branchMap = new Map(branches.map((b) => [b.id, b]));
    const branchConvertedMap = new Map(
        branchConvertedGroups.map((b) => [b.branchId, b._count._all])
    );

    const branchPerformance = branchGroups
        .map((group) => {
            const branch = branchMap.get(group.branchId);
            const total = group._count._all;
            const converted = branchConvertedMap.get(group.branchId) || 0;
            return {
                branchId: group.branchId,
                branchName: branch?.name || `Branch #${group.branchId}`,
                branchCode: branch?.code || "",
                totalLeads: total,
                convertedLeads: converted,
                conversionRate: total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0,
            };
        })
        .sort((a, b) => b.totalLeads - a.totalLeads);

    const employeeIds = employeeGroups.map((e) => e.assignedToId).filter(Boolean);
    const employees =
        employeeIds.length && req.user.role !== ROLES.EMPLOYEE
            ? await prisma.user.findMany({
                  where: { id: { in: employeeIds } },
                  select: { id: true, name: true, email: true, role: true },
              })
            : employeeIds.length
              ? await prisma.user.findMany({
                    where: { id: req.user.id },
                    select: { id: true, name: true, email: true, role: true },
                })
              : [];

    const empMap = new Map(employees.map((e) => [e.id, e]));
    const empConvertedMap = new Map(
        employeeConvertedGroups.map((e) => [e.assignedToId, e._count._all])
    );

    const employeePerformance = employeeGroups
        .map((group) => {
            const emp = empMap.get(group.assignedToId);
            if (!emp) return null;
            const total = group._count._all;
            const converted = empConvertedMap.get(group.assignedToId) || 0;
            return {
                userId: emp.id,
                name: emp.name,
                email: emp.email,
                role: emp.role,
                totalLeads: total,
                convertedLeads: converted,
                conversionRate: total > 0 ? Number(((converted / total) * 100).toFixed(1)) : 0,
            };
        })
        .filter(Boolean)
        .sort((a, b) => b.totalLeads - a.totalLeads);

    return res.status(200).json({
        success: true,
        data: {
            summary,
            statusDistribution,
            branchPerformance,
            employeePerformance,
            recentActivities,
        },
    });
};

module.exports = {
    getCrmDashboard,
};
