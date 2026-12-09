-- เหตุผลที่ยุติปัญหาไม่ได้ (บังคับเมื่อหน่วยงานเลือก ยุติปัญหาไม่ได้)
-- AlterTable
ALTER TABLE `ActionReport` ADD COLUMN `unresolvedReason` TEXT NULL;
