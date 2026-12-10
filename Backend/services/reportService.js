const { ReportFrequency, ReportType } = require("@prisma/client");
const { getPrismaClient } = require("../config/db");
const AppError = require("../utils/apiError");
const { ROLES } = require("../utils/userHelpers");
const {
    parsePagination,
    parseOptionalPositiveInt,
    normalizeRequiredString,
    requireBooleanField,
} = require("../utils/queryHelpers");
const { VALID_STATUS_SET } = require("../utils/leadHelpers");
const { VALID_OUTCOME_SET, VALID_DIRECTION_SET, VALID_CALL_STATUS_SET } = require("../utils/callHelpers");
const {
    calcPercentage,
    resolveDateRange,
    buildScopedFilters,
    buildLeadWhereFromScope,
    buildCallWhereFromScope,
    buildTaskWhereFromScope,
    buildCallbackWhereFromScope,
    buildCsvString,
} = require("../utils/analyticsHelpers");
const analyticsService = require("./analyticsService");
const { createNotification, NOTIFICATION_TYPES } = require("./notifications/notificationService");
const { isEmailConfigured, sendNotificationEmail } = require("./notifications/emailService");
const {
    parseExportFormat,
    generateXlsxBuffer,
    generatePdfBuffer,
} = require("../utils/reportExporters");

const REPORT_TYPES = Object.freeze({ ...ReportType });
const REPORT_FREQUENCIES = Object.freeze({ ...ReportFrequency });
const VALID_REPORT_TYPE_SET = new Set(Object.values(REPORT_TYPES));
const VALID_FREQUENCY_SET = new Set(Object.values(REPORT_FREQUENCIES));
const MAX_EXPORT_ROWS = 5000;

const parseSortOrder = (raw) => (String(raw || "desc").trim().toLowerCase() === "asc" ? "asc" : "desc");

const formatIso = (val) => (val ? new Date(val).toISOString() : "");

const buildReportMetadata = ({ reportType, dateRange, scope, total }) => ({
    reportType,
    generatedAt: new Date().toISOString(),
    dateRange: {
        preset: dateRange.preset,
        from: dateRange.from,
        to: dateRange.to,
    },
    scope,
    totalRecords: total,
});

const buildExportResponse = async ({ format, baseFilename, title, metadata, headers, exportRows }) => {
    if (format === "csv") {
        return {
            exportType: "csv",
            buffer: buildCsvString(headers, exportRows),
            mimeType: "text/csv; charset=utf-8",
            filename: `${baseFilename}.csv`,
        };
    }
    if (format === "xlsx") {
        return {
            exportType: "xlsx",
            buffer: await generateXlsxBuffer({ title, metadata, headers, rows: exportRows }),
            mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            filename: `${baseFilename}.xlsx`,
        };
    }
    if (format === "pdf") {
        return {
            exportType: "pdf",
            buffer: await generatePdfBuffer({ title, metadata, headers, rows: exportRows }),
            mimeType: "application/pdf",
            filename: `${baseFilename}.pdf`,
        };
    }
    return null;
};

const sortArrayByField = (items, sortBy, sortOrder, allowedFields, defaultField) => {
    const field = allowedFields.has(sortBy) ? sortBy : defaultField;
    const factor = sortOrder === "asc" ? 1 : -1;
    return [...items].sort((a, b) => {
        const va = a[field];
        const vb = b[field];
        if (typeof va === "number" && typeof vb === "number") {
            return (va - vb) * factor;
        }
        return String(va ?? "").localeCompare(String(vb ?? "")) * factor;
    });
};

/**
 * GET /api/reports/leads
 */
