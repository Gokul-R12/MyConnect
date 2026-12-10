const express = require("express");
const {
    getCalls,
    getCallById,
    createCall,
    updateCall,
    updateCallStatus,
    getCallsByLead,
    getCallsByEmployee,
    exportCallsCsv,
    transferCall,
    streamCallRecording,
} = require("../controllers/callController");
const { protect, verifyCsrf } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect, verifyCsrf);

// Static and scoped routes before /:id
router.get("/export", exportCallsCsv);
router.get("/lead/:leadId", getCallsByLead);
router.get("/employee/:employeeId", getCallsByEmployee);

router.get("/", getCalls);
router.post("/", createCall);
router.get("/:id", getCallById);
router.put("/:id", updateCall);
router.patch("/:id/status", updateCallStatus);
router.post("/:id/transfer", transferCall);
router.get("/:id/recording", streamCallRecording);

module.exports = router;
