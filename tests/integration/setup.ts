// โหลดก่อนทุกไฟล์ integration test (ผ่าน --import)
// - next/cache, next/server, next/navigation: ไม่มี request context ของ Next ใน test → แทนด้วย no-op
// - @/lib/auth: ผู้ใช้ปัจจุบันมาจาก actor ที่ test ตั้ง (asUser) แทน session ของ next-auth
//   แต่ยังโหลด role / หน่วยงานจากฐานข้อมูลจริงเหมือนของจริง และ requireRole ตรวจสิทธิ์เหมือนกัน
import { after, mock } from "node:test";
import * as auth from "./auth-mock";

// Node 24 ใช้ options.exports (@types/node ยังรู้จักแค่ namedExports)
const exportsOf = (exports: object) => ({ exports }) as unknown as Parameters<typeof mock.module>[1];

mock.module("next/cache", exportsOf({ revalidatePath() {}, revalidateTag() {}, updateTag() {}, refresh() {} }));
mock.module(
  "next/server",
  exportsOf({
    // ไม่ส่งอีเมลใน test (after ใช้ flush อีเมลหลังตอบผู้ใช้)
    after() {},
    async connection() {},
  }),
);
mock.module(
  "next/navigation",
  exportsOf({
    redirect(to: string): never {
      throw new Error(`REDIRECT ${to}`);
    },
    notFound(): never {
      throw new Error("NOT_FOUND");
    },
  }),
);
mock.module("@/lib/auth", exportsOf({ ...auth }));

// ปิด connection pool เมื่อจบไฟล์ ไม่งั้น process ไม่ออก
after(async () => {
  const { prisma } = await import("@/lib/prisma");
  await prisma.$disconnect();
});
