const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const {
    parsePositiveInt,
    parsePagination,
    parseBooleanFilter,
    requireBooleanField,
    normalizeRequiredString,
    normalizeOptionalString,
    normalizeCode,
    normalizeOptionalEmail,
} = require("../utils/queryHelpers");

const ORG_COUNT_INCLUDE = {
    _count: {
        select: {
            branches: true,
            teams: true,
            users: true,
        },
    },
};

const assertOrgAccess = (user, organizationId) => {
    if (user.organizationId !== null && user.organizationId !== organizationId) {
        throw new AppError("Access denied. Organization is outside your scope.", 403);
    }
};

/**
 * GET /api/organizations
 */
const getOrganizations = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const isActive = parseBooleanFilter(req.query.isActive);
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";

    const where = {
        ...(req.user.organizationId !== null ? { id: req.user.organizationId } : {}),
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
        prisma.organization.findMany({
            where,
            include: ORG_COUNT_INCLUDE,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.organization.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/organizations/:id
 */
const getOrganizationById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "organization id");
    assertOrgAccess(req.user, id);

    const organization = await prisma.organization.findUnique({
        where: { id },
        include: {
            ...ORG_COUNT_INCLUDE,
            branches: {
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

    if (!organization) {
        throw new AppError("Organization not found.", 404);
    }

    return res.status(200).json({
        success: true,
        data: organization,
    });
};

/**
 * POST /api/organizations
 */
const createOrganization = async (req, res) => {
    if (req.user.organizationId !== null) {
        throw new AppError("Access denied. Scoped administrators cannot create new organizations.", 403);
    }

    const prisma = getPrismaClient();
    const body = req.body || {};

    const name = normalizeRequiredString(body.name, "Organization name", 150);
    const code = normalizeCode(body.code, "Organization code");
    const email = normalizeOptionalEmail(body.email, "email");
    const phone = normalizeOptionalString(body.phone, "phone", 30);
    const address = normalizeOptionalString(body.address, "address", 1000);

    const organization = await prisma.organization.create({
        data: {
            name,
            code,
            email,
            phone,
            address,
            isActive: true,
        },
        include: ORG_COUNT_INCLUDE,
    });

    return res.status(201).json({
        success: true,
        message: "Organization created successfully.",
        data: organization,
    });
};

/**
 * PUT /api/organizations/:id
 */
const updateOrganization = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "organization id");
    assertOrgAccess(req.user, id);

    const existing = await prisma.organization.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Organization not found.", 404);
    }

    const body = req.body || {};
    const data = {
        ...(body.name !== undefined ? { name: normalizeRequiredString(body.name, "Organization name", 150) } : {}),
        ...(body.code !== undefined ? { code: normalizeCode(body.code, "Organization code") } : {}),
        ...(body.email !== undefined ? { email: normalizeOptionalEmail(body.email, "email") } : {}),
        ...(body.phone !== undefined ? { phone: normalizeOptionalString(body.phone, "phone", 30) } : {}),
        ...(body.address !== undefined ? { address: normalizeOptionalString(body.address, "address", 1000) } : {}),
    };

    const updated = await prisma.organization.update({
        where: { id },
        data,
        include: ORG_COUNT_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: "Organization updated successfully.",
        data: updated,
    });
};

/**
 * PATCH /api/organizations/:id/status
 */
const updateOrganizationStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "organization id");
    assertOrgAccess(req.user, id);

    const isActive = requireBooleanField(req.body?.isActive, "isActive");

    const existing = await prisma.organization.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Organization not found.", 404);
    }

    const updated = await prisma.organization.update({
        where: { id },
        data: { isActive },
        include: ORG_COUNT_INCLUDE,
    });

    return res.status(200).json({
        success: true,
        message: `Organization ${isActive ? "activated" : "deactivated"} successfully.`,
        data: updated,
    });
};

module.exports = {
    getOrganizations,
    getOrganizationById,
    createOrganization,
    updateOrganization,
    updateOrganizationStatus,
};
