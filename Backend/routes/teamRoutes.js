const express = require("express");
const {
    getTeams,
    getTeamById,
    createTeam,
    updateTeam,
    updateTeamStatus,
    assignTeamLeader,
} = require("../controllers/teamController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER), getTeams);
router.get("/:id", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER), getTeamById);
router.post("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), createTeam);
router.put("/:id", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), updateTeam);
router.patch("/:id/status", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), updateTeamStatus);
router.patch("/:id/leader", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), assignTeamLeader);

module.exports = router;
