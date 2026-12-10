// fixture และขั้นตอนลัดที่ใช้ร่วมกันใน integration test
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { prisma } from "@/lib/prisma";
import type { Role } from "@/lib/workflow";
import { setActor } from "./auth-mock";

export { prisma };

/** ล้างทุกตาราง (ยกเว้นประวัติ migration) — เรียกใน beforeEach ของแต่ละ suite */
export async function resetDb() {
  const tables = await prisma.$queryRawUnsafe<{ t: string }[]>(
    "SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME <> '_prisma_migrations'",
  );
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 0");
    for (const { t } of tables) await tx.$executeRawUnsafe(`TRUNCATE TABLE \`${t}\``);
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 1");
  });
}

export const PASSWORD = "password-1234";
let hash: string | null = null;

async function user(name: string, role: Role, departmentId: number | null) {
  hash ??= await bcrypt.hash(PASSWORD, 4);
  const u = await prisma.user.create({
    data: { name, email: `${name.toLowerCase()}@it.test`, passwordHash: hash, departmentId, roles: { create: { role } } },
  });
  return u.id;
}

/**
 * ข้อมูลตั้งต้น:
 * - หน่วยงาน A, B · หมวด "ความปลอดภัย" (+ ประเด็นย่อย) และ "หลักสูตร" · ชั้นปี 2 รายการ
 * - ผู้ใช้: admin, secretary, committee, memberA1, memberA2 (หน่วยงาน A), memberB (หน่วยงาน B), reporter (ไม่มีหน่วยงาน)
 */
export async function seed() {
  await resetDb();
  const deptA = (await prisma.department.create({ data: { code: "D001", name: "หน่วยงาน A", sortOrder: 1 } })).id;
  const deptB = (await prisma.department.create({ data: { code: "D002", name: "หน่วยงาน B", sortOrder: 2 } })).id;
  const catSafety = (await prisma.riskCategory.create({ data: { name: "ความปลอดภัย", sortOrder: 1, departmentId: deptA } })).id;
  const catCurriculum = (await prisma.riskCategory.create({ data: { name: "หลักสูตร", sortOrder: 2 } })).id;
  const topic = (await prisma.categoryTopic.create({ data: { categoryId: catSafety, name: "อุบัติเหตุ", sortOrder: 1 } })).id;
  const year1 = (await prisma.lookupOption.create({ data: { kind: "YEAR_LEVEL", name: "ปี 1", sortOrder: 1 } })).id;
  const year2 = (await prisma.lookupOption.create({ data: { kind: "YEAR_LEVEL", name: "ปี 2", sortOrder: 2, active: false } })).id;
  const users = {
    admin: await user("Admin", "ADMIN", null),
    secretary: await user("Secretary", "SECRETARY", null),
    committee: await user("Committee", "COMMITTEE", null),
    memberA1: await user("MemberA1", "USER", deptA),
    memberA2: await user("MemberA2", "USER", deptA),
    memberB: await user("MemberB", "USER", deptB),
    reporter: await user("Reporter", "USER", null),
  };
  setActor(null);
  return { deptA, deptB, catSafety, catCurriculum, topic, year1, year2, users };
}
export type Fixture = Awaited<ReturnType<typeof seed>>;

export function asUser(id: number | null) {
  setActor(id);
}

/** ตรวจผล ActionResult สำเร็จ (แสดงข้อความ error ถ้าล้มเหลว) */
export function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  assert.equal(r.ok, true, (r as { error?: string }).error);
  return r as Extract<T, { ok: true }>;
}

/** ตรวจผล ActionResult ล้มเหลว และข้อความตรงกับ pattern */
export function failed(r: { ok: boolean; error?: string }, pattern: RegExp) {
  assert.equal(r.ok, false, "คาดว่าจะล้มเหลว");
  assert.match(r.error ?? "", pattern);
}

export function form(data: Record<string, string | number | boolean | null | undefined | (string | number)[] | File[]>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(data)) {
    if (v == null) continue;
    if (Array.isArray(v)) for (const x of v) fd.append(k, x instanceof File ? x : String(x));
    else fd.set(k, String(v));
  }
  return fd;
}

export const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);
export const iso = (d: Date) => d.toISOString();

/* ---------------- ขั้นตอนลัด (เรียก action จริง) ---------------- */

type Actions = {
  reports: typeof import("@/actions/reports");
  handling: typeof import("@/actions/handling");
};
let actions: Actions | null = null;
async function load(): Promise<Actions> {
  actions ??= { reports: await import("@/actions/reports"), handling: await import("@/actions/handling") };
  return actions;
}

/** ผู้รายงานส่งเรื่อง → id */
export async function submit(f: Fixture, over: Record<string, string | number | boolean | null | File[]> = {}, as = f.users.reporter) {
  const { reports } = await load();
  asUser(as);
  const r = ok(
    await reports.submitReport(
      form({
        title: "นักศึกษาลื่นล้ม",
        description: "พื้นห้องปฏิบัติการเปียก",
        categoryId: f.catSafety,
        occurredAt: iso(daysAgo(1)),
        reportedSeverity: 2,
        ...over,
      }),
    ),
  );
  return r.id;
}

/** เลขานุการคัดกรองมอบหมายหน่วยงาน A */
export async function screen(
  f: Fixture,
  reportId: number,
  over: Partial<import("@/actions/reports").ScreenInput> = {},
) {
  const { reports } = await load();
  asUser(f.users.secretary);
  return ok(
    await reports.screenReport({
      reportId,
      riskMode: "none",
      likelihood: 2,
      impact: 2,
      updateRegister: false,
      departmentId: f.deptA,
      dueDate: iso(daysAgo(-7)),
      ...over,
    }),
  );
}

/** หน่วยงานบันทึกผลแก้ไข (ค่าตั้งต้น: memberA1 ยุติได้) */
export async function record(f: Fixture, reportId: number, over: Record<string, string | number | null> = {}, as = f.users.memberA1) {
  const { handling } = await load();
  asUser(as);
  return ok(
    await handling.recordAction(form({ reportId, actionTaken: "ซ่อมพื้น", outcome: "RESOLVED", rootCause: "ท่อรั่ว", ...over })),
  );
}

/** เลขานุการประเมินหลังแก้ไข (ค่าตั้งต้น: ต่ำ → ปิดเรื่อง) */
export async function assess(f: Fixture, reportId: number, over: Partial<import("@/actions/handling").AssessInput> = {}) {
  const { handling } = await load();
  asUser(f.users.secretary);
  return ok(await handling.assessResult({ reportId, likelihood: 1, impact: 2, toCommittee: false, closingSummary: "แก้ไขแล้ว", ...over }));
}

/** เรื่องที่ผ่านคัดกรอง → แก้ไข → ประเมินเข้ากรรมการ (สถานะ COMMITTEE_REVIEW) */
export async function toCommittee(f: Fixture, over: Record<string, string | number | boolean | null> = {}) {
  const id = await submit(f, over);
  await screen(f, id);
  await record(f, id);
  await assess(f, id, { likelihood: 4, impact: 4, toCommittee: true });
  return id;
}

export const status = async (id: number) => (await prisma.riskReport.findUniqueOrThrow({ where: { id } })).status;
export const notesOf = async (id: number) =>
  (await prisma.statusHistory.findMany({ where: { reportId: id }, orderBy: { id: "asc" } })).map((h) => h.note ?? "");
export const inbox = async (userId: number) =>
  (await prisma.notification.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((n) => n.message);
