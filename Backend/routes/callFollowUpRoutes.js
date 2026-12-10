const express = require("express");
const {
    getFollowUps,
    getUpcomingFollowUps,
    getFollowUpById,
    createFollowUp,
    updateFollowUp,
    completeFollowUp,
    cancelFollowUp,
} = require("../controllers/callFollowUpController");
const { protect, verifyCsrf } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/upcoming", getUpcomingFollowUps);
router.get("/", getFollowUps);
router.post("/", createFollowUp);
router.get("/:id", getFollowUpById);
router.put("/:id", updateFollowUp);
router.patch("/:id/complete", completeFollowUp);
router.patch("/:id/cancel", cancelFollowUp);

module.exports = router;
