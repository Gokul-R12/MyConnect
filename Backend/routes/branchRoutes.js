const express = require("express");
const {
    getBranches,
    getBranchById,
    createBranch,
    updateBranch,
    updateBranchStatus,
} = require("../controllers/branchController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), getBranches);
router.get("/:id", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), getBranchById);
router.post("/", authorize(ROLES.SUPER_ADMIN), createBranch);
router.put("/:id", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), updateBranch);
router.patch("/:id/status", authorize(ROLES.SUPER_ADMIN), updateBranchStatus);

module.exports = router;
