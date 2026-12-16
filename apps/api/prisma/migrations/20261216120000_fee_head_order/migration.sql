-- Fee heads are put in an order by the office, and a payment pays them off in
-- that order. Until now they were listed alphabetically.

-- AlterTable
ALTER TABLE `fee_heads` ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0;

-- Start every school where it already was — alphabetical — so nothing moves on
-- the day this ships. The office reorders from there.
UPDATE `fee_heads` AS `f`
JOIN (
    SELECT `id`, ROW_NUMBER() OVER (PARTITION BY `schoolId` ORDER BY `name`) AS `rn`
    FROM `fee_heads`
) AS `ordered` ON `f`.`id` = `ordered`.`id`
SET `f`.`sortOrder` = `ordered`.`rn`;