const getLeadsReport = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const exportFormat = parseExportFormat(query);
    const isExport = exportFormat !== "json";
    const { page, limit, skip, buildMeta } = parsePagination(query, { defaultLimit: 25, maxLimit: 100 });

    const where = buildLeadWhereFromScope(scope, dateRange);
    if (query.leadStatus) {
        const status = String(query.leadStatus).trim().toUpperCase();
        if (!VALID_STATUS_SET.has(status)) {
            throw new AppError(`Invalid leadStatus filter: ${query.leadStatus}.`, 400);
        }
        where.status = status;
    }

    const allowedSortFields = new Set(["createdAt", "firstName", "status", "priority", "estimatedValue"]);
    const sortBy = allowedSortFields.has(query.sortBy) ? query.sortBy : "createdAt";
    const sortOrder = parseSortOrder(query.sortOrder);

    const [total, records] = await Promise.all([
        prisma.lead.count({ where }),
        prisma.lead.findMany({
            where,
            orderBy: { [sortBy]: sortOrder },
            skip: isExport ? 0 : skip,
            take: isExport ? MAX_EXPORT_ROWS : limit,
            select: {
                id: true,
                leadNumber: true,
                firstName: true,
                lastName: true,
                phone: true,
                email: true,
                companyName: true,
                source: true,
                status: true,
                priority: true,
                estimatedValue: true,
                createdAt: true,
                branch: { select: { name: true } },
                team: { select: { name: true } },
                assignedTo: { select: { id: true, name: true } },
            },
        }),
    ]);

    const rows = records.map((lead) => ({
        id: lead.id,
        leadNumber: lead.leadNumber,
        customerName: `${lead.firstName} ${lead.lastName}`.trim(),
        phone: lead.phone,
        email: lead.email || "",
        companyName: lead.companyName || "",
        source: lead.source,
        status: lead.status,
        priority: lead.priority,
        estimatedValue: lead.estimatedValue !== null ? Number(lead.estimatedValue) : 0,
        branchName: lead.branch?.name || "—",
        teamName: lead.team?.name || "—",
        assignedToName: lead.assignedTo?.name || "Unassigned",
        createdAt: lead.createdAt,
    }));

    const metadata = buildReportMetadata({ reportType: REPORT_TYPES.LEADS, dateRange, scope, total });
    if (isExport) {
        const headers = [
            "Lead Number",
            "Customer Name",
            "Phone",
            "Email",
            "Company",
            "Source",
            "Status",
            "Priority",
            "Estimated Value",
            "Branch",
            "Team",
            "Assigned To",
            "Created At",
        ];
        const exportRows = rows.map((r) => [
            r.leadNumber,
            r.customerName,
            r.phone,
            r.email,
            r.companyName,
            r.source,
            r.status,
            r.priority,
            r.estimatedValue,
            r.branchName,
            r.teamName,
            r.assignedToName,
            formatIso(r.createdAt),
        ]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-leads-report",
            title: "Leads Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        data: rows,
        pagination: buildMeta(total),
    };
};

/**
 * GET /api/reports/calls
 */
const getCallsReport = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const exportFormat = parseExportFormat(query);
    const isExport = exportFormat !== "json";
    const { page, limit, skip, buildMeta } = parsePagination(query, { defaultLimit: 25, maxLimit: 100 });

    const where = buildCallWhereFromScope(scope, dateRange);
    if (query.callOutcome) {
        const outcome = String(query.callOutcome).trim().toUpperCase();
        if (!VALID_OUTCOME_SET.has(outcome)) {
            throw new AppError(`Invalid callOutcome filter: ${query.callOutcome}.`, 400);
        }
        where.outcome = outcome;
    }
    if (query.direction) {
        const direction = String(query.direction).trim().toUpperCase();
        if (!VALID_DIRECTION_SET.has(direction)) {
            throw new AppError(`Invalid direction filter: ${query.direction}.`, 400);
        }
        where.direction = direction;
    }
    if (query.status) {
        const status = String(query.status).trim().toUpperCase();
        if (!VALID_CALL_STATUS_SET.has(status)) {
            throw new AppError(`Invalid call status filter: ${query.status}.`, 400);
        }
        where.status = status;
    }

    const allowedSortFields = new Set(["startedAt", "durationSeconds", "status", "direction", "outcome"]);
    const sortBy = allowedSortFields.has(query.sortBy) ? query.sortBy : "startedAt";
    const sortOrder = parseSortOrder(query.sortOrder);

    const [total, records] = await Promise.all([
        prisma.callLog.count({ where }),
        prisma.callLog.findMany({
            where,
            orderBy: { [sortBy]: sortOrder },
            skip: isExport ? 0 : skip,
            take: isExport ? MAX_EXPORT_ROWS : limit,
            select: {
                id: true,
                callNumber: true,
                direction: true,
                status: true,
                outcome: true,
                phoneNumber: true,
                durationSeconds: true,
                startedAt: true,
                endedAt: true,
                source: true,
                branch: { select: { name: true } },
                team: { select: { name: true } },
                employee: { select: { id: true, name: true } },
                lead: { select: { leadNumber: true, firstName: true, lastName: true } },
            },
        }),
    ]);

    const rows = records.map((c) => ({
        id: c.id,
        callNumber: c.callNumber,
        direction: c.direction,
        status: c.status,
        outcome: c.outcome || "—",
        phoneNumber: c.phoneNumber,
        durationSeconds: c.durationSeconds ?? 0,
        source: c.source,
        employeeName: c.employee?.name || "—",
        branchName: c.branch?.name || "—",
        teamName: c.team?.name || "—",
        leadReference: c.lead
            ? `${c.lead.leadNumber} (${c.lead.firstName} ${c.lead.lastName})`.trim()
            : "—",
        startedAt: c.startedAt,
        endedAt: c.endedAt,
    }));

    const metadata = buildReportMetadata({ reportType: REPORT_TYPES.CALLS, dateRange, scope, total });
    if (isExport) {
        const headers = [
            "Call Number",
            "Direction",
            "Status",
            "Outcome",
            "Phone Number",
            "Duration (Seconds)",
            "Source",
            "Employee",
            "Branch",
            "Team",
            "Lead",
            "Started At",
            "Ended At",
        ];
        const exportRows = rows.map((r) => [
            r.callNumber,
            r.direction,
            r.status,
            r.outcome,
            r.phoneNumber,
            r.durationSeconds,
            r.source,
            r.employeeName,
            r.branchName,
            r.teamName,
            r.leadReference,
            formatIso(r.startedAt),
            formatIso(r.endedAt),
        ]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-calls-report",
            title: "Calls Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        data: rows,
        pagination: buildMeta(total),
    };
};

