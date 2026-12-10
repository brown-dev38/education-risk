"use client";

import { Steps } from "antd";
import type { ReportStatus } from "@/lib/workflow";

export const MAIN_STEPS = ["รายงาน", "คัดกรอง / มอบหมาย", "หน่วยงานแก้ไข", "ประเมิน", "คณะกรรมการ (ถ้าเข้าเกณฑ์)", "ปิดเรื่อง"];
/** ลำดับขั้นใน MAIN_STEPS */
export const STEP = { report: 0, screen: 1, action: 2, assess: 3, committee: 4, closed: 5 } as const;
export const REFERRAL_STEPS = ["รายงาน", "ส่งต่อภายนอก", "ปิดเรื่อง"];
export const CANCELLED_STEPS = ["รายงาน", "ยกเลิก / รวมเรื่องซ้ำ"];

const INDEX: Record<ReportStatus, number> = {
  SUBMITTED: STEP.screen,
  IN_PROGRESS: STEP.action,
  COMMITTEE_REVIEW: STEP.committee,
  EXTERNAL_REFERRAL: 1,
  CLOSED: STEP.closed,
  CANCELLED: 1,
};

/**
 * ขั้นปัจจุบันบนแถบขั้นตอน
 * awaitingAssessment = สถานะ IN_PROGRESS ที่บันทึกผลการแก้ไขแล้ว รอประเมิน
 */
export function currentStep(status: ReportStatus, referred: boolean, awaitingAssessment = false) {
  if (status === "CANCELLED") return 1;
  if (referred) return status === "CLOSED" ? 2 : 1;
  if (status === "IN_PROGRESS" && awaitingAssessment) return STEP.assess;
  return INDEX[status];
}

/**
 * stepper ตาม flowchart ไฮไลต์ขั้นปัจจุบัน
 * ถ้าส่ง onSelect มา คลิกขั้นที่ผ่านมาแล้ว (หรือขั้นปัจจุบัน) เพื่อดูข้อมูลย้อนหลังได้
 */
export default function FlowSteps({
  status,
  referred,
  awaitingAssessment = false,
  selected,
  onSelect,
  dates,
}: {
  status: ReportStatus;
  referred: boolean;
  awaitingAssessment?: boolean;
  selected?: number;
  onSelect?: (step: number) => void;
  /** วันที่ของแต่ละขั้น (แสดงใต้ชื่อขั้น) */
  dates?: (string | null | undefined)[];
}) {
  const cancelled = status === "CANCELLED";
  const items = cancelled ? CANCELLED_STEPS : referred ? REFERRAL_STEPS : MAIN_STEPS;
  const current = currentStep(status, referred, awaitingAssessment);
  const done = status === "CLOSED" || cancelled;
  return (
    <Steps
      size="small"
      current={selected ?? current}
      status={done && (selected ?? current) === current ? (cancelled ? "error" : "finish") : "process"}
      onChange={onSelect}
      items={items.map((title, i) => ({
        title,
        content: dates?.[i] ?? undefined,
        // ขั้นที่ยังไม่ถึงคลิกไม่ได้
        disabled: !onSelect || i > current,
        status: i < current || (done && i === current) ? (cancelled && i === current ? "error" : "finish") : i === current ? "process" : "wait",
      }))}
      responsive
    />
  );
}
