"use client";

import { Button, Card, Col, Descriptions, Row, Table } from "antd";
import type { TableColumnsType } from "antd";
import { ArrowLeft, Repeat, Siren } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import RiskMatrix from "@/components/dashboard/risk-matrix";
import RiskBadge from "@/components/risk-badge";
import WindowBadge from "@/components/reports/window-badge";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDate, isOverdue } from "@/lib/format";
import { emptyLookups, type LookupOptions } from "@/lib/lookups";
import type { RegisterRow } from "@/lib/queries";
import type { RiskSettings } from "@/lib/risk";
import type { ReportStatus } from "@/lib/workflow";
import RegisterHistory, { type RegisterHistoryItem } from "./register-history";
import RegisterPdfButton from "./register-pdf-button";
import ReviewModal from "./review-modal";
import DeleteRiskButton from "./delete-risk-button";
import RiskFormModal, { REGISTER_STATUS } from "./risk-form-modal";
import { tablePagination } from "@/lib/table";

type Option = { id: number; name: string };
type LinkedReport = {
  id: number;
  code: string;
  title: string | null;
  status: ReportStatus;
  occurredAt: string;
  isUrgent: boolean;
  /** เกิดเหตุเกินช่วงนับเกิดซ้ำแล้ว จึงไม่ถูกนับใน "เกิดใน N วัน" */
  windowExpired: boolean;
  department: string | null;
  scores: { stage: "INITIAL" | "RESIDUAL"; round: number; score: number }[];
  visible: boolean;
};