/**
 * GET /api/reports/employees
 */
const getEmployeesReport = async (user, query = {}) => {
    const exportFormat = parseExportFormat(query);
    const isExport = exportFormat !== "json";
    const sortOrder = parseSortOrder(query.sortOrder);
    const allowedSortFields = new Set([
        "name",
        "leadsAssigned",
        "leadsContacted",
        "leadsConverted",
        "conversionRate",
        "callsMade",
        "answeredCalls",
        "avgCallDurationSeconds",
        "completedTasks",
        "pendingTasks",
        "overdueTasks",
        "callbacksCompleted",
        "followUpCompletionRate",
    ]);

    const effectiveQuery = isExport ? { ...query, page: 1, limit: 500 } : query;
    const result = await analyticsService.getEmployeePerformanceAnalytics(user, effectiveQuery);
    const sorted = sortArrayByField(result.data, query.sortBy, sortOrder, allowedSortFields, "leadsConverted");
    const metadata = {
        reportType: REPORT_TYPES.EMPLOYEES,
        generatedAt: new Date().toISOString(),
        dateRange: result.dateRange,
        totalRecords: result.pagination.total,
    };

    if (isExport) {
        const headers = [
            "Employee",
            "Email",
            "Role",
            "Branch",
            "Team",
            "Active",
            "Leads Assigned",
            "Leads Contacted",
            "Leads Converted",
            "Conversion Rate (%)",
            "Calls Made",
            "Answered Calls",
            "Avg Call Duration (s)",
            "Completed Tasks",
            "Pending Tasks",
            "Overdue Tasks",
            "Callbacks Completed",
            "Follow-up Completion (%)",
        ];
        const exportRows = sorted.map((r) => [
            r.name,
            r.email,
            r.role,
            r.branchName,
            r.teamName,
            r.isActive ? "Yes" : "No",
            r.leadsAssigned,
            r.leadsContacted,
            r.leadsConverted,
            r.conversionRate,
            r.callsMade,
            r.answeredCalls,
            r.avgCallDurationSeconds,
            r.completedTasks,
            r.pendingTasks,
            r.overdueTasks,
            r.callbacksCompleted,
            r.followUpCompletionRate,
        ]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-employees-report",
            title: "Employee Performance Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        data: sorted,
        pagination: result.pagination,
    };
};

/**
 * GET /api/reports/branches
 */
const getBranchesReport = async (user, query = {}) => {
    const exportFormat = parseExportFormat(query);
    const isExport = exportFormat !== "json";
    const { page, limit, skip, buildMeta } = parsePagination(query, { defaultLimit: 25, maxLimit: 100 });
    const sortOrder = parseSortOrder(query.sortOrder);
    const allowedSortFields = new Set([
        "name",
        "totalEmployees",
        "activeEmployees",
        "leadsGenerated",
        "leadsConverted",
        "conversionRate",
        "callsMade",
        "callDurationSeconds",
        "completedTasks",
        "pendingCallbacks",
        "overdueFollowUps",
    ]);

    const result = await analyticsService.getEntityComparisonAnalytics({
        user,
        query,
        entityType: "branch",
    });
    const sorted = sortArrayByField(result.data, query.sortBy, sortOrder, allowedSortFields, "leadsConverted");
    const total = sorted.length;
    const metadata = {
        reportType: REPORT_TYPES.BRANCHES,
        generatedAt: new Date().toISOString(),
        dateRange: result.dateRange,
        totalRecords: total,
    };

    if (isExport) {
        const headers = [
            "Branch",
            "Code",
            "Organization",
            "Active",
            "Total Employees",
            "Active Employees",
            "Leads Generated",
            "Leads Converted",
            "Conversion Rate (%)",
            "Calls Made",
            "Total Call Duration (s)",
            "Completed Tasks",
            "Pending Callbacks",
            "Overdue Follow-ups",
        ];
        const exportRows = sorted.map((r) => [
            r.name,
            r.code,
            r.organizationName,
            r.isActive ? "Yes" : "No",
            r.totalEmployees,
            r.activeEmployees,
            r.leadsGenerated,
            r.leadsConverted,
            r.conversionRate,
            r.callsMade,
            r.callDurationSeconds,
            r.completedTasks,
            r.pendingCallbacks,
            r.overdueFollowUps,
        ]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-branches-report",
            title: "Branch Performance Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        data: sorted.slice(skip, skip + limit),
        pagination: buildMeta(total),
    };
};

/**
 * GET /api/reports/followups
 * Combines Tasks + CallFollowUps cleanly without double counting.
 */
const getFollowUpsReport = async (user, query = {}) => {
    const prisma = getPrismaClient();
    const dateRange = resolveDateRange(query);
    const scope = buildScopedFilters(user, query);
    const exportFormat = parseExportFormat(query);
    const isExport = exportFormat !== "json";
    const { page, limit, skip, buildMeta } = parsePagination(query, { defaultLimit: 25, maxLimit: 100 });
    const sortOrder = parseSortOrder(query.sortOrder);

    const taskWhere = buildTaskWhereFromScope(scope, dateRange, "dueAt");
    const cbWhere = buildCallbackWhereFromScope(scope, dateRange, "scheduledAt");

    const takeCount = isExport ? Math.floor(MAX_EXPORT_ROWS / 2) : 1000;
    const [tasks, callbacks] = await Promise.all([
        prisma.task.findMany({
            where: taskWhere,
            take: takeCount,
            orderBy: { dueAt: sortOrder },
            select: {
                id: true,
                title: true,
                taskType: true,
                priority: true,
                status: true,
                dueAt: true,
                completedAt: true,
                assignedTo: { select: { name: true } },
                branch: { select: { name: true } },
                team: { select: { name: true } },
                lead: { select: { leadNumber: true, firstName: true, lastName: true } },
            },
        }),
        prisma.callFollowUp.findMany({
            where: cbWhere,
            take: takeCount,
            orderBy: { scheduledAt: sortOrder },
            select: {
                id: true,
                status: true,
                scheduledAt: true,
                completedAt: true,
                notes: true,
                assignedTo: { select: { name: true } },
                branch: { select: { name: true } },
                team: { select: { name: true } },
                lead: { select: { leadNumber: true, firstName: true, lastName: true } },
            },
        }),
    ]);

    const nowMs = Date.now();
    const combined = [
        ...tasks.map((t) => {
            const isOverdue =
                (t.status === "PENDING" || t.status === "IN_PROGRESS") &&
                new Date(t.dueAt).getTime() < nowMs;
            return {
                recordKey: `TASK-${t.id}`,
                recordType: "TASK",
                title: t.title,
                category: t.taskType,
                priority: t.priority,
                status: isOverdue ? "OVERDUE" : t.status,
                dueAt: t.dueAt,
                completedAt: t.completedAt,
                assignedToName: t.assignedTo?.name || "—",
                branchName: t.branch?.name || "—",
                teamName: t.team?.name || "—",
                leadReference: t.lead
                    ? `${t.lead.leadNumber} (${t.lead.firstName} ${t.lead.lastName})`.trim()
                    : "—",
            };
        }),
        ...callbacks.map((cb) => {
            const isOverdue =
                cb.status === "OVERDUE" ||
                (cb.status === "PENDING" && new Date(cb.scheduledAt).getTime() < nowMs);
            return {
                recordKey: `CALLBACK-${cb.id}`,
                recordType: "CALLBACK",
                title: cb.notes ? cb.notes.slice(0, 80) : "Scheduled Call Callback",
                category: "CALL_CALLBACK",
                priority: "HIGH",
                status: isOverdue ? "OVERDUE" : cb.status,
                dueAt: cb.scheduledAt,
                completedAt: cb.completedAt,
                assignedToName: cb.assignedTo?.name || "—",
                branchName: cb.branch?.name || "—",
                teamName: cb.team?.name || "—",
                leadReference: cb.lead
                    ? `${cb.lead.leadNumber} (${cb.lead.firstName} ${cb.lead.lastName})`.trim()
                    : "—",
            };
        }),
    ];

    combined.sort((a, b) => {
        const diff = new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime();
        return sortOrder === "asc" ? diff : -diff;
    });

    const total = combined.length;
    const metadata = buildReportMetadata({ reportType: REPORT_TYPES.FOLLOWUPS, dateRange, scope, total });
    if (isExport) {
        const headers = [
            "Record ID",
            "Type",
            "Title / Summary",
            "Category",
            "Priority",
            "Status",
            "Due / Scheduled At",
            "Completed At",
            "Assigned Employee",
            "Branch",
            "Team",
            "Lead",
        ];
        const exportRows = combined.map((r) => [
            r.recordKey,
            r.recordType,
            r.title,
            r.category,
            r.priority,
            r.status,
            formatIso(r.dueAt),
            formatIso(r.completedAt),
            r.assignedToName,
            r.branchName,
            r.teamName,
            r.leadReference,
        ]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-followups-report",
            title: "Follow-ups & Tasks Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        data: combined.slice(skip, skip + limit),
        pagination: buildMeta(total),
    };
};

/**
 * GET /api/reports/summary
 */
const getSummaryReport = async (user, query = {}) => {
    const exportFormat = parseExportFormat(query);
    const [overview, leads, calls, followups] = await Promise.all([
        analyticsService.getOverviewAnalytics(user, query),
        analyticsService.getLeadAnalytics(user, query),
        analyticsService.getCallAnalytics(user, query),
        analyticsService.getFollowUpAnalytics(user, query),
    ]);

    const summaryRows = [
        { section: "Organization", metric: "Total Organizations", value: overview.summary.totalOrganizations },
        { section: "Organization", metric: "Active Organizations", value: overview.summary.activeOrganizations },
        { section: "Organization", metric: "Total Branches", value: overview.summary.totalBranches },
        { section: "Organization", metric: "Active Branches", value: overview.summary.activeBranches },
        { section: "Organization", metric: "Total Employees", value: overview.summary.totalEmployees },
        { section: "Organization", metric: "Active Employees", value: overview.summary.activeEmployees },
        { section: "Leads", metric: "Total Leads", value: leads.summary.totalLeads },
        { section: "Leads", metric: "Converted Leads", value: leads.summary.convertedLeads },
        { section: "Leads", metric: "Conversion Rate (%)", value: leads.summary.conversionRate },
        { section: "Leads", metric: "Unassigned Leads", value: leads.summary.unassignedLeads },
        { section: "Leads", metric: "Estimated Pipeline Value", value: leads.summary.estimatedPipelineValue },
        { section: "Calling", metric: "Total Calls", value: calls.summary.totalCalls },
        { section: "Calling", metric: "Incoming Calls", value: calls.summary.incomingCalls },
        { section: "Calling", metric: "Outgoing Calls", value: calls.summary.outgoingCalls },
        { section: "Calling", metric: "Answered Calls", value: calls.summary.answeredCalls },
        { section: "Calling", metric: "Missed Calls", value: calls.summary.missedCalls },
        { section: "Calling", metric: "Average Call Duration (s)", value: calls.summary.avgDurationSeconds },
        { section: "Calling", metric: "Total Call Duration (s)", value: calls.summary.totalDurationSeconds },
        { section: "Follow-ups", metric: "Total Tasks", value: followups.summary.totalTasks },
        { section: "Follow-ups", metric: "Completed Tasks", value: followups.summary.completedTasks },
        { section: "Follow-ups", metric: "Overdue Tasks", value: followups.summary.overdueTasks },
        { section: "Follow-ups", metric: "Task Completion Rate (%)", value: followups.summary.completionRate },
        { section: "Follow-ups", metric: "Upcoming Callbacks", value: followups.summary.upcomingCallbacks },
        { section: "Follow-ups", metric: "Completed Callbacks", value: followups.summary.completedCallbacks },
        { section: "Follow-ups", metric: "Overdue Callbacks", value: followups.summary.overdueCallbacks },
    ];

    const metadata = {
        reportType: REPORT_TYPES.SUMMARY,
        generatedAt: new Date().toISOString(),
        dateRange: overview.dateRange,
        totalRecords: summaryRows.length,
    };

    if (exportFormat !== "json") {
        const headers = ["Section", "Metric", "Value"];
        const exportRows = summaryRows.map((r) => [r.section, r.metric, r.value]);
        return buildExportResponse({
            format: exportFormat,
            baseFilename: "my-connect-executive-summary-report",
            title: "Executive Summary Report",
            metadata,
            headers,
            exportRows,
        });
    }

    return {
        metadata,
        overview: overview.summary,
        leads: leads.summary,
        calls: calls.summary,
        followups: followups.summary,
        rows: summaryRows,
    };
};

// ============================================================================
// SCHEDULED REPORTS CRUD & WORKER INTEGRATION
// ============================================================================

const computeNextRunAt = (frequency, fromDate = new Date()) => {
    const base = new Date(fromDate.getTime());
    if (frequency === REPORT_FREQUENCIES.DAILY) {
        base.setUTCDate(base.getUTCDate() + 1);
        return base;
    }
    if (frequency === REPORT_FREQUENCIES.WEEKLY) {
        base.setUTCDate(base.getUTCDate() + 7);
        return base;
    }
    // MONTHLY
    base.setUTCMonth(base.getUTCMonth() + 1);
    return base;
};

const parseAndValidateScheduleScope = async (prisma, user, payload) => {
    if (user.role !== ROLES.SUPER_ADMIN && user.role !== ROLES.BRANCH_ADMIN) {
        throw new AppError("Only Super Admins and Branch Admins can manage scheduled reports.", 403);
    }

    let organizationId = parseOptionalPositiveInt(payload.organizationId, "organizationId");
    let branchId = parseOptionalPositiveInt(payload.branchId, "branchId");

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (!user.organizationId || !user.branchId) {
            throw new AppError("Branch Admin account requires valid organization and branch.", 403);
        }
        if (organizationId && organizationId !== user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        if (branchId && branchId !== user.branchId) {
            throw new AppError("Access denied. Branch is outside your scope.", 403);
        }
        organizationId = user.organizationId;
        branchId = user.branchId;
    } else if (user.organizationId !== null) {
        if (organizationId && organizationId !== user.organizationId) {
            throw new AppError("Access denied. Organization is outside your scope.", 403);
        }
        organizationId = user.organizationId;
    }

    if (branchId) {
        const branch = await prisma.branch.findUnique({
            where: { id: branchId },
            select: { id: true, organizationId: true },
        });
        if (!branch) {
            throw new AppError("Selected branch does not exist.", 404);
        }
        if (organizationId && branch.organizationId !== organizationId) {
            throw new AppError("Selected branch does not belong to the selected organization.", 400);
        }
        organizationId = branch.organizationId;
    } else if (organizationId) {
        const org = await prisma.organization.findUnique({
            where: { id: organizationId },
            select: { id: true },
        });
        if (!org) {
            throw new AppError("Selected organization does not exist.", 404);
        }
    }

    return { organizationId: organizationId || null, branchId: branchId || null };
};

const validateRecipients = async (prisma, { recipientUserIds, recipientEmails, organizationId, branchId }) => {
    const rawUserIds = Array.isArray(recipientUserIds) ? recipientUserIds : [];
    const normalizedUserIds = [];
    for (const rawId of rawUserIds) {
        const parsed = parseOptionalPositiveInt(rawId, "recipientUserId");
        if (parsed && !normalizedUserIds.includes(parsed)) {
            normalizedUserIds.push(parsed);
        }
    }

    if (normalizedUserIds.length > 0) {
        const users = await prisma.user.findMany({
            where: { id: { in: normalizedUserIds }, isActive: true },
            select: { id: true, organizationId: true, branchId: true },
        });
        if (users.length !== normalizedUserIds.length) {
            throw new AppError("All recipient users must be active existing users.", 400);
        }
        for (const recipient of users) {
            if (organizationId && recipient.organizationId !== null && recipient.organizationId !== organizationId) {
                throw new AppError("Recipient user is outside the scheduled report organization scope.", 403);
            }
            if (branchId && recipient.branchId !== null && recipient.branchId !== branchId) {
                throw new AppError("Recipient user is outside the scheduled report branch scope.", 403);
            }
        }
    }

    const rawEmails = Array.isArray(recipientEmails) ? recipientEmails : [];
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const normalizedEmails = [];
    for (const rawEmail of rawEmails) {
        const trimmed = String(rawEmail || "").trim().toLowerCase();
        if (!trimmed) continue;
        if (!emailRegex.test(trimmed)) {
            throw new AppError(`Invalid recipient email: ${rawEmail}.`, 400);
        }
        if (!normalizedEmails.includes(trimmed)) {
            normalizedEmails.push(trimmed);
        }
    }

    if (normalizedUserIds.length === 0 && normalizedEmails.length === 0) {
        throw new AppError("Provide at least one recipient user or recipient email.", 400);
    }

    return { normalizedUserIds, normalizedEmails };
};

const buildScheduleAccessWhere = (user) => {
    if (user.role === ROLES.BRANCH_ADMIN) {
        return {
            organizationId: user.organizationId || -1,
            branchId: user.branchId || -1,
        };
    }
    if (user.organizationId !== null) {
        return { organizationId: user.organizationId };
    }
    return {};
};

const assertScheduleAccess = (user, schedule) => {
    if (user.role === ROLES.BRANCH_ADMIN) {
        if (schedule.organizationId !== user.organizationId || schedule.branchId !== user.branchId) {
            throw new AppError("Access denied. Scheduled report is outside your branch scope.", 403);
        }
    } else if (user.organizationId !== null && schedule.organizationId !== user.organizationId) {
        throw new AppError("Access denied. Scheduled report is outside your organization scope.", 403);
    }
};

const listScheduledReports = async (user) => {
    const prisma = getPrismaClient();
    const where = buildScheduleAccessWhere(user);

    const schedules = await prisma.scheduledReport.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
            organization: { select: { id: true, name: true } },
            branch: { select: { id: true, name: true } },
            createdBy: { select: { id: true, name: true, role: true } },
        },
    });

    return schedules.map((s) => ({
        ...s,
        recipientUserIds: Array.isArray(s.recipientUserIds) ? s.recipientUserIds : [],
        recipientEmails: Array.isArray(s.recipientEmails) ? s.recipientEmails : [],
        emailDeliveryAvailable: isEmailConfigured(),
    }));
};

