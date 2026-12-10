require("dotenv").config();

const app = require("./app");
const { connectDB, disconnectDB } = require("./config/db");
const {
    startReminderScheduler,
    stopReminderScheduler,
} = require("./services/notifications/reminderScheduler");

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || "0.0.0.0";

const startServer = async () => {
    try {
        await connectDB();
        startReminderScheduler();

        const server = app.listen(PORT, HOST, () => {
            console.log(`Server running on ${HOST}:${PORT}`);
        });

        const shutdown = async () => {
            stopReminderScheduler();
            server.close(async () => {
                await disconnectDB();
                process.exit(0);
            });
        };

        process.on("SIGINT", shutdown);
        process.on("SIGTERM", shutdown);
    } catch (error) {
        console.error(`Failed to start server: ${error.message}`);
        stopReminderScheduler();
        await disconnectDB();
        process.exit(1);
    }
};

startServer();
