// โหลดก่อนทุกไฟล์ unit test (npm test → --import ./tests/unit/setup.ts)
// - DATABASE_URL ปลอม: โมดูลที่ import lib/prisma สร้าง client ได้โดยไม่ต่อฐานข้อมูลจริง (unit test ไม่เรียก query)
// - STORAGE_DIR ชั่วคราว: ทดสอบบันทึก/อ่าน/ลบไฟล์แนบโดยไม่แตะ storage/ ของโปรเจกต์
// - ไม่ตั้ง SMTP: ปิดการส่งอีเมล
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.DATABASE_URL = "mysql://unit:unit@127.0.0.1:1/unit_test";
process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), "edrisk-unit-"));
delete process.env.SMTP_HOST;
delete process.env.PDF_RENDER_ORIGIN;
