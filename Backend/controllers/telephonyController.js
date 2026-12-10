const { TelephonyRoutingStrategy } = require("@prisma/client");
const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const { parseOptionalPositiveInt, normalizeOptionalString } = require("../utils/queryHelpers");
const { normalizePhone, assertLeadAccess, recordLeadActivity, LEAD_ACTIVITY_TYPES } = require("../utils/leadHelpers");
const {
    CALL_DIRECTIONS,
    CALL_SOURCES,
    CALL_STATUSES,
    CALL_INCLUDE,
    generateCallNumber,
    serializeCall,
} = require("../utils/callHelpers");
const {
    getTelephonyProvider,
    getProviderReadinessSummary,
} = require("../services/telephony/telephonyProvider");

const VALID_ROUTING_STRATEGIES = new Set(Object.values(TelephonyRoutingStrategy));
const SUPPORTED_PROVIDERS = new Set(["twilio", "exotel", "generic"]);

const resolveOrgIdForTelephony = (user, queryOrBody = {}) => {
    const requestedOrgId = parseOptionalPositiveInt(queryOrBody.organizationId, "organizationId");
    if (user.role === ROLES.SUPER_ADMIN && user.organizationId === null) {
        return requestedOrgId || null;
    }
    if (!user.organizationId) {
        throw new AppError("Account is missing organization scope.", 403);
    }
    if (requestedOrgId && requestedOrgId !== user.organizationId) {
        throw new AppError("Access denied. Organization is outside your scope.", 403);
    }
    return user.organizationId;
};

/**
 * GET /api/telephony/config
 */
const getTelephonyConfig = async (req, res) => {
    const prisma = getPrismaClient();
    const orgId = resolveOrgIdForTelephony(req.user, req.query);

    let config = null;
    if (orgId) {
        config = await prisma.telephonyConfig.findUnique({
            where: { organizationId: orgId },
            include: { organization: { select: { id: true, name: true, code: true } } },
        });
    } else {
        config = await prisma.telephonyConfig.findFirst({
            orderBy: { id: "asc" },
            include: { organization: { select: { id: true, name: true, code: true } } },
        });
    }

    return res.status(200).json({
        success: true,
        data: {
            config,
            providers: getProviderReadinessSummary(),
        },
    });
};

/**
 * PUT /api/telephony/config
 * SUPER_ADMIN only. Configures centralized provider selection and two central virtual numbers.
 */
const upsertTelephonyConfig = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    let organizationId = resolveOrgIdForTelephony(req.user, body);
    if (!organizationId) {
        const firstOrg = await prisma.organization.findFirst({
            where: { isActive: true },
            orderBy: { id: "asc" },
            select: { id: true },
        });
        if (!firstOrg) {
            throw new AppError("Create an active organization before configuring telephony.", 400);
        }
        organizationId = firstOrg.id;
    }

    const org = await prisma.organization.findUnique({
        where: { id: organizationId },
        select: { id: true, isActive: true },
    });
    if (!org || !org.isActive) {
        throw new AppError("Selected organization was not found or is inactive.", 404);
    }

    const provider = String(body.provider || "twilio").trim().toLowerCase();
    if (!SUPPORTED_PROVIDERS.has(provider)) {
        throw new AppError("provider must be one of: twilio, exotel, generic.", 400);
    }

    const primaryVirtualNumber = normalizePhone(body.primaryVirtualNumber, "primaryVirtualNumber", {
        required: true,
    });
    const secondaryVirtualNumber = body.secondaryVirtualNumber
        ? normalizePhone(body.secondaryVirtualNumber, "secondaryVirtualNumber", { required: false })
        : null;

    if (secondaryVirtualNumber && secondaryVirtualNumber === primaryVirtualNumber) {
        throw new AppError("Secondary virtual number must differ from primary virtual number.", 400);
    }

    const routingStrategy = String(body.routingStrategy || "LEAD_OWNER_FIRST").trim().toUpperCase();
    if (!VALID_ROUTING_STRATEGIES.has(routingStrategy)) {
        throw new AppError("Invalid routingStrategy.", 400);
    }

    const recordingEnabled = body.recordingEnabled === undefined ? true : Boolean(body.recordingEnabled);
    const autoDispositionEnabled =
        body.autoDispositionEnabled === undefined ? true : Boolean(body.autoDispositionEnabled);
    const defaultCallbackMinutes = parseOptionalPositiveInt(
        body.defaultCallbackMinutes,
        "defaultCallbackMinutes"
    ) || 60;
    const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

    const saved = await prisma.telephonyConfig.upsert({
        where: { organizationId },
        create: {
            organizationId,
            provider,
            primaryVirtualNumber,
            secondaryVirtualNumber,
            routingStrategy,
            recordingEnabled,
            autoDispositionEnabled,
            defaultCallbackMinutes,
            isActive,
        },
        update: {
            provider,
            primaryVirtualNumber,
            secondaryVirtualNumber,
            routingStrategy,
            recordingEnabled,
            autoDispositionEnabled,
            defaultCallbackMinutes,
            isActive,
        },
        include: { organization: { select: { id: true, name: true, code: true } } },
    });

    return res.status(200).json({
        success: true,
        message: "Telephony configuration saved.",
        data: {
            config: saved,
            providers: getProviderReadinessSummary(),
        },
    });
};

