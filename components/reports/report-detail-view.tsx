"use client";

import { Alert, Card, Col, Descriptions, Empty, Row, Tabs, Tag, Timeline } from "antd";
import { ArrowLeft, Eye, FileText, Gavel, Paperclip, Siren } from "lucide-react";
import Link from "next/link";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtSize, isOverdue } from "@/lib/format";
import type { RegisterRow, ReportDetail } from "@/lib/queries";
import { TRIGGER_LABEL, type CommitteeTrigger, type RiskSettings } from "@/lib/risk";
import { availableTransitions, type ReportStatus, type Role } from "@/lib/workflow";
import { CloseReferralForm } from "./closing-forms";
import FlowSteps from "./flow-steps";
import { RecordResultForm } from "./handling-forms";
import ReassignButton from "./reassign-button";
import ReferForm from "./refer-form";
import ScreeningForm from "./screening-form";
import UrgentControls from "./urgent-controls";

type Option = { id: number; name: string };
export type DetailExtras = { recurrenceNow: number; accept: string; maxFiles: number };

/** ใครต้องทำอะไรต่อ ในแต่ละสถานะ */
const WAITING_FOR: Record<ReportStatus, string> = {
  SUBMITTED: "รอเลขานุการคัดกรองและส่งให้หน่วยงานที่เกี่ยวข้อง",
  IN_PROGRESS: "หน่วยงานกำลังแก้ไข รอเลขานุการบันทึกผล",
  COMMITTEE_REVIEW: "รอพิจารณาในที่ประชุมคณะกรรมการ",
  EXTERNAL_REFERRAL: "รอผลตอบกลับจากหน่วยงานภายนอก",
  CLOSED: "ปิดเรื่องแล้ว",
};

