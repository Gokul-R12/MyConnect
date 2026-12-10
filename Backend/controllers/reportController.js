const reportService = require("../services/reportService");

const sendReportResult = (res, result) => {
    if (result && result.exportType && result.buffer !== undefined) {
        res.setHeader("Content-Type", result.mimeType);
        res.setHeader("Content-Disposition", `attachment; filename="${result.filename}"`);
        return res.status(200).send(result.buffer);
    }
    if (result && typeof result.csv === "string") {
        res.setHeader("Content-Type", "text/csv; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${result.filename || "report.csv"}"`);
        return res.status(200).send(result.csv);
    }
    return res.status(200).json({ success: true, ...result });
};

const getLeadsReport = async (req, res) => {
    const result = await reportService.getLeadsReport(req.user, req.query);
    return sendReportResult(res, result);
};

const getCallsReport = async (req, res) => {
    const result = await reportService.getCallsReport(req.user, req.query);
    return sendReportResult(res, result);
};

const getEmployeesReport = async (req, res) => {
    const result = await reportService.getEmployeesReport(req.user, req.query);
    return sendReportResult(res, result);
};

const getBranchesReport = async (req, res) => {
    const result = await reportService.getBranchesReport(req.user, req.query);
    return sendReportResult(res, result);
};

const getFollowUpsReport = async (req, res) => {
    const result = await reportService.getFollowUpsReport(req.user, req.query);
    return sendReportResult(res, result);
};

const getSummaryReport = async (req, res) => {
    const result = await reportService.getSummaryReport(req.user, req.query);
    return sendReportResult(res, result);
};

const listSchedules = async (req, res) => {
    const schedules = await reportService.listScheduledReports(req.user);
    return res.status(200).json({ success: true, data: schedules });
};

const createSchedule = async (req, res) => {
    const created = await reportService.createScheduledReport(req.user, req.body);
    return res.status(201).json({ success: true, data: created });
};

const updateSchedule = async (req, res) => {
    const updated = await reportService.updateScheduledReport(req.user, req.params.id, req.body);
    return res.status(200).json({ success: true, data: updated });
};

const toggleScheduleStatus = async (req, res) => {
    const updated = await reportService.toggleScheduledReportStatus(
        req.user,
        req.params.id,
        req.body
    );
    return res.status(200).json({ success: true, data: updated });
};

const deleteSchedule = async (req, res) => {
    const deleted = await reportService.deleteScheduledReport(req.user, req.params.id);
    return res.status(200).json({ success: true, data: deleted });
};

module.exports = {
    getLeadsReport,
    getCallsReport,
    getEmployeesReport,
    getBranchesReport,
    getFollowUpsReport,
    getSummaryReport,
    listSchedules,
    createSchedule,
    updateSchedule,
    toggleScheduleStatus,
    deleteSchedule,
};
