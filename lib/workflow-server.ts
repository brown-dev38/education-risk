import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { CurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { checkTransition, findTransition, type TransitionKey } from "@/lib/workflow";

type Tx = Prisma.TransactionClient;
type ReportRow = NonNullable<Awaited<ReturnType<typeof loadReport>>>;

function loadReport(tx: Tx, id: number) {
  return tx.riskReport.findUnique({ where: { id } });
}

export class WorkflowError extends Error {}

/**
 * ทุกการเปลี่ยนสถานะผ่านฟังก์ชันนี้ (docs/DESIGN.md ข้อ 4)
 * 1. ตรวจ from → to และสิทธิ์ผู้กระทำ
 * 2. เปลี่ยนสถานะแบบมีเงื่อนไข (กันกดซ้ำ/แข่งกัน) + บันทึกข้อมูลของขั้นนั้น + StatusHistory ใน transaction เดียว
 */
export async function transition(
  reportId: number,
  key: TransitionKey,
  actor: CurrentUser,
  apply: (tx: Tx, report: ReportRow) => Promise<{ note?: string | null; data?: Prisma.RiskReportUncheckedUpdateManyInput } | void>,
) {
  const t = findTransition(key);
  return prisma.$transaction(async (tx) => {
    const report = await loadReport(tx, reportId);
    if (!report) throw new WorkflowError("ไม่พบเรื่องนี้");

    const check = checkTransition(key, report, actor);
    if (!check.ok) throw new WorkflowError(check.reason);

    const result = (await apply(tx, report)) ?? {};

    const updated = await tx.riskReport.updateMany({
      where: { id: reportId, status: t.from },
      data: { ...result.data, status: t.to },
    });
    if (updated.count !== 1) throw new WorkflowError("เรื่องนี้ถูกดำเนินการไปแล้ว กรุณาโหลดหน้าใหม่");

    await tx.statusHistory.create({
      data: { reportId, from: t.from, to: t.to, actorId: actor.id, note: result.note ?? null },
    });
    return report;
  });
}

/** ข้อความผิดพลาดที่ส่งให้ผู้ใช้ได้ (error อื่นซ่อนรายละเอียดและ log ไว้) */
export function errorMessage(e: unknown) {
  if (e instanceof WorkflowError) return e.message;
  console.error(e);
  return "เกิดข้อผิดพลาด กรุณาลองใหม่";
}
