-- ฟิลด์ประกอบรายงานเปลี่ยนเป็นข้อความ (เลือกจากรายการหรือพิมพ์เอง), ชั้นปีเลือกได้หลายค่า,
-- ความรุนแรงผลกระทบเบื้องต้น + การช่วยเหลือที่ทำแล้ว, ลำดับหมวดหมู่, เกณฑ์ผลกระทบ/โอกาสเกิด

-- 1) คอลัมน์ใหม่
ALTER TABLE `riskreport`
    ADD COLUMN `program` VARCHAR(191) NULL,
    ADD COLUMN `site` VARCHAR(191) NULL,
    ADD COLUMN `course` VARCHAR(191) NULL,
    ADD COLUMN `witness` VARCHAR(191) NULL,
    ADD COLUMN `reportedSeverity` INTEGER NULL,
    ADD COLUMN `immediateAction` TEXT NULL;

CREATE TABLE `_ReportYearLevels` (
    `A` INTEGER NOT NULL,
    `B` INTEGER NOT NULL,

    UNIQUE INDEX `_ReportYearLevels_AB_unique`(`A`, `B`),
    INDEX `_ReportYearLevels_B_index`(`B`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- 2) ย้ายข้อมูลเดิม
UPDATE `riskreport` r LEFT JOIN `LookupOption` o ON o.id = r.programId SET r.program = o.name WHERE r.programId IS NOT NULL;
UPDATE `riskreport` r LEFT JOIN `LookupOption` o ON o.id = r.siteId SET r.site = o.name WHERE r.siteId IS NOT NULL;
UPDATE `riskreport` r LEFT JOIN `LookupOption` o ON o.id = r.courseId SET r.course = o.name WHERE r.courseId IS NOT NULL;
UPDATE `riskreport` r LEFT JOIN `LookupOption` o ON o.id = r.witnessId SET r.witness = o.name WHERE r.witnessId IS NOT NULL;
INSERT INTO `_ReportYearLevels` (`A`, `B`) SELECT `yearLevelId`, `id` FROM `riskreport` WHERE `yearLevelId` IS NOT NULL;

-- 3) ลบ FK/คอลัมน์เดิม
ALTER TABLE `riskreport` DROP FOREIGN KEY `RiskReport_courseId_fkey`;
ALTER TABLE `riskreport` DROP FOREIGN KEY `RiskReport_programId_fkey`;
ALTER TABLE `riskreport` DROP FOREIGN KEY `RiskReport_siteId_fkey`;
ALTER TABLE `riskreport` DROP FOREIGN KEY `RiskReport_witnessId_fkey`;
ALTER TABLE `riskreport` DROP FOREIGN KEY `RiskReport_yearLevelId_fkey`;
DROP INDEX `RiskReport_courseId_fkey` ON `riskreport`;
DROP INDEX `RiskReport_programId_fkey` ON `riskreport`;
DROP INDEX `RiskReport_siteId_fkey` ON `riskreport`;
DROP INDEX `RiskReport_witnessId_fkey` ON `riskreport`;
DROP INDEX `RiskReport_yearLevelId_fkey` ON `riskreport`;
ALTER TABLE `riskreport` DROP COLUMN `courseId`,
    DROP COLUMN `programId`,
    DROP COLUMN `siteId`,
    DROP COLUMN `witnessId`,
    DROP COLUMN `yearLevelId`;

ALTER TABLE `_ReportYearLevels` ADD CONSTRAINT `_ReportYearLevels_A_fkey` FOREIGN KEY (`A`) REFERENCES `LookupOption`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `_ReportYearLevels` ADD CONSTRAINT `_ReportYearLevels_B_fkey` FOREIGN KEY (`B`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- 4) หมวดหมู่: ลำดับการแสดง + ชื่อห้ามซ้ำ
ALTER TABLE `riskcategory` ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0;
UPDATE `riskcategory` SET `sortOrder` = `id`;
CREATE UNIQUE INDEX `RiskCategory_name_key` ON `RiskCategory`(`name`);

-- 5) เกณฑ์เข้าคณะกรรมการ: คะแนน ≥ 10 หรือผลกระทบ ≥ 4 หรือโอกาสเกิด ≥ 4 หรือเกิดซ้ำ ≥ 3 ครั้งใน 90 วัน
INSERT INTO `setting` (`key`, `value`) VALUES
  ('risk.committeeScore', '10'),
  ('risk.committeeImpact', '4'),
  ('risk.committeeLikelihood', '4'),
  ('recurrence.threshold', '3'),
  ('recurrence.windowDays', '90')
ON DUPLICATE KEY UPDATE `value` = VALUES(`value`);
