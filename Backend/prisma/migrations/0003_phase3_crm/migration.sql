-- CreateTable
CREATE TABLE `leads` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `lead_number` VARCHAR(50) NOT NULL,
    `first_name` VARCHAR(100) NOT NULL,
    `last_name` VARCHAR(100) NOT NULL,
    `email` VARCHAR(255) NULL,
    `phone` VARCHAR(30) NOT NULL,
    `alternate_phone` VARCHAR(30) NULL,
    `company_name` VARCHAR(150) NULL,
    `address` TEXT NULL,
    `city` VARCHAR(100) NULL,
    `state` VARCHAR(100) NULL,
    `pincode` VARCHAR(20) NULL,
    `source` ENUM('WEBSITE', 'FACEBOOK', 'INSTAGRAM', 'GOOGLE_ADS', 'REFERRAL', 'WALK_IN', 'COLD_CALLING', 'OTHER') NOT NULL DEFAULT 'OTHER',
    `status` ENUM('NEW', 'CONTACTED', 'INTERESTED', 'FOLLOW_UP', 'CONVERTED', 'LOST') NOT NULL DEFAULT 'NEW',
    `priority` ENUM('LOW', 'MEDIUM', 'HIGH', 'URGENT') NOT NULL DEFAULT 'MEDIUM',
    `estimated_value` DECIMAL(12, 2) NULL,
    `description` TEXT NULL,
    `organization_id` INTEGER NOT NULL,
    `branch_id` INTEGER NOT NULL,
    `team_id` INTEGER NULL,
    `assigned_to_id` INTEGER NULL,
    `created_by_id` INTEGER NOT NULL,
    `is_archived` BOOLEAN NOT NULL DEFAULT false,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leads_lead_number_key`(`lead_number`),
    INDEX `idx_leads_organization_id`(`organization_id`),
    INDEX `idx_leads_branch_id`(`branch_id`),
    INDEX `idx_leads_team_id`(`team_id`),
    INDEX `idx_leads_assigned_to_id`(`assigned_to_id`),
    INDEX `idx_leads_created_by_id`(`created_by_id`),
    INDEX `idx_leads_status`(`status`),
    INDEX `idx_leads_priority`(`priority`),
    INDEX `idx_leads_source`(`source`),
    INDEX `idx_leads_phone`(`phone`),
    INDEX `idx_leads_email`(`email`),
    INDEX `idx_leads_is_archived`(`is_archived`),
    INDEX `idx_leads_created_at`(`created_at`),
    INDEX `idx_leads_scope_status`(`organization_id`, `branch_id`, `status`, `is_archived`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_activities` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `lead_id` INTEGER NOT NULL,
    `user_id` INTEGER NOT NULL,
    `activity_type` ENUM('LEAD_CREATED', 'LEAD_UPDATED', 'LEAD_ASSIGNED', 'STATUS_CHANGED', 'PRIORITY_CHANGED', 'NOTE_ADDED') NOT NULL,
    `description` TEXT NOT NULL,
    `previous_value` TEXT NULL,
    `new_value` TEXT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_lead_activities_lead_created`(`lead_id`, `created_at`),
    INDEX `idx_lead_activities_user_id`(`user_id`),
    INDEX `idx_lead_activities_type`(`activity_type`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `lead_assignment_history` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `lead_id` INTEGER NOT NULL,
    `previous_assigned_to_id` INTEGER NULL,
    `new_assigned_to_id` INTEGER NULL,
    `assigned_by_id` INTEGER NOT NULL,
    `reason` VARCHAR(500) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `idx_lead_assign_hist_lead_created`(`lead_id`, `created_at`),
    INDEX `idx_lead_assign_hist_new_user`(`new_assigned_to_id`),
    INDEX `idx_lead_assign_hist_assigner`(`assigned_by_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_branch_id_organization_id_fkey` FOREIGN KEY (`branch_id`, `organization_id`) REFERENCES `branches`(`id`, `organization_id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_team_id_fkey` FOREIGN KEY (`team_id`) REFERENCES `teams`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_assigned_to_id_fkey` FOREIGN KEY (`assigned_to_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `leads` ADD CONSTRAINT `leads_created_by_id_fkey` FOREIGN KEY (`created_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_activities` ADD CONSTRAINT `lead_activities_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_activities` ADD CONSTRAINT `lead_activities_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_assignment_history` ADD CONSTRAINT `lead_assignment_history_lead_id_fkey` FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_assignment_history` ADD CONSTRAINT `lead_assignment_history_previous_assigned_to_id_fkey` FOREIGN KEY (`previous_assigned_to_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_assignment_history` ADD CONSTRAINT `lead_assignment_history_new_assigned_to_id_fkey` FOREIGN KEY (`new_assigned_to_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lead_assignment_history` ADD CONSTRAINT `lead_assignment_history_assigned_by_id_fkey` FOREIGN KEY (`assigned_by_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
