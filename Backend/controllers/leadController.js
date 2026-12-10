const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { parseCsvRows, normalizeHeaderName } = require("../utils/csvParser");
const { ROLES } = require("../utils/userHelpers");
const {
    parsePositiveInt,
    parseOptionalPositiveInt,
    parsePagination,
    parseBooleanFilter,
    requireBooleanField,
    normalizeRequiredString,
    normalizeOptionalString,
    normalizeOptionalEmail,
    ensureValidHierarchy,
} = require("../utils/queryHelpers");
const {
    LEAD_STATUSES,
    LEAD_PRIORITIES,
    LEAD_SOURCES,
    LEAD_ACTIVITY_TYPES,
    VALID_STATUS_SET,
    VALID_PRIORITY_SET,
    VALID_SOURCE_SET,
    LEAD_USER_SAFE_SELECT,
    LEAD_INCLUDE,
    normalizePhone,
    parseLeadEnum,
    parseEstimatedValue,
    generateLeadNumber,
    buildLeadScopeWhere,
    assertLeadAccess,
    resolveAssigneeForScope,
    recordLeadActivity,
    performLeadAssignment,
} = require("../utils/leadHelpers");
const {
    createNotification,
    NOTIFICATION_TYPES,
} = require("../services/notifications/notificationService");

const ALLOWED_SORT_FIELDS = new Set([
    "createdAt",
    "updatedAt",
    "firstName",
    "lastName",
    "estimatedValue",
    "priority",
    "status",
    "leadNumber",
]);

const CSV_HEADER_MAP = Object.freeze({
    firstname: "firstName",
    lastname: "lastName",
    email: "email",
    phone: "phone",
    alternatephone: "alternatePhone",
    altphone: "alternatePhone",
    companyname: "companyName",
    company: "companyName",
    address: "address",
    city: "city",
    state: "state",
    pincode: "pincode",
    source: "source",
    status: "status",
    priority: "priority",
    estimatedvalue: "estimatedValue",
    description: "description",
    notes: "description",
    assignedtoemail: "assignedToEmail",
    assigneeemail: "assignedToEmail",
});

const SAMPLE_CSV_TEMPLATE = [
    "firstName,lastName,phone,email,alternatePhone,companyName,city,state,pincode,source,status,priority,estimatedValue,description,assignedToEmail",
    "Aarav,Sharma,+919876543210,aarav.sharma@example.com,+919876543211,Apex Solutions,Bengaluru,Karnataka,560001,WEBSITE,NEW,HIGH,75000,Interested in enterprise telecalling suite,",
    "Priya,Nair,+919812345678,priya.nair@example.com,,Summit Logistics,Mumbai,Maharashtra,400001,GOOGLE_ADS,CONTACTED,MEDIUM,42000,Requested callback next Tuesday,",
].join("\n");

const serializeLead = (lead) => {
    if (!lead) return null;
    return {
        ...lead,
        estimatedValue:
            lead.estimatedValue !== null && lead.estimatedValue !== undefined
                ? Number(lead.estimatedValue)
                : null,
    };
};

