-- CreateTable
CREATE TABLE `scheduled_reports` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(150) NOT NULL,
    `report_type` ENUM('SUMMARY', 'LEADS', 'CALLS', 'EMPLOYEES', 'BRANCHES', 'FOLLOWUPS') NOT NULL,
    `frequency` ENUM('DAILY', 'WEEKLY', 'MONTHLY') NOT NULL,
    `organization_id` INTEGER NULL,
    `branch_id` INTEGER NULL,
    `created_by_id` INTEGER NOT NULL,
    `recipient_user_ids` JSON NOT NULL,
    `recipient_emails` JSON NOT NULL,
    `is_enabled` BOOLEAN NOT NULL DEFAULT true,
    `last_run_at` DATETIME(3) NULL,
    `next_run_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_scheduled_reports_organization_id`(`organization_id`),
    INDEX `idx_scheduled_reports_branch_id`(`branch_id`),
    INDEX `idx_scheduled_reports_created_by_id`(`created_by_id`),
    INDEX `idx_scheduled_reports_due`(`is_enabled`, `next_run_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `scheduled_reports` ADD CONSTRAINT `scheduled_reports_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scheduled_reports` ADD CONSTRAINT `scheduled_reports_branch_id_fkey` FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scheduled_reports` ADD CONSTRAINT `scheduled_reports_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
