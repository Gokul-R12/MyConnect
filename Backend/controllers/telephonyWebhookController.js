const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { getTelephonyProvider } = require("../services/telephony/telephonyProvider");
const { normalizePhone, recordLeadActivity, LEAD_ACTIVITY_TYPES } = require("../utils/leadHelpers");
const {
    CALL_DIRECTIONS,
    CALL_SOURCES,
    CALL_STATUSES,
    generateCallNumber,
    computeDurationAndValidateTimes,
    validateRecordingUrl,
    serializeCall,
} = require("../utils/callHelpers");

const resolveConfigByVirtualNumber = async (tx, virtualNumber) => {
    if (!virtualNumber) return null;
    const normalized = normalizePhone(virtualNumber, "virtualNumber", { required: false });
    if (!normalized) return null;

    return tx.telephonyConfig.findFirst({
        where: {
            isActive: true,
            OR: [
                { primaryVirtualNumber: normalized },
                { secondaryVirtualNumber: normalized },
            ],
        },
    });
};

const resolveEmployeeForIncomingCall = async (tx, { event, rawPhone }) => {
    const config = await resolveConfigByVirtualNumber(tx, event.virtualNumber || event.toNumber);

    // 1. Direct extension match (within matched org if config exists)
    if (event.employeeExtension) {
        const direct = await tx.user.findFirst({
            where: {
                extension: String(event.employeeExtension).trim(),
                isActive: true,
                ...(config ? { organizationId: config.organizationId } : {}),
            },
            select: { id: true, name: true, organizationId: true, branchId: true, teamId: true, extension: true },
        });
        if (direct && direct.organizationId && direct.branchId) {
            const matchedLead = await tx.lead.findFirst({
                where: {
                    organizationId: direct.organizationId,
                    branchId: direct.branchId,
                    isArchived: false,
                    OR: [{ phone: rawPhone }, { alternatePhone: rawPhone }],
                },
                select: { id: true, teamId: true, assignedToId: true },
            });
            return { employee: direct, matchedLead, config };
        }
    }

    if (!config) {
        throw new AppError(
            "Cannot route provider CallLog without matching active employee extension or configured virtual number.",
            422
        );
    }

    const matchedLead = await tx.lead.findFirst({
        where: {
            organizationId: config.organizationId,
            isArchived: false,
            OR: [{ phone: rawPhone }, { alternatePhone: rawPhone }],
        },
        select: { id: true, branchId: true, teamId: true, assignedToId: true },
    });

    if (config.routingStrategy === "EXTENSION_DIRECT") {
        throw new AppError(
            "Extension-direct routing requires an active employee extension on incoming webhook.",
            422
        );
    }

    // 2. LEAD_OWNER_FIRST: route to the assigned active lead owner
    if (config.routingStrategy === "LEAD_OWNER_FIRST" && matchedLead?.assignedToId) {
        const owner = await tx.user.findFirst({
            where: {
                id: matchedLead.assignedToId,
                organizationId: config.organizationId,
                isActive: true,
            },
            select: { id: true, name: true, organizationId: true, branchId: true, teamId: true, extension: true },
        });
        if (owner && owner.branchId) {
            return { employee: owner, matchedLead, config };
        }
    }

    // 3. ROUND_ROBIN (and fallback for LEAD_OWNER_FIRST when unassigned): pick active employee with fewest recent calls
    const candidates = await tx.user.findMany({
        where: {
            organizationId: config.organizationId,
            isActive: true,
            branchId: matchedLead ? matchedLead.branchId : { not: null },
            extension: { not: null },
        },
        select: { id: true, name: true, organizationId: true, branchId: true, teamId: true, extension: true },
    });

    if (candidates.length === 0) {
        throw new AppError("No active employees with extensions available for virtual number routing.", 422);
    }

    const latestCalls = await tx.callLog.groupBy({
        by: ["employeeId"],
        where: { employeeId: { in: candidates.map((c) => c.id) } },
        _max: { startedAt: true },
    });
    const lastCallMap = new Map(latestCalls.map((r) => [r.employeeId, r._max.startedAt?.getTime() || 0]));
    candidates.sort((a, b) => (lastCallMap.get(a.id) || 0) - (lastCallMap.get(b.id) || 0));

    return { employee: candidates[0], matchedLead, config };
};

