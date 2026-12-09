-- ผู้รับผิดชอบรายบุคคลในหน่วยงาน (ระบุตอนคัดกรอง ไม่บังคับ)
-- CreateTable
CREATE TABLE `ReportAssignee` (
    `reportId` INTEGER NOT NULL,
    `userId` INTEGER NOT NULL,
    `assignedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ReportAssignee_userId_idx`(`userId`),
    PRIMARY KEY (`reportId`, `userId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `ReportAssignee` ADD CONSTRAINT `ReportAssignee_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReportAssignee` ADD CONSTRAINT `ReportAssignee_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ReportAssignee` ADD CONSTRAINT `ReportAssignee_assignedById_fkey` FOREIGN KEY (`assignedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

