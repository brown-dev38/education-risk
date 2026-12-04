-- AlterTable
ALTER TABLE `riskreport` ADD COLUMN `courseId` INTEGER NULL,
    ADD COLUMN `programId` INTEGER NULL,
    ADD COLUMN `siteId` INTEGER NULL,
    ADD COLUMN `witnessId` INTEGER NULL,
    ADD COLUMN `yearLevelId` INTEGER NULL;

-- CreateTable
CREATE TABLE `LookupOption` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `kind` ENUM('PROGRAM', 'SITE', 'YEAR_LEVEL', 'COURSE', 'WITNESS') NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `LookupOption_kind_sortOrder_idx`(`kind`, `sortOrder`),
    UNIQUE INDEX `LookupOption_kind_name_key`(`kind`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_programId_fkey` FOREIGN KEY (`programId`) REFERENCES `LookupOption`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_siteId_fkey` FOREIGN KEY (`siteId`) REFERENCES `LookupOption`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_yearLevelId_fkey` FOREIGN KEY (`yearLevelId`) REFERENCES `LookupOption`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_courseId_fkey` FOREIGN KEY (`courseId`) REFERENCES `LookupOption`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_witnessId_fkey` FOREIGN KEY (`witnessId`) REFERENCES `LookupOption`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- ค่าเริ่มต้น (แก้ไข/ปิดใช้งานได้ที่หน้า ตั้งค่าข้อมูลพื้นฐาน)
INSERT INTO `LookupOption` (`kind`, `name`, `sortOrder`) VALUES
  ('YEAR_LEVEL', 'ชั้นปีที่ 1', 1),
  ('YEAR_LEVEL', 'ชั้นปีที่ 2', 2),
  ('YEAR_LEVEL', 'ชั้นปีที่ 3', 3),
  ('YEAR_LEVEL', 'ชั้นปีที่ 4', 4),
  ('YEAR_LEVEL', 'ชั้นปีที่ 5', 5),
  ('YEAR_LEVEL', 'ชั้นปีที่ 6', 6),
  ('WITNESS', 'ผู้รายงานเอง', 1),
  ('WITNESS', 'นิสิต/นักศึกษา', 2),
  ('WITNESS', 'อาจารย์', 3),
  ('WITNESS', 'เจ้าหน้าที่', 4),
  ('WITNESS', 'ผู้ป่วยหรือญาติ', 5),
  ('WITNESS', 'อื่น ๆ', 6);
