"use client";

import { Tooltip } from "antd";
import StatusBadge from "@/components/status-badge";

/** ป้ายเสริมข้างสถานะ: เรื่องเกิดเหตุเกินช่วงนับเกิดซ้ำ (recurrence.windowDays) แล้ว */
export default function WindowBadge({ windowDays }: { windowDays: number }) {
  return (
    <Tooltip title={`เกิดเหตุเกิน ${windowDays} วันแล้ว ไม่นับในเกณฑ์เกิดซ้ำเข้าคณะกรรมการ`}>
      <span>
        <StatusBadge tone="neutral">{`เลย ${windowDays} วัน`}</StatusBadge>
      </span>
    </Tooltip>
  );
}
