-- ประเด็นย่อยของหมวดหมู่งาน + ประเด็นย่อยที่ผู้รายงานเลือก (ไม่บังคับ)
-- AlterTable
ALTER TABLE `riskreport` ADD COLUMN `topicId` INTEGER NULL;

-- CreateTable
CREATE TABLE `CategoryTopic` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `categoryId` INTEGER NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `CategoryTopic_categoryId_sortOrder_idx`(`categoryId`, `sortOrder`),
    UNIQUE INDEX `CategoryTopic_categoryId_name_key`(`categoryId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `CategoryTopic` ADD CONSTRAINT `CategoryTopic_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `RiskCategory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `RiskReport` ADD CONSTRAINT `RiskReport_topicId_fkey` FOREIGN KEY (`topicId`) REFERENCES `CategoryTopic`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

