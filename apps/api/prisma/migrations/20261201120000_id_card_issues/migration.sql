-- AlterTable
ALTER TABLE `document_sequences` MODIFY `kind` ENUM('ADMISSION', 'RECEIPT', 'INVOICE', 'CERTIFICATE', 'ID_CARD') NOT NULL;

-- CreateTable
CREATE TABLE `id_card_issues` (
    `id` VARCHAR(191) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `cardNo` VARCHAR(40) NOT NULL,
    `issuedOn` DATETIME(3) NOT NULL,
    `validUntil` DATETIME(3) NOT NULL,
    `status` ENUM('ACTIVE', 'LOST', 'CANCELLED', 'REPLACED') NOT NULL DEFAULT 'ACTIVE',
    `note` VARCHAR(200) NULL,
    `replacesCardNo` VARCHAR(40) NULL,
    `issuedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `id_card_issues_schoolId_studentId_idx`(`schoolId`, `studentId`),
    UNIQUE INDEX `id_card_issues_schoolId_cardNo_key`(`schoolId`, `cardNo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `id_card_issues` ADD CONSTRAINT `id_card_issues_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `schools`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `id_card_issues` ADD CONSTRAINT `id_card_issues_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

