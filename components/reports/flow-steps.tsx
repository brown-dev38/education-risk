"use client";

import { Steps } from "antd";
import type { ReportStatus } from "@/lib/workflow";

const INDEX: Record<ReportStatus, number> = {
  SUBMITTED: 1,
  IN_PROGRESS: 2,
  COMMITTEE_REVIEW: 3,
  EXTERNAL_REFERRAL: 1,
  CLOSED: 4,
};

/** stepper ตาม flowchart ไฮไลต์ขั้นปัจจุบัน (ขั้นคณะกรรมการเป็นทางเลือก) */
export default function FlowSteps({ status, referred }: { status: ReportStatus; referred: boolean }) {
  const items = referred
    ? ["รายงาน", "ส่งต่อภายนอก", "ปิดเรื่อง"]
    : ["รายงาน", "คัดกรอง / มอบหมาย", "หน่วยงานแก้ไข + ประเมิน", "คณะกรรมการ (ถ้าเข้าเกณฑ์)", "ปิดเรื่อง"];
  const current = referred ? (status === "CLOSED" ? 2 : 1) : INDEX[status];
  return (
    <Steps
      size="small"
      current={current}
      status={status === "CLOSED" ? "finish" : "process"}
      items={items.map((title) => ({ title }))}
      responsive
    />
  );
}
