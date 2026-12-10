const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES, USER_SAFE_SELECT, hashPassword } = require("../utils/userHelpers");
const { normalizeAndValidateExtension } = require("../utils/callHelpers");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    parseBooleanFilter,
    requireBooleanField,
    normalizeRequiredString,
    normalizeOptionalString,
    normalizeRequiredEmail,
    ensureValidHierarchy,
} = require("../utils/queryHelpers");

const EMPLOYEE_SELECT = {
    ...USER_SAFE_SELECT,
    organization: {
        select: { id: true, name: true, code: true },
    },
    branch: {
        select: { id: true, name: true, code: true },
    },
    team: {
        select: { id: true, name: true, code: true },
    },
};

const VALID_ROLES = new Set(Object.values(ROLES));

const parseRole = (roleValue, defaultRole) => {
    if (roleValue === undefined || roleValue === null || roleValue === "") {
        return defaultRole;
    }
    if (typeof roleValue !== "string" || !VALID_ROLES.has(roleValue)) {
        throw new AppError("Invalid role specified.", 400);
    }
    return roleValue;
};

const assertRoleAssignmentConstraints = (role, { organizationId, branchId, teamId }) => {
    if (role === ROLES.BRANCH_ADMIN) {
        if (!organizationId || !branchId) {
            throw new AppError("BRANCH_ADMIN accounts must be assigned to an organization and branch.", 400);
        }
    }

    if (role === ROLES.TEAM_LEADER || role === ROLES.EMPLOYEE) {
        if (!organizationId || !branchId) {
            throw new AppError(`${role} accounts must be assigned to an organization and branch.`, 400);
        }
    }

    if (teamId !== null && (!organizationId || !branchId)) {
        throw new AppError("Team assignment requires both organizationId and branchId.", 400);
    }
};

const assertEmployeeViewAccess = (actor, target) => {
    if (actor.role === ROLES.EMPLOYEE) {
        if (actor.id !== target.id) {
            throw new AppError("Access denied. You can only view your own profile.", 403);
        }
        return;
    }

    if (actor.role === ROLES.TEAM_LEADER) {
        if (!actor.teamId || target.teamId !== actor.teamId) {
            throw new AppError("Access denied. Employee is outside your assigned team.", 403);
        }
        return;
    }

    if (actor.role === ROLES.BRANCH_ADMIN) {
        if (!actor.branchId || target.branchId !== actor.branchId) {
            throw new AppError("Access denied. Employee is outside your assigned branch.", 403);
        }
        return;
    }

    if (actor.role === ROLES.SUPER_ADMIN && actor.organizationId !== null && target.organizationId !== actor.organizationId) {
        throw new AppError("Access denied. Employee belongs to another organization.", 403);
    }
};

/**
 * GET /api/employees
 */
