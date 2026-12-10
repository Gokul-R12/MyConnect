const express = require("express");
const {
    getOrganizations,
    getOrganizationById,
    createOrganization,
    updateOrganization,
    updateOrganizationStatus,
} = require("../controllers/organizationController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");

const router = express.Router();

router.use(protect, verifyCsrf, authorize(ROLES.SUPER_ADMIN));

router.get("/", getOrganizations);
router.get("/:id", getOrganizationById);
router.post("/", createOrganization);
router.put("/:id", updateOrganization);
router.patch("/:id/status", updateOrganizationStatus);

module.exports = router;
