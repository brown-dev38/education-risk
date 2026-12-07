-- ระยะที่ 1: สถานะยกเลิก/รวมเรื่องซ้ำ (CANCELLED + duplicateOfId) และ dedupeKey สำหรับแจ้งเตือนตามเวลา
-- AlterTable
ALTER TABLE `attachment` MODIFY `stage` ENUM('SUBMITTED', 'IN_PROGRESS', 'COMMITTEE_REVIEW', 'EXTERNAL_REFERRAL', 'CLOSED', 'CANCELLED') NOT NULL;

-- AlterTable
ALTER TABLE `notification` ADD COLUMN `dedupeKey` VARCHAR(191) NULL;

-- AlterTable
ALTER TABLE `riskreport` ADD COLUMN `duplicateOfId` INTEGER NULL,
    MODIFY `status` ENUM('SUBMITTED', 'IN_PROGRESS', 'COMMITTEE_REVIEW', 'EXTERNAL_REFERRAL', 'CLOSED', 'CANCELLED') NOT NULL DEFAULT 'SUBMITTED';

-- AlterTable
ALTER TABLE `statushistory` MODIFY `from` ENUM('SUBMITTED', 'IN_PROGRESS', 'COMMITTEE_REVIEW', 'EXTERNAL_REFERRAL', 'CLOSED', 'CANCELLED') NULL,
    MODIFY `to` ENUM('SUBMITTED', 'IN_PROGRESS', 'COMMITTEE_REVIEW', 'EXTERNAL_REFERRAL', 'CLOSED', 'CANCELLED') NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `Notification_userId_dedupeKey_key` ON `Notification`(`userId`, `dedupeKey`);

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_duplicateOfId_fkey` FOREIGN KEY (`duplicateOfId`) REFERENCES `RiskReport`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