const parseDateBoundary = (value, { endOfDay = false } = {}) => {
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
 * GET /api/leads
 */
const getLeads = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const scopeWhere = buildLeadScopeWhere(req.user);

    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const statusFilter = req.query.status
        ? parseLeadEnum(req.query.status, VALID_STATUS_SET, "status")
        : undefined;
    const priorityFilter = req.query.priority
        ? parseLeadEnum(req.query.priority, VALID_PRIORITY_SET, "priority")
        : undefined;
    const sourceFilter = req.query.source
        ? parseLeadEnum(req.query.source, VALID_SOURCE_SET, "source")
        : undefined;

    const requestedOrgId = parseOptionalPositiveInt(req.query.organizationId, "organizationId");
    const requestedBranchId = parseOptionalPositiveInt(req.query.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(req.query.teamId, "teamId");
    const isArchivedParam = parseBooleanFilter(req.query.isArchived);
    const isArchived = isArchivedParam !== undefined ? isArchivedParam : false;

    if (requestedOrgId && req.user.organizationId !== null && requestedOrgId !== req.user.organizationId) {
        throw new AppError("Access denied. Organization is outside your scope.", 403);
    }
    if (requestedBranchId) {
        if (req.user.role === ROLES.BRANCH_ADMIN || req.user.role === ROLES.TEAM_LEADER || req.user.role === ROLES.EMPLOYEE) {
            if (requestedBranchId !== req.user.branchId) {
                throw new AppError("Access denied. Branch is outside your scope.", 403);
            }
        }
    }
    if (requestedTeamId) {
        if ((req.user.role === ROLES.TEAM_LEADER || req.user.role === ROLES.EMPLOYEE) && requestedTeamId !== req.user.teamId) {
            throw new AppError("Access denied. Team is outside your scope.", 403);
        }
    }

    let assignedFilter;
    if (req.query.assignedToId === "unassigned") {
        if (req.user.role === ROLES.EMPLOYEE) {
            throw new AppError("Access denied. Employees can only view assigned leads.", 403);
        }
        assignedFilter = { assignedToId: null };
    } else if (req.query.assignedToId !== undefined && req.query.assignedToId !== "") {
        const requestedAssigneeId = parsePositiveInt(req.query.assignedToId, "assignedToId");
        if (req.user.role === ROLES.EMPLOYEE && requestedAssigneeId !== req.user.id) {
            throw new AppError("Access denied. Employees can only view their own leads.", 403);
        }
        assignedFilter = { assignedToId: requestedAssigneeId };
    }

    const dateFrom = parseDateBoundary(req.query.dateFrom);
    const dateTo = parseDateBoundary(req.query.dateTo, { endOfDay: true });
    const createdAtFilter =
        dateFrom || dateTo
            ? {
                  createdAt: {
                      ...(dateFrom ? { gte: dateFrom } : {}),
                      ...(dateTo ? { lte: dateTo } : {}),
                  },
              }
            : {};

    const sortBy =
        typeof req.query.sortBy === "string" && ALLOWED_SORT_FIELDS.has(req.query.sortBy)
            ? req.query.sortBy
            : "createdAt";
    const sortOrder = req.query.sortOrder === "asc" ? "asc" : "desc";

    const where = {
        AND: [
            scopeWhere,
            { isArchived },
            ...(statusFilter ? [{ status: statusFilter }] : []),
            ...(priorityFilter ? [{ priority: priorityFilter }] : []),
            ...(sourceFilter ? [{ source: sourceFilter }] : []),
            ...(requestedOrgId ? [{ organizationId: requestedOrgId }] : []),
            ...(requestedBranchId ? [{ branchId: requestedBranchId }] : []),
            ...(requestedTeamId ? [{ teamId: requestedTeamId }] : []),
            ...(assignedFilter ? [assignedFilter] : []),
            ...(createdAtFilter.createdAt ? [createdAtFilter] : []),
            ...(search
                ? [
                      {
                          OR: [
                              { leadNumber: { contains: search } },
                              { firstName: { contains: search } },
                              { lastName: { contains: search } },
                              { phone: { contains: search } },
                              { alternatePhone: { contains: search } },
                              { email: { contains: search } },
                              { companyName: { contains: search } },
                          ],
                      },
                  ]
                : []),
        ],
    };

    const [items, total] = await Promise.all([
        prisma.lead.findMany({
            where,
            include: LEAD_INCLUDE,
            orderBy: { [sortBy]: sortOrder },
            skip,
            take: limit,
        }),
        prisma.lead.count({ where }),
    ]);

    return res.status(200).json({
        success: true,
        data: items.map(serializeLead),
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/leads/:id
 */
const getLeadById = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");

    const lead = await prisma.lead.findUnique({
        where: { id },
        include: {
            ...LEAD_INCLUDE,
            activities: {
                include: {
                    user: { select: LEAD_USER_SAFE_SELECT },
                },
                orderBy: { createdAt: "desc" },
            },
            assignmentHistory: {
                include: {
                    previousAssignedTo: { select: LEAD_USER_SAFE_SELECT },
                    newAssignedTo: { select: LEAD_USER_SAFE_SELECT },
                    assignedBy: { select: LEAD_USER_SAFE_SELECT },
                },
                orderBy: { createdAt: "desc" },
            },
        },
    });

    assertLeadAccess(req.user, lead);

    return res.status(200).json({
        success: true,
        data: serializeLead(lead),
    });
};

/**
 * POST /api/leads
 */
const createLead = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    const firstName = normalizeRequiredString(body.firstName, "First name", 100);
    const lastName = normalizeRequiredString(body.lastName, "Last name", 100);
    const phone = normalizePhone(body.phone, "phone", { required: true });
    const alternatePhone = normalizePhone(body.alternatePhone, "alternatePhone", { required: false });
    const email = normalizeOptionalEmail(body.email, "email");
    const companyName = normalizeOptionalString(body.companyName, "companyName", 150);
    const address = normalizeOptionalString(body.address, "address", 1000);
    const city = normalizeOptionalString(body.city, "city", 100);
    const state = normalizeOptionalString(body.state, "state", 100);
    const pincode = normalizeOptionalString(body.pincode, "pincode", 20);
    const description = normalizeOptionalString(body.description, "description", 2000);
    const source = parseLeadEnum(body.source, VALID_SOURCE_SET, "source", LEAD_SOURCES.OTHER);
    const status = parseLeadEnum(body.status, VALID_STATUS_SET, "status", LEAD_STATUSES.NEW);
    const priority = parseLeadEnum(body.priority, VALID_PRIORITY_SET, "priority", LEAD_PRIORITIES.MEDIUM);
    const estimatedValue = parseEstimatedValue(body.estimatedValue);

    const requestedOrgId = parseOptionalPositiveInt(body.organizationId, "organizationId");
    const requestedBranchId = parseOptionalPositiveInt(body.branchId, "branchId");
    const requestedTeamId = parseOptionalPositiveInt(body.teamId, "teamId");
    const assignedToId = parseOptionalPositiveInt(body.assignedToId, "assignedToId");

    if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (!req.user.branchId || !req.user.organizationId) {
            throw new AppError("Your account is not assigned to an organization and branch.", 403);
        }
        if (requestedOrgId && requestedOrgId !== req.user.organizationId) {
            throw new AppError("Access denied. Cannot create lead in another organization.", 403);
        }
        if (requestedBranchId && requestedBranchId !== req.user.branchId) {
            throw new AppError("Access denied. Cannot create lead in another branch.", 403);
        }
    } else if (req.user.organizationId !== null && requestedOrgId && requestedOrgId !== req.user.organizationId) {
        throw new AppError("Access denied. Cannot create lead in another organization.", 403);
    }

    const createdLead = await prisma.$transaction(async (tx) => {
        let organizationId =
            req.user.role === ROLES.BRANCH_ADMIN
                ? req.user.organizationId
                : requestedOrgId ?? req.user.organizationId;
        let branchId = req.user.role === ROLES.BRANCH_ADMIN ? req.user.branchId : requestedBranchId;
        let teamId = requestedTeamId;
        let assignee = null;

        if (assignedToId) {
            assignee = await resolveAssigneeForScope(tx, {
                actor: req.user,
                assigneeId: assignedToId,
                targetOrgId: organizationId,
                targetBranchId: branchId,
            });
            organizationId = assignee.organizationId;
            branchId = assignee.branchId;
            teamId = assignee.teamId;
        }

        if (!branchId) {
            throw new AppError("branchId is required when creating an unassigned lead.", 400);
        }

        const branch = await tx.branch.findUnique({ where: { id: branchId } });
        if (!branch) {
            throw new AppError("Selected branch was not found.", 404);
        }
        if (!branch.isActive) {
            throw new AppError("Cannot create a lead under an inactive branch.", 400);
        }

        if (req.user.organizationId !== null && branch.organizationId !== req.user.organizationId) {
            throw new AppError("Access denied. Branch belongs to another organization.", 403);
        }

        if (!organizationId) {
            organizationId = branch.organizationId;
        }

        const { organization, team } = await ensureValidHierarchy(tx, {
            organizationId,
            branchId,
            teamId,
        });

        if (organization && !organization.isActive) {
            throw new AppError("Cannot create a lead under an inactive organization.", 400);
        }
        if (team && !team.isActive) {
            throw new AppError("Cannot assign a lead to an inactive team.", 400);
        }

        const leadNumber = await generateLeadNumber(tx);

        const lead = await tx.lead.create({
            data: {
                leadNumber,
                firstName,
                lastName,
                email,
                phone,
                alternatePhone,
                companyName,
                address,
                city,
                state,
                pincode,
                source,
                status,
                priority,
                estimatedValue,
                description,
                organizationId,
                branchId,
                teamId: teamId ?? null,
                assignedToId: assignee ? assignee.id : null,
                createdById: req.user.id,
                isArchived: false,
            },
            include: LEAD_INCLUDE,
        });

        await recordLeadActivity(tx, {
            leadId: lead.id,
            userId: req.user.id,
            activityType: LEAD_ACTIVITY_TYPES.LEAD_CREATED,
            description: `Lead ${lead.leadNumber} created (${firstName} ${lastName}).`,
            newValue: lead.status,
        });

        if (assignee) {
            await tx.leadAssignmentHistory.create({
                data: {
                    leadId: lead.id,
                    previousAssignedToId: null,
                    newAssignedToId: assignee.id,
                    assignedById: req.user.id,
                    reason: "Initial assignment on lead creation",
                },
            });

            await recordLeadActivity(tx, {
                leadId: lead.id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.LEAD_ASSIGNED,
                description: `Lead assigned to ${assignee.name} (${assignee.email}).`,
                newValue: String(assignee.id),
            });

            if (assignee.id !== req.user.id) {
                await createNotification(tx, {
                    recipientId: assignee.id,
                    organizationId: lead.organizationId,
                    branchId: lead.branchId,
                    type: NOTIFICATION_TYPES.LEAD_ASSIGNED,
                    title: `New Lead Assigned: ${lead.leadNumber}`,
                    message: `${req.user.name} assigned new lead ${firstName} ${lastName} (${lead.leadNumber}) to you.`,
                    relatedEntityType: "LEAD",
                    relatedEntityId: lead.id,
                    actionUrl: `/crm/leads/${lead.id}`,
                });
            }
        }

        return lead;
    });

    return res.status(201).json({
        success: true,
        message: "Lead created successfully.",
        data: serializeLead(createdLead),
    });
};

/**
 * PUT /api/leads/:id
 */
const updateLead = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const body = req.body || {};

    const existing = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, existing);

    if (req.user.role === ROLES.EMPLOYEE) {
        const forbidden = ["organizationId", "branchId", "teamId", "assignedToId", "priority", "isArchived"];
        for (const field of forbidden) {
            if (body[field] !== undefined) {
                throw new AppError(`Employees are not permitted to modify ${field}.`, 403);
            }
        }
    } else if (req.user.role === ROLES.BRANCH_ADMIN || req.user.role === ROLES.TEAM_LEADER) {
        if (body.organizationId !== undefined && Number(body.organizationId) !== existing.organizationId) {
            throw new AppError("Access denied. Cannot move lead to another organization.", 403);
        }
        if (body.branchId !== undefined && Number(body.branchId) !== existing.branchId) {
            throw new AppError("Access denied. Cannot move lead to another branch.", 403);
        }
        if (
            req.user.role === ROLES.TEAM_LEADER &&
            body.teamId !== undefined &&
            Number(body.teamId) !== existing.teamId
        ) {
            throw new AppError("Access denied. Team Leaders cannot move leads to another team.", 403);
        }
    }

    const updateData = {};
    const changedFields = [];

    if (body.firstName !== undefined) {
        updateData.firstName = normalizeRequiredString(body.firstName, "First name", 100);
        if (updateData.firstName !== existing.firstName) changedFields.push("firstName");
    }
    if (body.lastName !== undefined) {
        updateData.lastName = normalizeRequiredString(body.lastName, "Last name", 100);
        if (updateData.lastName !== existing.lastName) changedFields.push("lastName");
    }
    if (body.phone !== undefined) {
        updateData.phone = normalizePhone(body.phone, "phone", { required: true });
        if (updateData.phone !== existing.phone) changedFields.push("phone");
    }
    if (body.alternatePhone !== undefined) {
        updateData.alternatePhone = normalizePhone(body.alternatePhone, "alternatePhone", { required: false });
        if (updateData.alternatePhone !== existing.alternatePhone) changedFields.push("alternatePhone");
    }
    if (body.email !== undefined) {
        updateData.email = normalizeOptionalEmail(body.email, "email");
        if (updateData.email !== existing.email) changedFields.push("email");
    }
    if (body.companyName !== undefined) {
        updateData.companyName = normalizeOptionalString(body.companyName, "companyName", 150);
        if (updateData.companyName !== existing.companyName) changedFields.push("companyName");
    }
    if (body.address !== undefined) {
        updateData.address = normalizeOptionalString(body.address, "address", 1000);
        if (updateData.address !== existing.address) changedFields.push("address");
    }
    if (body.city !== undefined) {
        updateData.city = normalizeOptionalString(body.city, "city", 100);
        if (updateData.city !== existing.city) changedFields.push("city");
    }
    if (body.state !== undefined) {
        updateData.state = normalizeOptionalString(body.state, "state", 100);
        if (updateData.state !== existing.state) changedFields.push("state");
    }
    if (body.pincode !== undefined) {
        updateData.pincode = normalizeOptionalString(body.pincode, "pincode", 20);
        if (updateData.pincode !== existing.pincode) changedFields.push("pincode");
    }
    if (body.description !== undefined) {
        updateData.description = normalizeOptionalString(body.description, "description", 2000);
        if (updateData.description !== existing.description) changedFields.push("description");
    }
    if (body.source !== undefined) {
        updateData.source = parseLeadEnum(body.source, VALID_SOURCE_SET, "source");
        if (updateData.source !== existing.source) changedFields.push("source");
    }
    if (body.estimatedValue !== undefined) {
        updateData.estimatedValue = parseEstimatedValue(body.estimatedValue);
        const existingVal = existing.estimatedValue !== null ? Number(existing.estimatedValue) : null;
        if (updateData.estimatedValue !== existingVal) changedFields.push("estimatedValue");
    }

    const nextStatus =
        body.status !== undefined
            ? parseLeadEnum(body.status, VALID_STATUS_SET, "status")
            : existing.status;
    if (body.status !== undefined) {
        updateData.status = nextStatus;
    }

    const nextPriority =
        body.priority !== undefined
            ? parseLeadEnum(body.priority, VALID_PRIORITY_SET, "priority")
            : existing.priority;
    if (body.priority !== undefined) {
        updateData.priority = nextPriority;
    }

    const nextBranchId =
        body.branchId !== undefined
            ? parsePositiveInt(body.branchId, "branchId")
            : existing.branchId;
    const nextTeamId =
        body.teamId !== undefined
            ? parseOptionalPositiveInt(body.teamId, "teamId")
            : existing.teamId;

    const updated = await prisma.$transaction(async (tx) => {
        let nextOrgId = existing.organizationId;

        if (nextBranchId !== existing.branchId) {
            const targetBranch = await tx.branch.findUnique({ where: { id: nextBranchId } });
            if (!targetBranch) {
                throw new AppError("Selected branch was not found.", 404);
            }
            if (req.user.organizationId !== null && targetBranch.organizationId !== req.user.organizationId) {
                throw new AppError("Access denied. Target branch belongs to another organization.", 403);
            }
            nextOrgId = targetBranch.organizationId;
            updateData.organizationId = nextOrgId;
            updateData.branchId = nextBranchId;
            changedFields.push("branchId");
        }

        if (nextTeamId !== existing.teamId) {
            await ensureValidHierarchy(tx, {
                organizationId: nextOrgId,
                branchId: nextBranchId,
                teamId: nextTeamId,
            });
            updateData.teamId = nextTeamId;
            changedFields.push("teamId");
        }

        const saved = await tx.lead.update({
            where: { id },
            data: updateData,
            include: LEAD_INCLUDE,
        });

        if (changedFields.length > 0) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.LEAD_UPDATED,
                description: `Lead details updated (${changedFields.join(", ")}).`,
            });
        }

        if (nextStatus !== existing.status) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.STATUS_CHANGED,
                description: `Status changed from ${existing.status} to ${nextStatus}.`,
                previousValue: existing.status,
                newValue: nextStatus,
            });
        }

        if (nextPriority !== existing.priority) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.PRIORITY_CHANGED,
                description: `Priority changed from ${existing.priority} to ${nextPriority}.`,
                previousValue: existing.priority,
                newValue: nextPriority,
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Lead updated successfully.",
        data: serializeLead(updated),
    });
};