const createScheduledReport = async (user, body = {}) => {
    const prisma = getPrismaClient();
    const name = normalizeRequiredString(body.name, "Schedule name", 150);
    const reportType = String(body.reportType || "").trim().toUpperCase();
    const frequency = String(body.frequency || "").trim().toUpperCase();

    if (!VALID_REPORT_TYPE_SET.has(reportType)) {
        throw new AppError(`Invalid reportType: ${body.reportType}.`, 400);
    }
    if (!VALID_FREQUENCY_SET.has(frequency)) {
        throw new AppError(`Invalid frequency: ${body.frequency}.`, 400);
    }

    const { organizationId, branchId } = await parseAndValidateScheduleScope(prisma, user, body);
    const { normalizedUserIds, normalizedEmails } = await validateRecipients(prisma, {
        recipientUserIds: body.recipientUserIds,
        recipientEmails: body.recipientEmails,
        organizationId,
        branchId,
    });

    const isEnabled = body.isEnabled === undefined ? true : Boolean(body.isEnabled);
    const now = new Date();
    const nextRunAt = computeNextRunAt(frequency, now);

    return prisma.scheduledReport.create({
        data: {
            name,
            reportType,
            frequency,
            organizationId,
            branchId,
            createdById: user.id,
            recipientUserIds: normalizedUserIds,
            recipientEmails: normalizedEmails,
            isEnabled,
            nextRunAt,
        },
        include: {
            organization: { select: { id: true, name: true } },
            branch: { select: { id: true, name: true } },
            createdBy: { select: { id: true, name: true, role: true } },
        },
    });
};

