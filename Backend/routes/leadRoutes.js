const express = require("express");
const multer = require("multer");
const {
    getLeads,
    getLeadById,
    createLead,
    updateLead,
    updateLeadStatus,
    updateLeadPriority,
    assignLead,
    bulkAssignLeads,
    archiveLead,
    getLeadActivities,
    addLeadActivity,
    downloadLeadTemplate,
    importLeads,
} = require("../controllers/leadController");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");
const AppError = require("../utils/apiError");

const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter(_req, file, cb) {
        const isCsvMime =
            file.mimetype === "text/csv" ||
            file.mimetype === "application/vnd.ms-excel" ||
            file.mimetype === "text/plain";
        const isCsvExt = file.originalname && file.originalname.toLowerCase().endsWith(".csv");
        if (isCsvMime || isCsvExt) {
            return cb(null, true);
        }
        return cb(new AppError("Only .csv files are allowed.", 400));
    },
});

const router = express.Router();

router.use(protect, verifyCsrf);

// Static routes before /:id
router.get("/template", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), downloadLeadTemplate);
router.post(
    "/import",
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN),
    upload.single("file"),
    express.json({ limit: "2mb" }),
    importLeads
);
router.post(
    "/bulk-assign",
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER),
    bulkAssignLeads
);

router.get("/", getLeads);
router.get("/:id", getLeadById);
router.post("/", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), createLead);
router.put("/:id", updateLead);
router.patch("/:id/status", updateLeadStatus);
router.patch(
    "/:id/priority",
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER),
    updateLeadPriority
);
router.patch(
    "/:id/assign",
    authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TEAM_LEADER),
    assignLead
);
router.patch("/:id/archive", authorize(ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN), archiveLead);

router.get("/:id/activities", getLeadActivities);
router.post("/:id/activities", addLeadActivity);

module.exports = router;
