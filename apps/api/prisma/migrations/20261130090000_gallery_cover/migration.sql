-- AlterTable
ALTER TABLE `gallery_events` ADD COLUMN `coverPhotoId` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `gallery_photos` ADD COLUMN `coverOnly` BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX `gallery_events_coverPhotoId_key` ON `gallery_events`(`coverPhotoId`);

-- AddForeignKey
ALTER TABLE `gallery_events` ADD CONSTRAINT `gallery_events_coverPhotoId_fkey` FOREIGN KEY (`coverPhotoId`) REFERENCES `gallery_photos`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

