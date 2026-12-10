"use client";

import { Alert, Card, Col, Descriptions, Empty, Row, Tabs, Tag, Timeline } from "antd";
import { ArrowLeft, Eye, FileText, Gavel, Paperclip, Siren } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import RiskBadge from "@/components/risk-badge";
import { useRiskScale } from "@/components/risk-scales-context";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime, fmtSize, isOverdue } from "@/lib/format";
import { emptyLookups, type LookupOptions } from "@/lib/lookups";
import type { RegisterRow, ReportDetail } from "@/lib/queries";
import type { SimilarReport } from "@/lib/similar";
import { TRIGGER_LABEL, type CommitteeTrigger, type RiskSettings } from "@/lib/risk";
import { availableTransitions, type ReportStatus, type Role } from "@/lib/workflow";
import { CloseReferralForm } from "./closing-forms";
import CancelReportForm, { type DuplicatePreset } from "./cancel-report-form";
import SimilarReports from "./similar-reports";
import AddToRegisterButton from "./add-to-register-button";
import FlowSteps, { CANCELLED_STEPS, currentStep, MAIN_STEPS, REFERRAL_STEPS, STEP } from "./flow-steps";
import { EditAction, EditClosing, EditDecision, EditReferral, EditReportInfo, EditResidual, EditScreening } from "./step-edit-modals";
import { AssessForm, RecordActionForm } from "./handling-forms";
import { MeasureList } from "./measures-field";
import ReassignButton from "./reassign-button";
import ScreeningForm from "./screening-form";
import DeleteReportButton from "./delete-report-button";
import UrgentControls from "./urgent-controls";
import { UnresolvedReason } from "./unresolved-reason";
import WindowBadge from "./window-badge";

type Option = { id: number; name: string };
export type DetailExtras = {
  recurrenceNow: number;
  /** เกิดเหตุเกินช่วงนับเกิดซ้ำแล้ว (คำนวณเฉพาะเจ้าหน้าที่ ไม่เช่นนั้น false) */
  windowExpired: boolean;
  /** เรื่องเทียบเคียงตอนคัดกรอง (ว่างถ้าไม่ใช่ขั้นคัดกรอง) */
  similar: SimilarReport[];
  accept: string;
  maxFiles: number;
  lookups?: LookupOptions;
};

