"use server";

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { requireRole } from "@/lib/auth";
import { logRegister } from "@/lib/register-history";
import { buddhistYear, nextCode } from "@/lib/codes";
import { prisma } from "@/lib/prisma";
import { calcScore, isScale, levelOf } from "@/lib/risk";

export type RiskInput = {
  title: string;
  description: string;
  categoryId: number;
  program?: string | null;
  ownerDepartmentId: number;
  riskNature?: string | null;
  /** ระดับก่อนมาตรการ */
  likelihood: number;
  impact: number;
  controls?: string | null;
  extraMeasures?: string | null;
  indicators?: string | null;
  /** ISO date */
  reviewDueAt?: string | null;
  /** ระดับคงเหลือหลังประเมินหรือทบทวน (ไม่บังคับ แต่ต้องระบุทั้งคู่) */
  residualLikelihood?: number | null;
  residualImpact?: number | null;
  status?: "ACTIVE" | "MONITORING" | "RETIRED";
};

function parseDate(v: string | null | undefined) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function validate(input: RiskInput) {
  if (!input.title?.trim()) return "กรุณาระบุชื่อความเสี่ยง";
  if (!input.description?.trim()) return "กรุณาระบุรายละเอียด";
  if (int(input.categoryId) == null) return "กรุณาเลือกหมวดความเสี่ยงหลัก";
  if (int(input.ownerDepartmentId) == null) return "กรุณาเลือกหน่วยงานรับผิดชอบ";
  if (!isScale(input.likelihood) || !isScale(input.impact)) return "กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)";
  const rl = input.residualLikelihood ?? null;
  const ri = input.residualImpact ?? null;
  if ((rl == null) !== (ri == null)) return "กรุณาระบุโอกาสเกิดคงเหลือและผลกระทบคงเหลือให้ครบทั้งคู่";
  if (rl != null && (!isScale(rl) || !isScale(ri))) return "ระดับคงเหลือต้องอยู่ระหว่าง 1–5";
  if (parseDate(input.reviewDueAt) === undefined) return "วันที่กำหนดทบทวนไม่ถูกต้อง";
  if (input.status && !["ACTIVE", "MONITORING", "RETIRED"].includes(input.status)) return "สถานะไม่ถูกต้อง";
  return null;
}

const text = (v: string | null | undefined, max = 5000) => v?.trim().slice(0, max) || null;

function toData(input: RiskInput) {
  const score = calcScore(input.likelihood, input.impact);
  const rl = input.residualLikelihood ?? null;
  const ri = input.residualImpact ?? null;
  const residualScore = rl != null && ri != null ? calcScore(rl, ri) : null;
  return {
    title: input.title.trim().slice(0, 200),
    description: input.description.trim().slice(0, 5000),
    categoryId: input.categoryId,
    program: text(input.program, 191),
    ownerDepartmentId: input.ownerDepartmentId,
    riskNature: text(input.riskNature),
    currentLikelihood: input.likelihood,
    currentImpact: input.impact,
    currentScore: score,
    currentLevel: levelOf(score),
    controls: text(input.controls),
    extraMeasures: text(input.extraMeasures),
    indicators: text(input.indicators),
    reviewDueAt: parseDate(input.reviewDueAt) ?? null,
    residualLikelihood: rl,
    residualImpact: ri,
    residualScore,
    residualLevel: residualScore != null ? levelOf(residualScore) : null,
  };
}

export async function createRisk(input: RiskInput): Promise<ActionResult<{ id: number }>> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const err = validate(input);
  if (err) return fail(err);

  const prefix = `RR-${buddhistYear()}-`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await prisma.riskRegister.findFirst({
      where: { code: { startsWith: prefix } },
      orderBy: { code: "desc" },
      select: { code: true },
    });
    try {
      const data = toData(input);
      const row = await prisma.$transaction(async (tx) => {
        const created = await tx.riskRegister.create({ data: { code: nextCode("RR", last?.code, 3), ...data } });
        await logRegister(tx, {
          riskId: created.id,
          event: "CREATE",
          actorId: user.id,
          level: data.residualLikelihood != null && data.residualImpact != null ? { likelihood: data.residualLikelihood, impact: data.residualImpact } : null,
          note: `สร้างรายการ · ก่อนมาตรการ ${data.currentLikelihood}×${data.currentImpact}=${data.currentScore}`,
        });
        return created;
      });
      await audit({ action: "register.create", actor: user, target: { type: "risk", id: row.id, label: `${row.code} ${row.title}` }, summary: `สร้างรายการทะเบียน ${row.code}` });
      revalidatePath("/risk-register");
      return { ok: true, id: row.id };
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") {
        console.error(e);
        return fail("บันทึกไม่สำเร็จ");
      }
    }
  }
  return fail("สร้างรหัสทะเบียนไม่สำเร็จ");
}

