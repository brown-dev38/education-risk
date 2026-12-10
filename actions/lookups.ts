"use server";

// ตั้งค่าข้อมูลพื้นฐาน (ADMIN): หมวดความเสี่ยงหลัก (+ ประเด็นย่อย), หน่วยงาน, หลักสูตร, หน่วยงาน/แหล่งฝึก, ชั้นปี, รายวิชา/กิจกรรม, ผู้พบเห็นเหตุการณ์

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { isLookupKind, LOOKUP_META, type LookupKind } from "@/lib/lookups";
import { prisma } from "@/lib/prisma";

/** ชนิดในหน้าตั้งค่า: ข้อมูลพื้นฐาน 5 ชนิด + หมวดความเสี่ยงหลัก (RiskCategory) + หน่วยงาน (Department) */
export type OptionKind = LookupKind | "CATEGORY" | "DEPARTMENT";

/** รหัสหน่วยงาน (ใช้ภายใน ไม่แสดงผล) สร้างอัตโนมัติ: D001, D002, ... */
async function nextDepartmentCode() {
  const codes = await prisma.department.findMany({
    where: { code: { startsWith: "D" } },
    select: { code: true },
  });
  const max = Math.max(
    0,
    ...codes.map((c) => Number(c.code.slice(1))).filter(Number.isInteger),
  );
  return `D${String(max + 1).padStart(3, "0")}`;
}

const clean = (v: unknown) =>
  String(v ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 191);

function refresh() {
  revalidatePath("/admin/options");
  revalidatePath("/", "layout");
}

const duplicate = (e: unknown) => (e as { code?: string }).code === "P2002";

/** เพิ่ม (id = null) หรือแก้ไขชื่อ/สถานะใช้งาน (หมวดความเสี่ยงหลัก: + หน่วยงานรับผิดชอบตั้งต้น) */
export async function saveOption(
  id: number | null,
  input: { kind: OptionKind; name: string; active: boolean; departmentId?: number | null },
): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  const name = clean(input.name);
  if (!name) return fail("กรุณาระบุชื่อ");
  const label =
    input.kind === "CATEGORY"
      ? "หมวดความเสี่ยงหลัก"
      : input.kind === "DEPARTMENT"
        ? "หน่วยงาน"
        : isLookupKind(input.kind)
          ? LOOKUP_META[input.kind].label
          : null;
  if (!label) return fail("ไม่พบประเภทข้อมูล");

  try {
    if (input.kind === "DEPARTMENT") {
      if (id == null) {
        const last = await prisma.department.findFirst({
          orderBy: { sortOrder: "desc" },
        });
        await prisma.department.create({
          data: {
            name,
            code: await nextDepartmentCode(),
            sortOrder: (last?.sortOrder ?? 0) + 1,
          },
        });
      } else {
        await prisma.department.update({
          where: { id },
          data: { name, active: !!input.active },
        });
      }
    } else if (input.kind === "CATEGORY") {
      const departmentId = input.departmentId != null ? int(input.departmentId) : null;
      if (departmentId != null && !(await prisma.department.findUnique({ where: { id: departmentId } }))) {
        return fail("ไม่พบหน่วยงานที่เลือก");
      }
      if (id == null) {
        const last = await prisma.riskCategory.findFirst({
          orderBy: { sortOrder: "desc" },
        });
        await prisma.riskCategory.create({
          data: { name, departmentId, sortOrder: (last?.sortOrder ?? 0) + 1 },
        });
      } else {
        await prisma.riskCategory.update({
          where: { id },
          data: { name, departmentId, active: !!input.active },
        });
      }
    } else {
      const kind = input.kind;
      if (id == null) {
        const last = await prisma.lookupOption.findFirst({
          where: { kind },
          orderBy: { sortOrder: "desc" },
        });
        await prisma.lookupOption.create({
          data: { kind, name, sortOrder: (last?.sortOrder ?? 0) + 1 },
        });
      } else {
        const row = await prisma.lookupOption.findUnique({ where: { id } });
        if (!row || row.kind !== kind) return fail("ไม่พบรายการนี้");
        await prisma.lookupOption.update({
          where: { id },
          data: { name, active: !!input.active },
        });
      }
    }
  } catch (e) {
    if (
      duplicate(e) &&
      (e as { meta?: { target?: unknown } }).meta?.target
        ?.toString()
        .includes("code")
    ) {
      return fail("สร้างรหัสหน่วยงานไม่สำเร็จ กรุณาลองใหม่");
    }
    if (duplicate(e)) return fail(`มี${label} "${name}" อยู่แล้ว`);
    if ((e as { code?: string }).code === "P2025") return fail("ไม่พบรายการนี้");
    console.error(e);
    return fail("บันทึกไม่สำเร็จ");
  }
  await audit({
    action: id == null ? "settings.option_create" : "settings.option_update",
    actor: user,
    target: { type: input.kind.toLowerCase(), id, label: `${label}: ${name}` },
    summary: id == null ? `เพิ่ม${label} "${name}"` : `แก้ไข${label} "${name}"${input.active ? "" : " (ปิดใช้งาน)"}`,
  });
  refresh();
  return { ok: true };
}

