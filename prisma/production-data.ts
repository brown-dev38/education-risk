// โครงสร้างไฟล์ข้อมูลตั้งต้นสำหรับ production (prisma/seed-data/production.json)
// ใช้ร่วมกันระหว่าง scripts/export-production-data.ts (ส่งออกจาก DB เครื่องพัฒนา) และ prisma/seed-production.ts (นำเข้า)
import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../lib/generated/prisma/client";

export const DATA_FILE = "prisma/seed-data/production.json";
export const DATA_VERSION = 1;

export function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("ยังไม่ได้ตั้งค่า DATABASE_URL ใน .env");
  return new PrismaClient({ adapter: new PrismaMariaDb(url.replace(/^mysql:\/\//, "mariadb://")) });
}

type Client = ReturnType<typeof createClient>;

/** อ่านข้อมูลที่ต้องเก็บไว้ (ผู้ใช้ ทะเบียน ตั้งค่า) — ไม่รวมเรื่องที่รายงาน การประชุม แจ้งเตือน ไฟล์แนบ */
export async function readProductionData(db: Client) {
  const [departments, users, userRoles, lookupOptions, categories, topics, register, registerHistory, settings] = await Promise.all([
    db.department.findMany({ orderBy: { id: "asc" } }),
    db.user.findMany({ orderBy: { id: "asc" } }),
    db.userRole.findMany(),
    db.lookupOption.findMany({ orderBy: { id: "asc" } }),
    db.riskCategory.findMany({ orderBy: { id: "asc" } }),
    db.categoryTopic.findMany({ orderBy: { id: "asc" } }),
    db.riskRegister.findMany({ orderBy: { id: "asc" } }),
    db.riskRegisterHistory.findMany({ orderBy: { id: "asc" } }),
    db.setting.findMany(),
  ]);
  return {
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    departments,
    users,
    userRoles,
    lookupOptions,
    categories,
    topics,
    register,
    // เรื่องที่รายงานไม่ถูกนำไป: ตัดการอ้างอิงเรื่องออก (ข้อความในบันทึกยังอยู่)
    registerHistory: registerHistory.map((h) => ({ ...h, reportId: null })),
    settings,
  };
}

export type ProductionData = Awaited<ReturnType<typeof readProductionData>>;

/** แปลงวันที่ที่อ่านจาก JSON (string) กลับเป็น Date สำหรับฟิลด์ที่ระบุ */
export function reviveDates<T extends Record<string, unknown>>(rows: T[], fields: (keyof T)[]): T[] {
  return rows.map((r) => {
    const copy = { ...r };
    for (const f of fields) {
      const v = copy[f];
      if (typeof v === "string") copy[f] = new Date(v) as T[keyof T];
    }
    return copy;
  });
}
