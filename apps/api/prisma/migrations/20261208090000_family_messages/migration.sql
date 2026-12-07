-- AlterTable
ALTER TABLE `notifications` MODIFY `type` ENUM('ATTENDANCE_ABSENT', 'HOMEWORK_ASSIGNED', 'HOMEWORK_REVIEWED', 'FEE_DUE', 'FEE_RECEIPT', 'NOTICE_PUBLISHED', 'NOTICE_EMERGENCY', 'CLASSROOM_POST', 'PROGRESS_UPDATED', 'ACCOUNT_SECURITY', 'RESULT_PUBLISHED', 'CERTIFICATE_ISSUED', 'BIRTHDAY_WISH', 'FAMILY_MESSAGE') NOT NULL;

-- CreateTable
CREATE TABLE `family_messages` (
    `id` VARCHAR(191) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `studentId` VARCHAR(191) NOT NULL,
    `senderId` VARCHAR(191) NULL,
    `senderName` VARCHAR(160) NOT NULL,
    `kind` ENUM('FEES', 'BEHAVIOUR', 'CONTACT', 'GENERAL') NOT NULL DEFAULT 'GENERAL',
    `body` TEXT NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `family_messages_schoolId_createdAt_idx`(`schoolId`, `createdAt`),
    INDEX `family_messages_schoolId_studentId_idx`(`schoolId`, `studentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_message_recipients` (
    `id` VARCHAR(191) NOT NULL,
    `schoolId` VARCHAR(191) NOT NULL,
    `messageId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NULL,

    INDEX `family_message_recipients_schoolId_userId_readAt_idx`(`schoolId`, `userId`, `readAt`),
    UNIQUE INDEX `family_message_recipients_messageId_userId_key`(`messageId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `family_messages` ADD CONSTRAINT `family_messages_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `schools`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_messages` ADD CONSTRAINT `family_messages_studentId_fkey` FOREIGN KEY (`studentId`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_messages` ADD CONSTRAINT `family_messages_senderId_fkey` FOREIGN KEY (`senderId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_message_recipients` ADD CONSTRAINT `family_message_recipients_schoolId_fkey` FOREIGN KEY (`schoolId`) REFERENCES `schools`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_message_recipients` ADD CONSTRAINT `family_message_recipients_messageId_fkey` FOREIGN KEY (`messageId`) REFERENCES `family_messages`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_message_recipients` ADD CONSTRAINT `family_message_recipients_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

