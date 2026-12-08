-- มาตรการแก้ไขและป้องกันของผลการแก้ไข (หน่วยงานแก้ไข แยกจากขั้นประเมิน)
-- AlterTable
ALTER TABLE `actionreport` ADD COLUMN `measures` JSON NULL;