export default function ReportDetailView({
  report,
  viewer,
  register,
  categories,
  departments,
  settings,
  extras,
}: {
  report: ReportDetail;
  extras: DetailExtras;
  /** staff = ADMIN/SECRETARY/COMMITTEE เห็นข้อมูลภายใน; USER เห็นเฉพาะเรื่องของตนแบบย่อ */
  viewer: { id: number; roles: Role[]; staff: boolean };
  register: RegisterRow[];
  categories: Option[];
  departments: Option[];
  settings: RiskSettings;
}) {
  const isSecretary = viewer.roles.includes("SECRETARY");
  const screener = isSecretary || viewer.roles.includes("ADMIN");
  const actions = availableTransitions(report, viewer);
  const latest = report.assessments.at(-1);
  const overdue = report.status !== "CLOSED" && isOverdue(report.dueDate);

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-5">
      <div>
        <Link
          href={viewer.staff ? "/reports" : "/my-reports"}
          className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted! hover:text-primary!"
        >
          <ArrowLeft size={14} /> กลับ
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <span className="font-semibold text-ink">{report.code}</span>
              <StatusBadge tone={STATUS_META[report.status].tone}>{STATUS_META[report.status].label}</StatusBadge>
              {report.isUrgent && <StatusBadge tone="error">🚨 เหตุเร่งด่วน</StatusBadge>}
              {report.committeeWatch && report.status !== "CLOSED" && report.status !== "COMMITTEE_REVIEW" && (
                <StatusBadge tone="warning">
                  <Eye size={12} className="mr-1" /> เฝ้าระวังกรรมการ
                </StatusBadge>
              )}
            </div>
            <h2 className="m-0 mt-1 text-xl font-semibold text-green-dark">{report.title}</h2>
          </div>
          {screener && report.status !== "CLOSED" && (
            <UrgentControls reportId={report.id} isUrgent={report.isUrgent} acknowledged={!!report.urgentAckAt} />
          )}
        </div>
      </div>

      {viewer.staff && report.isUrgent && report.status !== "CLOSED" && (
        <Alert
          type="error"
          showIcon
          icon={<Siren size={18} />}
          title="เหตุเร่งด่วน"
          description={
            report.urgentAckAt
              ? `รับทราบเมื่อ ${fmtDateTime(report.urgentAckAt)}`
              : "ยังไม่มีผู้รับทราบ — ช่วยเหลือหน้างานและแจ้งผู้รับผิดชอบทันที"
          }
        />
      )}

      <Card>
        <FlowSteps status={report.status} referred={!!report.referral} />
      </Card>

      <Row gutter={[20, 20]}>
        <Col xs={24} xl={viewer.staff ? 15 : 24} className="flex flex-col gap-5">
          <Card title={viewer.staff ? "สิ่งที่ต้องทำ" : "สถานะ"}>
            <NextStep
              report={report}
              actions={actions}
              screener={screener}
              register={register}
              categories={categories}
              departments={departments}
              settings={settings}
              extras={extras}
            />
          </Card>

          <Card title="รายละเอียดเหตุการณ์">
            <Descriptions
              column={{ xs: 1, md: 2 }}
              size="small"
              items={[
                { key: "cat", label: "หมวดหมู่", children: report.category.name },
                { key: "at", label: "วันที่เกิดเหตุ", children: fmtDateTime(report.occurredAt) },
                { key: "loc", label: "สถานที่ / รายวิชา", children: report.location || "—" },
                {
                  key: "rep",
                  label: "ผู้รายงาน",
                  children: report.reporter ? report.reporter.name : <span className="text-ink-muted">ไม่เปิดเผย</span>,
                },
                { key: "created", label: "วันที่รายงาน", children: fmtDateTime(report.createdAt) },
                ...(report.isAnonymous && report.reporter
                  ? [{ key: "anon", label: "การเปิดเผย", children: <Tag>ไม่เปิดเผยต่อคณะกรรมการ</Tag> }]
                  : []),
              ]}
            />
            <div className="mt-4 rounded-lg bg-page p-4 text-sm leading-relaxed whitespace-pre-wrap text-ink">{report.description}</div>
          </Card>

          {report.actions.length > 0 && (
            <Card title="ผลการแก้ไขของหน่วยงาน">
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {report.actions.map((a) => (
                  <li key={a.id} className="rounded-lg border border-line p-4 text-sm">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-green-dark">บันทึกโดย {a.createdBy.name}</span>
                      <StatusBadge tone={a.outcome === "RESOLVED" ? "success" : "error"}>
                        {a.outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
                      </StatusBadge>
                    </div>
                    {a.rootCause && (
                      <div className="mb-2">
                        <div className="text-xs text-ink-muted">สาเหตุ</div>
                        <div className="whitespace-pre-wrap text-ink">{a.rootCause}</div>
                      </div>
                    )}
                    <div className="text-xs text-ink-muted">การแก้ไข</div>
                    <div className="whitespace-pre-wrap text-ink">{a.actionTaken}</div>
                    <div className="mt-2 text-xs text-ink-muted">{fmtDateTime(a.createdAt)}</div>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {report.decisions.length > 0 && (
            <Card title="มติคณะกรรมการ">
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {report.decisions.map((d) => (
                  <li key={d.id} className="rounded-lg border border-line p-4 text-sm">
                    <Link href={`/committee/meetings/${d.meeting.id}`} className="font-medium">
                      การประชุมครั้งที่ {d.meeting.meetingNo} · {fmtDate(d.meeting.meetingDate)}
                    </Link>
                    <p className="m-0 mt-1 whitespace-pre-wrap text-ink">{d.summary}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card title={`ไฟล์แนบ (${report.attachments.length})`}>
            {report.attachments.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีไฟล์แนบ" />
            ) : (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {report.attachments.map((a) => (
                  <li key={a.id} className="flex items-center gap-3 rounded-lg border border-line px-3 py-2">
                    <Paperclip size={16} className="shrink-0 text-primary" />
                    <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate">
                      {a.fileName}
                    </a>
                    <span className="shrink-0 text-xs text-ink-muted">
                      {fmtSize(a.size)} · {a.stage === "SUBMITTED" ? "ตอนรายงาน" : "หลักฐานการแก้ไข"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </Col>

        {viewer.staff && (
          <Col xs={24} xl={9} className="flex flex-col gap-5">
            <Card title="การมอบหมายและความเสี่ยง">
              <Descriptions
                column={1}
                size="small"
                items={[
                  {
                    key: "risk",
                    label: "ทะเบียน",
                    children: report.risk ? (
                      <Link href={`/risk-register/${report.risk.id}`}>
                        {report.risk.code} · {report.risk.title}
                      </Link>
                    ) : (
                      <span className="text-ink-muted">ยังไม่ผูก</span>
                    ),
                  },
                  { key: "level", label: "ระดับล่าสุด", children: <RiskBadge score={latest?.score} /> },
                  {
                    key: "dept",
                    label: "หน่วยงาน",
                    children: (
                      <span className="flex flex-wrap items-center gap-2">
                        {report.department?.name ?? <span className="text-ink-muted">ยังไม่มอบหมาย</span>}
                        {screener && report.status === "IN_PROGRESS" && (
                          <ReassignButton reportId={report.id} currentDepartmentId={report.departmentId} departments={departments} />
                        )}
                      </span>
                    ),
                  },
                  {
                    key: "due",
                    label: "กำหนดเสร็จ",
                    children: report.dueDate ? (
                      <span className={overdue ? "font-medium text-error-text" : ""}>
                        {fmtDate(report.dueDate)}
                        {overdue && " (เกินกำหนด)"}
                      </span>
                    ) : (
                      "—"
                    ),
                  },
                  ...(report.screeningNote ? [{ key: "note", label: "หมายเหตุคัดกรอง", children: report.screeningNote }] : []),
                  ...(report.closedAt
                    ? [{ key: "closed", label: "ปิดเรื่อง", children: `${fmtDateTime(report.closedAt)} · ${report.closingSummary ?? ""}` }]
                    : []),
                ]}
              />
              {report.referral && (
                <div className="mt-4 rounded-lg bg-mint p-3 text-sm">
                  <div className="font-medium text-green-dark">ส่งต่อภายนอก: {report.referral.organization}</div>
                  <div className="text-ink-muted">
                    {report.referral.letterNo ? `หนังสือ ${report.referral.letterNo} · ` : ""}ส่งเมื่อ {fmtDate(report.referral.sentAt)}
                    {report.referral.respondedAt && ` · ตอบกลับ ${fmtDate(report.referral.respondedAt)}`}
                  </div>
                </div>
              )}
            </Card>

            <Card title="ผลการประเมิน">
              {report.assessments.length === 0 ? (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ยังไม่ประเมิน" />
              ) : (
                <ul className="m-0 flex list-none flex-col gap-3 p-0">
                  {report.assessments.map((a) => {
                    const triggers = (Array.isArray(a.triggers) ? a.triggers : []) as CommitteeTrigger[];
                    return (
                      <li key={a.id} className="rounded-lg border border-line p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-ink">{a.stage === "INITIAL" ? "เบื้องต้น (คัดกรอง)" : "หลังแก้ไข"}</span>
                          <RiskBadge score={a.score} />
                        </div>
                        <div className="mt-1 text-xs text-ink-muted">
                          โอกาสเกิด {a.likelihood} × ผลกระทบ {a.impact} · เกิดซ้ำ {a.recurrenceCount} ครั้ง · {a.assessedBy.name} ·{" "}
                          {fmtDate(a.createdAt)}
                        </div>
                        {triggers.length > 0 && (
                          <div className="mt-1 text-xs text-[#8a5a12]">เข้าเกณฑ์: {triggers.map((t) => TRIGGER_LABEL[t]).join(", ")}</div>
                        )}
                        {a.decisionReason && <div className="mt-1 text-xs text-ink-muted">เหตุผล: {a.decisionReason}</div>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <HistoryCard report={report} />
          </Col>
        )}
      </Row>

      {!viewer.staff && <HistoryCard report={report} />}
    </div>
  );
}

function HistoryCard({ report }: { report: ReportDetail }) {
  return (
    <Card title="ประวัติ">
      <Timeline
        items={report.history.map((h) => ({
          color: h.to === "CLOSED" ? "green" : h.from === h.to ? "gray" : "#32745b",
          content: (
            <div className="text-sm">
              <div className="text-ink">{h.from === h.to ? h.note : STATUS_META[h.to].label}</div>
              {h.from !== h.to && h.note && <div className="text-ink-muted">{h.note}</div>}
              <div className="text-xs text-ink-muted">
                {h.actor.name ? `${h.actor.name} · ` : ""}
                {fmtDateTime(h.createdAt)}
              </div>
            </div>
          ),
        }))}
      />
    </Card>
  );
}

function NextStep({
  report,
  actions,
  screener,
  register,
  categories,
  departments,
  settings,
  extras,
}: {
  report: ReportDetail;
  actions: ReturnType<typeof availableTransitions>;
  screener: boolean;
  register: RegisterRow[];
  categories: Option[];
  departments: Option[];
  settings: RiskSettings;
  extras: DetailExtras;
}) {
  const can = (key: string) => actions.some((a) => a.key === key);

  if (report.status === "SUBMITTED" && screener) {
    return (
      <Tabs
        items={[
          {
            key: "screen",
            label: "คัดกรองและมอบหมาย",
            children: (
              <ScreeningForm
                report={{ id: report.id, title: report.title, description: report.description, categoryId: report.categoryId }}
                register={register}
                categories={categories}
                departments={departments}
                settings={settings}
              />
            ),
          },
          { key: "refer", label: "ส่งต่อภายนอก", children: <ReferForm reportId={report.id} /> },
        ]}
      />
    );
  }
  if (can("resultClose")) {
    return (
      <RecordResultForm
        reportId={report.id}
        departmentName={report.department?.name ?? null}
        initialScore={report.assessments.find((a) => a.stage === "INITIAL")?.score ?? null}
        recurrenceNow={extras.recurrenceNow}
        hasRegister={report.riskId != null}
        settings={settings}
        accept={extras.accept}
        maxFiles={extras.maxFiles}
      />
    );
  }
  if (can("closeReferral") && report.referral) {
    return <CloseReferralForm reportId={report.id} organization={report.referral.organization} />;
  }
  if (report.status === "COMMITTEE_REVIEW" && report.agendaItems) {
    return (
      <div className="flex flex-col gap-2 text-sm text-ink">
        <div className="flex items-center gap-2">
          <Gavel size={16} className="text-primary" />
          {report.agendaItems.length ? "อยู่ในวาระการประชุม" : WAITING_FOR.COMMITTEE_REVIEW}
        </div>
        {report.agendaItems.map((a) => (
          <Link key={a.meeting.id} href={`/committee/meetings/${a.meeting.id}`}>
            การประชุมครั้งที่ {a.meeting.meetingNo} · {fmtDateTime(a.meeting.meetingDate)}
          </Link>
        ))}
        {screener && !report.agendaItems.length && <Link href="/committee">ไปที่หน้าวาระคณะกรรมการ</Link>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 text-sm text-ink">
      <div className="flex items-center gap-2">
        <FileText size={16} className="text-primary" />
        {WAITING_FOR[report.status]}
      </div>
      {report.status === "CLOSED" && report.closingSummary && <div className="rounded-lg bg-mint p-3">{report.closingSummary}</div>}
    </div>
  );
}