/**
 * PATCH /api/leads/:id/status
 */
const updateLeadStatus = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const status = parseLeadEnum(req.body?.status, VALID_STATUS_SET, "status");
    if (!status) {
        throw new AppError("status is required.", 400);
    }

    const existing = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.lead.update({
            where: { id },
            data: { status },
            include: LEAD_INCLUDE,
        });

        if (status !== existing.status) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.STATUS_CHANGED,
                description: `Status changed from ${existing.status} to ${status}.`,
                previousValue: existing.status,
                newValue: status,
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Lead status updated successfully.",
        data: serializeLead(updated),
    });
};

/**
 * PATCH /api/leads/:id/priority
 */
const updateLeadPriority = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const priority = parseLeadEnum(req.body?.priority, VALID_PRIORITY_SET, "priority");
    if (!priority) {
        throw new AppError("priority is required.", 400);
    }

    const existing = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.lead.update({
            where: { id },
            data: { priority },
            include: LEAD_INCLUDE,
        });

        if (priority !== existing.priority) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.PRIORITY_CHANGED,
                description: `Priority changed from ${existing.priority} to ${priority}.`,
                previousValue: existing.priority,
                newValue: priority,
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Lead priority updated successfully.",
        data: serializeLead(updated),
    });
};

/**
 * PATCH /api/leads/:id/assign
 */
