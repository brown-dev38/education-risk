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
  ownerDepartmentId: number;
  likelihood: number;
  impact: number;
  controls?: string;
  status?: "ACTIVE" | "MONITORING" | "RETIRED";
};

function validate(input: RiskInput) {
  if (!input.title?.trim()) return "กรุณาระบุชื่อความเสี่ยง";
  if (!input.description?.trim()) return "กรุณาระบุรายละเอียด";
  if (int(input.categoryId) == null) return "กรุณาเลือกหมวดหมู่";
  if (int(input.ownerDepartmentId) == null) return "กรุณาเลือกหน่วยงานเจ้าของความเสี่ยง";
  if (!isScale(input.likelihood) || !isScale(input.impact)) return "กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)";
  if (input.status && !["ACTIVE", "MONITORING", "RETIRED"].includes(input.status)) return "สถานะไม่ถูกต้อง";
  return null;
}

function toData(input: RiskInput) {
  const score = calcScore(input.likelihood, input.impact);
  return {
    title: input.title.trim().slice(0, 200),
    description: input.description.trim().slice(0, 5000),
    categoryId: input.categoryId,
    ownerDepartmentId: input.ownerDepartmentId,
    currentLikelihood: input.likelihood,
    currentImpact: input.impact,
    currentScore: score,
    currentLevel: levelOf(score),
    controls: input.controls?.trim().slice(0, 5000) || null,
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
