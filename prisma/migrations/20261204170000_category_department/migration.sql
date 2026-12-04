-- หมวดหมู่กำหนดหน่วยงานรับผิดชอบตั้งต้น (ไม่บังคับ)
ALTER TABLE `riskcategory` ADD COLUMN `departmentId` INTEGER NULL;

ALTER TABLE `RiskCategory` ADD CONSTRAINT `RiskCategory_departmentId_fkey` FOREIGN KEY (`departmentId`) REFERENCES `Department`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
