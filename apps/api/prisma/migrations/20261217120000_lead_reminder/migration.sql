-- The day the office means to ring an enquiry back, so the dashboard and the
-- menu can say how many are due.

-- AlterTable
ALTER TABLE `leads` ADD COLUMN `remindOn` DATE NULL;

-- CreateIndex
-- The dashboard counts "due today or before" on every page load, per school.
CREATE INDEX `leads_schoolId_remindOn_idx` ON `leads`(`schoolId`, `remindOn`);
