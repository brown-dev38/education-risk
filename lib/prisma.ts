import "server-only";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@/lib/generated/prisma/client";

/** PrismaClient ตัวเดียวทั้งแอป (กัน dev hot-reload สร้าง connection pool ซ้ำ) */
function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("ยังไม่ได้ตั้งค่า DATABASE_URL ใน .env");
  // ไดรเวอร์ mariadb ใช้ scheme mariadb:// ส่วน Prisma CLI ใช้ mysql://
  const adapter = new PrismaMariaDb(url.replace(/^mysql:\/\//, "mariadb://"));
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { prisma?: { $disconnect(): Promise<void> } };

// หลัง `prisma generate` (เช่นเพิ่มตารางใหม่) dev hot-reload โหลดคลาส PrismaClient ตัวใหม่
// แต่ตัวที่เก็บไว้ใน globalThis ยังเป็นของ schema เก่า (เช่น prisma.lookupOption เป็น undefined)
// จึงสร้างใหม่เมื่อคลาสไม่ตรงกัน แล้วปิด connection ของตัวเก่า
const cached = globalForPrisma.prisma;
const stale = cached != null && !(cached instanceof PrismaClient);
if (stale) void cached.$disconnect().catch(() => {});

export const prisma: PrismaClient = cached instanceof PrismaClient ? cached : createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
