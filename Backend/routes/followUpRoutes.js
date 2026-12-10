const express = require("express");
const { getFollowUpDashboard } = require("../controllers/followUpDashboardController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/dashboard", protect, getFollowUpDashboard);

module.exports = router;
