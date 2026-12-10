const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { parsePositiveInt, parsePagination, parseBooleanFilter } = require("../utils/queryHelpers");
const { parseLeadEnum } = require("../utils/leadHelpers");
const {
    NOTIFICATION_TYPES,
    NOTIFICATION_CHANNELS,
    NOTIFICATION_STATUSES,
    getOrCreatePreferences,
} = require("../services/notifications/notificationService");

const VALID_NOTIFICATION_TYPES = new Set(Object.values(NOTIFICATION_TYPES));

const PREFERENCE_FIELDS = [
    "inAppEnabled",
    "emailEnabled",
    "taskRemindersEnabled",
    "callbackRemindersEnabled",
    "leadAssignmentEnabled",
    "dailySummaryEnabled",
];

/**
 * GET /api/notifications
 */
const getNotifications = async (req, res) => {
    const prisma = getPrismaClient();
    const { skip, limit, buildMeta } = parsePagination(req.query);
    const isRead = parseBooleanFilter(req.query.isRead);
    const type = req.query.type
        ? parseLeadEnum(req.query.type, VALID_NOTIFICATION_TYPES, "type")
        : undefined;

    const where = {
        recipientId: req.user.id,
        ...(isRead !== undefined ? { isRead } : {}),
        ...(type ? { type } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
        prisma.notification.findMany({
            where,
            include: {
                deliveries: {
                    select: {
                        channel: true,
                        status: true,
                        attempts: true,
                        sentAt: true,
                    },
                },
            },
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        prisma.notification.count({ where }),
        prisma.notification.count({
            where: { recipientId: req.user.id, isRead: false },
        }),
    ]);

    return res.status(200).json({
        success: true,
        data: items,
        unreadCount,
        pagination: buildMeta(total),
    });
};

/**
 * GET /api/notifications/unread-count
 */
const getUnreadCount = async (req, res) => {
    const prisma = getPrismaClient();
    const unreadCount = await prisma.notification.count({
        where: {
            recipientId: req.user.id,
            isRead: false,
        },
    });

    return res.status(200).json({
        success: true,
        data: { unreadCount },
    });
};

/**
 * PATCH /api/notifications/:id/read
 */
const markNotificationRead = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "notification id");

    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Notification not found.", 404);
    }
    if (existing.recipientId !== req.user.id) {
        throw new AppError("Access denied. You can only manage your own notifications.", 403);
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
        const saved = await tx.notification.update({
            where: { id },
            data: {
                isRead: true,
                readAt: existing.readAt || now,
            },
        });

        await tx.notificationDelivery.updateMany({
            where: {
                notificationId: id,
                channel: NOTIFICATION_CHANNELS.IN_APP,
            },
            data: {
                status: NOTIFICATION_STATUSES.READ,
            },
        });

        return saved;
    });

    return res.status(200).json({
        success: true,
        message: "Notification marked as read.",
        data: updated,
    });
};

/**
 * PATCH /api/notifications/read-all
 */
const markAllNotificationsRead = async (req, res) => {
    const prisma = getPrismaClient();
    const now = new Date();

    const result = await prisma.$transaction(async (tx) => {
        const updated = await tx.notification.updateMany({
            where: {
                recipientId: req.user.id,
                isRead: false,
            },
            data: {
                isRead: true,
                readAt: now,
            },
        });

        await tx.notificationDelivery.updateMany({
            where: {
                channel: NOTIFICATION_CHANNELS.IN_APP,
                status: { not: NOTIFICATION_STATUSES.READ },
                notification: { recipientId: req.user.id },
            },
            data: {
                status: NOTIFICATION_STATUSES.READ,
            },
        });

        return updated;
    });

    return res.status(200).json({
        success: true,
        message: `Marked ${result.count} notification(s) as read.`,
        data: { updatedCount: result.count },
    });
};

/**
 * DELETE /api/notifications/:id
 */
const deleteNotification = async (req, res) => {
    const prisma = getPrismaClient();
    const id = parsePositiveInt(req.params.id, "notification id");

    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) {
        throw new AppError("Notification not found.", 404);
    }
    if (existing.recipientId !== req.user.id) {
        throw new AppError("Access denied. You can only delete your own notifications.", 403);
    }

    await prisma.notification.delete({ where: { id } });

    return res.status(200).json({
        success: true,
        message: "Notification deleted.",
    });
};

/**
 * GET /api/notifications/preferences
 */
const getPreferences = async (req, res) => {
    const prisma = getPrismaClient();
    const prefs = await getOrCreatePreferences(prisma, req.user.id);

    return res.status(200).json({
        success: true,
        data: prefs,
    });
};

/**
 * PUT /api/notifications/preferences
 */
const updatePreferences = async (req, res) => {
    const prisma = getPrismaClient();
    const body = req.body || {};

    await getOrCreatePreferences(prisma, req.user.id);

    const updateData = {};
    for (const field of PREFERENCE_FIELDS) {
        if (body[field] !== undefined) {
            if (typeof body[field] !== "boolean") {
                throw new AppError(`${field} must be a boolean.`, 400);
            }
            updateData[field] = body[field];
        }
    }

    const updated = await prisma.notificationPreference.update({
        where: { userId: req.user.id },
        data: updateData,
    });

    return res.status(200).json({
        success: true,
        message: "Notification preferences updated.",
        data: updated,
    });
};

module.exports = {
    getNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    getPreferences,
    updatePreferences,
};
