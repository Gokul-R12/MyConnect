const express = require("express");
const {
    getNotifications,
    getUnreadCount,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    getPreferences,
    updatePreferences,
} = require("../controllers/notificationController");
const { protect, verifyCsrf } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, verifyCsrf);

router.get("/unread-count", getUnreadCount);
router.patch("/read-all", markAllNotificationsRead);
router.get("/preferences", getPreferences);
router.put("/preferences", updatePreferences);

router.get("/", getNotifications);
router.patch("/:id/read", markNotificationRead);
router.delete("/:id", deleteNotification);

module.exports = router;
