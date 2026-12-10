const { TaskPriority, TaskStatus, TaskType } = require("@prisma/client");
const AppError = require("./apiError");
const { ROLES } = require("./userHelpers");
const { LEAD_USER_SAFE_SELECT } = require("./leadHelpers");

const TASK_TYPES = Object.freeze({ ...TaskType });
const TASK_PRIORITIES = Object.freeze({ ...TaskPriority });
const TASK_STATUSES = Object.freeze({ ...TaskStatus });

const VALID_TASK_TYPE_SET = new Set(Object.values(TASK_TYPES));
const VALID_TASK_PRIORITY_SET = new Set(Object.values(TASK_PRIORITIES));
const VALID_TASK_STATUS_SET = new Set(Object.values(TASK_STATUSES));

const TASK_INCLUDE = Object.freeze({
    organization: { select: { id: true, name: true, code: true } },
    branch: { select: { id: true, name: true, code: true } },
    team: { select: { id: true, name: true, code: true } },
    lead: {
        select: {
            id: true,
            leadNumber: true,
            firstName: true,
            lastName: true,
            phone: true,
            status: true,
        },
    },
    assignedTo: { select: LEAD_USER_SAFE_SELECT },
    createdBy: { select: LEAD_USER_SAFE_SELECT },
});

const isTaskOverdue = (task) => {
    if (!task || !task.dueAt) return false;
    if (task.status !== TASK_STATUSES.PENDING && task.status !== TASK_STATUSES.IN_PROGRESS) {
        return false;
    }
    return new Date(task.dueAt).getTime() < Date.now();
};

const serializeTask = (task) => {
    if (!task) return null;
    return {
        ...task,
        isOverdue: isTaskOverdue(task),
    };
};

const buildTaskScopeWhere = (user) => {
    if (user.role === ROLES.SUPER_ADMIN) {
        return user.organizationId !== null ? { organizationId: user.organizationId } : {};
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        return {
            branchId: user.branchId || -1,
            ...(user.organizationId !== null ? { organizationId: user.organizationId } : {}),
        };
    }

    if (user.role === ROLES.TEAM_LEADER) {
        return {
            branchId: user.branchId || -1,
            teamId: user.teamId || -1,
        };
    }

    return {
        assignedToId: user.id,
    };
};

const assertTaskAccess = (user, task) => {
    if (!task) {
        throw new AppError("Task not found.", 404);
    }

    if (user.role === ROLES.SUPER_ADMIN) {
        if (user.organizationId !== null && task.organizationId !== user.organizationId) {
            throw new AppError("Access denied. Task belongs to another organization.", 403);
        }
        return;
    }

    if (user.role === ROLES.BRANCH_ADMIN) {
        if (!user.branchId || task.branchId !== user.branchId) {
            throw new AppError("Access denied. Task belongs to another branch.", 403);
        }
        return;
    }

    if (user.role === ROLES.TEAM_LEADER) {
        if (!user.teamId || task.teamId !== user.teamId || task.branchId !== user.branchId) {
            throw new AppError("Access denied. Task belongs to another team.", 403);
        }
        return;
    }

    if (task.assignedToId !== user.id) {
        throw new AppError("Access denied. You can only access tasks assigned to you.", 403);
    }
};

module.exports = {
    TASK_TYPES,
    TASK_PRIORITIES,
    TASK_STATUSES,
    VALID_TASK_TYPE_SET,
    VALID_TASK_PRIORITY_SET,
    VALID_TASK_STATUS_SET,
    TASK_INCLUDE,
    isTaskOverdue,
    serializeTask,
    buildTaskScopeWhere,
    assertTaskAccess,
};