/**
 * Handles signed telephony provider webhook events idempotently.
 * POST /api/webhooks/telephony/:provider
 */
const handleTelephonyWebhook = async (req, res) => {
    const provider = getTelephonyProvider(req.params.provider);

    const isValidSignature = provider.verifyWebhookSignature(req);
    if (!isValidSignature) {
        throw new AppError("Invalid or missing telephony webhook signature.", 401);
    }

    const event = provider.parseWebhookEvent(req.body || {});
    if (!event.providerCallId || typeof event.providerCallId !== "string") {
        throw new AppError("providerCallId is required in webhook payload.", 400);
    }

    const prisma = getPrismaClient();
    const recordingUrl = validateRecordingUrl(event.recordingUrl);
    const rawPhone =
        event.direction === CALL_DIRECTIONS.INCOMING
            ? event.fromNumber || event.toNumber
            : event.toNumber || event.fromNumber;

    const result = await prisma.$transaction(async (tx) => {
        const existing = await tx.callLog.findUnique({
            where: { providerCallId: event.providerCallId },
        });

        if (existing) {
            const config = await tx.telephonyConfig.findUnique({
                where: { organizationId: existing.organizationId },
                select: { autoDispositionEnabled: true },
            });

            const nextEndedAt = event.endedAt
                ? new Date(event.endedAt)
                : existing.endedAt ||
                  ([CALL_STATUSES.COMPLETED, CALL_STATUSES.MISSED, CALL_STATUSES.BUSY, CALL_STATUSES.REJECTED, CALL_STATUSES.FAILED].includes(event.status)
                      ? new Date()
                      : null);

            const nextDuration =
                event.durationSeconds !== null && Number.isInteger(event.durationSeconds) && event.durationSeconds >= 0
                    ? event.durationSeconds
                    : existing.durationSeconds;
            const nextRecording = recordingUrl || existing.recordingUrl;
            const nextOutcome =
                !existing.outcome && (config?.autoDispositionEnabled ?? true) && event.autoOutcome
                    ? event.autoOutcome
                    : existing.outcome;

            let transferFields = {};
            if (event.transferredToExtension) {
                const targetEmp = await tx.user.findFirst({
                    where: {
                        organizationId: existing.organizationId,
                        extension: String(event.transferredToExtension).trim(),
                        isActive: true,
                    },
                    select: { id: true, branchId: true, teamId: true },
                });
                if (targetEmp && targetEmp.id !== existing.employeeId) {
                    transferFields = {
                        employeeId: targetEmp.id,
                        branchId: targetEmp.branchId || existing.branchId,
                        teamId: targetEmp.teamId,
                        transferredFromId: existing.employeeId,
                        transferredToId: targetEmp.id,
                        transferredAt: new Date(),
                    };
                }
            }

            const existingEndedMs = existing.endedAt ? existing.endedAt.getTime() : null;
            const nextEndedMs = nextEndedAt ? nextEndedAt.getTime() : null;

            const isDuplicate =
                existing.status === event.status &&
                existingEndedMs === nextEndedMs &&
                existing.durationSeconds === nextDuration &&
                existing.recordingUrl === nextRecording &&
                existing.outcome === nextOutcome &&
                Object.keys(transferFields).length === 0;

            if (isDuplicate) {
                return { duplicate: true, call: existing };
            }

            const updated = await tx.callLog.update({
                where: { id: existing.id },
                data: {
                    status: event.status,
                    endedAt: nextEndedAt,
                    durationSeconds: nextDuration,
                    recordingUrl: nextRecording,
                    outcome: nextOutcome,
                    ...transferFields,
                },
            });

            if (existing.leadId && (event.status !== existing.status || nextOutcome !== existing.outcome)) {
                await recordLeadActivity(tx, {
                    leadId: existing.leadId,
                    userId: updated.employeeId,
                    activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                    description: `Provider (${provider.name}) updated call ${existing.callNumber} to ${event.status}${
                        nextOutcome ? ` (Outcome: ${nextOutcome})` : ""
                    }.`,
                    previousValue: existing.status,
                    newValue: event.status,
                });
            }

            return { duplicate: false, call: updated };
        }

        const phoneNumber = normalizePhone(rawPhone, "phoneNumber", { required: true });
        const { employee, matchedLead, config } = await resolveEmployeeForIncomingCall(tx, {
            event,
            rawPhone: phoneNumber,
        });

        const { startedAt, endedAt, durationSeconds } = computeDurationAndValidateTimes({
            startedAt: event.startedAt,
            endedAt: event.endedAt,
            durationSeconds: event.durationSeconds,
        });

        const autoOutcome =
            (config?.autoDispositionEnabled ?? true) && event.autoOutcome ? event.autoOutcome : null;

        const normalizedVirtualNum = event.virtualNumber
            ? normalizePhone(event.virtualNumber, "virtualNumber", { required: false })
            : config?.primaryVirtualNumber || null;

        const callNumber = await generateCallNumber(tx);
        const created = await tx.callLog.create({
            data: {
                callNumber,
                direction: event.direction,
                status: event.status,
                outcome: autoOutcome,
                phoneNumber,
                startedAt,
                endedAt,
                durationSeconds,
                organizationId: employee.organizationId,
                branchId: employee.branchId,
                teamId: matchedLead ? matchedLead.teamId : employee.teamId,
                employeeId: employee.id,
                leadId: matchedLead ? matchedLead.id : null,
                createdById: employee.id,
                source: CALL_SOURCES.TELEPHONY_PROVIDER,
                providerName: provider.name,
                providerCallId: event.providerCallId,
                virtualNumber: normalizedVirtualNum,
                recordingUrl,
            },
        });

        if (matchedLead) {
            await recordLeadActivity(tx, {
                leadId: matchedLead.id,
                userId: employee.id,
                activityType: LEAD_ACTIVITY_TYPES.CALL_LOGGED,
                description: `Provider (${provider.name}) routed ${event.direction} call ${created.callNumber} to ${employee.name} (${event.status}).`,
                newValue: created.callNumber,
            });
        }

        return { duplicate: false, call: created };
    });

    return res.status(200).json({
        success: true,
        duplicate: result.duplicate,
        message: result.duplicate
            ? "Duplicate webhook event ignored."
            : "Telephony webhook processed.",
        data: serializeCall(result.call),
    });
};