const getEmployees = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const isActive = parseBooleanFilter(req.query.isActive);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const roleFilter = req.query.role ? parseRole(req.query.role) : undefined;
    const orgFilter = parseOptionalPositiveInt(req.query.organizationId, "organizationId");
    const branchFilter = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const teamFilter = parseOptionalPositiveInt(req.query.teamId, "teamId");

    let scopeWhere = {};

    if (req.user.role === ROLES.TEAM_LEADER) {
        if (teamFilter && teamFilter !== req.user.teamId) {
            throw new AppError("Access denied. Cannot query employees outside your team.", 403);
        }
        scopeWhere = { teamId: req.user.teamId || -1 };
    } else if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (branchFilter && branchFilter !== req.user.branchId) {
            throw new AppError("Access denied. Cannot query employees outside your branch.", 403);
        }
        scopeWhere = {
            branchId: req.user.branchId || -1,
            ...(teamFilter ? { teamId: teamFilter } : {}),
        };
    } else {
        if (req.user.organizationId !== null && orgFilter && orgFilter !== req.user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        scopeWhere = {
            ...(req.user.organizationId !== null
                ? { organizationId: req.user.organizationId }
                : orgFilter
                  ? { organizationId: orgFilter }
                  : {}),
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(teamFilter ? { teamId: teamFilter } : {}),
        };
    }

    const where = {
        ...scopeWhere,
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(isActive !== undefined ? { isActive } : {}),
        ...(search
            ? {
                  OR: [
                      { name: { contains: search } },
                      { email: { contains: search } },
                      { extension: { contains: search } },
                  ],
              }
            : {}),
    };

    const [items, total] = await Promise.all([
        prisma.user.findMany({
            where,
            select: EMPLOYEE_SELECT,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.user.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/employees/:id
 */
const getEmployeeById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "employee id");

    const employee = await prisma.user.findUnique({
        where: { id },
        select: EMPLOYEE_SELECT,
    });

    if (!employee) {
        throw new AppError("Employee not found.", 404);
    }

    assertEmployeeViewAccess(req.user, employee);

    return res.status(200).json({
        success: true,
        data: employee,
    });
};

/**
 * POST /api/employees
 */
const createEmployee = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const name = normalizeRequiredString(body.name, "Name", 100);
    const email = normalizeRequiredEmail(body.email, "email");
    const role = parseRole(body.role, ROLES.EMPLOYEE);
    const extension = normalizeAndValidateExtension(body.extension);

    if (typeof body.password !== "string" || body.password.length < 8) {
        throw new AppError("Password must be at least 8 characters long.", 400);
    }

    let organizationId = parseOptionalPositiveInt(body.organizationId, "organizationId");
    let branchId = parseOptionalPositiveInt(body.branchId, "branchId");
    const teamId = parseOptionalPositiveInt(body.teamId, "teamId");

    if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (!req.user.branchId || !req.user.organizationId) {
            throw new AppError("Your account is missing branch assignment.", 403);
        }
        if (role !== ROLES.TEAM_LEADER && role !== ROLES.EMPLOYEE) {
            throw new AppError("Branch Admins may only create TEAM_LEADER or EMPLOYEE accounts.", 403);
        }
        if (organizationId !== null && organizationId !== req.user.organizationId) {
            throw new AppError("Access denied. Cannot assign user to another organization.", 403);
        }
        if (branchId !== null && branchId !== req.user.branchId) {
            throw new AppError("Access denied. Cannot assign user to another branch.", 403);
        }
        organizationId = req.user.organizationId;
        branchId = req.user.branchId;
    } else if (req.user.organizationId !== null) {
        if (organizationId !== null && organizationId !== req.user.organizationId) {
            throw new AppError("Access denied. Cannot create user in another organization.", 403);
        }
        if (organizationId === null && role !== ROLES.SUPER_ADMIN) {
            organizationId = req.user.organizationId;
        }
    }

    assertRoleAssignmentConstraints(role, { organizationId, branchId, teamId });

    const passwordHash = await hashPassword(body.password);

    const created = await prisma.$transaction(async (tx) => {
        const { organization, branch, team } = await ensureValidHierarchy(tx, {
            organizationId,
            branchId,
            teamId,
        });

        if (organization && !organization.isActive) {
            throw new AppError("Cannot assign employee to an inactive organization.", 400);
        }
        if (branch && !branch.isActive) {
            throw new AppError("Cannot assign employee to an inactive branch.", 400);
        }
        if (team && !team.isActive) {
            throw new AppError("Cannot assign employee to an inactive team.", 400);
        }

        if (extension && organizationId) {
            const dupExt = await tx.user.findFirst({
                where: { organizationId, extension },
                select: { id: true },
            });
            if (dupExt) {
                throw new AppError(`Extension "${extension}" is already assigned within this organization.`, 409);
            }
        }

        return tx.user.create({
            data: {
                name,
                email,
                password: passwordHash,
                role,
                organizationId,
                branchId,
                teamId,
                extension,
                isActive: true,
            },
            select: EMPLOYEE_SELECT,
        });
    });

    return res.status(201).json({
        success: true,
        message: "Employee created successfully.",
        data: created,
    });
};

/**
 * PUT /api/employees/:id
 */
const updateEmployee = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "employee id");

    const existing = await prisma.user.findUnique({
        where: { id },
        select: {
            ...USER_SAFE_SELECT,
            ledTeams: { select: { id: true } },
        },
    });

    if (!existing) {
        throw new AppError("Employee not found.", 404);
    }

    assertEmployeeViewAccess(req.user, existing);

    const body = req.body || {};

    if (req.user.role === ROLES.TEAM_LEADER) {
        if (existing.role !== ROLES.EMPLOYEE) {
            throw new AppError("Team Leaders can only update EMPLOYEE accounts in their team.", 403);
        }
        const forbiddenFields = ["role", "email", "password", "organizationId", "branchId", "teamId", "isActive"];
        for (const field of forbiddenFields) {
            if (body[field] !== undefined) {
                throw new AppError(`Team Leaders are not permitted to modify ${field}.`, 403);
            }
        }
    }

    if (req.user.role === ROLES.BRANCH_ADMIN) {
        const isSelf = existing.id === req.user.id;
        if (!isSelf && (existing.role === ROLES.SUPER_ADMIN || existing.role === ROLES.BRANCH_ADMIN)) {
            throw new AppError("Branch Admins cannot modify administrator accounts.", 403);
        }
        if (body.organizationId !== undefined && Number(body.organizationId) !== existing.organizationId) {
            throw new AppError("Access denied. Cannot change user organization.", 403);
        }
        if (body.branchId !== undefined && Number(body.branchId) !== existing.branchId) {
            throw new AppError("Access denied. Cannot change user branch.", 403);
        }
    }

    const nextRole = body.role !== undefined ? parseRole(body.role) : existing.role;
    if (body.role !== undefined) {
        if (existing.id === req.user.id && nextRole !== existing.role) {
            throw new AppError("You cannot change your own role.", 403);
        }
        if (req.user.role === ROLES.BRANCH_ADMIN && nextRole !== ROLES.TEAM_LEADER && nextRole !== ROLES.EMPLOYEE) {
            throw new AppError("Branch Admins may only assign TEAM_LEADER or EMPLOYEE roles.", 403);
        }
    }

    const nextOrgId =
        body.organizationId !== undefined
            ? parseOptionalPositiveInt(body.organizationId, "organizationId")
            : existing.organizationId;
    const nextBranchId =
        body.branchId !== undefined
            ? parseOptionalPositiveInt(body.branchId, "branchId")
            : existing.branchId;
    const nextTeamId =
        body.teamId !== undefined
            ? parseOptionalPositiveInt(body.teamId, "teamId")
            : existing.teamId;

    if (
        req.user.role === ROLES.SUPER_ADMIN &&
        req.user.organizationId !== null &&
        nextOrgId !== null &&
        nextOrgId !== req.user.organizationId
    ) {
        throw new AppError("Access denied. Cannot assign employee to another organization.", 403);
    }

    assertRoleAssignmentConstraints(nextRole, {
        organizationId: nextOrgId,
        branchId: nextBranchId,
        teamId: nextTeamId,
    });

    let passwordHash;
    if (body.password !== undefined && body.password !== "") {
        if (typeof body.password !== "string" || body.password.length < 8) {
            throw new AppError("Password must be at least 8 characters long.", 400);
        }
        passwordHash = await hashPassword(body.password);
    }

    const nextExtension =
        body.extension !== undefined
            ? normalizeAndValidateExtension(body.extension)
            : existing.extension;

    const updated = await prisma.$transaction(async (tx) => {
        await ensureValidHierarchy(tx, {
            organizationId: nextOrgId,
            branchId: nextBranchId,
            teamId: nextTeamId,
        });

        if (nextExtension && nextOrgId) {
            const dupExt = await tx.user.findFirst({
                where: {
                    organizationId: nextOrgId,
                    extension: nextExtension,
                    id: { not: id },
                },
                select: { id: true },
            });
            if (dupExt) {
                throw new AppError(`Extension "${nextExtension}" is already assigned within this organization.`, 409);
            }
        }

        if (existing.ledTeams.length > 0) {
            if (nextRole !== ROLES.TEAM_LEADER) {
                await tx.team.updateMany({
                    where: { teamLeaderId: id },
                    data: { teamLeaderId: null },
                });
            } else if (nextTeamId !== existing.teamId) {
                await tx.team.updateMany({
                    where: {
                        teamLeaderId: id,
                        ...(nextTeamId ? { id: { not: nextTeamId } } : {}),
                    },
                    data: { teamLeaderId: null },
                });
            }
        }

        return tx.user.update({
            where: { id },
            data: {
                ...(body.name !== undefined ? { name: normalizeRequiredString(body.name, "Name", 100) } : {}),
                ...(body.email !== undefined ? { email: normalizeRequiredEmail(body.email, "email") } : {}),
                ...(body.extension !== undefined ? { extension: nextExtension } : {}),
                ...(passwordHash ? { password: passwordHash } : {}),
                role: nextRole,
                organizationId: nextOrgId,
                branchId: nextBranchId,
                teamId: nextTeamId,
            },
            select: EMPLOYEE_SELECT,
        });
    });

    return res.status(200).json({
        success: true,
        message: "Employee updated successfully.",
        data: updated,
    });
};

