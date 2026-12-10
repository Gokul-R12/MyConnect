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
    normalizeOptionalString,
    normalizeCode,
    normalizeOptionalEmail,
} = require("../utils/queryHelpers");

const BRANCH_INCLUDE = {
    organization: {
        select: {
            id: true,
            name: true,
            code: true,
            isActive: true,
        },
    },
    _count: {
        select: {
            teams: true,
            users: true,
        },
    },
};

const assertBranchAccess = (user, branch) => {
    if (user.role === ROLES.BRANCH_ADMIN) {
        if (user.branchId !== branch.id || (user.organizationId !== null && user.organizationId !== branch.organizationId)) {
            throw new AppError("Access denied. You can only access your assigned branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.SUPER_ADMIN && user.organizationId !== null && user.organizationId !== branch.organizationId) {
        throw new AppError("Access denied. Branch belongs to another organization.", 403);
    }
};

/**
 * GET /api/branches
 */
const getBranches = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const isActive = parseBooleanFilter(req.query.isActive);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const requestedOrgId = parseOptionalPositiveInt(req.query.organizationId, "organizationId");

    let scopeWhere = {};
    if (req.user.role === ROLES.BRANCH_ADMIN) {
        scopeWhere = {
            id: req.user.branchId || -1,
            ...(req.user.organizationId !== null ? { organizationId: req.user.organizationId } : {}),
        };
    } else if (req.user.organizationId !== null) {
        if (requestedOrgId && requestedOrgId !== req.user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        scopeWhere = { organizationId: req.user.organizationId };
    } else if (requestedOrgId) {
        scopeWhere = { organizationId: requestedOrgId };
    }

    const where = {
        ...scopeWhere,
        ...(isActive !== undefined ? { isActive } : {}),
        ...(search
            ? {
                  OR: [
                      { name: { contains: search } },
                      { code: { contains: search } },
                      { email: { contains: search } },
                  ],
              }
            : {}),
    };

    const [items, total] = await Promise.all([
        prisma.branch.findMany({
            where,
            include: BRANCH_INCLUDE,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.branch.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/branches/:id
 */
const getBranchById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "branch id");

    const branch = await prisma.branch.findUnique({
        where: { id },
        include: {
            ...BRANCH_INCLUDE,
            teams: {
                select: {
                    id: true,
                    name: true,
                    code: true,
                    isActive: true,
                },
                orderBy: { name: "asc" },
            },
        },
    });

    if (!branch) {
        throw new AppError("Branch not found.", 404);
    }

    assertBranchAccess(req.user, branch);

    return res.status(200).json({
        success: true,
        data: branch,
    });
};

/**
 * POST /api/branches
 */
const createBranch = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const organizationId = parsePositiveInt(
        req.user.organizationId !== null ? req.user.organizationId : body.organizationId,
        "organizationId"
    );

    if (
        req.user.organizationId !== null &&
        body.organizationId !== undefined &&
        Number(body.organizationId) !== req.user.organizationId
    ) {
        throw new AppError("Access denied. Cannot create branch in another organization.", 403);
    }

    const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
    if (!organization) {
        throw new AppError("Selected organization was not found.", 404);
    }
    if (!organization.isActive) {
        throw new AppError("Cannot create a branch under an inactive organization.", 400);
    }

    const name = normalizeRequiredString(body.name, "Branch name", 150);
    const code = normalizeCode(body.code, "Branch code");
    const email = normalizeOptionalEmail(body.email, "email");
    const phone = normalizeOptionalString(body.phone, "phone", 30);
    const address = normalizeOptionalString(body.address, "address", 1000);

    const branch = await prisma.branch.create({
        data: {
            name,
            code,
            email,
            phone,
            address,
            organizationId,
            isActive: true,
        },
        include: BRANCH_INCLUDE,
    });

    return res.status(201).json({
        success: true,
        message: "Branch created successfully.",
        data: branch,
    });
};

/**
 * PUT /api/branches/:id
 */
const updateBranch = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "branch id");

    const existing = await prisma.branch.findUnique({
        where: { id },
        include: { _count: { select: { teams: true, users: true } } },
    });

    if (!existing) {
        throw new AppError("Branch not found.", 404);
    }

    assertBranchAccess(req.user, existing);

    const body = req.body || {};
    let nextOrganizationId = existing.organizationId;

    if (body.organizationId !== undefined) {
        const requestedOrgId = parsePositiveInt(body.organizationId, "organizationId");
        if (requestedOrgId !== existing.organizationId) {
            if (req.user.role === ROLES.BRANCH_ADMIN || req.user.organizationId !== null) {
                throw new AppError("Access denied. You cannot reassign a branch to another organization.", 403);
            }
            if (existing._count.teams > 0 || existing._count.users > 0) {
                throw new AppError(
                    "Cannot move branch to another organization while teams or employees are assigned to it.",
                    409
                );
            }
            const targetOrg = await prisma.organization.findUnique({ where: { id: requestedOrgId } });
            if (!targetOrg) {
                throw new AppError("Selected organization was not found.", 404);
            }
            if (!targetOrg.isActive) {
                throw new AppError("Cannot assign branch to an inactive organization.", 400);
            }
            nextOrganizationId = requestedOrgId;
        }
    }

    const data = {
        ...(body.name !== undefined ? { name: normalizeRequiredString(body.name, "Branch name", 150) } : {}),
        ...(body.code !== undefined ? { code: normalizeCode(body.code, "Branch code") } : {}),
        ...(body.email !== undefined ? { email: normalizeOptionalEmail(body.email, "email") } : {}),
        ...(body.phone !== undefined ? { phone: normalizeOptionalString(body.phone, "phone", 30) } : {}),
        ...(body.address !== undefined ? { address: normalizeOptionalString(body.address, "address", 1000) } : {}),
        organizationId: nextOrganizationId,
    };

    const updated = await prisma.branch.update({
        where: { id },
        data,
        include: BRANCH_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: "Branch updated successfully.",
        data: updated,
    });
};

/**
 * PATCH /api/branches/:id/status
 */
const updateBranchStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "branch id");
    const isActive = requireBooleanField(req.body?.isActive, "isActive");

    const existing = await prisma.branch.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Branch not found.", 404);
    }

    assertBranchAccess(req.user, existing);

    const updated = await prisma.branch.update({
        where: { id },
        data: { isActive },
        include: BRANCH_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: `Branch ${isActive ? "activated" : "deactivated"} successfully.`,
        data: updated,
    });
};

module.exports = {
    getBranches,
    getBranchById,
    createBranch,
    updateBranch,
    updateBranchStatus,
};
