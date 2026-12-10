const express = require("express");
const { getCrmDashboard } = require("../controllers/crmDashboardController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/dashboard", protect, getCrmDashboard);

module.exports = router;
