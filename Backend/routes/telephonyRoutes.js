const express = require("express");
const { protect, verifyCsrf, authorize } = require("../middleware/authMiddleware");
const { ROLES } = require("../utils/userHelpers");
const {
    getTelephonyConfig,
    upsertTelephonyConfig,
    listExtensions,
    initiateOutboundDial,
} = require("../controllers/telephonyController");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/config", getTelephonyConfig);
router.put("/config", authorize(ROLES.SUPER_ADMIN), upsertTelephonyConfig);
router.get("/extensions", listExtensions);
router.post("/dial", initiateOutboundDial);

module.exports = router;