export async function updateRisk(id: number, input: RiskInput): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const err = validate(input);
  if (err) return fail(err);
  const data = toData(input);
  const exists = await prisma.riskRegister.count({ where: { id } });
  if (!exists) return fail("ไม่พบรายการทะเบียน");
  await prisma.$transaction(async (tx) => {
    const before = await tx.riskRegister.findUniqueOrThrow({ where: { id } });
    await tx.riskRegister.update({ where: { id }, data: { ...data, status: input.status ?? "ACTIVE", reviewedAt: new Date() } });
    // บันทึกประวัติเมื่อระดับเปลี่ยน (คงเหลือ / ก่อนมาตรการ) หรือมาตรการเพิ่มเติมเปลี่ยน
    const residualChanged = before.residualLikelihood !== data.residualLikelihood || before.residualImpact !== data.residualImpact;
    const currentChanged = before.currentLikelihood !== data.currentLikelihood || before.currentImpact !== data.currentImpact;
    const measuresChanged = (before.extraMeasures ?? null) !== data.extraMeasures;
    if (residualChanged || currentChanged || measuresChanged) {
      const notes = [
        currentChanged && `ก่อนมาตรการ ${before.currentLikelihood}×${before.currentImpact} → ${data.currentLikelihood}×${data.currentImpact}`,
        residualChanged && data.residualScore == null && "ล้างระดับคงเหลือ",
        measuresChanged && "แก้ไขมาตรการเพิ่มเติม",
      ].filter(Boolean);
      await logRegister(tx, {
        riskId: id,
        event: "EDIT",
        actorId: user.id,
        fromScore: residualChanged ? before.residualScore : null,
        level:
          residualChanged && data.residualLikelihood != null && data.residualImpact != null
            ? { likelihood: data.residualLikelihood, impact: data.residualImpact }
            : null,
        note: `แก้ไขรายการทะเบียน${notes.length ? ` · ${notes.join(" · ")}` : ""}`,
      });
    }
    return before;
  }).then((before) =>
    audit({ action: "register.update", actor: user, target: { type: "risk", id, label: `${before.code} ${data.title}` }, summary: `แก้ไขรายการทะเบียน ${before.code}` }),
  );
  revalidatePath("/risk-register", "layout");
  return { ok: true };
}

/* ---------------- ทบทวน / ออกมาตรการ ---------------- */

export type ReviewInput = {
  riskId: number;
  /** มาตรการที่ออกครั้งนี้ */
  measures: string;
  /** ระดับคงเหลือหลังทบทวน (ไม่ส่ง = คงเดิม) */
  likelihood?: number | null;
  impact?: number | null;
  status: "ACTIVE" | "MONITORING" | "RETIRED";
  reviewDueAt?: string | null;
  note?: string;
};

