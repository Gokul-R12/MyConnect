const { NotificationChannel, NotificationStatus, NotificationType } = require("@prisma/client");
const { getPrismaClient } = require("../../config/db");
const { isEmailConfigured, sendNotificationEmail } = require("./emailService");

const NOTIFICATION_TYPES = Object.freeze({ ...NotificationType });
const NOTIFICATION_CHANNELS = Object.freeze({ ...NotificationChannel });
const NOTIFICATION_STATUSES = Object.freeze({ ...NotificationStatus });

const DEFAULT_PREFERENCES = Object.freeze({
    inAppEnabled: true,
    emailEnabled: false,
    taskRemindersEnabled: true,
    callbackRemindersEnabled: true,
    leadAssignmentEnabled: true,
    dailySummaryEnabled: false,
});

const getOrCreatePreferences = async (db, userId) => {
    const existing = await db.notificationPreference.findUnique({
        where: { userId },
    });
    if (existing) {
        return existing;
    }

    try {
        return await db.notificationPreference.create({
            data: {
                userId,
                ...DEFAULT_PREFERENCES,
            },
        });
    } catch (err) {
        if (err && err.code === "P2002") {
            return db.notificationPreference.findUnique({ where: { userId } });
        }
        throw err;
    }
};

const isTypeEnabledForPreferences = (prefs, type) => {
    if (!prefs) return true;
    switch (type) {
        case NOTIFICATION_TYPES.LEAD_ASSIGNED:
        case NOTIFICATION_TYPES.LEAD_REASSIGNED:
            return prefs.leadAssignmentEnabled;
        case NOTIFICATION_TYPES.TASK_DUE:
        case NOTIFICATION_TYPES.TASK_OVERDUE:
            return prefs.taskRemindersEnabled;
        case NOTIFICATION_TYPES.CALLBACK_REMINDER:
        case NOTIFICATION_TYPES.CALLBACK_OVERDUE:
            return prefs.callbackRemindersEnabled;
        default:
            return true;
    }
};

/**
 * Creates a scoped notification and delivery tracking records while respecting
 * user preferences and optional dedupeKey idempotency.
 */
const createNotification = async (
    dbOrTx,
    {
        recipientId,
        organizationId = null,
        branchId = null,
        type,
        title,
        message,
        relatedEntityType = null,
        relatedEntityId = null,
        actionUrl = null,
        dedupeKey = null,
    }
) => {
    const db = dbOrTx || getPrismaClient();
    if (!recipientId || !type || !title || !message) {
        return { created: false, reason: "Missing required notification fields." };
    }

    if (dedupeKey) {
        const existing = await db.notification.findUnique({
            where: { dedupeKey },
            select: { id: true },
        });
        if (existing) {
            return { created: false, duplicate: true, notification: existing };
        }
    }

    const recipient = await db.user.findUnique({
        where: { id: recipientId },
        select: {
            id: true,
            email: true,
            isActive: true,
            organizationId: true,
            branchId: true,
        },
    });

    if (!recipient || !recipient.isActive) {
        return { created: false, reason: "Recipient not found or inactive." };
    }

    const resolvedOrgId = organizationId ?? recipient.organizationId;
    if (!resolvedOrgId) {
        return { created: false, reason: "Notification requires an organizationId." };
    }

    const prefs = await getOrCreatePreferences(db, recipientId);
    if (!isTypeEnabledForPreferences(prefs, type)) {
        return { created: false, suppressed: true };
    }

    if (!prefs.inAppEnabled && !prefs.emailEnabled) {
        return { created: false, suppressed: true };
    }

    const now = new Date();
    let notification;
    try {
        notification = await db.notification.create({
            data: {
                recipientId,
                organizationId: resolvedOrgId,
                branchId: branchId ?? recipient.branchId ?? null,
                type,
                title: String(title).slice(0, 200),
                message: String(message),
                relatedEntityType,
                relatedEntityId,
                actionUrl,
                dedupeKey,
                isRead: false,
            },
            include: {
                deliveries: true,
            },
        });
    } catch (err) {
        if (err && err.code === "P2002" && dedupeKey) {
            const dup = await db.notification.findUnique({
                where: { dedupeKey },
                select: { id: true },
            });
            return { created: false, duplicate: true, notification: dup };
        }
        throw err;
    }

    if (prefs.inAppEnabled) {
        await db.notificationDelivery.create({
            data: {
                notificationId: notification.id,
                channel: NOTIFICATION_CHANNELS.IN_APP,
                status: NOTIFICATION_STATUSES.SENT,
                attempts: 1,
                lastAttemptAt: now,
                sentAt: now,
            },
        });
    }

    if (prefs.emailEnabled) {
        const delivery = await db.notificationDelivery.create({
            data: {
                notificationId: notification.id,
                channel: NOTIFICATION_CHANNELS.EMAIL,
                status: NOTIFICATION_STATUSES.PENDING,
                attempts: 0,
            },
        });

        if (isEmailConfigured()) {
            const emailRes = await sendNotificationEmail({
                to: recipient.email,
                subject: title,
                text: message,
            });
            await db.notificationDelivery.update({
                where: { id: delivery.id },
                data: {
                    attempts: 1,
                    lastAttemptAt: new Date(),
                    status: emailRes.sent
                        ? NOTIFICATION_STATUSES.SENT
                        : NOTIFICATION_STATUSES.FAILED,
                    sentAt: emailRes.sent ? new Date() : null,
                    errorMessage: emailRes.sent ? null : emailRes.reason,
                },
            });
        } else {
            await db.notificationDelivery.update({
                where: { id: delivery.id },
                data: {
                    errorMessage: "Email provider not configured; queued as pending.",
                },
            });
        }
    }

    return { created: true, notification };
};

module.exports = {
    NOTIFICATION_TYPES,
    NOTIFICATION_CHANNELS,
    NOTIFICATION_STATUSES,
    DEFAULT_PREFERENCES,
    getOrCreatePreferences,
    isTypeEnabledForPreferences,
    createNotification,
};
