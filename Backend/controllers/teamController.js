const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    parseBooleanFilter,
    requireBooleanField,
    normalizeRequiredString,
    normalizeCode,
} = require("../utils/queryHelpers");

const TEAM_INCLUDE = {
    organization: {
        select: { id: true, name: true, code: true },
    },
    branch: {
        select: { id: true, name: true, code: true, isActive: true },
    },
    teamLeader: {
        select: { id: true, name: true, email: true, role: true, isActive: true },
    },
    _count: {
        select: { members: true },
    },
};

const assertTeamAccess = (user, team) => {
    if (user.role === ROLES.TEAM_LEADER) {
        if (user.teamId !== team.id) {
            throw new AppError("Access denied. You can only access your assigned team.", 403);
        }
        return;
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (user.branchId !== team.branchId) {
            throw new AppError("Access denied. Team belongs to another branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.SUPER_ADMIN && user.organizationId !== null && user.organizationId !== team.organizationId) {
        throw new AppError("Access denied. Team belongs to another organization.", 403);
    }
};

/**
 * Validates that a candidate leader exists, is active, holds TEAM_LEADER role,
 * and belongs to the same organization and branch as the team.
 */
const validateTeamLeaderCandidate = async (tx, teamLeaderId, { organizationId, branchId }) => {
    const leader = await tx.user.findUnique({
        where: { id: teamLeaderId },
        select: {
            id: true,
            name: true,
            role: true,
            isActive: true,
            organizationId: true,
            branchId: true,
        },
    });

    if (!leader) {
        throw new AppError("Selected team leader was not found.", 404);
    }
    if (leader.role !== ROLES.TEAM_LEADER) {
        throw new AppError("Assigned team leader must have the TEAM_LEADER role.", 400);
    }
    if (!leader.isActive) {
        throw new AppError("Cannot assign an inactive user as team leader.", 400);
    }
    if (leader.organizationId !== organizationId || leader.branchId !== branchId) {
        throw new AppError(
            "Team leader must belong to the same organization and branch as the team.",
            400
        );
    }

    return leader;
};

/**
 * GET /api/teams
 */
const getTeams = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const isActive = parseBooleanFilter(req.query.isActive);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const requestedOrgId = parseOptionalPositiveInt(req.query.organizationId, "organizationId");
    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");

    let scopeWhere = {};
    if (req.user.role === ROLES.TEAM_LEADER) {
        scopeWhere = { id: req.user.teamId || -1 };
    } else if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (requestedBranchId && requestedBranchId !== req.user.branchId) {
            throw new AppError("Access denied. Cannot query teams in another branch.", 403);
        }
        scopeWhere = {
            branchId: req.user.branchId || -1,
            ...(req.user.organizationId !== null ? { organizationId: req.user.organizationId } : {}),
        };
    } else {
        if (req.user.organizationId !== null && requestedOrgId && requestedOrgId !== req.user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        scopeWhere = {
            ...(req.user.organizationId !== null
                ? { organizationId: req.user.organizationId }
                : requestedOrgId
                  ? { organizationId: requestedOrgId }
                  : {}),
            ...(requestedBranchId ? { branchId: requestedBranchId } : {}),
        };
    }

    const where = {
        ...scopeWhere,
        ...(isActive !== undefined ? { isActive } : {}),
        ...(search
            ? {
                  OR: [{ name: { contains: search } }, { code: { contains: search } }],
              }
            : {}),
    };

    const [items, total] = await Promise.all([
        prisma.team.findMany({
            where,
            include: TEAM_INCLUDE,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.team.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/teams/:id
 */
const getTeamById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "team id");

    const team = await prisma.team.findUnique({
        where: { id },
        include: {
            ...TEAM_INCLUDE,
            members: {
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    extension: true,
                    isActive: true,
                },
                orderBy: { name: "asc" },
            },
        },
    });

    if (!team) {
        throw new AppError("Team not found.", 404);
    }

    assertTeamAccess(req.user, team);

    return res.status(200).json({
        success: true,
        data: team,
    });
};

/**
 * POST /api/teams
 */
const createTeam = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const name = normalizeRequiredString(body.name, "Team name", 150);
    const code = normalizeCode(body.code, "Team code");
    const teamLeaderId = parseOptionalPositiveInt(body.teamLeaderId, "teamLeaderId");

    let branchId;
    if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (!req.user.branchId) {
            throw new AppError("Your account is not assigned to a branch.", 403);
        }
        if (body.branchId !== undefined && Number(body.branchId) !== req.user.branchId) {
            throw new AppError("Access denied. Cannot create a team in another branch.", 403);
        }
        branchId = req.user.branchId;
    } else {
        branchId = parsePositiveInt(body.branchId, "branchId");
    }

    const branch = await prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) {
        throw new AppError("Selected branch was not found.", 404);
    }
    if (!branch.isActive) {
        throw new AppError("Cannot create a team under an inactive branch.", 400);
    }
    if (req.user.organizationId !== null && branch.organizationId !== req.user.organizationId) {
        throw new AppError("Access denied. Branch belongs to another organization.", 403);
    }

    if (body.organizationId !== undefined && body.organizationId !== null && body.organizationId !== "") {
        const providedOrgId = parsePositiveInt(body.organizationId, "organizationId");
        if (providedOrgId !== branch.organizationId) {
            throw new AppError("Team organizationId must match the selected branch's organization.", 400);
        }
    }

    const createdTeam = await prisma.$transaction(async (tx) => {
        if (teamLeaderId) {
            await validateTeamLeaderCandidate(tx, teamLeaderId, {
                organizationId: branch.organizationId,
                branchId: branch.id,
            });
            await tx.team.updateMany({
                where: { teamLeaderId },
                data: { teamLeaderId: null },
            });
        }

        const team = await tx.team.create({
            data: {
                name,
                code,
                branchId: branch.id,
                organizationId: branch.organizationId,
                teamLeaderId: teamLeaderId || null,
                isActive: true,
            },
        });

        if (teamLeaderId) {
            await tx.user.update({
                where: { id: teamLeaderId },
                data: { teamId: team.id },
            });
        }

        return tx.team.findUnique({
            where: { id: team.id },
            include: TEAM_INCLUDE,
        });
    });

    return res.status(201).json({
        success: true,
        message: "Team created successfully.",
        data: createdTeam,
    });
};

