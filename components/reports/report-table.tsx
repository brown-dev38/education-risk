"use client";

import { Button, Dropdown, Input, Select, Switch, Table, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { Download, Eye, FileSpreadsheet, FileText, Printer, Siren } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import DeleteReportButton from "./delete-report-button";
import WindowBadge from "./window-badge";
import { STATUS_KEYS, STATUS_META } from "@/lib/constants";
import { fmtDate, isOverdue } from "@/lib/format";
import type { ReportListRow } from "@/lib/queries";
import type { ReportStatus } from "@/lib/workflow";
import { tablePagination } from "@/lib/table";

/** ปุ่มท้ายแถว: export รายเรื่อง (ADMIN/SECRETARY/COMMITTEE) และลบ (ADMIN) */
export type RowActions = { canExport: boolean; canDelete: boolean };

export default function ReportTable({
  rows,
  showFilters = false,
  emptyText = "ไม่มีเรื่อง",
  rowActions,
  windowDays,
}: {
  rows: ReportListRow[];
  showFilters?: boolean;
  emptyText?: string;
  rowActions?: RowActions;
  /** ส่งมาเมื่อต้องการแสดงป้าย "เลย N วัน" และตัวกรองช่วงนับเกิดซ้ำ (เฉพาะหน้าของเจ้าหน้าที่) */
  windowDays?: number;
}) {
  const columns = columnsFor(windowDays);
  const cols = rowActions && (rowActions.canExport || rowActions.canDelete) ? [...columns, actionsColumn(rowActions)] : columns;
  return (
    <div className="flex flex-col gap-3">
      {showFilters && <Filters windowDays={windowDays} />}
      <Table<ReportListRow>
        rowKey="id"
        columns={cols}
        dataSource={rows}
        pagination={tablePagination(rows.length)}
        scroll={{ x: 1300 }}
        locale={{ emptyText }}
        rowClassName={(r) => (r.isUrgent && r.status !== "CLOSED" && r.status !== "CANCELLED" ? "bg-alert-bg" : "")}
      />
    </div>
  );
}

function actionsColumn(a: RowActions): TableColumnsType<ReportListRow>[number] {
  return {
    title: "",
    key: "actions",
    width: a.canDelete ? 110 : 80,
    fixed: "right",
    render: (_, r) => (
      <span className="flex items-center justify-end gap-1">
        {a.canExport && (
          <Dropdown
            trigger={["click"]}
            menu={{
              items: [
                {
                  key: "pdf",
                  icon: <FileText size={14} />,
                  label: (
                    <a href={`/api/export/reports/${r.id}/pdf`} download={`${r.code}.pdf`}>
                      ดาวน์โหลด PDF
                    </a>
                  ),
                },
                {
                  key: "print",
                  icon: <Printer size={14} />,
                  label: (
                    <a href={`/export/reports/${r.id}`} target="_blank" rel="noopener">
                      ดูตัวอย่าง / พิมพ์
                    </a>
                  ),
                },
                {
                  key: "csv",
                  icon: <FileSpreadsheet size={14} />,
                  label: (
                    <a href={`/api/export/reports/${r.id}`} download={`${r.code}.csv`}>
                      CSV
                    </a>
                  ),
                },
              ],
            }}
          >
            <Tooltip title="Export เรื่องนี้">
              <Button size="small" type="text" icon={<Download size={15} />} aria-label={`Export ${r.code}`} />
            </Tooltip>
          </Dropdown>
        )}
        {a.canDelete && <DeleteReportButton compact reportId={r.id} code={r.code} />}
      </span>
    ),
  };
}

function Filters({ windowDays }: { windowDays?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Input.Search
        allowClear
        placeholder="ค้นหาเลขที่หรือหัวข้อ"
        defaultValue={params.get("q") ?? ""}
        onSearch={(v) => set("q", v.trim() || null)}
        className="w-full! sm:w-72!"
      />
      <Select
        allowClear
        placeholder="ทุกสถานะ"
        value={params.get("status") ?? undefined}
        onChange={(v) => set("status", v ?? null)}
        options={STATUS_KEYS.map((s) => ({ value: s, label: STATUS_META[s].label }))}
        className="w-48"
      />
      {windowDays != null && (
        <Select
          allowClear
          placeholder="ทุกช่วงนับเกิดซ้ำ"
          value={params.get("window") ?? undefined}
          onChange={(v) => set("window", v ?? null)}
          options={[
            { value: "in", label: `ภายใน ${windowDays} วัน (นับเกิดซ้ำ)` },
            { value: "out", label: `เลย ${windowDays} วันแล้ว` },
          ]}
          className="w-56"
        />
      )}
      <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
        <Switch size="small" checked={params.get("urgent") === "1"} onChange={(c) => set("urgent", c ? "1" : null)} />
        เฉพาะเหตุเร่งด่วนที่ยังไม่ปิด
      </label>
    </div>
  );
}

const columnsFor = (windowDays?: number): TableColumnsType<ReportListRow> => [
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
    width: 340,
    // แสดงชื่อเรื่องเต็ม (ขึ้นบรรทัดใหม่) ไม่ตัดเป็น … และไม่ล้นไปทับคอลัมน์ถัดไป
    render: (title: string, r) => (
      <div className="min-w-0 wrap-anywhere">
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
    title: "หน่วยงาน",
    dataIndex: "department",
    width: 190,
    render: (d: string | null) => d ?? <span className="text-ink-muted">ยังไม่มอบหมาย</span>,
  },
  {
    title: "สถานะ",
    dataIndex: "status",
    width: 180,
    render: (s: ReportStatus, r) => (
      <span className="flex flex-wrap items-center gap-1">
        <StatusBadge tone={STATUS_META[s].tone}>{STATUS_META[s].label}</StatusBadge>
        {windowDays != null && r.windowExpired && <WindowBadge windowDays={windowDays} />}
        {s === "CANCELLED" && r.duplicateOfCode && (
          <span className="text-xs text-ink-muted whitespace-nowrap">{`รวมกับ ${r.duplicateOfCode}`}</span>
        )}
        {r.committeeWatch && s !== "CLOSED" && s !== "COMMITTEE_REVIEW" && (
          <Tooltip title="ประเมินเบื้องต้นเข้าเกณฑ์คณะกรรมการ">
            <span className="inline-flex text-[#8a5a12]">
              <Eye size={15} aria-label="เฝ้าระวังกรรมการ" />
            </span>
          </Tooltip>
        )}
      </span>
    ),
  },
  { title: "ระดับความเสี่ยง", dataIndex: "score", width: 130, render: (s: number | null) => <RiskBadge score={s} /> },
  {
    title: "กำหนดเสร็จ",
    dataIndex: "dueDate",
    width: 150,
    render: (d: string | null, r) => {
      if (!d) return <span className="text-ink-muted">—</span>;
      const overdue = r.status !== "CLOSED" && isOverdue(d);
      return <span className={overdue ? "font-medium text-error-text" : ""}>{fmtDate(d)}{overdue && " (เกิน)"}</span>;
    },
  },
  { title: "วันที่รายงาน", dataIndex: "createdAt", width: 130, render: (d: string) => fmtDate(d) },
];
