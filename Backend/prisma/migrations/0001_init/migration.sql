-- CreateTable
CREATE TABLE `users` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(100) NOT NULL,
    `email` VARCHAR(255) NOT NULL,
    `password` VARCHAR(255) NOT NULL,
    `role` ENUM('SUPER_ADMIN', 'BRANCH_ADMIN', 'TEAM_LEADER', 'EMPLOYEE') NOT NULL DEFAULT 'EMPLOYEE',
    `organization_id` INTEGER NULL,
    `branch_id` INTEGER NULL,
    `team_id` INTEGER NULL,
    `extension` VARCHAR(20) NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    INDEX `idx_users_role`(`role`),
    INDEX `idx_users_organization_id`(`organization_id`),
    INDEX `idx_users_branch_id`(`branch_id`),
    INDEX `idx_users_team_id`(`team_id`),
    INDEX `idx_users_org_branch_team`(`organization_id`, `branch_id`, `team_id`),
    INDEX `idx_users_is_active`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