export default function RegisterDetailView({
  row,
  reports,
  history,
  settings,
  canEdit,
  canDelete = false,
  categories,
  departments,
  lookups = emptyLookups(),
}: {
  row: RegisterRow;
  reports: LinkedReport[];
  history: RegisterHistoryItem[];
  settings: RiskSettings;
  canEdit: boolean;
  /** ADMIN ลบรายการทะเบียนได้ */
  canDelete?: boolean;
  categories: Option[];
  departments: Option[];
  lookups?: LookupOptions;
}) {
  const [open, setOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const frequent = row.recentCount >= settings.recurrenceThreshold;

  const columns: TableColumnsType<LinkedReport> = [
    {
      title: "เลขที่",
      dataIndex: "code",
      width: 150,
      render: (c: string, r) => (
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          {r.isUrgent && <Siren size={15} className="text-error-text" />}
          {r.visible ? <Link href={`/reports/${r.id}`}>{c}</Link> : c}
        </span>
      ),
    },
    {
      title: "เรื่อง",
      dataIndex: "title",
      ellipsis: true,
      render: (t: string | null) => t ?? <span className="text-ink-muted">เรื่องของหน่วยงานอื่น</span>,
    },
    { title: "วันที่เกิด", dataIndex: "occurredAt", width: 130, render: (d: string) => fmtDate(d) },
    { title: "หน่วยงาน", dataIndex: "department", width: 180, ellipsis: true, render: (d: string | null) => d ?? "—" },
    {
      title: "คะแนน (เบื้องต้น → ล่าสุด)",
      key: "scores",
      width: 210,
      render: (_, r) => {
        if (r.scores.length === 0) return <span className="text-ink-muted">—</span>;
        const first = r.scores[0];
        const last = r.scores.at(-1)!;
        return (
          <span className="flex items-center gap-1">
            <RiskBadge score={first.score} />
            {r.scores.length > 1 && (
              <>
                → <RiskBadge score={last.score} />
              </>
            )}
          </span>
        );
      },
    },
    {
      title: "สถานะ",
      dataIndex: "status",
      width: 180,
      render: (s: ReportStatus, r) => (
        <span className="flex flex-wrap items-center gap-1">
          <StatusBadge tone={STATUS_META[s].tone}>{STATUS_META[s].label}</StatusBadge>
          {r.windowExpired && <WindowBadge windowDays={settings.recurrenceWindowDays} />}
        </span>
      ),
    },
  ];

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-5">
      <div>
        <Link href="/risk-register" className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted! hover:text-primary!">
          <ArrowLeft size={14} /> ทะเบียนความเสี่ยง
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-semibold text-ink">{row.code}</span>
              <StatusBadge tone={REGISTER_STATUS[row.status].tone}>{REGISTER_STATUS[row.status].label}</StatusBadge>
              {frequent && (
                <StatusBadge tone="error">
                  <Repeat size={12} className="mr-1" /> เกิดซ้ำบ่อย
                </StatusBadge>
              )}
            </div>
            <h2 className="m-0 mt-1 text-xl font-semibold text-green-dark">{row.title}</h2>
          </div>
          <span className="flex flex-wrap gap-2">
            <RegisterPdfButton path={`/register/${row.id}`} filename={`${row.code}.pdf`} />
            {canEdit && (
              <>
                <Button type="primary" onClick={() => setReviewing(true)}>
                  ทบทวน / ออกมาตรการ
                </Button>
                <Button onClick={() => setOpen(true)}>แก้ไขข้อมูล</Button>
              </>
            )}
            {canDelete && <DeleteRiskButton riskId={row.id} code={row.code} linkedReports={reports.length} />}
          </span>
        </div>
      </div>

      <Row gutter={[20, 20]}>
        <Col xs={24} xl={15}>
          <Card title="ข้อมูลความเสี่ยง" className="h-full">
            <Descriptions
              column={{ xs: 1, md: 2 }}
              size="small"
              items={[
                { key: "cat", label: "หมวดความเสี่ยงหลัก", children: row.category },
                { key: "prog", label: "หลักสูตร", children: row.program || "—" },
                { key: "own", label: "หน่วยงานรับผิดชอบ", children: row.ownerDepartment },
                {
                  key: "due",
                  label: "กำหนดทบทวน",
                  children: (
                    <span className={row.status !== "RETIRED" && isOverdue(row.reviewDueAt) ? "font-semibold text-error-text" : ""}>
                      {fmtDate(row.reviewDueAt)}
                    </span>
                  ),
                },
                {
                  key: "lvl",
                  label: "ระดับก่อนมาตรการ",
                  children: (
                    <span>
                      <RiskBadge score={row.score} />{" "}
                      <span className="text-xs text-ink-muted">
                        ({row.likelihood} × {row.impact})
                      </span>
                    </span>
                  ),
                },
                {
                  key: "res",
                  label: "ระดับคงเหลือหลังประเมิน",
                  children:
                    row.residualScore == null ? (
                      <span className="text-ink-muted">ยังไม่ประเมิน</span>
                    ) : (
                      <span>
                        <RiskBadge score={row.residualScore} />{" "}
                        <span className="text-xs text-ink-muted">
                          ({row.residualLikelihood} × {row.residualImpact})
                        </span>
                      </span>
                    ),
                },
                {
                  key: "rec",
                  label: `เกิดใน ${settings.recurrenceWindowDays} วัน`,
                  children: (
                    <span className={frequent ? "font-semibold text-error-text" : ""}>
                      {row.recentCount} ครั้ง (เกณฑ์ซ้ำบ่อย ≥ {settings.recurrenceThreshold})
                    </span>
                  ),
                },
                { key: "tot", label: "เหตุการณ์ทั้งหมด", children: `${row.totalReports} เรื่อง` },
                { key: "rev", label: "ทบทวนล่าสุด", children: fmtDate(row.reviewedAt) },
              ]}
            />
            <div className="mt-4 text-sm">
              <div className="mb-1 font-medium text-green-dark">รายละเอียด</div>
              <p className="m-0 whitespace-pre-wrap text-ink">{row.description}</p>
            </div>
            {(
              [
                ["ลักษณะความเสี่ยงและผลกระทบที่อาจเกิด", row.riskNature],
                ["มาตรการควบคุมที่มีอยู่", row.controls],
                ["มาตรการเพิ่มเติม", row.extraMeasures],
                ["ตัวชี้วัดหรือวิธีติดตาม", row.indicators],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="mt-4 text-sm">
                <div className="mb-1 font-medium text-green-dark">{label}</div>
                <p className="m-0 whitespace-pre-wrap text-ink">{value || <span className="text-ink-muted">ยังไม่ระบุ</span>}</p>
              </div>
            ))}
          </Card>
        </Col>
        <Col xs={24} xl={9}>
          <Card title="ตำแหน่งบน Risk Matrix" className="h-full">
            <RiskMatrix counts={[]} highlight={[row.latestLikelihood, row.latestImpact]} unit="รายการ" />
            <div className="mt-2 text-xs text-ink-muted">
              {row.residualScore != null ? "ตำแหน่งตามระดับคงเหลือหลังประเมิน" : "ตำแหน่งตามระดับก่อนมาตรการ (ยังไม่ประเมินระดับคงเหลือ)"}
            </div>
          </Card>
        </Col>
      </Row>

      <Card title={`เหตุการณ์ที่ผูกกับรายการนี้ (${reports.length})`} styles={{ body: { padding: 0 } }}>
        <Table<LinkedReport>
          rowKey="id"
          columns={columns}
          dataSource={reports}
          pagination={tablePagination(reports.length)}
          scroll={{ x: 950 }}
          locale={{ emptyText: "ยังไม่มีเหตุการณ์ที่ผูก" }}
        />
      </Card>

      <RegisterHistory items={history} />

      {canEdit && <ReviewModal open={reviewing} row={row} onClose={() => setReviewing(false)} />}
      {canEdit && (
        <RiskFormModal
          open={open}
          initial={row}
          onClose={() => setOpen(false)}
          categories={categories}
          departments={departments}
          programs={lookups.PROGRAM}
        />
      )}
    </div>
  );
}
