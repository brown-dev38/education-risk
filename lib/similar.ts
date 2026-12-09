import type { ReportStatus } from "@/lib/workflow";

/** ช่วงวัน (±) รอบวันที่เกิดเหตุ ที่ถือว่า "เพิ่งเกิดใกล้กัน" ในรายการเทียบเคียงตอนคัดกรอง */
export const SIMILAR_WINDOW_DAYS = 14;

/** เรื่องเทียบเคียงตอนคัดกรอง (ดู listSimilarReports ใน lib/queries.ts) */
export type SimilarReport = {
  id: number;
  code: string;
  title: string;
  status: ReportStatus;
  occurredAt: string;
  /** ห่างจากวันที่เกิดของเรื่องที่กำลังคัดกรองกี่วัน (ค่าบวก) */
  daysApart: number;
  department: string | null;
  riskCode: string | null;
  sameCategory: boolean;
  sameRisk: boolean;
};