const updateScheduledReport = async (user, id, body = {}) => {
    const prisma = getPrismaClient();
    const scheduleId = parseOptionalPositiveInt(id, "scheduleId");
    if (!scheduleId) {
        throw new AppError("Valid schedule ID is required.", 400);
    }

    const existing = await prisma.scheduledReport.findUnique({ where: { id: scheduleId } });
    if (!existing) {
        throw new AppError("Scheduled report not found.", 404);
    }
    assertScheduleAccess(user, existing);

    const name =
        body.name !== undefined
            ? normalizeRequiredString(body.name, "Schedule name", 150)
            : existing.name;
    const reportType =
        body.reportType !== undefined
            ? String(body.reportType).trim().toUpperCase()
            : existing.reportType;
    const frequency =
        body.frequency !== undefined
            ? String(body.frequency).trim().toUpperCase()
            : existing.frequency;

    if (!VALID_REPORT_TYPE_SET.has(reportType)) {
        throw new AppError(`Invalid reportType: ${body.reportType}.`, 400);
    }
    if (!VALID_FREQUENCY_SET.has(frequency)) {
        throw new AppError(`Invalid frequency: ${body.frequency}.`, 400);
    }

    const { organizationId, branchId } = await parseAndValidateScheduleScope(prisma, user, {
        organizationId:
            body.organizationId !== undefined ? body.organizationId : existing.organizationId,
        branchId: body.branchId !== undefined ? body.branchId : existing.branchId,
    });

    const { normalizedUserIds, normalizedEmails } = await validateRecipients(prisma, {
        recipientUserIds:
            body.recipientUserIds !== undefined ? body.recipientUserIds : existing.recipientUserIds,
        recipientEmails:
            body.recipientEmails !== undefined ? body.recipientEmails : existing.recipientEmails,
        organizationId,
        branchId,
    });

    const isEnabled =
        body.isEnabled !== undefined ? Boolean(body.isEnabled) : existing.isEnabled;

    return prisma.scheduledReport.update({
        where: { id: scheduleId },
        data: {
            name,
            reportType,
            frequency,
            organizationId,
            branchId,
            recipientUserIds: normalizedUserIds,
            recipientEmails: normalizedEmails,
            isEnabled,
            ...(frequency !== existing.frequency
                ? { nextRunAt: computeNextRunAt(frequency, new Date()) }
                : {}),
        },
        include: {
            organization: { select: { id: true, name: true } },
            branch: { select: { id: true, name: true } },
            createdBy: { select: { id: true, name: true, role: true } },
        },
    });
};

