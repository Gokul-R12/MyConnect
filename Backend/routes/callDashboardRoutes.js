const express = require("express");
const { getCallDashboard } = require("../controllers/callDashboardController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/", protect, getCallDashboard);

module.exports = router;
