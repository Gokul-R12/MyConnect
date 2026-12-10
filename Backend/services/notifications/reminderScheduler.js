const { getPrismaClient } = require("../../config/db");
const { createNotification, NOTIFICATION_TYPES } = require("./notificationService");
const { processDueScheduledReports } = require("../reportService");

let schedulerInterval = null;
let isCycleRunning = false;

const getNumberEnv = (key, fallback, min = 1) => {
    const raw = Number(process.env[key]);
    return Number.isFinite(raw) && raw >= min ? raw : fallback;
};

/**
 * Executes a single database-backed reminder scan for approaching and overdue
 * tasks and call callbacks. Uses unique dedupeKeys so restarts and repeated runs
 * never emit duplicate notifications.
 */
const runReminderCycle = async () => {
    if (isCycleRunning) {
        return { skipped: true };
    }

    isCycleRunning = true;
    const summary = {
        tasksDueNotified: 0,
        tasksOverdueNotified: 0,
        callbacksReminderNotified: 0,
        callbacksOverdueNotified: 0,
        scheduledReportsProcessed: 0,
        scheduledReportNotificationsSent: 0,
        errors: [],
    };

    try {
        const prisma = getPrismaClient();
        const now = new Date();
        const taskLeadMinutes = getNumberEnv("TASK_REMINDER_LEAD_MINUTES", 30, 1);
        const callbackLeadMinutes = getNumberEnv("CALLBACK_REMINDER_LEAD_MINUTES", 15, 1);

        const taskWindowEnd = new Date(now.getTime() + taskLeadMinutes * 60 * 1000);
        const callbackWindowEnd = new Date(now.getTime() + callbackLeadMinutes * 60 * 1000);

        const [upcomingTasks, overdueTasks, upcomingCallbacks, overdueCallbacks] = await Promise.all([
            prisma.task.findMany({
                where: {
                    status: { in: ["PENDING", "IN_PROGRESS"] },
                    dueAt: { gte: now, lte: taskWindowEnd },
                },
                include: {
                    lead: { select: { id: true, leadNumber: true, firstName: true, lastName: true } },
                },
                take: 200,
            }),
            prisma.task.findMany({
                where: {
                    status: { in: ["PENDING", "IN_PROGRESS"] },
                    dueAt: { lt: now },
                },
                include: {
                    team: { select: { teamLeaderId: true } },
                    assignedTo: { select: { name: true } },
                },
                take: 200,
            }),
            prisma.callFollowUp.findMany({
                where: {
                    status: "PENDING",
                    scheduledAt: { gte: now, lte: callbackWindowEnd },
                },
                include: {
                    lead: { select: { id: true, leadNumber: true, firstName: true, lastName: true, phone: true } },
                },
                take: 200,
            }),
            prisma.callFollowUp.findMany({
                where: {
                    status: { in: ["PENDING", "OVERDUE"] },
                    scheduledAt: { lt: now },
                },
                include: {
                    lead: { select: { id: true, leadNumber: true, firstName: true, lastName: true, phone: true } },
                    team: { select: { teamLeaderId: true } },
                    assignedTo: { select: { name: true } },
                },
                take: 200,
            }),
        ]);

        for (const task of upcomingTasks) {
            try {
                const res = await createNotification(prisma, {
                    recipientId: task.assignedToId,
                    organizationId: task.organizationId,
                    branchId: task.branchId,
                    type: NOTIFICATION_TYPES.TASK_DUE,
                    title: `Task Due Soon: ${task.title}`,
                    message: `Task "${task.title}" is due at ${task.dueAt.toISOString()}.`,
                    relatedEntityType: "TASK",
                    relatedEntityId: task.id,
                    actionUrl: "/tasks/my",
                    dedupeKey: `TASK_DUE:${task.id}:${task.dueAt.toISOString()}`,
                });
                if (res.created) summary.tasksDueNotified += 1;
            } catch (err) {
                summary.errors.push(`Task due ${task.id}: ${err.message}`);
            }
        }

        for (const task of overdueTasks) {
            try {
                const res = await createNotification(prisma, {
                    recipientId: task.assignedToId,
                    organizationId: task.organizationId,
                    branchId: task.branchId,
                    type: NOTIFICATION_TYPES.TASK_OVERDUE,
                    title: `Task Overdue: ${task.title}`,
                    message: `Task "${task.title}" was due at ${task.dueAt.toISOString()} and is now overdue.`,
                    relatedEntityType: "TASK",
                    relatedEntityId: task.id,
                    actionUrl: "/tasks/my",
                    dedupeKey: `TASK_OVERDUE:${task.id}:${task.dueAt.toISOString()}`,
                });
                if (res.created) summary.tasksOverdueNotified += 1;

                if (task.team?.teamLeaderId && task.team.teamLeaderId !== task.assignedToId) {
                    await createNotification(prisma, {
                        recipientId: task.team.teamLeaderId,
                        organizationId: task.organizationId,
                        branchId: task.branchId,
                        type: NOTIFICATION_TYPES.TASK_OVERDUE,
                        title: `Team Task Overdue: ${task.title}`,
                        message: `${task.assignedTo?.name || "Assignee"}'s task "${task.title}" is overdue.`,
                        relatedEntityType: "TASK",
                        relatedEntityId: task.id,
                        actionUrl: "/tasks",
                        dedupeKey: `TASK_OVERDUE:${task.id}:${task.dueAt.toISOString()}:TL:${task.team.teamLeaderId}`,
                    });
                }
            } catch (err) {
                summary.errors.push(`Task overdue ${task.id}: ${err.message}`);
            }
        }

        for (const cb of upcomingCallbacks) {
            try {
                const leadName = cb.lead
                    ? `${cb.lead.firstName} ${cb.lead.lastName} (${cb.lead.phone})`
                    : `Lead #${cb.leadId}`;
                const res = await createNotification(prisma, {
                    recipientId: cb.assignedToId,
                    organizationId: cb.organizationId,
                    branchId: cb.branchId,
                    type: NOTIFICATION_TYPES.CALLBACK_REMINDER,
                    title: `Upcoming Callback: ${leadName}`,
                    message: `Callback scheduled for ${cb.scheduledAt.toISOString()} with ${leadName}.`,
                    relatedEntityType: "CALLBACK",
                    relatedEntityId: cb.id,
                    actionUrl: "/calls/follow-ups",
                    dedupeKey: `CALLBACK_REMINDER:${cb.id}:${cb.scheduledAt.toISOString()}`,
                });
                if (res.created) summary.callbacksReminderNotified += 1;
            } catch (err) {
                summary.errors.push(`Callback reminder ${cb.id}: ${err.message}`);
            }
        }

        for (const cb of overdueCallbacks) {
            try {
                const leadName = cb.lead
                    ? `${cb.lead.firstName} ${cb.lead.lastName} (${cb.lead.phone})`
                    : `Lead #${cb.leadId}`;
                const res = await createNotification(prisma, {
                    recipientId: cb.assignedToId,
                    organizationId: cb.organizationId,
                    branchId: cb.branchId,
                    type: NOTIFICATION_TYPES.CALLBACK_OVERDUE,
                    title: `Callback Overdue: ${leadName}`,
                    message: `Scheduled callback (${cb.scheduledAt.toISOString()}) for ${leadName} is overdue.`,
                    relatedEntityType: "CALLBACK",
                    relatedEntityId: cb.id,
                    actionUrl: "/calls/follow-ups",
                    dedupeKey: `CALLBACK_OVERDUE:${cb.id}:${cb.scheduledAt.toISOString()}`,
                });
                if (res.created) summary.callbacksOverdueNotified += 1;

                if (cb.team?.teamLeaderId && cb.team.teamLeaderId !== cb.assignedToId) {
                    await createNotification(prisma, {
                        recipientId: cb.team.teamLeaderId,
                        organizationId: cb.organizationId,
                        branchId: cb.branchId,
                        type: NOTIFICATION_TYPES.CALLBACK_OVERDUE,
                        title: `Team Callback Overdue: ${leadName}`,
                        message: `${cb.assignedTo?.name || "Employee"}'s callback for ${leadName} is overdue.`,
                        relatedEntityType: "CALLBACK",
                        relatedEntityId: cb.id,
                        actionUrl: "/calls/follow-ups",
                        dedupeKey: `CALLBACK_OVERDUE:${cb.id}:${cb.scheduledAt.toISOString()}:TL:${cb.team.teamLeaderId}`,
                    });
                }
            } catch (err) {
                summary.errors.push(`Callback overdue ${cb.id}: ${err.message}`);
            }
        }

        const reportSummary = await processDueScheduledReports();
        summary.scheduledReportsProcessed = reportSummary.reportsProcessed;
        summary.scheduledReportNotificationsSent = reportSummary.reportNotificationsSent;
        if (reportSummary.errors.length > 0) {
            summary.errors.push(...reportSummary.errors);
        }
    } catch (err) {
        summary.errors.push(err.message);
        console.error(`[ReminderScheduler] Cycle error: ${err.message}`);
    } finally {
        isCycleRunning = false;
    }

    return summary;
};

const startReminderScheduler = () => {
    if (process.env.REMINDER_SCHEDULER_ENABLED === "false") {
        return;
    }
    if (schedulerInterval) {
        return;
    }

    const intervalMs = getNumberEnv("REMINDER_INTERVAL_MS", 60000, 5000);

    // Run once shortly after startup, then at fixed interval
    const initialTimeout = setTimeout(() => {
        runReminderCycle().catch((err) => {
            console.error(`[ReminderScheduler] Startup scan error: ${err.message}`);
        });
    }, 3000);
    if (typeof initialTimeout.unref === "function") {
        initialTimeout.unref();
    }

    schedulerInterval = setInterval(() => {
        runReminderCycle().catch((err) => {
            console.error(`[ReminderScheduler] Scheduled scan error: ${err.message}`);
        });
    }, intervalMs);

    if (typeof schedulerInterval.unref === "function") {
        schedulerInterval.unref();
    }

    console.log(`Reminder scheduler started (interval: ${intervalMs}ms)`);
};

const stopReminderScheduler = () => {
    if (schedulerInterval) {
        clearInterval(schedulerInterval);
        schedulerInterval = null;
    }
};

module.exports = {
    runReminderCycle,
    startReminderScheduler,
    stopReminderScheduler,
};
