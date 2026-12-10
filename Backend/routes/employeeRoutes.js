const express = require("express");
const {
    getEmployees,
    getEmployeeById,
    createEmployee,
    updateEmployee,
    updateEmployeeStatus,
    updateEmployeeAssignment,
} = require("../controllers/employeeController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER), getEmployees);
router.get("/:id", getEmployeeById);
router.post("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), createEmployee);
router.put("/:id", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER), updateEmployee);
router.patch("/:id/status", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), updateEmployeeStatus);
router.patch("/:id/assignment", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), updateEmployeeAssignment);

module.exports = router;