/** ใครต้องทำอะไรต่อ ในแต่ละสถานะ */
const WAITING_FOR: Record<ReportStatus, string> = {
  SUBMITTED: "รอเลขานุการคัดกรองและส่งให้หน่วยงานที่เกี่ยวข้อง",
  IN_PROGRESS: "หน่วยงานกำลังแก้ไข รอเลขานุการบันทึกผลและประเมิน",
  COMMITTEE_REVIEW: "รอพิจารณาในที่ประชุมคณะกรรมการ",
  EXTERNAL_REFERRAL: "รอผลตอบกลับจากหน่วยงานภายนอก",
  CLOSED: "ปิดเรื่องแล้ว",
  CANCELLED: "ยกเลิก / รวมเรื่องซ้ำแล้ว",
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
  /** department = สมาชิกหน่วยงานที่รับผิดชอบ (บันทึกผลได้) · involved = เคยรับผิดชอบ / บันทึกผล แต่ย้ายหน่วยงานแล้ว (อ่านอย่างเดียว) */
  viewer: { id: number; roles: Role[]; staff: boolean; department: boolean; involved?: boolean };
  register: RegisterRow[];
  categories: Option[];
  departments: Option[];
  settings: RiskSettings;
}) {
  const isSecretary = viewer.roles.includes("SECRETARY");
  const deptView = viewer.department || !!viewer.involved;
  const screener = isSecretary || viewer.roles.includes("ADMIN");
  const actions = availableTransitions(report, viewer);
  const latest = report.assessments.at(-1);
  const terminal = report.status === "CLOSED" || report.status === "CANCELLED";
  const overdue = !terminal && isOverdue(report.dueDate);
  const awaiting = awaitingAssessment(report);
  const initial = report.assessments.find((a) => a.stage === "INITIAL");

  return (
    <div className="mx-auto flex max-w-350 flex-col gap-5">
      <div>
        <Link
          href={viewer.staff ? "/reports" : deptView ? "/department" : "/my-reports"}
          className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted! hover:text-primary!"
        >
          <ArrowLeft size={14} /> กลับ
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
              <span className="font-semibold text-ink">{report.code}</span>
              <StatusBadge tone={STATUS_META[report.status].tone}>{STATUS_META[report.status].label}</StatusBadge>
              {extras.windowExpired && <WindowBadge windowDays={settings.recurrenceWindowDays} />}
              {report.isUrgent && <StatusBadge tone="error">🚨 เหตุเร่งด่วน</StatusBadge>}
              {report.committeeWatch && !terminal && report.status !== "COMMITTEE_REVIEW" && (
                <StatusBadge tone="warning">
                  <Eye size={12} className="mr-1" /> เฝ้าระวังกรรมการ
                </StatusBadge>
              )}
            </div>
            <h2 className="m-0 mt-1 text-xl font-semibold text-green-dark">{report.title}</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {screener && !terminal && (
              <UrgentControls reportId={report.id} isUrgent={report.isUrgent} acknowledged={!!report.urgentAckAt} />
            )}
            {screener && report.riskId == null && report.status !== "CANCELLED" && (
              <AddToRegisterButton
                report={{
                  id: report.id,
                  title: report.title,
                  description: report.description,
                  categoryId: report.categoryId,
                  reportedSeverity: report.reportedSeverity,
                  initial: initial ? { likelihood: initial.likelihood, impact: initial.impact } : null,
                  residual: latest?.stage === "RESIDUAL" ? { likelihood: latest.likelihood, impact: latest.impact, score: latest.score } : null,
                }}
                categories={categories}
                departments={departments}
              />
            )}
            {viewer.roles.includes("ADMIN") && <DeleteReportButton reportId={report.id} code={report.code} />}
          </div>
        </div>
      </div>

      {viewer.staff && report.isUrgent && !terminal && (
        <Alert
          type="error"
          showIcon
          icon={<Siren size={18} />}
          title="เหตุเร่งด่วน"
          description={
            report.urgentAckAt ? `รับทราบเมื่อ ${fmtDateTime(report.urgentAckAt)}` : "ยังไม่มีผู้รับทราบ — ช่วยเหลือหน้างานและแจ้งผู้รับผิดชอบทันที"
          }
        />
      )}

      {viewer.staff ? (
        <StepView
          report={report}
          actions={actions}
          screener={screener}
          canEdit={screener}
          register={register}
          categories={categories}
          departments={departments}
          settings={settings}
          extras={extras}
        />
      ) : (
        <ReporterSteps report={report} awaiting={awaiting} />
      )}

      <Row gutter={[20, 20]}>
        <Col xs={24} xl={viewer.staff ? 15 : 24} className="flex flex-col gap-5">
          {!viewer.staff && deptView && (
            <Card title="งานของหน่วยงาน">
              <DepartmentTask report={report} viewerId={viewer.id} extras={extras} readOnly={!viewer.department} />
            </Card>
          )}
          {!viewer.staff && (
            <>
              {!deptView && <Card title="สถานะ">
                <NextStep
                  report={report}
                  actions={actions}
                  screener={false}
                  register={register}
                  categories={categories}
                  departments={departments}
                  settings={settings}
                  extras={extras}
                />
              </Card>}
              {!deptView && report.status === "CLOSED" && report.actions.length > 0 && (
                <Card title="การแก้ไขของหน่วยงาน">
                  <ActionSummary report={report} />
                </Card>
              )}
              <Card title="รายละเอียดเหตุการณ์">
                <ReportInfo report={report} />
              </Card>
            </>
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
                  {
                    key: "level",
                    label: "ระดับล่าสุด",
                    children: <RiskBadge score={latest?.score} />,
                  },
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
                  ...(report.departmentId != null
                    ? [{ key: "assignees", label: "ผู้รับผิดชอบ", children: <Assignees report={report} /> }]
                    : []),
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
                  ...(report.screeningNote
                    ? [
                        {
                          key: "note",
                          label: "หมายเหตุคัดกรอง",
                          children: report.screeningNote,
                        },
                      ]
                    : []),
                  ...(report.closedAt
                    ? [
                        {
                          key: "closed",
                          label: report.status === "CANCELLED" ? "ยกเลิกเมื่อ" : "ปิดเรื่อง",
                          children: `${fmtDateTime(report.closedAt)} · ${report.closingSummary ?? ""}`,
                        },
                      ]
                    : []),
                  ...(report.duplicateOf
                    ? [
                        {
                          key: "dup",
                          label: "รวมซ้ำกับเรื่อง",
                          children: (
                            <Link href={`/reports/${report.duplicateOf.id}`}>
                              {report.duplicateOf.code} · {report.duplicateOf.title}
                            </Link>
                          ),
                        },
                      ]
                    : []),
                ]}
              />
              {report.referral && (
                <div className="mt-4 rounded-lg bg-mint p-3 text-sm">
                  <div className="font-medium text-green-dark">ส่งต่อภายนอก: {report.referral.organization}</div>
                  <div className="text-ink-muted">
                    {report.referral.letterNo ? `หนังสือ ${report.referral.letterNo} · ` : ""}
                    ส่งเมื่อ {fmtDate(report.referral.sentAt)}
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

/** การแก้ไขของหน่วยงาน (รอบล่าสุด) แสดงตอนปิดเรื่อง — ผู้รายงานเห็นด้วย */
function ActionSummary({ report }: { report: ReportDetail }) {
  const a = report.actions.at(-1);
  if (!a) return null;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink-muted">หน่วยงาน</span>
        <span className="font-medium text-ink">{report.department?.name ?? "—"}</span>
        <StatusBadge tone={a.outcome === "RESOLVED" ? "success" : "error"}>
          {a.outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
        </StatusBadge>
      </div>
      <div>
        <div className="text-xs text-ink-muted">การแก้ไขที่หน่วยงานดำเนินการ</div>
        <div className="whitespace-pre-wrap text-ink">{a.actionTaken}</div>
      </div>
      <UnresolvedReason reason={a.unresolvedReason} />
      <MeasureList measures={a.measures} />
    </div>
  );
}

/** รายชื่อผู้รับผิดชอบรายบุคคล (ไฮไลต์ถ้าเป็นผู้ดู) */
function Assignees({ report, viewerId }: { report: ReportDetail; viewerId?: number }) {
  if (report.assignees.length === 0) return <span className="text-ink-muted">ไม่ระบุ (ทั้งหน่วยงาน)</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {report.assignees.map((a) => (
        <Tag key={a.user.id} color={a.user.id === viewerId ? "green" : undefined} className="m-0!">
          {a.user.id === viewerId ? `${a.user.name} (คุณ)` : a.user.name}
        </Tag>
      ))}
    </span>
  );
}

/** มุมมองของสมาชิกหน่วยงาน: คำสั่งงาน + บันทึกผลแก้ไข (ขั้นประเมิน/ปิดเรื่องเป็นของเลขานุการ) */
function DepartmentTask({
  report,
  viewerId,
  extras,
  readOnly = false,
}: {
  report: ReportDetail;
  viewerId: number;
  extras: DetailExtras;
  /** ผู้ที่ย้ายหน่วยงานแล้ว: ดูได้อย่างเดียว ไม่มีฟอร์มบันทึกผล */
  readOnly?: boolean;
}) {
  const overdue = report.status === "IN_PROGRESS" && isOverdue(report.dueDate);
  const pending = awaitingAssessment(report);
  const canRecord = !readOnly && report.status === "IN_PROGRESS" && !pending;
  return (
    <div className="flex flex-col gap-4">
      <Descriptions
        column={{ xs: 1, md: 2 }}
        size="small"
        items={[
          { key: "dept", label: "หน่วยงาน", children: report.department?.name ?? "—" },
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
          { key: "assignees", label: "ผู้รับผิดชอบ", children: <Assignees report={report} viewerId={viewerId} />, span: 2 },
          ...(report.screeningNote
            ? [{ key: "note", label: "หมายเหตุจากเลขานุการ", children: <span className="whitespace-pre-wrap">{report.screeningNote}</span>, span: 2 }]
            : []),
        ]}
      />
      {readOnly && (
        <Alert type="info" showIcon title="คุณไม่ได้อยู่หน่วยงานที่รับผิดชอบเรื่องนี้แล้ว ดูประวัติการดำเนินงานได้อย่างเดียว" />
      )}
      {canRecord ? (
        <div className="border-t border-line pt-4">
          {report.actions.length > 0 && (
            <Alert type="warning" showIcon className="mb-4!" title={`เรื่องถูกส่งกลับให้แก้ไขเพิ่มเติม กรุณาบันทึกผลการแก้ไขรอบที่ ${report.actions.length + 1}`} />
          )}
          <RecordActionForm reportId={report.id} departmentName={report.department?.name ?? null} accept={extras.accept} maxFiles={extras.maxFiles} />
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg bg-mint px-3 py-2 text-sm text-ink">
          <FileText size={16} className="text-primary" />
          {pending
            ? "บันทึกผลการแก้ไขแล้ว รอเลขานุการประเมิน"
            : report.status === "CLOSED"
              ? "ปิดเรื่องแล้ว"
              : report.status === "COMMITTEE_REVIEW"
                ? "อยู่ระหว่างพิจารณาของคณะกรรมการ"
                : STATUS_META[report.status].label}
        </div>
      )}
      {report.actions.length > 0 && (
        <div className="flex flex-col gap-3 border-t border-line pt-4">
          {report.actions
            .slice()
            .reverse()
            .map((a) => (
              <div key={a.id} className="flex flex-col gap-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-ink">ผลการแก้ไขรอบที่ {a.round}</span>
                  <StatusBadge tone={a.outcome === "RESOLVED" ? "success" : "error"}>
                    {a.outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
                  </StatusBadge>
                  <span className="text-xs text-ink-muted">
                    {a.createdBy.name} · {fmtDateTime(a.createdAt)}
                  </span>
                </div>
                {a.rootCause && (
                  <div>
                    <div className="text-xs text-ink-muted">สาเหตุ</div>
                    <div className="whitespace-pre-wrap text-ink">{a.rootCause}</div>
                  </div>
                )}
                <div>
                  <div className="text-xs text-ink-muted">การแก้ไขที่ดำเนินการ</div>
                  <div className="whitespace-pre-wrap text-ink">{a.actionTaken}</div>
                </div>
                <UnresolvedReason reason={a.unresolvedReason} />
                <MeasureList measures={a.measures} />
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

const terminalStatus = (s: ReportStatus) => s === "CLOSED" || s === "CANCELLED";

/** ขั้นบนแถบขั้นตอนที่รายการประวัตินี้เกิดขึ้น (รายการเดียวอาจอยู่ได้หลายขั้น เช่น ประเมินแล้วปิดเรื่อง) */
function stepsOfHistory(h: { from: ReportStatus | null; to: ReportStatus }, referred: boolean): number[] {
  if (h.from == null) return [0];
  if (h.to === "CANCELLED") return [1];
  if (referred) return h.to === "CLOSED" ? [2] : [1];
  if (h.from === "SUBMITTED") return [STEP.screen];
  if (h.from === h.to) return [STEP.action]; // บันทึกผลการแก้ไข
  if (h.from === "IN_PROGRESS") return h.to === "CLOSED" ? [STEP.assess, STEP.closed] : [STEP.assess];
  if (h.from === "COMMITTEE_REVIEW") return h.to === "CLOSED" ? [STEP.committee, STEP.closed] : [STEP.committee];
  if (h.from === "CLOSED") return [STEP.assess]; // แก้ผลการประเมิน: ปิดเรื่อง → เข้าคณะกรรมการ
  return [];
}

/** แถบขั้นตอนสำหรับผู้ใช้ทั่วไป: คลิกขั้นที่ผ่านมาแล้วเพื่อดูย้อนหลังว่าเกิดอะไรขึ้นเมื่อไร */
function ReporterSteps({ report, awaiting }: { report: ReportDetail; awaiting: boolean }) {
  const referred = !!report.referral;
  const cancelled = report.status === "CANCELLED";
  const current = currentStep(report.status, referred, awaiting);
  const done = report.status === "CLOSED" || cancelled;
  const [picked, setPicked] = useState<{ step: number; at: number } | null>(null);
  const step = picked && picked.at === current ? picked.step : current;
  const titles = cancelled ? CANCELLED_STEPS : referred ? REFERRAL_STEPS : MAIN_STEPS;

  const byStep = titles.map((_, i) => report.history.filter((h) => stepsOfHistory(h, referred).includes(i)));
  const dates = byStep.map((list) => (list.length ? fmtDate(list.at(-1)!.createdAt) : null));
  const entries = byStep[step] ?? [];
  const inProgress = step === current && !done;

  return (
    <Card>
      <FlowSteps
        status={report.status}
        referred={referred}
        awaitingAssessment={awaiting}
        selected={step}
        onSelect={(s) => setPicked({ step: s, at: current })}
        dates={dates}
      />
      <div className="mt-5 rounded-lg border border-line p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-green-dark">{titles[step]}</div>
          {inProgress ? (
            <Tag color="processing">ขั้นปัจจุบัน</Tag>
          ) : (
            <span className="text-xs text-ink-muted">คลิกขั้นอื่นด้านบนเพื่อดูย้อนหลัง</span>
          )}
        </div>
        {entries.length > 0 ? (
          <Timeline
            className="mb-0!"
            items={entries.map((h) => ({
              color: h.to === "CLOSED" ? "green" : h.to === "CANCELLED" ? "gray" : "#32745b",
              content: (
                <div className="text-sm">
                  <div className="flex flex-wrap items-center gap-1.5 text-ink">
                    {h.from === h.to ? (h.note ?? "บันทึกข้อมูล") : historyTitle(h)}
                    {h.from !== h.to && <StatusBadge tone={STATUS_META[h.to].tone}>{STATUS_META[h.to].label}</StatusBadge>}
                  </div>
                  {h.from !== h.to && h.note && <div className="whitespace-pre-wrap text-ink-muted">{h.note}</div>}
                  <div className="text-xs text-ink-muted">
                    {h.actor.name ? `${h.actor.name} · ` : ""}
                    {fmtDateTime(h.createdAt)}
                  </div>
                </div>
              ),
            }))}
          />
        ) : (
          <div className="text-sm text-ink-muted">{inProgress ? "อยู่ระหว่างดำเนินการขั้นนี้" : "ไม่มีบันทึกในขั้นนี้"}</div>
        )}
        {step === STEP.closed && !referred && report.status === "CLOSED" && report.actions.length > 0 && (
          <div className="mt-4 border-t border-line pt-4">
            <div className="mb-2 text-sm font-semibold text-green-dark">การแก้ไขของหน่วยงาน</div>
            <ActionSummary report={report} />
          </div>
        )}
      </div>
    </Card>
  );
}

/** ชื่อการกระทำของแต่ละรายการประวัติ (ผู้ทำ = actor) แทนชื่อสถานะปลายทาง ที่ทำให้ดูเหมือนผู้รายงานเป็นคนคัดกรอง */
function historyTitle(h: { from: ReportStatus | null; to: ReportStatus }) {
  if (h.from == null) return "ส่งรายงานเหตุการณ์";
  if (h.to === "CLOSED") return "ปิดเรื่อง";
  if (h.to === "CANCELLED") return "ยกเลิก / รวมเรื่องซ้ำ";
  if (h.from === "SUBMITTED" && h.to === "IN_PROGRESS") return "คัดกรองและมอบหมายหน่วยงาน";
  if (h.from === "SUBMITTED" && h.to === "EXTERNAL_REFERRAL") return "คัดกรองและส่งต่อภายนอก";
  if (h.to === "COMMITTEE_REVIEW") return "ส่งเข้าคณะกรรมการ";
  if (h.from === "COMMITTEE_REVIEW" && h.to === "IN_PROGRESS") return "คณะกรรมการส่งกลับให้หน่วยงานแก้ไข";
  return STATUS_META[h.to].label;
}

function HistoryCard({ report }: { report: ReportDetail }) {
  return (
    <Card title="ประวัติ">
      <Timeline
        items={report.history.map((h) => ({
          color: h.to === "CLOSED" ? "green" : h.to === "CANCELLED" || h.from === h.to ? "gray" : "#32745b",
          content: (
            <div className="text-sm">
              {h.from === h.to ? (
                <div className="text-ink">{h.note}</div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-ink">
                  {historyTitle(h)}
                  <span className="text-ink-muted">→</span>
                  <StatusBadge tone={STATUS_META[h.to].tone}>{STATUS_META[h.to].label}</StatusBadge>
                </div>
              )}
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
      <ScreeningStep
        report={report}
        register={register}
        categories={categories}
        departments={departments}
        settings={settings}
        similar={extras.similar}
      />
    );
  }
  if (can("resultClose")) {
    const pending = awaitingAssessment(report) ? report.actions.at(-1) : undefined;
    return pending ? (
      <AssessForm
        reportId={report.id}
        outcome={pending.outcome}
        unresolvedReason={pending.unresolvedReason}
        initialScore={report.assessments.find((a) => a.stage === "INITIAL")?.score ?? null}
        recurrenceNow={extras.recurrenceNow}
        registerCode={report.risk?.code ?? null}
        settings={settings}
      />
    ) : (
      <RecordActionForm
        reportId={report.id}
        departmentName={report.department?.name ?? null}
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
      {(report.status === "CLOSED" || report.status === "CANCELLED") && report.closingSummary && (
        <div className="rounded-lg bg-mint p-3">{report.closingSummary}</div>
      )}
      {report.status === "CANCELLED" && report.duplicateOf && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line p-3">
          <span>
            เรื่องนี้ถูกรวมไปดำเนินการในเรื่องหลัก <b>{report.duplicateOf.code}</b>
          </span>
          <StatusBadge tone={STATUS_META[report.duplicateOf.status].tone}>
            {`เรื่องหลัก: ${STATUS_META[report.duplicateOf.status].label}`}
          </StatusBadge>
        </div>
      )}
    </div>
  );
}

/** ขั้นคัดกรอง: รายการเทียบเคียง + แท็บ คัดกรอง / ยกเลิก-รวมซ้ำ (กดรวมซ้ำจากรายการเทียบเคียงได้) */
function ScreeningStep({
  report,
  register,
  categories,
  departments,
  settings,
  similar,
}: {
  report: ReportDetail;
  register: RegisterRow[];
  categories: Option[];
  departments: Option[];
  settings: RiskSettings;
  similar: SimilarReport[];
}) {
  const [tab, setTab] = useState("screen");
  const [preset, setPreset] = useState<DuplicatePreset | null>(null);
  return (
    <div className="flex flex-col gap-4">
      <SimilarReports
        rows={similar}
        onMerge={(r) => {
          setPreset({ id: r.id, code: r.code, title: r.title, status: r.status, at: Date.now() });
          setTab("cancel");
        }}
      />
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: "screen",
            label: "คัดกรองและมอบหมาย",
            children: (
              <ScreeningForm
                report={{
                  id: report.id,
                  riskId: report.riskId,
                  categoryId: report.categoryId,
                  reportedSeverity: report.reportedSeverity,
                }}
                register={register}
                categories={categories}
                departments={departments}
                settings={settings}
              />
            ),
          },
          {
            key: "cancel",
            label: "ยกเลิก / รวมซ้ำ",
            children: <CancelReportForm reportId={report.id} preset={preset} />,
          },
        ]}
      />
    </div>
  );
}

/** บันทึกผลการแก้ไขรอบล่าสุดแล้ว แต่ยังไม่ได้ประเมิน (ขั้น "ประเมิน") */
function awaitingAssessment(report: ReportDetail) {
  if (report.status !== "IN_PROGRESS") return false;
  const last = report.actions.at(-1);
  return !!last && !report.assessments.some((a) => a.stage === "RESIDUAL" && a.round === last.round);
}

/* ---------------- ดูข้อมูลย้อนหลังทีละขั้น (ADMIN / SECRETARY / COMMITTEE) ---------------- */

function ReportInfo({ report }: { report: ReportDetail }) {
  const impactScale = useRiskScale("impact");
  return (
    <>
      <Descriptions
        column={{ xs: 1, md: 2 }}
        size="small"
        items={[
          { key: "title", label: "หัวข้อ", children: report.title },
          { key: "cat", label: "หมวดความเสี่ยงหลัก", children: report.category.name },
          ...(report.topic
            ? [
                {
                  key: "topic",
                  label: "ประเด็นย่อย",
                  children: report.topic.name,
                },
              ]
            : []),
          {
            key: "at",
            label: "วันที่เกิดเหตุ",
            children: fmtDateTime(report.occurredAt),
          },
          { key: "program", label: "หลักสูตร", children: report.program || "—" },
          {
            key: "year",
            label: "ชั้นปี",
            children: report.yearLevels.map((y) => y.name).join(", ") || "—",
          },
          {
            key: "site",
            label: "หน่วยงานหรือแหล่งฝึก",
            children: report.site || "—",
          },
          {
            key: "course",
            label: "รายวิชาหรือกิจกรรม",
            children: report.course || "—",
          },
          {
            key: "witness",
            label: "ผู้พบเห็นเหตุการณ์",
            children: report.witness || "—",
          },
          {
            key: "severity",
            label: "ความรุนแรงเบื้องต้น (ผู้รายงาน)",
            children: report.reportedSeverity
              ? `${report.reportedSeverity} — ${impactScale[report.reportedSeverity - 1]?.label ?? ""}`
              : "—",
          },
          {
            key: "loc",
            label: "สถานที่เพิ่มเติม",
            children: report.location || "—",
          },
          {
            key: "rep",
            label: "ผู้รายงาน",
            children: report.reporter ? report.reporter.name : <span className="text-ink-muted">ไม่เปิดเผย</span>,
          },
          {
            key: "created",
            label: "วันที่รายงาน",
            children: fmtDateTime(report.createdAt),
          },
          ...(report.isAnonymous && report.reporter
            ? [
                {
                  key: "anon",
                  label: "การเปิดเผย",
                  children: <Tag>ไม่เปิดเผยต่อคณะกรรมการ</Tag>,
                },
              ]
            : []),
        ]}
      />
      <div className="mt-4 rounded-lg bg-page p-4 text-sm leading-relaxed whitespace-pre-wrap text-ink">{report.description}</div>
      {report.immediateAction && (
        <div className="mt-3">
          <div className="mb-1 text-xs text-ink-muted">การช่วยเหลือหรือแก้ไขที่ทำแล้ว</div>
          <div className="rounded-lg bg-mint p-4 text-sm leading-relaxed whitespace-pre-wrap text-ink">{report.immediateAction}</div>
        </div>
      )}
    </>
  );
}

function FileList({ files }: { files: ReportDetail["attachments"] }) {
  if (!files.length) return null;
  return (
    <ul className="m-0 mt-3 flex list-none flex-col gap-1 p-0 text-sm">
      {files.map((a) => (
        <li key={a.id} className="flex items-center gap-2">
          <Paperclip size={14} className="shrink-0 text-primary" />
          <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="truncate">
            {a.fileName}
          </a>
          <span className="text-xs text-ink-muted">{fmtSize(a.size)}</span>
        </li>
      ))}
    </ul>
  );
}

function Empty2({ children }: { children: React.ReactNode }) {
  return <div className="py-6 text-center text-sm text-ink-muted">{children}</div>;
}

function StepView(props: {
  report: ReportDetail;
  actions: ReturnType<typeof availableTransitions>;
  screener: boolean;
  canEdit: boolean;
  register: RegisterRow[];
  categories: Option[];
  departments: Option[];
  settings: RiskSettings;
  extras: DetailExtras;
}) {
  const { report, canEdit, extras, settings } = props;
  const referred = !!report.referral;
  const cancelled = report.status === "CANCELLED";
  const current = currentStep(report.status, referred, awaitingAssessment(report));
  // ขั้นที่ผู้ใช้คลิกดูย้อนหลัง จำไว้คู่กับขั้นปัจจุบันขณะนั้น
  // บันทึกแล้วเรื่องเลื่อนขั้น (current เปลี่ยน) → ค่าที่จำไว้หมดอายุ แสดงขั้นใหม่ทันที
  const [picked, setPicked] = useState<{ step: number; at: number } | null>(null);
  const step = picked && picked.at === current ? picked.step : current;
  const setStep = (s: number) => setPicked({ step: s, at: current });
  // เลื่อนจอขึ้นมาที่แถบขั้นตอน เพราะหลังกดบันทึกมักเลื่อนลงอยู่ท้ายฟอร์มเดิม
  const cardRef = useRef<HTMLDivElement>(null);
  const prevCurrent = useRef(current);
  useEffect(() => {
    if (prevCurrent.current === current) return;
    prevCurrent.current = current;
    cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [current]);
  const titles = cancelled ? CANCELLED_STEPS : referred ? REFERRAL_STEPS : MAIN_STEPS;
  const isCurrent = step === current && report.status !== "CLOSED" && !cancelled;
  const filesOf = (stage: string) => report.attachments.filter((a) => a.stage === stage);
  const initial = report.assessments.find((a) => a.stage === "INITIAL");
  const residual = report.assessments.filter((a) => a.stage === "RESIDUAL").at(-1);
  const lastAction = report.actions.at(-1);
  const fileItems = (stage: string) => filesOf(stage).map((a) => ({ id: a.id, fileName: a.fileName }));

  // ฟอร์มของขั้นปัจจุบัน (คัดกรอง / บันทึกผล / ปิดส่งต่อ / ลิงก์วาระ)
  const nextStep = <NextStep {...props} />;

  let body: React.ReactNode;
  let edit: React.ReactNode = null;

  if (step === 0) {
    body = (
      <>
        <ReportInfo report={report} />
        <FileList files={filesOf("SUBMITTED")} />
      </>
    );
    if (canEdit) {
      edit = (
        <EditReportInfo
          report={report}
          // หมวดที่ถูกปิดใช้งานภายหลังยังต้องแสดงในเรื่องที่ใช้อยู่
          categories={
            props.categories.some((c) => c.id === report.categoryId)
              ? props.categories
              : [
                  ...props.categories,
                  {
                    id: report.categoryId,
                    name: `${report.category.name} (ปิดใช้งาน)`,
                  },
                ]
          }
          lookups={extras.lookups ?? emptyLookups()}
          attachments={fileItems("SUBMITTED")}
          accept={extras.accept}
        />
      );
    }
  } else if (cancelled && step === 1) {
    body = (
      <Descriptions
        column={1}
        size="small"
        items={[
          {
            key: "at",
            label: "ยกเลิกเมื่อ",
            children: report.closedAt ? fmtDateTime(report.closedAt) : "—",
          },
          ...(report.duplicateOf
            ? [
                {
                  key: "dup",
                  label: "รวมซ้ำกับเรื่อง",
                  children: (
                    <Link href={`/reports/${report.duplicateOf.id}`}>
                      {report.duplicateOf.code} · {report.duplicateOf.title}
                    </Link>
                  ),
                },
              ]
            : []),
          {
            key: "sum",
            label: "เหตุผล",
            children: <span className="whitespace-pre-wrap">{report.closingSummary || "—"}</span>,
          },
        ]}
      />
    );
    if (canEdit) edit = <EditClosing reportId={report.id} closingSummary={report.closingSummary ?? ""} />;
  } else if (referred && step === 1) {
    const r = report.referral!;
    body = (
      <>
        <Descriptions
          column={{ xs: 1, md: 2 }}
          size="small"
          items={[
            { key: "org", label: "หน่วยงานภายนอก", children: r.organization },
            { key: "no", label: "เลขที่หนังสือ", children: r.letterNo || "—" },
            { key: "sent", label: "วันที่ส่ง", children: fmtDate(r.sentAt) },
            {
              key: "resp",
              label: "วันที่ตอบกลับ",
              children: r.respondedAt ? fmtDate(r.respondedAt) : "ยังไม่ตอบกลับ",
            },
            ...(r.outcome ? [{ key: "out", label: "ผลจากภายนอก", children: r.outcome }] : []),
            {
              key: "risk",
              label: "ทะเบียน",
              children: report.risk ? (
                <Link href={`/risk-register/${report.risk.id}`}>
                  {report.risk.code} · {report.risk.title}
                </Link>
              ) : (
                "—"
              ),
            },
            {
              key: "init",
              label: "ประเมินเบื้องต้น",
              children: initial ? (
                <span>
                  {initial.likelihood} × {initial.impact} = <RiskBadge score={initial.score} />
                </span>
              ) : (
                "—"
              ),
            },
          ]}
        />
        {isCurrent && <div className="mt-4 border-t border-line pt-4">{nextStep}</div>}
      </>
    );
    if (canEdit) {
      edit = (
        <span className="flex gap-2">
          <EditScreening
            assessmentOnly
            reportId={report.id}
            register={props.register}
            departments={props.departments}
            initial={{
              riskId: report.riskId,
              likelihood: initial?.likelihood,
              impact: initial?.impact,
              departmentId: report.departmentId,
              assigneeIds: report.assignees.map((a) => a.user.id),
              dueDate: report.dueDate,
              screeningNote: report.screeningNote,
            }}
          />
          <EditReferral reportId={report.id} referral={r} />
        </span>
      );
    }
  } else if (step === 1) {
    if (isCurrent) {
      body = nextStep;
    } else {
      body = (
        <Descriptions
          column={{ xs: 1, md: 2 }}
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
                "—"
              ),
            },
            {
              key: "init",
              label: "ประเมินเบื้องต้น",
              children: initial ? (
                <span>
                  {initial.likelihood} × {initial.impact} = <RiskBadge score={initial.score} />
                </span>
              ) : (
                "—"
              ),
            },
            {
              key: "dept",
              label: "หน่วยงาน",
              children: report.department?.name ?? "—",
            },
            {
              key: "assignees",
              label: "ผู้รับผิดชอบ",
              children: <Assignees report={report} />,
            },
            {
              key: "due",
              label: "กำหนดเสร็จ",
              children: report.dueDate ? fmtDate(report.dueDate) : "—",
            },
            {
              key: "note",
              label: "หมายเหตุคัดกรอง",
              children: report.screeningNote || "—",
            },
          ]}
        />
      );
      if (canEdit) {
        edit = (
          <EditScreening
            reportId={report.id}
            register={props.register}
            departments={props.departments}
            lockDepartment={
              terminalStatus(report.status)
                ? "เรื่องปิดแล้ว เปลี่ยนหน่วยงานไม่ได้ (เก็บเป็นประวัติว่าหน่วยงานใดดำเนินการ)"
                : report.actions.length > 0
                  ? "หน่วยงานบันทึกผลการแก้ไขแล้ว เปลี่ยนหน่วยงานไม่ได้"
                  : report.status === "IN_PROGRESS"
                    ? null
                    : "เปลี่ยนหน่วยงานได้เฉพาะช่วงหน่วยงานดำเนินการ"
            }
            lockAssignees={terminalStatus(report.status) ? "เรื่องปิดแล้ว เปลี่ยนผู้รับผิดชอบไม่ได้" : null}
            currentAssignees={report.assignees.map((a) => a.user)}
            initial={{
              riskId: report.riskId,
              likelihood: initial?.likelihood,
              impact: initial?.impact,
              departmentId: report.departmentId,
              assigneeIds: report.assignees.map((a) => a.user.id),
              dueDate: report.dueDate,
              screeningNote: report.screeningNote,
            }}
          />
        );
      }
    }
  } else if (step === STEP.action && !referred) {
    if (isCurrent) {
      body = nextStep;
    } else if (lastAction) {
      body = (
        <>
          <div className="mb-3 text-sm">
            <StatusBadge tone={lastAction.outcome === "RESOLVED" ? "success" : "error"}>
              {lastAction.outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
            </StatusBadge>
          </div>
          {lastAction.rootCause && (
            <div className="mb-2 text-sm">
              <div className="text-xs text-ink-muted">สาเหตุ</div>
              <div className="whitespace-pre-wrap">{lastAction.rootCause}</div>
            </div>
          )}
          <div className="text-sm">
            <div className="text-xs text-ink-muted">การแก้ไขที่หน่วยงานดำเนินการ</div>
            <div className="whitespace-pre-wrap">{lastAction.actionTaken}</div>
          </div>
          <UnresolvedReason reason={lastAction.unresolvedReason} className="mt-2" />
          <MeasureList measures={lastAction.measures} />
          <div className="mt-2 text-xs text-ink-muted">
            บันทึกโดย {lastAction.createdBy.name} · {fmtDateTime(lastAction.createdAt)}
          </div>
          <FileList files={filesOf("IN_PROGRESS")} />
        </>
      );
      if (canEdit) {
        edit = (
          <EditAction
            reportId={report.id}
            accept={extras.accept}
            attachments={fileItems("IN_PROGRESS")}
            initial={{
              rootCause: lastAction.rootCause,
              actionTaken: lastAction.actionTaken,
              outcome: lastAction.outcome,
              unresolvedReason: lastAction.unresolvedReason,
              measures: lastAction.measures,
            }}
          />
        );
      }
    } else {
      body = <Empty2>ไม่มีข้อมูลการแก้ไข</Empty2>;
    }
  } else if (step === STEP.assess && !referred) {
    if (isCurrent) {
      body = nextStep;
    } else if (residual) {
      body = (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            ประเมินหลังแก้ไข {residual.likelihood} × {residual.impact} = <RiskBadge score={residual.score} />
            <span className="text-ink-muted">
              · เกิดซ้ำ {residual.recurrenceCount} ครั้ง · {residual.needsCommittee ? "ส่งเข้าคณะกรรมการ" : "ปิดเรื่องโดยไม่เข้ากรรมการ"}
            </span>
          </div>
          {(() => {
            const triggers = (Array.isArray(residual.triggers) ? residual.triggers : []) as CommitteeTrigger[];
            return triggers.length > 0 ? (
              <div className="mt-2 text-xs text-[#8a5a12]">เข้าเกณฑ์: {triggers.map((t) => TRIGGER_LABEL[t]).join(", ")}</div>
            ) : null;
          })()}
          {residual.decisionReason && <div className="mt-2 text-xs text-ink-muted">เหตุผลที่ต่างจากระบบเสนอ: {residual.decisionReason}</div>}
          <div className="mt-2 text-xs text-ink-muted">
            ประเมินโดย {residual.assessedBy.name} · {fmtDateTime(residual.createdAt)}
          </div>
        </>
      );
      if (canEdit) {
        const roundAction = report.actions.find((a) => a.round === residual.round);
        edit = (
          <EditResidual
            reportId={report.id}
            initial={{
              likelihood: residual.likelihood,
              impact: residual.impact,
              toCommittee: residual.needsCommittee,
              reason: residual.decisionReason ?? undefined,
            }}
            outcome={roundAction?.outcome}
            recurrenceCount={residual.recurrenceCount}
            settings={settings}
            canSwitch={
              report.decisions.length > 0
                ? "เรื่องนี้มีมติคณะกรรมการแล้ว เปลี่ยนผลการประเมินไม่ได้ (แก้ได้เฉพาะคะแนน)"
                : report.status === (residual.needsCommittee ? "COMMITTEE_REVIEW" : "CLOSED")
                  ? null
                  : "สถานะเรื่องไม่ตรงกับผลการประเมินนี้ เปลี่ยนผลไม่ได้"
            }
          />
        );
      }
    } else {
      body = <Empty2>ยังไม่ได้ประเมิน</Empty2>;
    }
  } else if (step === STEP.committee && !referred) {
    body = (
      <>
        {report.status === "COMMITTEE_REVIEW" && nextStep}
        {report.decisions.length === 0 && report.status !== "COMMITTEE_REVIEW" && <Empty2>เรื่องนี้ไม่ได้เข้าคณะกรรมการ</Empty2>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {report.decisions.map((d) => (
            <li key={d.id} className="rounded-lg border border-line p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/committee/meetings/${d.meeting.id}`} className="font-medium">
                  การประชุมครั้งที่ {d.meeting.meetingNo} · {fmtDate(d.meeting.meetingDate)}
                </Link>
                {canEdit && <EditDecision decisionId={d.id} summary={d.summary} />}
              </div>
              <p className="m-0 mt-1 whitespace-pre-wrap text-ink">{d.summary}</p>
            </li>
          ))}
        </ul>
      </>
    );
  } else {
    // ปิดเรื่อง: สรุปผล + การแก้ไขของหน่วยงาน
    body = (
      <>
        <Descriptions
          column={1}
          size="small"
          items={[
            {
              key: "at",
              label: "ปิดเมื่อ",
              children: report.closedAt ? fmtDateTime(report.closedAt) : "—",
            },
            {
              key: "sum",
              label: "สรุปผล",
              children: <span className="whitespace-pre-wrap">{report.closingSummary || "—"}</span>,
            },
          ]}
        />
        {lastAction && report.status === "CLOSED" && (
          <div className="mt-4 border-t border-line pt-4">
            <div className="mb-2 text-sm font-semibold text-green-dark">การแก้ไขของหน่วยงาน</div>
            <ActionSummary report={report} />
          </div>
        )}
      </>
    );
    if (canEdit && report.status === "CLOSED") edit = <EditClosing reportId={report.id} closingSummary={report.closingSummary ?? ""} />;
  }

  return (
    <div ref={cardRef} className="scroll-mt-24">
      <Card>
        <FlowSteps
          status={report.status}
          referred={referred}
          awaitingAssessment={awaitingAssessment(report)}
          selected={step}
          onSelect={setStep}
        />
        <div className="mt-5 border-t border-line pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="m-0 text-base font-semibold text-green-dark">
              {titles[step]}
              {isCurrent ? <span className="ml-2 text-xs font-normal text-primary">ขั้นปัจจุบัน</span> : null}
              {step !== current && <span className="ml-2 text-xs font-normal text-ink-muted">ดูย้อนหลัง · คลิกขั้นอื่นบนแถบด้านบนเพื่อสลับ</span>}
            </h3>
            {edit}
          </div>
          {body}
        </div>
      </Card>
    </div>
  );
}
