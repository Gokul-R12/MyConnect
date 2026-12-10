const express = require("express");
const { getCsrfToken, login, getMe, logout } = require("../controllers/authController");
const { protect, verifyCsrf } = require("../middleware/authMiddleware");

const router = express.Router();

router.get("/csrf", getCsrfToken);
router.post("/login", login);
router.get("/me", protect, getMe);
router.post("/logout", verifyCsrf, logout);

module.exports = router;
