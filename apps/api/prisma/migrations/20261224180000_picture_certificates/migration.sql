-- Five picture designs, what each child is ticked for, and lines left to a pen.
-- AlterTable
ALTER TABLE `certificates` ADD COLUMN `blankFields` JSON NULL,
    MODIFY `design` ENUM('RAINBOW', 'JUNGLE', 'SPACE', 'OCEAN', 'PARTY', 'CLASSIC', 'STARS', 'PLAYFUL', 'ELEGANT') NOT NULL DEFAULT 'CLASSIC';

-- AlterTable
ALTER TABLE `certificate_awards` ADD COLUMN `result` ENUM('FIRST', 'SECOND', 'THIRD', 'PARTICIPATION', 'APPRECIATION') NULL;
