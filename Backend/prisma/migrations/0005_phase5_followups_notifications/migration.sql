-- CreateTable
CREATE TABLE `tasks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `title` VARCHAR(200) NOT NULL,
    `description` TEXT NULL,
    `task_type` ENUM('GENERAL', 'LEAD_FOLLOW_UP', 'DOCUMENT_COLLECTION', 'CUSTOMER_MEETING', 'INTERNAL_TASK', 'OTHER') NOT NULL DEFAULT 'GENERAL',
    `priority` ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
    `status` ENUM('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'PENDING',
    `due_at` DATETIME(3) NOT NULL,
    `completed_at` DATETIME(3) NULL,
    `organization_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `team_id` INTEGER NULL,
    `lead_id` INTEGER NULL,
    `assigned_to_id` INTEGER NOT NULL,
    `created_by_id` INTEGER NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_tasks_organization_id`(`organization_id`),
    INDEX `idx_tasks_branch_id`(`branch_id`),
    INDEX `idx_tasks_team_id`(`team_id`),
    INDEX `idx_tasks_lead_id`(`lead_id`),
    INDEX `idx_tasks_assigned_to_id`(`assigned_to_id`),
    INDEX `idx_tasks_created_by_id`(`created_by_id`),
    INDEX `idx_tasks_status`(`status`),
    INDEX `idx_tasks_priority`(`priority`),
    INDEX `idx_tasks_task_type`(`task_type`),
    INDEX `idx_tasks_due_at`(`due_at`),
    INDEX `idx_tasks_assignee_status_due`(`assigned_to_id`, `status`, `due_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `recipient_id` INTEGER NOT NULL,
    `organization_id` INTEGER NOT NULL,
    `branch_id` INTEGER NULL,
    `type` ENUM('LEAD_ASSIGNED', 'LEAD_REASSIGNED', 'TASK_ASSIGNED', 'TASK_DUE', 'TASK_OVERDUE', 'CALLBACK_REMINDER', 'CALLBACK_OVERDUE', 'CALL_LOGGED', 'SYSTEM_ALERT') NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `message` TEXT NOT NULL,
    `related_entity_type` VARCHAR(50) NULL,
    `related_entity_id` INTEGER NULL,
    `action_url` VARCHAR(255) NULL,
    `dedupe_key` VARCHAR(180) NULL,
    `is_read` BOOLEAN NOT NULL DEFAULT false,
    `read_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `notifications_dedupe_key_key`(`dedupe_key`),
    INDEX `idx_notifications_recipient_id`(`recipient_id`),
    INDEX `idx_notifications_is_read`(`is_read`),
    INDEX `idx_notifications_type`(`type`),
    INDEX `idx_notifications_created_at`(`created_at`),
    INDEX `idx_notifications_organization_id`(`organization_id`),
    INDEX `idx_notifications_branch_id`(`branch_id`),
    INDEX `idx_notifications_recipient_read_created`(`recipient_id`, `is_read`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_deliveries` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `notification_id` INTEGER NOT NULL,
    `channel` ENUM('IN_APP', 'EMAIL') NOT NULL,
    `status` ENUM('PENDING', 'SENT', 'FAILED', 'READ') NOT NULL DEFAULT 'PENDING',
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `last_attempt_at` DATETIME(3) NULL,
    `sent_at` DATETIME(3) NULL,
    `error_message` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_notification_deliveries_channel_status`(`channel`, `status`),
    INDEX `idx_notification_deliveries_created_at`(`created_at`),
    UNIQUE INDEX `uq_notification_deliveries_notif_channel`(`notification_id`, `channel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `notification_preferences` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `user_id` INTEGER NOT NULL,
    `in_app_enabled` BOOLEAN NOT NULL DEFAULT true,
    `email_enabled` BOOLEAN NOT NULL DEFAULT false,
    `task_reminders_enabled` BOOLEAN NOT NULL DEFAULT true,
    `callback_reminders_enabled` BOOLEAN NOT NULL DEFAULT true,
    `lead_assignment_enabled` BOOLEAN NOT NULL DEFAULT true,
    `daily_summary_enabled` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `notification_preferences_user_id_key`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_branch_id_organization_id_fkey` FOREIGN KEY (`branch_id`, `organization_id`) REFERENCES `branches`(`id`, `organization_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_recipient_id_fkey` FOREIGN KEY (`recipient_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_deliveries` ADD CONSTRAINT `notification_deliveries_notification_id_fkey` FOREIGN KEY (`notification_id`) REFERENCES `notifications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notification_preferences` ADD CONSTRAINT `notification_preferences_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
