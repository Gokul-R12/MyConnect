const { getPrismaClient } = require("../config/db");
const { ROLES } = require("../utils/userHelpers");

/**
 * Returns database-calculated statistics filtered according to the logged-in user's role and scope.
 * GET /api/dashboard/stats
 */
const getDashboardStats = async (req, res) => {
    const prisma = getPrismaClient();
    const { id: userId, role, organizationId, branchId, teamId } = req.user;

    let orgWhere = null;
    let branchWhere = null;
    let teamWhere = null;
    let userWhere = null;

    if (role === ROLES.SUPER_ADMIN) {
        orgWhere = organizationId !== null ? { id: organizationId } : {};
        branchWhere = organizationId !== null ? { organizationId } : {};
        teamWhere = organizationId !== null ? { organizationId } : {};
        userWhere = organizationId !== null ? { organizationId } : {};
    } else if (role === ROLES.BRANCH_ADMIN) {
        orgWhere = organizationId !== null ? { id: organizationId } : { id: -1 };
        branchWhere = branchId !== null ? { id: branchId } : { id: -1 };
        teamWhere = branchId !== null ? { branchId } : { id: -1 };
        userWhere = branchId !== null ? { branchId } : { id: -1 };
    } else if (role === ROLES.TEAM_LEADER) {
        orgWhere = organizationId !== null ? { id: organizationId } : { id: -1 };
        branchWhere = branchId !== null ? { id: branchId } : { id: -1 };
        teamWhere = teamId !== null ? { id: teamId } : { id: -1 };
        userWhere = teamId !== null ? { teamId } : { id: -1 };
    } else {
        orgWhere = organizationId !== null ? { id: organizationId } : { id: -1 };
        branchWhere = branchId !== null ? { id: branchId } : { id: -1 };
        teamWhere = teamId !== null ? { id: teamId } : { id: -1 };
        userWhere = { id: userId };
    }

    const [
        totalOrganizations,
        totalBranches,
        totalTeams,
        totalEmployees,
        activeEmployees,
        inactiveEmployees,
    ] = await Promise.all([
        prisma.organization.count({ where: orgWhere }),
        prisma.branch.count({ where: branchWhere }),
        prisma.team.count({ where: teamWhere }),
        prisma.user.count({ where: userWhere }),
        prisma.user.count({ where: { ...userWhere, isActive: true } }),
        prisma.user.count({ where: { ...userWhere, isActive: false } }),
    ]);

    return res.status(200).json({
        success: true,
        data: {
            totalOrganizations,
            totalBranches,
            totalTeams,
            totalEmployees,
            activeEmployees,
            inactiveEmployees,
        },
    });
};

module.exports = {
    getDashboardStats,
};
