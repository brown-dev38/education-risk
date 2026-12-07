-- ทะเบียนความเสี่ยง: หลักสูตร, ลักษณะความเสี่ยง, มาตรการเพิ่มเติม, ตัวชี้วัด, กำหนดทบทวน, ระดับคงเหลือ
-- AlterTable
ALTER TABLE `riskregister` ADD COLUMN `program` VARCHAR(191) NULL,
    ADD COLUMN `riskNature` TEXT NULL,
    ADD COLUMN `extraMeasures` TEXT NULL,
    ADD COLUMN `indicators` TEXT NULL,
    ADD COLUMN `reviewDueAt` DATETIME(3) NULL,
    ADD COLUMN `residualLikelihood` INTEGER NULL,
    ADD COLUMN `residualImpact` INTEGER NULL,
    ADD COLUMN `residualScore` INTEGER NULL,
    ADD COLUMN `residualLevel` ENUM('LOW', 'MEDIUM', 'HIGH', 'EXTREME') NULL;
