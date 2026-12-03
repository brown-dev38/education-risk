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

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
