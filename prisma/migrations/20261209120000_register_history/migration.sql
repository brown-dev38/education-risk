-- ประวัติระดับคงเหลือและมาตรการของทะเบียนความเสี่ยง
-- CreateTable
CREATE TABLE `RiskRegisterHistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `riskId` INTEGER NOT NULL,
    `event` ENUM('CREATE', 'ASSESSMENT', 'REVIEW', 'COMMITTEE', 'EDIT') NOT NULL,
    `reportId` INTEGER NULL,
    `fromScore` INTEGER NULL,
    `likelihood` INTEGER NULL,
    `impact` INTEGER NULL,
    `score` INTEGER NULL,
    `measures` TEXT NULL,
    `note` TEXT NULL,
    `actorId` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RiskRegisterHistory_riskId_createdAt_idx`(`riskId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `RiskRegisterHistory` ADD CONSTRAINT `RiskRegisterHistory_riskId_fkey` FOREIGN KEY (`riskId`) REFERENCES `RiskRegister`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskRegisterHistory` ADD CONSTRAINT `RiskRegisterHistory_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskRegisterHistory` ADD CONSTRAINT `RiskRegisterHistory_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

