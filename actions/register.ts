"use server";

import { revalidatePath } from "next/cache";
import { fail, int, type ActionResult } from "@/lib/action-result";
import { requireRole } from "@/lib/auth";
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
  await requireRole("SECRETARY", "ADMIN");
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
      const row = await prisma.riskRegister.create({ data: { code: nextCode("RR", last?.code, 3), ...toData(input) } });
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
  await requireRole("SECRETARY", "ADMIN");
  const err = validate(input);
  if (err) return fail(err);
  await prisma.riskRegister.update({
    where: { id },
    data: { ...toData(input), status: input.status ?? "ACTIVE", reviewedAt: new Date() },
  });
  revalidatePath("/risk-register", "layout");
  return { ok: true };
}
