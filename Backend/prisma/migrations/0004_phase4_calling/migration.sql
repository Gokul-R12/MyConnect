-- AlterTable
ALTER TABLE `lead_activities` MODIFY `activity_type` ENUM('LEAD_CREATED', 'LEAD_UPDATED', 'LEAD_ASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'NOTE_ADDED', 'CALL_LOGGED') NOT NULL;

-- CreateTable
CREATE TABLE `call_logs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `call_number` VARCHAR(50) NOT NULL,
    `direction` ENUM('INCOMING', 'OUTGOING') NOT NULL,
    `status` ENUM('INITIATED', 'RINGING', 'ANSWERED', 'COMPLETED', 'MISSED', 'BUSY', 'REJECTED', 'FAILED') NOT NULL DEFAULT 'COMPLETED',
    `outcome` ENUM('INTERESTED', 'NOT_INTERESTED', 'CALLBACK_REQUESTED', 'NO_RESPONSE', 'WRONG_NUMBER', 'CONVERTED', 'FOLLOW_UP_REQUIRED', 'OTHER') NULL,
    `phone_number` VARCHAR(30) NOT NULL,
    `started_at` DATETIME(3) NOT NULL,
    `ended_at` DATETIME(3) NULL,
    `duration_seconds` INTEGER NULL,
    `notes` TEXT NULL,
    `organization_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `team_id` INTEGER NULL,
    `employee_id` INTEGER NOT NULL,
    `lead_id` INTEGER NULL,
    `created_by_id` INTEGER NOT NULL,
    `source` ENUM('MANUAL', 'TELEPHONY_PROVIDER') NOT NULL DEFAULT 'MANUAL',
    `provider_name` VARCHAR(50) NULL,
    `provider_call_id` VARCHAR(120) NULL,
    `recording_url` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `call_logs_call_number_key`(`call_number`),
    UNIQUE INDEX `call_logs_provider_call_id_key`(`provider_call_id`),
    INDEX `idx_call_logs_organization_id`(`organization_id`),
    INDEX `idx_call_logs_branch_id`(`branch_id`),
    INDEX `idx_call_logs_team_id`(`team_id`),
    INDEX `idx_call_logs_employee_id`(`employee_id`),
    INDEX `idx_call_logs_lead_id`(`lead_id`),
    INDEX `idx_call_logs_direction`(`direction`),
    INDEX `idx_call_logs_status`(`status`),
    INDEX `idx_call_logs_outcome`(`outcome`),
    INDEX `idx_call_logs_started_at`(`started_at`),
    INDEX `idx_call_logs_provider_call_id`(`provider_call_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `call_follow_ups` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `call_id` INTEGER NULL,
    `lead_id` INTEGER NOT NULL,
    `assigned_to_id` INTEGER NOT NULL,
    `created_by_id` INTEGER NOT NULL,
    `organization_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `team_id` INTEGER NULL,
    `scheduled_at` DATETIME(3) NOT NULL,
    `status` ENUM('PENDING', 'COMPLETED', 'CANCELLED', 'OVERDUE') NOT NULL DEFAULT 'PENDING',
    `notes` TEXT NULL,
    `completed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `idx_call_follow_ups_assigned_to_id`(`assigned_to_id`),
    INDEX `idx_call_follow_ups_lead_id`(`lead_id`),
    INDEX `idx_call_follow_ups_branch_id`(`branch_id`),
    INDEX `idx_call_follow_ups_organization_id`(`organization_id`),
    INDEX `idx_call_follow_ups_scheduled_at`(`scheduled_at`),
    INDEX `idx_call_follow_ups_status`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_branch_id_organization_id_fkey` FOREIGN KEY (`branch_id`, `organization_id`) REFERENCES `branches`(`id`, `organization_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_call_id_fkey` FOREIGN KEY (`call_id`) REFERENCES `call_logs`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_branch_id_organization_id_fkey` FOREIGN KEY (`branch_id`, `organization_id`) REFERENCES `branches`(`id`, `organization_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_follow_ups` ADD CONSTRAINT `call_follow_ups_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
