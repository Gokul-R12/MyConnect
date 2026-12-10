const path = require("path");
const readline = require("readline");
const { Writable } = require("stream");

require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const { connectDB, disconnectDB } = require("../config/db");
const { ROLES, EMAIL_REGEX, hashPassword } = require("../utils/userHelpers");

/**
 * Prompts the operator in an interactive TTY, optionally masking echoed input.
 */
const promptInput = (question, { hidden = false } = {}) => {
    return new Promise((resolve) => {
        let muted = false;
        const mutableStdout = new Writable({
            write(chunk, encoding, callback) {
                if (!muted) {
                    process.stdout.write(chunk, encoding);
                }
                callback();
            },
        });

        const rl = readline.createInterface({
            input: process.stdin,
            output: hidden ? mutableStdout : process.stdout,
            terminal: true,
        });

        rl.question(question, (answer) => {
            rl.close();
            if (hidden) {
                process.stdout.write("\n");
            }
            resolve(answer);
        });

        if (hidden) {
            muted = true;
        }
    });
};

const getCredentials = async () => {
    let name = process.env.SUPER_ADMIN_NAME ? process.env.SUPER_ADMIN_NAME.trim() : "";
    let email = process.env.SUPER_ADMIN_EMAIL ? process.env.SUPER_ADMIN_EMAIL.trim().toLowerCase() : "";
    let password = process.env.SUPER_ADMIN_PASSWORD || "";

    const isInteractive = Boolean(process.stdin.isTTY && process.stdout.isTTY);

    if (!name && isInteractive) {
        name = (await promptInput("Super Admin full name: ")).trim();
    }

    if (!email && isInteractive) {
        email = (await promptInput("Super Admin email: ")).trim().toLowerCase();
    }

    if (!password && isInteractive) {
        password = await promptInput("Super Admin password (min 8 chars, hidden): ", { hidden: true });
        const confirmPassword = await promptInput("Confirm password (hidden): ", { hidden: true });
        if (password !== confirmPassword) {
            throw new Error("Passwords do not match.");
        }
    }

    if (!name || !email || !password) {
        throw new Error(
            "Missing credentials. Provide SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, and SUPER_ADMIN_PASSWORD via environment variables or run in an interactive terminal."
        );
    }

    if (!EMAIL_REGEX.test(email)) {
        throw new Error("Please provide a valid email address.");
    }

    if (password.length < 8) {
        throw new Error("Password must be at least 8 characters long.");
    }

    return { name, email, password };
};

const createSuperAdmin = async () => {
    try {
        const prisma = await connectDB();

        const existingSuperAdmin = await prisma.user.findFirst({
            where: { role: ROLES.SUPER_ADMIN },
            select: { id: true, email: true },
        });

        if (existingSuperAdmin) {
            console.error(`Super Admin already exists (${existingSuperAdmin.email}). Creation aborted.`);
            process.exitCode = 1;
            return;
        }

        const { name, email, password } = await getCredentials();

        const existingEmailUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true },
        });

        if (existingEmailUser) {
            console.error("A user with that email already exists. Creation aborted.");
            process.exitCode = 1;
            return;
        }

        const passwordHash = await hashPassword(password);

        const superAdmin = await prisma.user.create({
            data: {
                name,
                email,
                password: passwordHash,
                role: ROLES.SUPER_ADMIN,
                isActive: true,
            },
            select: {
                id: true,
                email: true,
                role: true,
            },
        });

        console.log("Initial Super Admin account created successfully:");
        console.log(`- ID: ${superAdmin.id}`);
        console.log(`- Email: ${superAdmin.email}`);
        console.log(`- Role: ${superAdmin.role}`);
    } catch (error) {
        console.error(`Failed to create Super Admin: ${error.message}`);
        process.exitCode = 1;
    } finally {
        await disconnectDB();
    }
};

createSuperAdmin();
