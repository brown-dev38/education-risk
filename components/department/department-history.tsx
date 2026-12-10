"use client";

import { Table, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { Siren } from "lucide-react";
import Link from "next/link";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import type { DepartmentHistoryRow } from "@/lib/queries";
import { tablePagination } from "@/lib/table";

/** ประวัติงานที่หน่วยงานทำเสร็จแล้ว: ใครบันทึกผล เมื่อไร ผลเป็นอย่างไร และปิดเรื่องเมื่อไร */
export default function DepartmentHistory({ rows }: { rows: DepartmentHistoryRow[] }) {
  const columns: TableColumnsType<DepartmentHistoryRow> = [
    {
      title: "เลขที่",
      dataIndex: "code",
      width: 150,
      render: (code: string, r) => (
        <span className="flex items-center gap-1.5 font-medium whitespace-nowrap">
          {r.isUrgent && (
            <Tooltip title="เหตุเร่งด่วน">
              <Siren size={16} className="shrink-0 text-error-text" aria-label="เหตุเร่งด่วน" />
            </Tooltip>
          )}
          <Link href={`/reports/${r.id}`}>{code}</Link>
        </span>
      ),
    },
    {
      title: "เรื่อง",
      dataIndex: "title",
      render: (title: string, r) => (
        <div className="min-w-0">
          <Link href={`/reports/${r.id}`} className="text-ink! hover:text-primary!">
            {title}
          </Link>
          <div className="text-xs text-ink-muted">
            {r.category}
            {r.assignees.length > 0 && ` · ผู้รับผิดชอบ: ${r.assignees.join(", ")}`}
          </div>
        </div>
      ),
    },
    {
      title: "ผลการแก้ไขล่าสุด",
      key: "action",
      width: 260,
      render: (_, r) =>
        r.lastAction ? (
          <div className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-1">
              <StatusBadge tone={r.lastAction.outcome === "RESOLVED" ? "success" : "error"}>
                {r.lastAction.outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
              </StatusBadge>
              {r.rounds > 1 && <span className="text-xs text-ink-muted">{`${r.rounds} รอบ`}</span>}
              {r.lastAction.measures > 0 && <span className="text-xs text-ink-muted">{`มาตรการ ${r.lastAction.measures} ข้อ`}</span>}
            </span>
            <span className="text-xs text-ink-muted">{`${r.lastAction.by} · ${fmtDateTime(r.lastAction.at)}`}</span>
          </div>
        ) : (
          <span className="text-ink-muted">—</span>
        ),
    },
    {
      title: "สถานะ",
      dataIndex: "status",
      width: 160,
      render: (s: DepartmentHistoryRow["status"]) => <StatusBadge tone={STATUS_META[s].tone}>{STATUS_META[s].label}</StatusBadge>,
    },
    {
      title: "ปิดเรื่อง",
      dataIndex: "closedAt",
      width: 170,
      render: (d: string | null, r) => {
        if (!d) return <span className="text-ink-muted">—</span>;
        // ปิดหลังกำหนดเสร็จ: แสดงให้เห็นเพื่อทบทวน
        const late = r.dueDate != null && new Date(d) > new Date(new Date(r.dueDate).getTime() + 86_400_000 - 1);
        return (
          <span className={late ? "text-error-text" : ""}>
            {fmtDate(d)}
            {late && " (หลังกำหนด)"}
          </span>
        );
      },
    },
  ];

  return (
    <Table<DepartmentHistoryRow>
      rowKey="id"
      columns={columns}
      dataSource={rows}
      pagination={tablePagination(rows.length)}
      scroll={{ x: 1000 }}
      locale={{ emptyText: "ยังไม่มีงานที่เสร็จแล้ว" }}
    />
  );
}
