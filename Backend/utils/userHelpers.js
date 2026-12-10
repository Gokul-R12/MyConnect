const bcrypt = require("bcryptjs");
const { Role } = require("@prisma/client");

const ROLES = Object.freeze({ ...Role });
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const USER_SAFE_SELECT = Object.freeze({
    id: true,
    name: true,
    email: true,
    role: true,
    organizationId: true,
    branchId: true,
    teamId: true,
    extension: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
});

const hashPassword = async (plainPassword) => {
    const salt = await bcrypt.genSalt(12);
    return bcrypt.hash(plainPassword, salt);
};

const comparePassword = async (candidatePassword, passwordHash) => {
    if (!candidatePassword || !passwordHash) {
        return false;
    }
    return bcrypt.compare(candidatePassword, passwordHash);
};

/**
 * Strips sensitive fields and returns a consistent API user profile.
 */
const toSafeUserProfile = (user) => {
    if (!user) {
        return null;
    }

    return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        organizationId: user.organizationId,
        branchId: user.branchId,
        teamId: user.teamId,
        extension: user.extension,
        isActive: user.isActive,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
    };
};

module.exports = {
    ROLES,
    EMAIL_REGEX,
    USER_SAFE_SELECT,
    hashPassword,
    comparePassword,
    toSafeUserProfile,
};
