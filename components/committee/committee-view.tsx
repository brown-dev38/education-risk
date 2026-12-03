"use client";

import { Button, Card, Table, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { CalendarPlus, Siren } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import PageHeader from "@/components/page-header";
import ReportTable from "@/components/reports/report-table";
import RiskBadge from "@/components/risk-badge";
import { fmtDateTime } from "@/lib/format";
import type { MeetingRow, ReportListRow } from "@/lib/queries";
import CreateMeetingModal from "./create-meeting-modal";

type PendingRow = ReportListRow & { meetings: { id: number; meetingNo: string }[] };

export default function CommitteeView({
  meetings,
  pending,
  watch,
  canManage,
}: {
  meetings: MeetingRow[];
  pending: PendingRow[];
  watch: ReportListRow[];
  canManage: boolean;
}) {
  const [open, setOpen] = useState(false);

  const meetingCols: TableColumnsType<MeetingRow> = [
    {
      title: "ครั้งที่",
      dataIndex: "meetingNo",
      render: (no: string, m) => (
        <Link href={`/committee/meetings/${m.id}`} className="font-medium">
          การประชุมครั้งที่ {no}
        </Link>
      ),
    },
    { title: "วันที่ประชุม", dataIndex: "meetingDate", width: 200, render: (d: string) => fmtDateTime(d) },
    { title: "วาระ", dataIndex: "agendaCount", width: 100, render: (n: number) => `${n} เรื่อง` },
    {
      title: "บันทึกมติแล้ว",
      key: "done",
      width: 140,
      render: (_, m) => (
        <span className={m.decisionCount < m.agendaCount ? "text-[#8a5a12]" : "text-[#2c6b3c]"}>
          {m.decisionCount}/{m.agendaCount}
        </span>
      ),
    },
  ];

  const pendingCols: TableColumnsType<PendingRow> = [
    {
      title: "เลขที่",
      dataIndex: "code",
      width: 150,
      render: (c: string, r) => (
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          {r.isUrgent && <Siren size={15} className="text-error-text" />}
          <Link href={`/reports/${r.id}`}>{c}</Link>
        </span>
      ),
    },
    { title: "เรื่อง", dataIndex: "title", ellipsis: true },
    { title: "หน่วยงาน", dataIndex: "department", width: 190, ellipsis: true },
    { title: "ระดับ", dataIndex: "score", width: 120, render: (s: number | null) => <RiskBadge score={s} /> },
    {
      title: "วาระ",
      key: "meeting",
      width: 180,
      render: (_, r) =>
        r.meetings.length ? (
          r.meetings.map((m) => (
            <Link key={m.id} href={`/committee/meetings/${m.id}`} className="block">
              ครั้งที่ {m.meetingNo}
            </Link>
          ))
        ) : (
          <Tooltip title="สร้างการประชุมหรือเพิ่มเข้าวาระที่มีอยู่">
            <span className="text-[#8a5a12]">ยังไม่เข้าวาระ</span>
          </Tooltip>
        ),
    },
  ];

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-5">
      <PageHeader
        title="วาระคณะกรรมการ"
        description={canManage ? "จัดวาระ นำเรื่องเข้าที่ประชุม และบันทึกมติลงระบบ" : "เรื่องที่รอพิจารณาในที่ประชุม และมติที่ผ่านมา"}
        extra={
          canManage && (
            <Button type="primary" icon={<CalendarPlus size={16} />} onClick={() => setOpen(true)}>
              สร้างการประชุม
            </Button>
          )
        }
      />

      <Card title={`รอเข้าที่ประชุม (${pending.length})`} styles={{ body: { padding: 0 } }}>
        <Table<PendingRow>
          rowKey="id"
          columns={pendingCols}
          dataSource={pending}
          pagination={false}
          scroll={{ x: 850 }}
          locale={{ emptyText: "ไม่มีเรื่องรอเข้าที่ประชุม" }}
        />
      </Card>

      <Card title={`การประชุม (${meetings.length})`} styles={{ body: { padding: 0 } }}>
        <Table<MeetingRow>
          rowKey="id"
          columns={meetingCols}
          dataSource={meetings}
          pagination={meetings.length > 10 ? { pageSize: 10 } : false}
          locale={{ emptyText: "ยังไม่มีการประชุม" }}
        />
      </Card>

      <Card
        title={`เฝ้าระวังล่วงหน้า (${watch.length})`}
        extra={<span className="text-xs text-ink-muted">ประเมินเบื้องต้นเข้าเกณฑ์ หน่วยงานยังแก้ไขอยู่</span>}
        styles={{ body: { padding: 0 } }}
      >
        <ReportTable rows={watch} emptyText="ไม่มีเรื่องที่ติดธงเฝ้าระวัง" />
      </Card>

      {canManage && <CreateMeetingModal open={open} onClose={() => setOpen(false)} pending={pending} />}
    </div>
  );
}
