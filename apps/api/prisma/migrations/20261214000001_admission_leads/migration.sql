-- CreateEnum
CREATE TYPE `LeadStatus` ENUM('INQUIRED', 'CONTACTED', 'INTERESTED', 'READY_TO_ADMIT', 'CONVERTED', 'REJECTED');

-- CreateTable
CREATE TABLE `leads` (
    `id` VARCHAR(191) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `parentName` VARCHAR(120) NOT NULL,
    `parentPhone` VARCHAR(20) NOT NULL,
    `parentEmail` VARCHAR(160) NULL,
    `childName` VARCHAR(120) NULL,
    `classLevelInterest` VARCHAR(191) NULL,
    `childAgeMonths` INTEGER NULL,
    `status` ENUM('INQUIRED', 'CONTACTED', 'INTERESTED', 'READY_TO_ADMIT', 'CONVERTED', 'REJECTED') NOT NULL DEFAULT 'INQUIRED',
    `followUpNotes` VARCHAR(500) NULL,
    `lastContactedAt` DATETIME(3) NULL,
    `convertedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `leads_schoolId_parentPhone_key`(`schoolId`, `parentPhone`),
    INDEX `leads_schoolId_status_idx`(`schoolId`, `status`),
    CONSTRAINT `leads_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `schools` (`id`) ON DELETE CASCADE,
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AlterTable
ALTER TABLE `parent_registrations` ADD COLUMN `leadId` VARCHAR(191) NULL UNIQUE;

-- AddForeignKey
ALTER TABLE `parent_registrations` ADD CONSTRAINT `parent_registrations_leadId_fkey` FOREIGN KEY (`leadId`) REFERENCES `leads` (`id`) ON DELETE SET NULL;
