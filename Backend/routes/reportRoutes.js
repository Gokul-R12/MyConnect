const express = require("express");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");
const reportController = require("../controllers/reportController");

const router = express.Router();

router.use(protect);

// Scoped report endpoints (JSON & server-side CSV via ?format=csv)
router.get("/leads", reportController.getLeadsReport);
router.get("/calls", reportController.getCallsReport);
router.get("/employees", reportController.getEmployeesReport);
router.get("/branches", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), reportController.getBranchesReport);
router.get("/followups", reportController.getFollowUpsReport);
router.get("/summary", reportController.getSummaryReport);

// Scheduled report infrastructure (authorized admins only)
router.get("/schedules", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), reportController.listSchedules);
router.post(
    "/schedules",
    verifyCsrf,
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN),
    reportController.createSchedule
);
router.put(
    "/schedules/:id",
    verifyCsrf,
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN),
    reportController.updateSchedule
);
router.patch(
    "/schedules/:id/status",
    verifyCsrf,
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN),
    reportController.toggleScheduleStatus
);
router.delete(
    "/schedules/:id",
    verifyCsrf,
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN),
    reportController.deleteSchedule
);

module.exports = router;
