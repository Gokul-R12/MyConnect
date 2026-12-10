const express = require("express");
const {
    getTasks,
    getMyTasks,
    getUpcomingTasks,
    getOverdueTasks,
    getTaskById,
    createTask,
    updateTask,
    updateTaskStatus,
    assignTask,
    deleteTask,
} = require("../controllers/taskController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect, verifyCsrf);

// Static routes before /:id
router.get("/my", getMyTasks);
router.get("/upcoming", getUpcomingTasks);
router.get("/overdue", getOverdueTasks);

router.get("/", getTasks);
router.post("/", createTask);
router.get("/:id", getTaskById);
router.put("/:id", updateTask);
router.patch("/:id/status", updateTaskStatus);
router.patch(
    "/:id/assign",
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER),
    assignTask
);
router.delete("/:id", deleteTask);

module.exports = router;
