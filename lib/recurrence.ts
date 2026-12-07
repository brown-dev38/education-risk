import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { countRecurrence } from "@/lib/risk";

type Db = Pick<Prisma.TransactionClient, "riskReport">;

/**
 * จำนวนเหตุการณ์ของรายการทะเบียนเดียวกันในช่วง windowDays ย้อนหลังจาก asOf (ข้อ 5.4)
 * นับเรื่องปัจจุบันด้วยเสมอ แม้ยังไม่ถูกผูก (ตอนคัดกรอง)
 */
export async function recurrenceFor(
  db: Db,
  opts: { riskId: number | null; report: { id: number; occurredAt: Date }; asOf: Date; windowDays: number },
): Promise<number> {
  if (opts.riskId == null) return 1;
  const from = new Date(opts.asOf.getTime() - opts.windowDays * 86_400_000);
  const others = await db.riskReport.findMany({
    where: { riskId: opts.riskId, id: { not: opts.report.id }, status: { not: "CANCELLED" }, occurredAt: { gte: from, lte: opts.asOf } },
    select: { occurredAt: true },
  });
  return countRecurrence([...others.map((o) => o.occurredAt), opts.report.occurredAt], opts.asOf, opts.windowDays);
}