/** เลื่อนลำดับขึ้น/ลง 1 ตำแหน่ง (ลำดับนี้ใช้แสดงในแบบฟอร์ม) */
export async function moveOption(
  kind: OptionKind,
  id: number,
  dir: -1 | 1,
): Promise<ActionResult> {
  await requireRole("ADMIN");
  const order = [{ sortOrder: "asc" as const }, { id: "asc" as const }];
  const list =
    kind === "DEPARTMENT"
      ? await prisma.department.findMany({
          orderBy: order,
          select: { id: true },
        })
      : kind === "CATEGORY"
        ? await prisma.riskCategory.findMany({
            orderBy: order,
            select: { id: true },
          })
        : isLookupKind(kind)
          ? await prisma.lookupOption.findMany({
              where: { kind },
              orderBy: order,
              select: { id: true },
            })
          : null;
  if (!list) return fail("ไม่พบประเภทข้อมูล");

  const i = list.findIndex((o) => o.id === id);
  const j = i + dir;
  if (i < 0) return fail("ไม่พบรายการนี้");
  if (j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  // จัดลำดับใหม่ทั้งชุด (1..n) กันค่า sortOrder ซ้ำกัน
  await prisma.$transaction(
    list.map((o, idx) =>
      kind === "DEPARTMENT"
        ? prisma.department.update({
            where: { id: o.id },
            data: { sortOrder: idx + 1 },
          })
        : kind === "CATEGORY"
          ? prisma.riskCategory.update({
              where: { id: o.id },
              data: { sortOrder: idx + 1 },
            })
          : prisma.lookupOption.update({
              where: { id: o.id },
              data: { sortOrder: idx + 1 },
            }),
    ),
  );
  refresh();
  return { ok: true };
}

/**
 * ลบรายการ
 * - หน่วยงาน / หมวดความเสี่ยงหลัก / ชั้นปี: ลบได้เฉพาะที่ยังไม่มีเรื่องใดใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน
 * - ช่องข้อความ (หลักสูตร แหล่งฝึก รายวิชา ผู้พบเห็น): ลบได้เสมอ เรื่องเก่ายังเก็บข้อความเดิม
 */
export async function deleteOption(
  kind: OptionKind,
  id: number,
): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  let deleted: string;
  if (kind === "DEPARTMENT") {
    const row = await prisma.department.findUnique({
      where: { id },
      include: {
        _count: { select: { reports: true, ownedRisks: true, users: true } },
      },
    });
    if (!row) return fail("ไม่พบรายการนี้");
    const { reports, ownedRisks, users } = row._count;
    if (reports + ownedRisks + users > 0) {
      return fail(
        `"${row.name}" ถูกใช้แล้ว (${reports} เรื่อง, ${ownedRisks} รายการทะเบียน, ${users} ผู้ใช้) จึงลบไม่ได้ ให้ปิดใช้งานแทน`,
      );
    }
    await prisma.department.delete({ where: { id } });
    deleted = `หน่วยงาน: ${row.name}`;
  } else if (kind === "CATEGORY") {
    const row = await prisma.riskCategory.findUnique({
      where: { id },
      include: { _count: { select: { reports: true, risks: true } } },
    });
    if (!row) return fail("ไม่พบรายการนี้");
    const { reports, risks } = row._count;
    if (reports + risks > 0) {
      return fail(
        `"${row.name}" ถูกใช้ใน ${reports} เรื่อง และ ${risks} รายการทะเบียนแล้ว จึงลบไม่ได้ ให้ปิดใช้งานแทน`,
      );
    }
    await prisma.riskCategory.delete({ where: { id } });
    deleted = `หมวดความเสี่ยงหลัก: ${row.name}`;
  } else {
    const row = await prisma.lookupOption.findUnique({
      where: { id },
      include: { _count: { select: { yearLevelReports: true } } },
    });
    if (!row || row.kind !== kind) return fail("ไม่พบรายการนี้");
    if (row._count.yearLevelReports > 0) {
      return fail(
        `"${row.name}" ถูกใช้ใน ${row._count.yearLevelReports} เรื่องแล้ว จึงลบไม่ได้ ให้ปิดใช้งานแทน`,
      );
    }
    await prisma.lookupOption.delete({ where: { id } });
    deleted = `${isLookupKind(row.kind) ? LOOKUP_META[row.kind].label : row.kind}: ${row.name}`;
  }
  await audit({ action: "settings.option_delete", actor: user, target: { type: kind.toLowerCase(), id, label: deleted }, summary: `ลบ${deleted}` });
  refresh();
  return { ok: true };
}