/**
 * GET /api/telephony/extensions
 * Returns active colleagues & extensions inside the caller's organization/branch scope for call transfers.
 */
const listExtensions = async (req, res) => {
    const prisma = getPrismaClient();
    const orgId = resolveOrgIdForTelephony(req.user, req.query);

    const where = {
        isActive: true,
        ...(orgId ? { organizationId: orgId } : {}),
        ...(req.user.role === ROLES.BRANCH_ADMIN && req.user.branchId
            ? { branchId: req.user.branchId }
            : {}),
        ...(req.user.role === ROLES.TEAM_LEADER && req.user.teamId
            ? { teamId: req.user.teamId }
            : {}),
    };

    const employees = await prisma.user.findMany({
        where,
        orderBy: { name: "asc" },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            extension: true,
            branchId: true,
            teamId: true,
            branch: { select: { id: true, name: true } },
            team: { select: { id: true, name: true } },
        },
    });

    return res.status(200).json({
        success: true,
        data: employees,
    });
};

/**
 * POST /api/telephony/dial
 * Initiates a live outbound provider call using the organization's central virtual number.
 * Refuses to fabricate calls when provider credentials are missing (503).
 */
const initiateOutboundDial = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    if (!req.user.organizationId || !req.user.branchId) {
        throw new AppError("Your account must belong to an organization and branch to initiate outbound calls.", 403);
    }

    const leadId = parseOptionalPositiveInt(body.leadId, "leadId");
    let lead = null;
    if (leadId) {
        lead = await prisma.lead.findUnique({
            where: { id: leadId },
            select: {
                id: true,
                leadNumber: true,
                phone: true,
                organizationId: true,
                branchId: true,
                teamId: true,
                assignedToId: true,
                isArchived: true,
            },
        });
        assertLeadAccess(req.user, lead);
    }

    const rawPhone = body.phoneNumber || (lead ? lead.phone : null);
    const toNumber = normalizePhone(rawPhone, "phoneNumber", { required: true });

    const config = await prisma.telephonyConfig.findUnique({
        where: { organizationId: req.user.organizationId },
    });
    if (!config || !config.isActive) {
        throw new AppError(
            "Organization telephony is not configured or is disabled. Configure virtual numbers in Telephony Settings.",
            503
        );
    }

    const useSecondary = body.virtualNumberSlot === "secondary";
    const virtualNumber =
        useSecondary && config.secondaryVirtualNumber
            ? config.secondaryVirtualNumber
            : config.primaryVirtualNumber;

    const provider = getTelephonyProvider(config.provider);
    const callbackUrl = process.env.PUBLIC_API_BASE_URL
        ? `${process.env.PUBLIC_API_BASE_URL.replace(/\/$/, "")}/api/webhooks/telephony/${provider.name}`
        : null;

    const providerResult = await provider.initiateCall({
        toNumber,
        fromNumber: virtualNumber,
        extension: req.user.extension,
        agentNumber: normalizeOptionalString(body.agentPhone, "agentPhone", 30) || req.user.extension,
        statusCallbackUrl: callbackUrl,
        recordingEnabled: config.recordingEnabled,
    });

    const created = await prisma.$transaction(async (tx) => {
        const callNumber = await generateCallNumber(tx);
        const call = await tx.callLog.create({
            data: {
                callNumber,
                direction: CALL_DIRECTIONS.OUTGOING,
                status: providerResult.status || CALL_STATUSES.INITIATED,
                phoneNumber: toNumber,
                startedAt: new Date(),
                organizationId: req.user.organizationId,
                branchId: req.user.branchId,
                teamId: lead ? lead.teamId : req.user.teamId,
                employeeId: req.user.id,
                leadId: lead ? lead.id : null,
                createdById: req.user.id,
                source: CALL_SOURCES.TELEPHONY_PROVIDER,
                providerName: provider.name,
                providerCallId: providerResult.providerCallId,
                virtualNumber,
            },
            include: CALL_INCLUDE,
        });

        if (lead) {
            await recordLeadActivity(tx, {
                leadId: lead.id,
                userId: req.user.id,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                description: `Initiated outbound ${provider.name} call ${call.callNumber} via ${virtualNumber}.`,
                newValue: call.callNumber,
            });
        }

        return call;
    });

    return res.status(201).json({
        success: true,
        message: "Outbound provider call initiated.",
        data: serializeCall(created),
    });
};

module.exports = {
    getTelephonyConfig,
    upsertTelephonyConfig,
    listExtensions,
    initiateOutboundDial,
};