/**
 * PATCH /api/employees/:id/status
 */
const updateEmployeeStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "employee id");
    const isActive = requireBooleanField(req.body?.isActive, "isActive");

    const existing = await prisma.user.findUnique({
        where: { id },
        select: USER_SAFE_SELECT,
    });

    if (!existing) {
        throw new AppError("Employee not found.", 404);
    }

    assertEmployeeViewAccess(req.user, existing);

    if (existing.id === req.user.id) {
        throw new AppError("You cannot change your own active status.", 403);
    }

    if (
        req.user.role === ROLES.BRANCH_ADMIN &&
        (existing.role === ROLES.SUPER_ADMIN || existing.role === ROLES.BRANCH_ADMIN)
    ) {
        throw new AppError("Branch Admins cannot change the status of administrator accounts.", 403);
    }

    const updated = await prisma.$transaction(async (tx) => {
        if (!isActive) {
            await tx.team.updateMany({
                where: { teamLeaderId: id },
                data: { teamLeaderId: null },
            });
        }

        return tx.user.update({
            where: { id },
            data: { isActive },
            select: EMPLOYEE_SELECT,
        });
    });

    return res.status(200).json({
        success: true,
        message: `Employee ${isActive ? "activated" : "deactivated"} successfully.`,
        data: updated,
    });
};