const assignLead = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const assignedToId = parseOptionalPositiveInt(req.body?.assignedToId, "assignedToId");
    const reason = normalizeOptionalString(req.body?.reason, "reason", 500);

    const existing = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        return performLeadAssignment(tx, {
            lead: existing,
            newAssigneeId: assignedToId,
            actor: req.user,
            reason,
        });
    });

    return res.status(200).json({
        success: true,
        message: assignedToId ? "Lead assigned successfully." : "Lead unassigned successfully.",
        data: serializeLead(updated),
    });
};

/**
 * POST /api/leads/bulk-assign
 */
const bulkAssignLeads = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    if (!Array.isArray(body.leadIds) || body.leadIds.length === 0) {
        throw new AppError("leadIds must be a non-empty array of lead IDs.", 400);
    }
    if (body.leadIds.length > 200) {
        throw new AppError("Cannot bulk assign more than 200 leads in a single request.", 400);
    }

    const uniqueLeadIds = [...new Set(body.leadIds.map((item) => parsePositiveInt(item, "leadId")))];
    const assignedToId = parsePositiveInt(body.assignedToId, "assignedToId");
    const reason = normalizeOptionalString(body.reason, "reason", 500) || "Bulk assignment";

    const updatedLeads = await prisma.$transaction(async (tx) => {
        const leads = await tx.lead.findMany({
            where: { id: { in: uniqueLeadIds } },
        });

        if (leads.length !== uniqueLeadIds.length) {
            throw new AppError("One or more selected leads were not found.", 404);
        }

        const results = [];
        for (const lead of leads) {
            assertLeadAccess(req.user, lead);
            const assigned = await performLeadAssignment(tx, {
                lead,
                newAssigneeId: assignedToId,
                actor: req.user,
                reason,
            });
            results.push(assigned);
        }
        return results;
    });

    return res.status(200).json({
        success: true,
        message: `Assigned ${updatedLeads.length} lead(s) successfully.`,
        data: updatedLeads.map(serializeLead),
    });
};