const toggleScheduledReportStatus = async (user, id, body = {}) => {
    const prisma = getPrismaClient();
    const scheduleId = parseOptionalPositiveInt(id, "scheduleId");
    if (!scheduleId) {
        throw new AppError("Valid schedule ID is required.", 400);
    }

    const existing = await prisma.scheduledReport.findUnique({ where: { id: scheduleId } });
    if (!existing) {
        throw new AppError("Scheduled report not found.", 404);
    }
    assertScheduleAccess(user, existing);

    const isEnabled = requireBooleanField(body.isEnabled, "isEnabled");
    const now = new Date();
    const shouldResetNextRun = isEnabled && existing.nextRunAt.getTime() < now.getTime();

    return prisma.scheduledReport.update({
        where: { id: scheduleId },
        data: {
            isEnabled,
            ...(shouldResetNextRun
                ? { nextRunAt: computeNextRunAt(existing.frequency, now) }
                : {}),
        },
    });
};

const deleteScheduledReport = async (user, id) => {
    const prisma = getPrismaClient();
    const scheduleId = parseOptionalPositiveInt(id, "scheduleId");
    if (!scheduleId) {
        throw new AppError("Valid schedule ID is required.", 400);
    }

    const existing = await prisma.scheduledReport.findUnique({ where: { id: scheduleId } });
    if (!existing) {
        throw new AppError("Scheduled report not found.", 404);
    }
    assertScheduleAccess(user, existing);

    await prisma.scheduledReport.delete({ where: { id: scheduleId } });
    return { id: scheduleId };
};

