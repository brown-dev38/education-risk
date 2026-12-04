-- หน่วยงาน: ลำดับการแสดง (ตั้งต้นตามชื่อ) + ชื่อห้ามซ้ำ ให้ ADMIN จัดการในหน้าตั้งค่าข้อมูลพื้นฐาน
ALTER TABLE `department` ADD COLUMN `sortOrder` INTEGER NOT NULL DEFAULT 0;

UPDATE `department` d
JOIN (SELECT `id`, ROW_NUMBER() OVER (ORDER BY `name`) AS rn FROM `department`) o ON o.id = d.id
SET d.`sortOrder` = o.rn;

CREATE UNIQUE INDEX `Department_name_key` ON `Department`(`name`);
