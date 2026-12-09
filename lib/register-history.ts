import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { calcScore, levelOf } from "@/lib/risk";

type Tx = Prisma.TransactionClient;
export type RegisterEventType = "CREATE" | "ASSESSMENT" | "REVIEW" | "COMMITTEE" | "EDIT";

/**
 * บันทึกเหตุการณ์ของรายการทะเบียน (append-only)
 * level = ระดับคงเหลือหลังเหตุการณ์ (ไม่ส่ง = ไม่เปลี่ยนระดับ) · fromScore = คะแนนคงเหลือก่อนหน้า
 */
export async function logRegister(
  tx: Tx,
  input: {
    riskId: number;
    event: RegisterEventType;
    actorId: number;
    reportId?: number | null;
    fromScore?: number | null;
    level?: { likelihood: number; impact: number } | null;
    measures?: string | null;
    note?: string | null;
  },
) {
  await tx.riskRegisterHistory.create({
    data: {
      riskId: input.riskId,
      event: input.event,
      actorId: input.actorId,
      reportId: input.reportId ?? null,
      fromScore: input.fromScore ?? null,
      likelihood: input.level?.likelihood ?? null,
      impact: input.level?.impact ?? null,
      score: input.level ? calcScore(input.level.likelihood, input.level.impact) : null,
      measures: input.measures?.trim().slice(0, 5000) || null,
      note: input.note?.trim().slice(0, 1000) || null,
    },
  });
}

/** ตั้งระดับคงเหลือของรายการทะเบียน คืนคะแนนคงเหลือเดิม (null ถ้ายังไม่เคยมี) */
export async function setResidual(tx: Tx, riskId: number, likelihood: number, impact: number) {
  const before = await tx.riskRegister.findUnique({ where: { id: riskId }, select: { residualScore: true } });
  const score = calcScore(likelihood, impact);
  await tx.riskRegister.update({
    where: { id: riskId },
    data: { residualLikelihood: likelihood, residualImpact: impact, residualScore: score, residualLevel: levelOf(score) },
  });
  return before?.residualScore ?? null;
}

/**
 * ประเมินหลังแก้ไขของเรื่อง → ระดับคงเหลือของทะเบียน (residual = เหตุการณ์ล่าสุด)
 * ไม่ปรับทะเบียนที่เลิกใช้ · onlyIfLatest: ใช้ตอนแก้ย้อนหลัง — ไม่ทับถ้ามีเหตุการณ์ทะเบียนที่ใหม่กว่าการประเมินนั้น
 */
export async function applyAssessmentToRegister(
  tx: Tx,
  input: {
    riskId: number | null;
    reportId: number;
    reportCode: string;
    round: number;
    likelihood: number;
    impact: number;
    actorId: number;
    note: string;
    onlyIfLatestSince?: Date;
  },
) {
  if (input.riskId == null) return null;
  const risk = await tx.riskRegister.findUnique({ where: { id: input.riskId }, select: { id: true, code: true, status: true } });
  if (!risk || risk.status === "RETIRED") return null;
  if (input.onlyIfLatestSince) {
    const newer = await tx.riskRegisterHistory.count({
      where: {
        riskId: risk.id,
        createdAt: { gt: input.onlyIfLatestSince },
        likelihood: { not: null },
        NOT: { reportId: input.reportId, event: "ASSESSMENT" },
      },
    });
    if (newer) return null;
  }
  const fromScore = await setResidual(tx, risk.id, input.likelihood, input.impact);
  await logRegister(tx, {
    riskId: risk.id,
    event: "ASSESSMENT",
    actorId: input.actorId,
    reportId: input.reportId,
    fromScore,
    level: { likelihood: input.likelihood, impact: input.impact },
    note: input.note,
  });
  return risk.code;
}
