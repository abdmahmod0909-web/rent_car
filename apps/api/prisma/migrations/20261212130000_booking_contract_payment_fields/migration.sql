-- DropIndex
DROP INDEX `ContractTemplate_version_key` ON `ContractTemplate`;

-- AlterTable
ALTER TABLE `Booking` ADD COLUMN `activatedAt` DATETIME(3) NULL,
    ADD COLUMN `depositDeduction` DECIMAL(12, 3) NULL,
    ADD COLUMN `expiresAt` DATETIME(3) NULL,
    ADD COLUMN `geofenceState` VARCHAR(191) NULL,
    ADD COLUMN `lastPointAt` DATETIME(3) NULL,
    ADD COLUMN `paymentMethod` ENUM('CARD', 'APPLE_PAY', 'GOOGLE_PAY', 'CLIQ', 'CASH_ON_PICKUP') NULL,
    ADD COLUMN `trackingLost` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `ConditionPhoto` ADD COLUMN `originalSha256` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `Contract` ADD COLUMN `attachmentKey` VARCHAR(191) NULL,
    ADD COLUMN `attachmentSha256` VARCHAR(191) NULL,
    ADD COLUMN `language` VARCHAR(191) NOT NULL DEFAULT 'en';

-- AlterTable
ALTER TABLE `Store` ADD COLUMN `stripeAccountId` VARCHAR(191) NULL;

-- CreateTable
CREATE TABLE `Report` (
    `id` VARCHAR(191) NOT NULL,
    `reporterId` VARCHAR(191) NOT NULL,
    `targetUserId` VARCHAR(191) NOT NULL,
    `conversationId` VARCHAR(191) NULL,
    `reason` TEXT NOT NULL,
    `status` VARCHAR(191) NOT NULL DEFAULT 'OPEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Report_targetUserId_idx`(`targetUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `ContractTemplate_language_version_key` ON `ContractTemplate`(`language`, `version`);

