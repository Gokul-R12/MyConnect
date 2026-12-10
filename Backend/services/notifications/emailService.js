const nodemailer = require("nodemailer");

let cachedTransportKey = null;
let cachedTransporter = null;

/**
 * Optional email delivery provider adapter powered by nodemailer.
 * Remains safely disabled until SMTP credentials are configured via environment variables.
 */
const isEmailConfigured = () => {
    return Boolean(
        process.env.SMTP_HOST &&
            process.env.SMTP_PORT &&
            process.env.SMTP_USER &&
            process.env.SMTP_PASS &&
            process.env.EMAIL_FROM
    );
};

const getTransporter = () => {
    const port = Number(process.env.SMTP_PORT);
    const secure =
        process.env.SMTP_SECURE === "true" ||
        (process.env.SMTP_SECURE !== "false" && port === 465);

    const key = `${process.env.SMTP_HOST}|${port}|${secure}|${process.env.SMTP_USER}|${process.env.EMAIL_FROM}`;
    if (cachedTransporter && cachedTransportKey === key) {
        return cachedTransporter;
    }

    cachedTransporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST.trim(),
        port,
        secure,
        auth: {
            user: process.env.SMTP_USER.trim(),
            pass: process.env.SMTP_PASS,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
    });
    cachedTransportKey = key;
    return cachedTransporter;
};

const sendNotificationEmail = async ({ to, subject, text, html = null }) => {
    if (!isEmailConfigured()) {
        return {
            sent: false,
            skipped: true,
            reason: "Email provider credentials are not configured.",
        };
    }

    if (!to || !subject || !text) {
        return {
            sent: false,
            skipped: false,
            reason: "Missing recipient, subject, or message body.",
        };
    }

    try {
        const transporter = getTransporter();
        const info = await transporter.sendMail({
            from: process.env.EMAIL_FROM.trim(),
            to: String(to).trim(),
            subject: String(subject).slice(0, 200),
            text: String(text),
            ...(html ? { html: String(html) } : {}),
        });
        return {
            sent: true,
            skipped: false,
            messageId: info.messageId || null,
        };
    } catch (err) {
        return {
            sent: false,
            skipped: false,
            reason: err?.message || "SMTP delivery failed.",
        };
    }
};

module.exports = {
    isEmailConfigured,
    sendNotificationEmail,
};
