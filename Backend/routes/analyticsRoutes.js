const express = require("express");
const {
    getOverview,
    getLeads,
    getCalls,
    getEmployees,
    getBranches,
    getTeams,
    getFollowUps,
} = require("../controllers/analyticsController");
const { protect, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect);

router.get("/overview", getOverview);
router.get("/leads", getLeads);
router.get("/calls", getCalls);
router.get("/employees", getEmployees);
router.get("/branches", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), getBranches);
router.get("/teams", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER), getTeams);
router.get("/followups", getFollowUps);

module.exports = router;