/**
 * Signed incoming call routing endpoint for live provider voice webhooks (Twilio TwiML / JSON).
 * POST /api/webhooks/telephony/:provider/route
 */
const handleIncomingCallRouting = async (req, res) => {
    const provider = getTelephonyProvider(req.params.provider);

    const isValidSignature = provider.verifyWebhookSignature(req);
    if (!isValidSignature) {
        throw new AppError("Invalid or missing telephony webhook signature.", 401);
    }

    const event = provider.parseWebhookEvent(req.body || {});
    const callerPhone = normalizePhone(event.fromNumber || event.toNumber, "phoneNumber", {
        required: true,
    });
    const prisma = getPrismaClient();

    const routed = await prisma.$transaction(async (tx) =>
        resolveEmployeeForIncomingCall(tx, { event, rawPhone: callerPhone })
    );

    if (provider.name === "twilio") {
        const target = routed.employee.extension || "";
        const safeTarget = target.replace(/[<>&"]/g, "");
        res.setHeader("Content-Type", "application/xml; charset=utf-8");
        return res
            .status(200)
            .send(
                `<?xml version="1.0" encoding="UTF-8"?><Response><Dial record="${
                    routed.config?.recordingEnabled ? "record-from-answer" : "do-not-record"
                }"><Client>${safeTarget}</Client></Dial></Response>`
            );
    }

    return res.status(200).json({
        success: true,
        data: {
            routedEmployeeId: routed.employee.id,
            routedEmployeeName: routed.employee.name,
            extension: routed.employee.extension,
            leadId: routed.matchedLead?.id || null,
            routingStrategy: routed.config?.routingStrategy || "EXTENSION_DIRECT",
        },
    });
};

module.exports = {
    handleTelephonyWebhook,
    handleIncomingCallRouting,
};