const getPresetForFrequency = (frequency) => {
    if (frequency === REPORT_FREQUENCIES.DAILY) return "today";
    if (frequency === REPORT_FREQUENCIES.WEEKLY) return "last_7_days";
    return "last_30_days";
};

/**
 * Executes a single scheduled report run safely, storing in-app notifications via Phase 5
 * notificationService (respecting NotificationPreference) and updating lastRunAt / nextRunAt.
 */
const executeScheduledReportRun = async (schedule, { prisma, now = new Date() } = {}) => {
    const db = prisma || getPrismaClient();

    // Load current creator scope from DB so deactivated/downgraded creators never leak data
    const creator = await db.user.findUnique({
        where: { id: schedule.createdById },
        select: {
            id: true,
            role: true,
            organizationId: true,
            branchId: true,
            teamId: true,
            isActive: true,
        },
    });

    if (!creator || !creator.isActive) {
        return { executed: false, reason: "Schedule creator is inactive or missing." };
    }

    const preset = getPresetForFrequency(schedule.frequency);
    const scopeQuery = {
        preset,
        ...(schedule.organizationId ? { organizationId: schedule.organizationId } : {}),
        ...(schedule.branchId ? { branchId: schedule.branchId } : {}),
    };

    const overview = await analyticsService.getOverviewAnalytics(creator, scopeQuery);
    const s = overview.summary;
    const digestText =
        `${schedule.name} (${schedule.frequency} ${schedule.reportType}): ` +
        `${s.totalLeads} leads (${s.convertedLeads} converted, ${s.conversionRate}%), ` +
        `${s.totalCalls} calls, ${s.pendingTasks} pending tasks (${s.overdueTasks} overdue).`;

    const runBucket = schedule.nextRunAt.toISOString();
    const recipientIds = Array.isArray(schedule.recipientUserIds) ? schedule.recipientUserIds : [];
    let notificationsSent = 0;

    for (const recipientId of recipientIds) {
        const res = await createNotification(db, {
            recipientId,
            organizationId: schedule.organizationId,
            branchId: schedule.branchId,
            type: NOTIFICATION_TYPES.SYSTEM_ALERT,
            title: `Scheduled Report: ${schedule.name}`,
            message: digestText,
            relatedEntityType: "SCHEDULED_REPORT",
            relatedEntityId: schedule.id,
            actionUrl: `/reports?type=${schedule.reportType.toLowerCase()}`,
            dedupeKey: `SCHEDULED_REPORT:${schedule.id}:${runBucket}:USER:${recipientId}`,
        });
        if (res.created) {
            notificationsSent += 1;
        }
    }

    // Optional external emails only when SMTP credentials are configured
    const emails = Array.isArray(schedule.recipientEmails) ? schedule.recipientEmails : [];
    let emailsAttempted = 0;
    if (isEmailConfigured()) {
        for (const to of emails) {
            await sendNotificationEmail({
                to,
                subject: `MY CONNECT Report: ${schedule.name}`,
                text: digestText,
            });
            emailsAttempted += 1;
        }
    }

    const nextRunAt = computeNextRunAt(schedule.frequency, now);
    await db.scheduledReport.update({
        where: { id: schedule.id },
        data: {
            lastRunAt: now,
            nextRunAt,
        },
    });

    return {
        executed: true,
        notificationsSent,
        emailsAttempted,
        nextRunAt,
    };
};