/* ---------------- ประเด็นย่อยของหมวดความเสี่ยงหลัก ---------------- */

/** เพิ่ม (id = null) หรือแก้ไขประเด็นย่อย */
export async function saveTopic(
  id: number | null,
  input: { categoryId: number; name: string; active: boolean },
): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  const name = clean(input.name);
  if (!name) return fail("กรุณาระบุชื่อประเด็นย่อย");
  const categoryId = int(input.categoryId);
  if (categoryId == null || !(await prisma.riskCategory.findUnique({ where: { id: categoryId } }))) {
    return fail("ไม่พบหมวดความเสี่ยงหลัก");
  }
  try {
    if (id == null) {
      const last = await prisma.categoryTopic.findFirst({ where: { categoryId }, orderBy: { sortOrder: "desc" } });
      await prisma.categoryTopic.create({ data: { categoryId, name, sortOrder: (last?.sortOrder ?? 0) + 1 } });
    } else {
      const row = await prisma.categoryTopic.findUnique({ where: { id } });
      if (!row || row.categoryId !== categoryId) return fail("ไม่พบประเด็นย่อยนี้");
      await prisma.categoryTopic.update({ where: { id }, data: { name, active: !!input.active } });
    }
  } catch (e) {
    if (duplicate(e)) return fail(`มีประเด็นย่อย "${name}" ในหมวดนี้แล้ว`);
    console.error(e);
    return fail("บันทึกไม่สำเร็จ");
  }
  await audit({
    action: id == null ? "settings.option_create" : "settings.option_update",
    actor: user,
    target: { type: "topic", id, label: `ประเด็นย่อย: ${name}` },
    summary: `${id == null ? "เพิ่ม" : "แก้ไข"}ประเด็นย่อย "${name}"${input.active ? "" : " (ปิดใช้งาน)"}`,
  });
  refresh();
  return { ok: true };
}

/** เลื่อนลำดับประเด็นย่อยภายในหมวดเดียวกัน */
export async function moveTopic(id: number, dir: -1 | 1): Promise<ActionResult> {
  await requireRole("ADMIN");
  const row = await prisma.categoryTopic.findUnique({ where: { id } });
  if (!row) return fail("ไม่พบประเด็นย่อยนี้");
  const list = await prisma.categoryTopic.findMany({
    where: { categoryId: row.categoryId },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  const i = list.findIndex((o) => o.id === id);
  const j = i + dir;
  if (j < 0 || j >= list.length) return { ok: true };
  [list[i], list[j]] = [list[j], list[i]];
  await prisma.$transaction(
    list.map((o, idx) => prisma.categoryTopic.update({ where: { id: o.id }, data: { sortOrder: idx + 1 } })),
  );
  refresh();
  return { ok: true };
}

/** ลบได้เฉพาะประเด็นย่อยที่ยังไม่มีเรื่องใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน */
export async function deleteTopic(id: number): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  const row = await prisma.categoryTopic.findUnique({ where: { id }, include: { _count: { select: { reports: true } } } });
  if (!row) return fail("ไม่พบประเด็นย่อยนี้");
  if (row._count.reports > 0) {
    return fail(`"${row.name}" ถูกใช้ใน ${row._count.reports} เรื่องแล้ว จึงลบไม่ได้ ให้ปิดใช้งานแทน`);
  }
  await prisma.categoryTopic.delete({ where: { id } });
  await audit({ action: "settings.option_delete", actor: user, target: { type: "topic", id, label: `ประเด็นย่อย: ${row.name}` }, summary: `ลบประเด็นย่อย "${row.name}"` });
  refresh();
  return { ok: true };
}