/**
 * PATCH /api/leads/:id/archive
 */
const archiveLead = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const isArchived = requireBooleanField(req.body?.isArchived, "isArchived");

    const existing = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, existing);

    const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.lead.update({
            where: { id },
            data: { isArchived },
            include: LEAD_INCLUDE,
        });

        if (isArchived !== existing.isArchived) {
            await recordLeadActivity(tx, {
                leadId: id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.LEAD_UPDATED,
                description: isArchived ? "Lead archived." : "Lead restored from archive.",
                previousValue: String(existing.isArchived),
                newValue: String(isArchived),
            });
        }

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: isArchived ? "Lead archived successfully." : "Lead restored successfully.",
        data: serializeLead(updated),
    });
};

/**
 * GET /api/leads/:id/activities
 */
const getLeadActivities = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");

    const lead = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, lead);

    const [activities, assignmentHistory] = await Promise.all([
        prisma.leadActivity.findMany({
            where: { leadId: id },
            include: { user: { select: LEAD_USER_SAFE_SELECT } },
            orderBy: { createdAt: "desc" },
        }),
        prisma.leadAssignmentHistory.findMany({
            where: { leadId: id },
            include: {
                previousAssignedTo: { select: LEAD_USER_SAFE_SELECT },
                newAssignedTo: { select: LEAD_USER_SAFE_SELECT },
                assignedBy: { select: LEAD_USER_SAFE_SELECT },
            },
            orderBy: { createdAt: "desc" },
        }),
    ]);

    return res.status(200).json({
        success: true,
        data: {
            activities,
            assignmentHistory,
        },
    });
};