/**
 * Invoked by Phase 5 reminderScheduler to process any due scheduled reports without duplicate workers.
 */
const processDueScheduledReports = async () => {
    const prisma = getPrismaClient();
    const now = new Date();
    const summary = {
        reportsProcessed: 0,
        reportNotificationsSent: 0,
        errors: [],
    };

    const dueSchedules = await prisma.scheduledReport.findMany({
        where: {
            isEnabled: true,
            nextRunAt: { lte: now },
        },
        take: 50,
    });

    for (const schedule of dueSchedules) {
        try {
            const res = await executeScheduledReportRun(schedule, { prisma, now });
            if (res.executed) {
                summary.reportsProcessed += 1;
                summary.reportNotificationsSent += res.notificationsSent;
            }
        } catch (err) {
            summary.errors.push(`ScheduledReport ${schedule.id}: ${err.message}`);
        }
    }

    return summary;
};

module.exports = {
    REPORT_TYPES,
    REPORT_FREQUENCIES,
    calcPercentage,
    getLeadsReport,
    getCallsReport,
    getEmployeesReport,
    getBranchesReport,
    getFollowUpsReport,
    getSummaryReport,
    listScheduledReports,
    createScheduledReport,
    updateScheduledReport,
    toggleScheduledReportStatus,
    deleteScheduledReport,
    computeNextRunAt,
    executeScheduledReportRun,
    processDueScheduledReports,
};
