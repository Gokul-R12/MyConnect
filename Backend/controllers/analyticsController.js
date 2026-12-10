const analyticsService = require("../services/analyticsService");

const getOverview = async (req, res) => {
    const data = await analyticsService.getOverviewAnalytics(req.user, req.query);
    return res.status(200).json({ success: true, data });
};

const getLeads = async (req, res) => {
    const data = await analyticsService.getLeadAnalytics(req.user, req.query);
    return res.status(200).json({ success: true, data });
};

const getCalls = async (req, res) => {
    const data = await analyticsService.getCallAnalytics(req.user, req.query);
    return res.status(200).json({ success: true, data });
};

const getEmployees = async (req, res) => {
    const result = await analyticsService.getEmployeePerformanceAnalytics(req.user, req.query);
    return res.status(200).json({
        success: true,
        dateRange: result.dateRange,
        data: result.data,
        pagination: result.pagination,
    });
};

const getBranches = async (req, res) => {
    const result = await analyticsService.getEntityComparisonAnalytics({
        user: req.user,
        query: req.query,
        entityType: "branch",
    });
    return res.status(200).json({
        success: true,
        dateRange: result.dateRange,
        data: result.data,
    });
};

const getTeams = async (req, res) => {
    const result = await analyticsService.getEntityComparisonAnalytics({
        user: req.user,
        query: req.query,
        entityType: "team",
    });
    return res.status(200).json({
        success: true,
        dateRange: result.dateRange,
        data: result.data,
    });
};

const getFollowUps = async (req, res) => {
    const data = await analyticsService.getFollowUpAnalytics(req.user, req.query);
    return res.status(200).json({ success: true, data });
};

module.exports = {
    getOverview,
    getLeads,
    getCalls,
    getEmployees,
    getBranches,
    getTeams,
    getFollowUps,
};
