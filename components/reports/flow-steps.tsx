"use client";

import { Steps } from "antd";
import type { ReportStatus } from "@/lib/workflow";

export const MAIN_STEPS = ["รายงาน", "คัดกรอง / มอบหมาย", "หน่วยงานแก้ไข + ประเมิน", "คณะกรรมการ (ถ้าเข้าเกณฑ์)", "ปิดเรื่อง"];
export const REFERRAL_STEPS = ["รายงาน", "ส่งต่อภายนอก", "ปิดเรื่อง"];
export const CANCELLED_STEPS = ["รายงาน", "ยกเลิก / รวมเรื่องซ้ำ"];

const INDEX: Record<ReportStatus, number> = {
  SUBMITTED: 1,
  IN_PROGRESS: 2,
  COMMITTEE_REVIEW: 3,
  EXTERNAL_REFERRAL: 1,
  CLOSED: 4,
  CANCELLED: 1,
};

/** ขั้นปัจจุบันบนแถบขั้นตอน */
export function currentStep(status: ReportStatus, referred: boolean) {
  if (status === "CANCELLED") return 1;
  return referred ? (status === "CLOSED" ? 2 : 1) : INDEX[status];
}

/**
 * stepper ตาม flowchart ไฮไลต์ขั้นปัจจุบัน
 * ถ้าส่ง onSelect มา คลิกขั้นที่ผ่านมาแล้ว (หรือขั้นปัจจุบัน) เพื่อดูข้อมูลย้อนหลังได้
 */
export default function FlowSteps({
  status,
  referred,
  selected,
  onSelect,
}: {
  status: ReportStatus;
  referred: boolean;
  selected?: number;
  onSelect?: (step: number) => void;
}) {
  const cancelled = status === "CANCELLED";
  const items = cancelled ? CANCELLED_STEPS : referred ? REFERRAL_STEPS : MAIN_STEPS;
  const current = currentStep(status, referred);
  const done = status === "CLOSED" || cancelled;
  return (
    <Steps
      size="small"
      current={selected ?? current}
      status={done && (selected ?? current) === current ? (cancelled ? "error" : "finish") : "process"}
      onChange={onSelect}
      items={items.map((title, i) => ({
        title,
        // ขั้นที่ยังไม่ถึงคลิกไม่ได้
        disabled: !onSelect || i > current,
        status: i < current || (done && i === current) ? (cancelled && i === current ? "error" : "finish") : i === current ? "process" : "wait",
      }))}
      responsive
    />
  );
}