/** ทบทวนรายการทะเบียนและออกมาตรการ: ปรับระดับคงเหลือ (เหตุการณ์ล่าสุด) + ต่อท้ายมาตรการเพิ่มเติม + บันทึกประวัติ */
export async function reviewRisk(input: ReviewInput): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const measures = input.measures?.trim().slice(0, 5000);
  if (!measures) return fail("กรุณาระบุมาตรการที่ออกครั้งนี้");
  const l = input.likelihood ?? null;
  const i = input.impact ?? null;
  if ((l == null) !== (i == null)) return fail("กรุณาระบุโอกาสเกิดและผลกระทบคงเหลือให้ครบทั้งคู่");
  if (l != null && (!isScale(l) || !isScale(i))) return fail("ระดับคงเหลือต้องอยู่ระหว่าง 1–5");
  if (!["ACTIVE", "MONITORING", "RETIRED"].includes(input.status)) return fail("สถานะไม่ถูกต้อง");
  const reviewDueAt = parseDate(input.reviewDueAt);
  if (reviewDueAt === undefined) return fail("วันที่กำหนดทบทวนไม่ถูกต้อง");

  const before = await prisma.riskRegister.findUnique({ where: { id: input.riskId } });
  if (!before) return fail("ไม่พบรายการทะเบียน");

  const stamp = new Date().toLocaleDateString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", year: "numeric" });
  const extraMeasures = [before.extraMeasures?.trim(), `[${stamp}] ${measures}`].filter(Boolean).join("\n").slice(0, 5000);
  const changed = l != null && i != null && (l !== before.residualLikelihood || i !== before.residualImpact);
  const score = l != null && i != null ? calcScore(l, i) : null;

  await prisma.$transaction(async (tx) => {
    await tx.riskRegister.update({
      where: { id: before.id },
      data: {
        extraMeasures,
        status: input.status,
        reviewDueAt,
        reviewedAt: new Date(),
        ...(changed && score != null
          ? { residualLikelihood: l, residualImpact: i, residualScore: score, residualLevel: levelOf(score) }
          : {}),
      },
    });
    await logRegister(tx, {
      riskId: before.id,
      event: "REVIEW",
      actorId: user.id,
      fromScore: changed ? before.residualScore : null,
      level: changed && l != null && i != null ? { likelihood: l, impact: i } : null,
      measures,
      note: [
        input.status !== before.status ? `สถานะ: ${input.status === "ACTIVE" ? "ใช้งาน" : input.status === "MONITORING" ? "เฝ้าติดตาม" : "เลิกใช้"}` : null,
        input.note?.trim() || null,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  });
  await audit({ action: "register.review", actor: user, target: { type: "risk", id: before.id, label: `${before.code} ${before.title}` }, summary: `ทบทวนรายการทะเบียน ${before.code}` });
  revalidatePath("/risk-register", "layout");
  return { ok: true };
}

/* ---------------- ลบรายการทะเบียน (ADMIN) ---------------- */

/**
 * ลบรายการทะเบียนถาวรพร้อมประวัติของรายการ — ต้องพิมพ์รหัสทะเบียนยืนยัน
 * เรื่องที่ผูกไว้ไม่ถูกลบ: ปลดการผูก (riskId = null) และบันทึกในประวัติของแต่ละเรื่อง
 * (จำนวนเกิดซ้ำที่บันทึกไว้ในผลประเมินเดิมคงค่าเดิม ไม่คำนวณย้อนหลัง)
 */
export async function deleteRisk(id: number, confirmCode: string): Promise<ActionResult<{ unlinked: number }>> {
  const user = await requireRole("ADMIN");
  const riskId = int(id);
  if (riskId == null) return fail("ไม่พบรายการทะเบียน");
  const risk = await prisma.riskRegister.findUnique({ where: { id: riskId }, select: { id: true, code: true, title: true } });
  if (!risk) return fail("ไม่พบรายการทะเบียน");
  if (String(confirmCode ?? "").trim().toUpperCase() !== risk.code.toUpperCase()) {
    return fail(`กรุณาพิมพ์รหัส ${risk.code} ให้ตรงเพื่อยืนยัน`);
  }

  let unlinked = 0;
  try {
    unlinked = await prisma.$transaction(async (tx) => {
      const linked = await tx.riskReport.findMany({ where: { riskId }, select: { id: true, status: true } });
      if (linked.length) {
        await tx.riskReport.updateMany({ where: { riskId }, data: { riskId: null } });
        await tx.statusHistory.createMany({
          data: linked.map((r) => ({
            reportId: r.id,
            from: r.status,
            to: r.status,
            actorId: user.id,
            note: `ลบรายการทะเบียน ${risk.code} ${risk.title} — เรื่องนี้ไม่ผูกกับทะเบียนแล้ว`,
          })),
        });
      }
      await tx.riskRegisterHistory.deleteMany({ where: { riskId } });
      await tx.riskRegister.delete({ where: { id: riskId } });
      return linked.length;
    });
  } catch (e) {
    console.error(e);
    return fail("ลบไม่สำเร็จ");
  }
  console.info(`[deleteRisk] ${risk.code} "${risk.title}" ลบโดยผู้ใช้ #${user.id} (ปลดการผูก ${unlinked} เรื่อง)`);
  await audit({
    action: "register.delete",
    actor: user,
    target: { type: "risk", id: risk.id, label: `${risk.code} ${risk.title}` },
    summary: `ลบรายการทะเบียน ${risk.code} (ปลดการผูก ${unlinked} เรื่อง)`,
    detail: { unlinked },
  });
  revalidatePath("/", "layout");
  return { ok: true, unlinked };
}
