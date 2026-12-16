-- The enquiry form grew from "a name and a number" to what a registration
-- asks for, less the password. Existing enquiries are kept: the columns the
-- short form filled are renamed to match ParentRegistration, and everything
-- new is nullable, so rows left by the old form survive with blanks.

-- AlterTable
ALTER TABLE `leads`
    CHANGE `parentName` `guardianName` VARCHAR(120) NOT NULL,
    CHANGE `parentPhone` `phone` VARCHAR(20) NOT NULL,
    CHANGE `parentEmail` `email` VARCHAR(160) NULL,
    CHANGE `childName` `studentFirstName` VARCHAR(60) NULL;

-- The unique index follows the column it is on.
-- DropIndex
DROP INDEX `leads_schoolId_parentPhone_key` ON `leads`;

-- CreateIndex
CREATE UNIQUE INDEX `leads_schoolId_phone_key` ON `leads`(`schoolId`, `phone`);

-- The date of birth says everything an age in months said, and exactly.
-- AlterTable
ALTER TABLE `leads` DROP COLUMN `childAgeMonths`;

-- AlterTable
ALTER TABLE `leads`
    ADD COLUMN `studentMiddleName` VARCHAR(60) NULL,
    ADD COLUMN `studentLastName` VARCHAR(60) NULL,
    ADD COLUMN `studentDateOfBirth` DATETIME(3) NULL,
    ADD COLUMN `bloodGroup` VARCHAR(8) NULL,
    ADD COLUMN `relation` ENUM('FATHER', 'MOTHER', 'GUARDIAN', 'OTHER') NOT NULL DEFAULT 'FATHER',
    ADD COLUMN `address` VARCHAR(300) NULL,
    ADD COLUMN `fatherName` VARCHAR(120) NULL,
    ADD COLUMN `secondContactRelation` ENUM('FATHER', 'MOTHER', 'GUARDIAN', 'OTHER') NOT NULL DEFAULT 'MOTHER',
    ADD COLUMN `motherName` VARCHAR(120) NULL,
    ADD COLUMN `motherPhone` VARCHAR(20) NULL,
    ADD COLUMN `motherEmail` VARCHAR(160) NULL;
