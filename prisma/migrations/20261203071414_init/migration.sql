-- CreateTable
CREATE TABLE `User` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `departmentId` INTEGER NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `UserRole` (
    `userId` INTEGER NOT NULL,
    `role` ENUM('REPORTER', 'SECRETARY', 'DEPT_STAFF', 'COMMITTEE', 'ADMIN') NOT NULL,

    PRIMARY KEY (`userId`, `role`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Department` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `Department_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RiskCategory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `name` VARCHAR(191) NOT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RiskRegister` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `ownerDepartmentId` INTEGER NOT NULL,
    `currentLikelihood` INTEGER NOT NULL,
    `currentImpact` INTEGER NOT NULL,
    `currentScore` INTEGER NOT NULL,
    `currentLevel` ENUM('LOW', 'MEDIUM', 'HIGH', 'EXTREME') NOT NULL,
    `controls` TEXT NULL,
    `status` ENUM('ACTIVE', 'MONITORING', 'RETIRED') NOT NULL DEFAULT 'ACTIVE',
    `reviewedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RiskRegister_code_key`(`code`),
    INDEX `RiskRegister_currentLevel_idx`(`currentLevel`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RiskReport` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `code` VARCHAR(191) NOT NULL,
    `title` VARCHAR(191) NOT NULL,
    `description` TEXT NOT NULL,
    `categoryId` INTEGER NOT NULL,
    `occurredAt` DATETIME(3) NOT NULL,
    `location` VARCHAR(191) NULL,
    `isUrgent` BOOLEAN NOT NULL DEFAULT false,
    `urgentAckAt` DATETIME(3) NULL,
    `isAnonymous` BOOLEAN NOT NULL DEFAULT false,
    `status` ENUM('SUBMITTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_ASSESSMENT', 'ASSESSED', 'SECRETARY_REVIEW', 'COMMITTEE_REVIEW', 'MEASURE_IN_PROGRESS', 'EXTERNAL_REFERRAL', 'CLOSED') NOT NULL DEFAULT 'SUBMITTED',
    `reporterId` INTEGER NOT NULL,
    `riskId` INTEGER NULL,
    `committeeWatch` BOOLEAN NOT NULL DEFAULT false,
    `departmentId` INTEGER NULL,
    `dueDate` DATETIME(3) NULL,
    `screeningNote` TEXT NULL,
    `closingSummary` TEXT NULL,
    `closedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `RiskReport_code_key`(`code`),
    INDEX `RiskReport_status_idx`(`status`),
    INDEX `RiskReport_departmentId_status_idx`(`departmentId`, `status`),
    INDEX `RiskReport_riskId_occurredAt_idx`(`riskId`, `occurredAt`),
    INDEX `RiskReport_reporterId_idx`(`reporterId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ActionReport` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `round` INTEGER NOT NULL,
    `rootCause` TEXT NULL,
    `actionTaken` TEXT NOT NULL,
    `outcome` ENUM('RESOLVED', 'UNRESOLVED') NOT NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `ActionReport_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `RiskAssessment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `round` INTEGER NOT NULL,
    `stage` ENUM('INITIAL', 'RESIDUAL') NOT NULL,
    `likelihood` INTEGER NOT NULL,
    `impact` INTEGER NOT NULL,
    `score` INTEGER NOT NULL,
    `level` ENUM('LOW', 'MEDIUM', 'HIGH', 'EXTREME') NOT NULL,
    `recurrenceCount` INTEGER NOT NULL,
    `triggers` JSON NOT NULL,
    `needsCommittee` BOOLEAN NOT NULL,
    `systemSuggested` BOOLEAN NOT NULL,
    `decisionReason` TEXT NULL,
    `assessedById` INTEGER NOT NULL,
    `confirmedById` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `RiskAssessment_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommitteeMeeting` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `meetingNo` VARCHAR(191) NOT NULL,
    `meetingDate` DATETIME(3) NOT NULL,
    `minutesKey` VARCHAR(191) NULL,
    `createdById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `AgendaItem` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `meetingId` INTEGER NOT NULL,
    `reportId` INTEGER NOT NULL,
    `order` INTEGER NOT NULL,

    UNIQUE INDEX `AgendaItem_meetingId_reportId_key`(`meetingId`, `reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `CommitteeDecision` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `meetingId` INTEGER NOT NULL,
    `resolution` ENUM('SET_MEASURES', 'ACKNOWLEDGE') NOT NULL,
    `summary` TEXT NOT NULL,
    `recordedById` INTEGER NOT NULL,
    `decidedAt` DATETIME(3) NOT NULL,

    INDEX `CommitteeDecision_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Measure` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `decisionId` INTEGER NOT NULL,
    `description` TEXT NOT NULL,
    `departmentId` INTEGER NOT NULL,
    `dueDate` DATETIME(3) NOT NULL,
    `done` BOOLEAN NOT NULL DEFAULT false,
    `result` TEXT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ExternalReferral` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `organization` VARCHAR(191) NOT NULL,
    `letterNo` VARCHAR(191) NULL,
    `sentAt` DATETIME(3) NOT NULL,
    `respondedAt` DATETIME(3) NULL,
    `outcome` TEXT NULL,

    UNIQUE INDEX `ExternalReferral_reportId_key`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Attachment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `stage` ENUM('SUBMITTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_ASSESSMENT', 'ASSESSED', 'SECRETARY_REVIEW', 'COMMITTEE_REVIEW', 'MEASURE_IN_PROGRESS', 'EXTERNAL_REFERRAL', 'CLOSED') NOT NULL,
    `fileName` VARCHAR(191) NOT NULL,
    `storageKey` VARCHAR(191) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `size` INTEGER NOT NULL,
    `uploadedById` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Attachment_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `StatusHistory` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `from` ENUM('SUBMITTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_ASSESSMENT', 'ASSESSED', 'SECRETARY_REVIEW', 'COMMITTEE_REVIEW', 'MEASURE_IN_PROGRESS', 'EXTERNAL_REFERRAL', 'CLOSED') NULL,
    `to` ENUM('SUBMITTED', 'ASSIGNED', 'IN_PROGRESS', 'PENDING_ASSESSMENT', 'ASSESSED', 'SECRETARY_REVIEW', 'COMMITTEE_REVIEW', 'MEASURE_IN_PROGRESS', 'EXTERNAL_REFERRAL', 'CLOSED') NOT NULL,
    `actorId` INTEGER NOT NULL,
    `note` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `StatusHistory_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Comment` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `reportId` INTEGER NOT NULL,
    `authorId` INTEGER NOT NULL,
    `body` TEXT NOT NULL,
    `internal` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Comment_reportId_idx`(`reportId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Notification` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `userId` INTEGER NOT NULL,
    `reportId` INTEGER NULL,
    `message` VARCHAR(191) NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `Notification_userId_readAt_idx`(`userId`, `readAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Setting` (
    `key` VARCHAR(191) NOT NULL,
    `value` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `User` ADD CONSTRAINT `User_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `UserRole` ADD CONSTRAINT `UserRole_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskRegister` ADD CONSTRAINT `RiskRegister_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `RiskCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskRegister` ADD CONSTRAINT `RiskRegister_ownerDepartmentId_fkey` FOREIGN KEY (`ownerDepartmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `RiskCategory`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_reporterId_fkey` FOREIGN KEY (`reporterId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_riskId_fkey` FOREIGN KEY (`riskId`) REFERENCES `RiskRegister`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ActionReport` ADD CONSTRAINT `ActionReport_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ActionReport` ADD CONSTRAINT `ActionReport_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskAssessment` ADD CONSTRAINT `RiskAssessment_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskAssessment` ADD CONSTRAINT `RiskAssessment_assessedById_fkey` FOREIGN KEY (`assessedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskAssessment` ADD CONSTRAINT `RiskAssessment_confirmedById_fkey` FOREIGN KEY (`confirmedById`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommitteeMeeting` ADD CONSTRAINT `CommitteeMeeting_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AgendaItem` ADD CONSTRAINT `AgendaItem_meetingId_fkey` FOREIGN KEY (`meetingId`) REFERENCES `CommitteeMeeting`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `AgendaItem` ADD CONSTRAINT `AgendaItem_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommitteeDecision` ADD CONSTRAINT `CommitteeDecision_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommitteeDecision` ADD CONSTRAINT `CommitteeDecision_meetingId_fkey` FOREIGN KEY (`meetingId`) REFERENCES `CommitteeMeeting`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `CommitteeDecision` ADD CONSTRAINT `CommitteeDecision_recordedById_fkey` FOREIGN KEY (`recordedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Measure` ADD CONSTRAINT `Measure_decisionId_fkey` FOREIGN KEY (`decisionId`) REFERENCES `CommitteeDecision`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Measure` ADD CONSTRAINT `Measure_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ExternalReferral` ADD CONSTRAINT `ExternalReferral_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attachment` ADD CONSTRAINT `Attachment_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Attachment` ADD CONSTRAINT `Attachment_uploadedById_fkey` FOREIGN KEY (`uploadedById`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StatusHistory` ADD CONSTRAINT `StatusHistory_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `StatusHistory` ADD CONSTRAINT `StatusHistory_actorId_fkey` FOREIGN KEY (`actorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Comment` ADD CONSTRAINT `Comment_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Comment` ADD CONSTRAINT `Comment_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Notification` ADD CONSTRAINT `Notification_reportId_fkey` FOREIGN KEY (`reportId`) REFERENCES `RiskReport`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