/**
 * POST /api/leads/:id/activities
 */
const addLeadActivity = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "lead id");
    const description = normalizeRequiredString(req.body?.description, "Note / description", 2000);

    const lead = await prisma.lead.findUnique({ where: { id } });
    assertLeadAccess(req.user, lead);

    const activity = await prisma.leadActivity.create({
        data: {
            leadId: id,
            userId: req.user.id,
            activityType: LEAD_ACTIVITY_TYPES.NOTE_ADDED,
            description,
        },
        include: {
            user: { select: LEAD_USER_SAFE_SELECT },
        },
    });

    return res.status(201).json({
        success: true,
        message: "Activity note added successfully.",
        data: activity,
    });
};

/**
 * GET /api/leads/template
 */
const downloadLeadTemplate = (req, res) => {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="my_connect_leads_template.csv"');
    return res.status(200).send(SAMPLE_CSV_TEMPLATE);
};

/**
 * POST /api/leads/import
 */
const importLeads = async (req, res) => {
    const prisma = getPrismaClient();

    let csvText = "";
    if (req.file && req.file.buffer) {
        csvText = req.file.buffer.toString("utf8");
    } else if (typeof req.body?.csvContent === "string") {
        csvText = req.body.csvContent;
    }

    if (!csvText.trim()) {
        throw new AppError("CSV file or csvContent is required.", 400);
    }

    const { headers, rows } = parseCsvRows(csvText);
    if (headers.length === 0 || rows.length === 0) {
        throw new AppError("CSV contains no data rows.", 400);
    }

    if (rows.length > 500) {
        throw new AppError("CSV import is limited to 500 rows per upload.", 400);
    }

    const headerLookup = new Map();
    for (const rawHeader of headers) {
        const canonical = CSV_HEADER_MAP[normalizeHeaderName(rawHeader)];
        if (canonical) {
            headerLookup.set(rawHeader, canonical);
        }
    }

    const presentCanonicalHeaders = new Set(headerLookup.values());
    for (const requiredCol of ["firstName", "lastName", "phone"]) {
        if (!presentCanonicalHeaders.has(requiredCol)) {
            throw new AppError(
                `Missing required CSV column: ${requiredCol}. Required columns: firstName, lastName, phone.`,
                400
            );
        }
    }

    let targetBranchId;
    if (req.user.role === ROLES.BRANCH_ADMIN) {
        if (!req.user.branchId || !req.user.organizationId) {
            throw new AppError("Your account is missing branch assignment.", 403);
        }
        if (req.body?.branchId && Number(req.body.branchId) !== req.user.branchId) {
            throw new AppError("Access denied. Branch Admins can only import leads into their branch.", 403);
        }
        targetBranchId = req.user.branchId;
    } else {
        targetBranchId = parsePositiveInt(req.body?.branchId, "branchId");
    }

    const branch = await prisma.branch.findUnique({ where: { id: targetBranchId } });
    if (!branch) {
        throw new AppError("Selected branch was not found.", 404);
    }
    if (!branch.isActive) {
        throw new AppError("Cannot import leads into an inactive branch.", 400);
    }
    if (req.user.organizationId !== null && branch.organizationId !== req.user.organizationId) {
        throw new AppError("Access denied. Branch belongs to another organization.", 403);
    }

    const existingLeadsInOrg = await prisma.lead.findMany({
        where: { organizationId: branch.organizationId },
        select: { phone: true, email: true },
    });

    const existingPhones = new Set(existingLeadsInOrg.map((l) => l.phone));
    const existingEmails = new Set(existingLeadsInOrg.filter((l) => l.email).map((l) => l.email.toLowerCase()));

    const createdLeads = [];
    const errors = [];

    for (const row of rows) {
        const mapped = {};
        for (const [rawKey, value] of Object.entries(row.raw)) {
            const canonical = headerLookup.get(rawKey);
            if (canonical) {
                mapped[canonical] = value;
            }
        }

        try {
            const firstName = normalizeRequiredString(mapped.firstName, "firstName", 100);
            const lastName = normalizeRequiredString(mapped.lastName, "lastName", 100);
            const phone = normalizePhone(mapped.phone, "phone", { required: true });
            const alternatePhone = normalizePhone(mapped.alternatePhone, "alternatePhone", { required: false });
            const email = normalizeOptionalEmail(mapped.email, "email");
            const companyName = normalizeOptionalString(mapped.companyName, "companyName", 150);
            const address = normalizeOptionalString(mapped.address, "address", 1000);
            const city = normalizeOptionalString(mapped.city, "city", 100);
            const state = normalizeOptionalString(mapped.state, "state", 100);
            const pincode = normalizeOptionalString(mapped.pincode, "pincode", 20);
            const description = normalizeOptionalString(mapped.description, "description", 2000);
            const source = parseLeadEnum(mapped.source, VALID_SOURCE_SET, "source", LEAD_SOURCES.OTHER);
            const status = parseLeadEnum(mapped.status, VALID_STATUS_SET, "status", LEAD_STATUSES.NEW);
            const priority = parseLeadEnum(mapped.priority, VALID_PRIORITY_SET, "priority", LEAD_PRIORITIES.MEDIUM);
            const estimatedValue = parseEstimatedValue(mapped.estimatedValue);
            const assignedToEmail = normalizeOptionalEmail(mapped.assignedToEmail, "assignedToEmail");

            if (existingPhones.has(phone)) {
                throw new AppError(`Duplicate phone number (${phone}) already exists in this organization.`, 409);
            }
            if (email && existingEmails.has(email)) {
                throw new AppError(`Duplicate email (${email}) already exists in this organization.`, 409);
            }

            const created = await prisma.$transaction(async (tx) => {
                let assignee = null;
                if (assignedToEmail) {
                    const candidate = await tx.user.findUnique({
                        where: { email: assignedToEmail },
                        select: { id: true },
                    });
                    if (!candidate) {
                        throw new AppError(`Assignee email not found: ${assignedToEmail}.`, 404);
                    }
                    assignee = await resolveAssigneeForScope(tx, {
                        actor: req.user,
                        assigneeId: candidate.id,
                        targetOrgId: branch.organizationId,
                        targetBranchId: branch.id,
                    });
                }

                const leadNumber = await generateLeadNumber(tx);
                const lead = await tx.lead.create({
                    data: {
                        leadNumber,
                        firstName,
                        lastName,
                        email,
                        phone,
                        alternatePhone,
                        companyName,
                        address,
                        city,
                        state,
                        pincode,
                        source,
                        status,
                        priority,
                        estimatedValue,
                        description,
                        organizationId: branch.organizationId,
                        branchId: branch.id,
                        teamId: assignee ? assignee.teamId : null,
                        assignedToId: assignee ? assignee.id : null,
                        createdById: req.user.id,
                        isArchived: false,
                    },
                    include: LEAD_INCLUDE,
                });

                await recordLeadActivity(tx, {
                    leadId: lead.id,
                    userId: req.user.id,
                    activityType: LEAD_ACTIVITY_TYPES.LEAD_CREATED,
                    description: `Lead ${lead.leadNumber} imported via CSV.`,
                    newValue: lead.status,
                });

                if (assignee) {
                    await tx.leadAssignmentHistory.create({
                        data: {
                            leadId: lead.id,
                            previousAssignedToId: null,
                            newAssignedToId: assignee.id,
                            assignedById: req.user.id,
                            reason: "CSV import assignment",
                        },
                    });

                    await recordLeadActivity(tx, {
                        leadId: lead.id,
                        userId: req.user.id,
                        activityType: LEAD_ACTIVITY_TYPES.LEAD_ASSIGNED,
                        description: `Lead assigned to ${assignee.name} (${assignee.email}) during CSV import.`,
                        newValue: String(assignee.id),
                    });
                }

                return lead;
            });

            existingPhones.add(phone);
            if (email) {
                existingEmails.add(email);
            }
            createdLeads.push(serializeLead(created));
        } catch (err) {
            errors.push({
                row: row.rowNumber,
                message: err.message || "Invalid row data.",
                data: mapped,
            });
        }
    }

    return res.status(200).json({
        success: true,
        message: `Processed ${rows.length} row(s): ${createdLeads.length} imported, ${errors.length} failed.`,
        data: {
            totalRows: rows.length,
            successCount: createdLeads.length,
            failedCount: errors.length,
            createdLeads,
            errors,
        },
    });
};

module.exports = {
    getLeads,
    getLeadById,
    createLead,
    updateLead,
    updateLeadStatus,
    updateLeadPriority,
    assignLead,
    bulkAssignLeads,
    archiveLead,
    getLeadActivities,
    addLeadActivity,
    downloadLeadTemplate,
    importLeads,
};
