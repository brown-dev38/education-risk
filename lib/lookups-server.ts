import "server-only";

import { int, str } from "./action-result";
import { emptyLookups, TEXT_FIELD, TEXT_KINDS, type LookupOptions, type TextField } from "./lookups";
import { prisma } from "./prisma";

/** ตัวเลือกทุกชนิด (รวมที่ปิดใช้งาน เพื่อแสดงค่าเดิมของเรื่องเก่าได้) เรียงตาม sortOrder */
export async function getLookupOptions(): Promise<LookupOptions> {
  const rows = await prisma.lookupOption.findMany({
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    select: { id: true, kind: true, name: true, active: true },
  });
  const out = emptyLookups();
  for (const { kind, ...o } of rows) out[kind].push(o);
  return out;
}

/**
 * อ่านข้อมูลประกอบจาก FormData (ไม่บังคับทุกช่อง)
 * - หลักสูตร / แหล่งฝึก / รายวิชา / ผู้พบเห็น: ข้อความอิสระ (เลือกจากรายการหรือพิมพ์เอง)
 * - ชั้นปี: ต้องเป็นรายการชั้นปีที่ใช้งานอยู่ ยกเว้นค่าเดิมของเรื่อง (`keepYearIds`) ที่ถูกปิดใช้งานภายหลัง
 */
export async function readReportDetails(
  fd: FormData,
  keepYearIds: number[] = [],
): Promise<{ ok: true; text: Record<TextField, string | null>; yearLevelIds: number[] } | { ok: false; error: string }> {
  const text = Object.fromEntries(
    TEXT_KINDS.map((k) => [TEXT_FIELD[k], str(fd.get(TEXT_FIELD[k]), 191).replace(/\s+/g, " ") || null]),
  ) as Record<TextField, string | null>;

  const yearLevelIds = [...new Set(fd.getAll("yearLevelIds").map(int).filter((v): v is number => v != null))];
  if (yearLevelIds.length) {
    const found = await prisma.lookupOption.findMany({ where: { id: { in: yearLevelIds }, kind: "YEAR_LEVEL" } });
    const ok = new Map(found.map((o) => [o.id, o.active || keepYearIds.includes(o.id)]));
    if (yearLevelIds.some((id) => !ok.get(id))) return { ok: false, error: "ไม่พบชั้นปีที่เลือก" };
  }
  return { ok: true, text, yearLevelIds };
}

/**
 * ประเด็นย่อย (ไม่บังคับ) ต้องอยู่ในหมวดที่เลือกและยังใช้งานอยู่
 * ยกเว้นค่าเดิมของเรื่อง (`keepId`) ที่ถูกปิดใช้งานภายหลัง
 */
export async function readTopic(
  fd: FormData,
  categoryId: number,
  keepId: number | null = null,
): Promise<{ ok: true; topicId: number | null } | { ok: false; error: string }> {
  const topicId = int(fd.get("topicId"));
  if (topicId == null) return { ok: true, topicId: null };
  const t = await prisma.categoryTopic.findUnique({ where: { id: topicId } });
  if (!t || t.categoryId !== categoryId || (!t.active && t.id !== keepId)) {
    return { ok: false, error: "ไม่พบประเด็นย่อยที่เลือกในหมวดความเสี่ยงหลักนี้" };
  }
  return { ok: true, topicId };
}