/**
 * PUT /api/teams/:id
 */
const updateTeam = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "team id");

    const existing = await prisma.team.findUnique({
        where: { id },
        include: { _count: { select: { members: true } } },
    });

    if (!existing) {
        throw new AppError("Team not found.", 404);
    }

    assertTeamAccess(req.user, existing);

    const body = req.body || {};
    let nextBranchId = existing.branchId;
    let nextOrganizationId = existing.organizationId;

    if (body.branchId !== undefined) {
        const requestedBranchId = parsePositiveInt(body.branchId, "branchId");
        if (requestedBranchId !== existing.branchId) {
            if (req.user.role === ROLES.BRANCH_ADMIN) {
                throw new AppError("Access denied. Cannot move a team to another branch.", 403);
            }
            if (existing._count.members > 0) {
                throw new AppError(
                    "Cannot move team to another branch while employees are assigned to it.",
                    409
                );
            }
            const targetBranch = await prisma.branch.findUnique({ where: { id: requestedBranchId } });
            if (!targetBranch) {
                throw new AppError("Selected branch was not found.", 404);
            }
            if (!targetBranch.isActive) {
                throw new AppError("Cannot move team to an inactive branch.", 400);
            }
            if (req.user.organizationId !== null && targetBranch.organizationId !== req.user.organizationId) {
                throw new AppError("Access denied. Target branch belongs to another organization.", 403);
            }
            nextBranchId = targetBranch.id;
            nextOrganizationId = targetBranch.organizationId;
        }
    }

    if (body.organizationId !== undefined && Number(body.organizationId) !== nextOrganizationId) {
        throw new AppError("Team organizationId must match its branch's organization.", 400);
    }

    const hasLeaderUpdate = body.teamLeaderId !== undefined;
    const nextLeaderId = hasLeaderUpdate
        ? parseOptionalPositiveInt(body.teamLeaderId, "teamLeaderId")
        : existing.teamLeaderId;

    const updatedTeam = await prisma.$transaction(async (tx) => {
        if (nextLeaderId) {
            await validateTeamLeaderCandidate(tx, nextLeaderId, {
                organizationId: nextOrganizationId,
                branchId: nextBranchId,
            });
            if (hasLeaderUpdate) {
                await tx.team.updateMany({
                    where: { teamLeaderId: nextLeaderId, id: { not: id } },
                    data: { teamLeaderId: null },
                });
            }
        }

        const data = {
            ...(body.name !== undefined ? { name: normalizeRequiredString(body.name, "Team name", 150) } : {}),
            ...(body.code !== undefined ? { code: normalizeCode(body.code, "Team code") } : {}),
            branchId: nextBranchId,
            organizationId: nextOrganizationId,
            ...(hasLeaderUpdate ? { teamLeaderId: nextLeaderId } : {}),
        };

        await tx.team.update({
            where: { id },
            data,
        });

        if (hasLeaderUpdate && nextLeaderId) {
            await tx.user.update({
                where: { id: nextLeaderId },
                data: { teamId: id },
            });
        }

        return tx.team.findUnique({
            where: { id },
            include: TEAM_INCLUDE,
        });
    });

    return res.status(200).json({
        success: true,
        message: "Team updated successfully.",
        data: updatedTeam,
    });
};

/**
 * PATCH /api/teams/:id/status
 */
const updateTeamStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "team id");
    const isActive = requireBooleanField(req.body?.isActive, "isActive");

    const existing = await prisma.team.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Team not found.", 404);
    }

    assertTeamAccess(req.user, existing);

    const updated = await prisma.team.update({
        where: { id },
        data: { isActive },
        include: TEAM_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: `Team ${isActive ? "activated" : "deactivated"} successfully.`,
        data: updated,
    });
};

/**
 * PATCH /api/teams/:id/leader
 */
const assignTeamLeader = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "team id");
    const teamLeaderId = parseOptionalPositiveInt(req.body?.teamLeaderId, "teamLeaderId");

    const existing = await prisma.team.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Team not found.", 404);
    }

    assertTeamAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        if (teamLeaderId !== null) {
            await validateTeamLeaderCandidate(tx, teamLeaderId, {
                organizationId: existing.organizationId,
                branchId: existing.branchId,
            });
            await tx.team.updateMany({
                where: { teamLeaderId, id: { not: id } },
                data: { teamLeaderId: null },
            });
        }

        await tx.team.update({
            where: { id },
            data: { teamLeaderId },
        });

        if (teamLeaderId !== null) {
            await tx.user.update({
                where: { id: teamLeaderId },
                data: { teamId: id },
            });
        }

        return tx.team.findUnique({
            where: { id },
            include: TEAM_INCLUDE,
        });
    });

    return res.status(200).json({
        success: true,
        message: teamLeaderId
            ? "Team leader assigned successfully."
            : "Team leader unassigned successfully.",
        data: updated,
    });
};

module.exports = {
    getTeams,
    getTeamById,
    createTeam,
    updateTeam,
    updateTeamStatus,
    assignTeamLeader,
};