/**
 * PATCH /api/employees/:id/assignment
 */
const updateEmployeeAssignment = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "employee id");

    const existing = await prisma.user.findUnique({
        where: { id },
        select: {
            ...USER_SAFE_SELECT,
            ledTeams: { select: { id: true } },
        },
    });

    if (!existing) {
        throw new AppError("Employee not found.", 404);
    }

    assertEmployeeViewAccess(req.user, existing);

    const body = req.body || {};
    let organizationId =
        body.organizationId !== undefined
            ? parseOptionalPositiveInt(body.organizationId, "organizationId")
            : existing.organizationId;
    let branchId =
        body.branchId !== undefined
            ? parseOptionalPositiveInt(body.branchId, "branchId")
            : existing.branchId;
    const teamId =
        body.teamId !== undefined
            ? parseOptionalPositiveInt(body.teamId, "teamId")
            : existing.teamId;

    if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (existing.role === ROLES.SUPER_ADMIN || existing.role === ROLES.BRANCH_ADMIN) {
            throw new AppError("Branch Admins cannot reassign administrator accounts.", 403);
        }
        if (organizationId !== req.user.organizationId || branchId !== req.user.branchId) {
            throw new AppError("Access denied. Branch Admins can only reassign teams within their branch.", 403);
        }
        organizationId = req.user.organizationId;
        branchId = req.user.branchId;
    } else if (
        req.user.role === ROLES.SUPER_ADMIN &&
        req.user.organizationId !== null &&
        organizationId !== null &&
        organizationId !== req.user.organizationId
    ) {
        throw new AppError("Access denied. Cannot assign employee to another organization.", 403);
    }

    assertRoleAssignmentConstraints(existing.role, {
        organizationId,
        branchId,
        teamId,
    });

    const updated = await prisma.$transaction(async (tx) => {
        const { organization, branch, team } = await ensureValidHierarchy(tx, {
            organizationId,
            branchId,
            teamId,
        });

        if (organization && !organization.isActive) {
            throw new AppError("Cannot assign employee to an inactive organization.", 400);
        }
        if (branch && !branch.isActive) {
            throw new AppError("Cannot assign employee to an inactive branch.", 400);
        }
        if (team && !team.isActive) {
            throw new AppError("Cannot assign employee to an inactive team.", 400);
        }

        if (existing.ledTeams.length > 0 && teamId !== existing.teamId) {
            await tx.team.updateMany({
                where: {
                    teamLeaderId: id,
                    ...(teamId ? { id: { not: teamId } } : {}),
                },
                data: { teamLeaderId: null },
            });
        }

        return tx.user.update({
            where: { id },
            data: {
                organizationId,
                branchId,
                teamId,
            },
            select: EMPLOYEE_SELECT,
        });
    });

    return res.status(200).json({
        success: true,
        message: "Employee assignment updated successfully.",
        data: updated,
    });
};

module.exports = {
    getEmployees,
    getEmployeeById,
    createEmployee,
    updateEmployee,
    updateEmployeeStatus,
    updateEmployeeAssignment,
};
