-- AlterTable
ALTER TABLE `call_logs` ADD COLUMN `transferred_at` DATETIME(3) NULL,
    ADD COLUMN `transferred_from_id` INTEGER NULL,
    ADD COLUMN `transferred_to_id` INTEGER NULL,
    ADD COLUMN `virtual_number` VARCHAR(30) NULL;

-- CreateTable
CREATE TABLE `telephony_configs` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `organization_id` INTEGER NOT NULL,
    `provider` VARCHAR(40) NOT NULL DEFAULT 'twilio',
    `primary_virtual_number` VARCHAR(30) NOT NULL,
    `secondary_virtual_number` VARCHAR(30) NULL,
    `routing_strategy` ENUM('LEAD_OWNER_FIRST', 'EXTENSION_DIRECT', 'ROUND_ROBIN') NOT NULL DEFAULT 'LEAD_OWNER_FIRST',
    `recording_enabled` BOOLEAN NOT NULL DEFAULT true,
    `auto_disposition_enabled` BOOLEAN NOT NULL DEFAULT true,
    `default_callback_minutes` INTEGER NOT NULL DEFAULT 60,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `telephony_configs_organization_id_key`(`organization_id`),
    INDEX `idx_telephony_primary_virtual_num`(`primary_virtual_number`),
    INDEX `idx_telephony_secondary_virtual_num`(`secondary_virtual_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `idx_call_logs_virtual_number` ON `call_logs`(`virtual_number`);

-- CreateIndex
CREATE UNIQUE INDEX `uq_users_org_extension` ON `users`(`organization_id`, `extension`);

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_transferred_from_id_fkey` FOREIGN KEY (`transferred_from_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `call_logs` ADD CONSTRAINT `call_logs_transferred_to_id_fkey` FOREIGN KEY (`transferred_to_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `telephony_configs` ADD CONSTRAINT `telephony_configs_organization_id_fkey` FOREIGN KEY (`organization_id`) REFERENCES `organizations`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

