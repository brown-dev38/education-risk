"use client";

import { Alert, Button, Card, Collapse, Empty, Popconfirm, Select, Upload } from "antd";
import { ArrowDown, ArrowLeft, ArrowUp, FileText, Siren, Upload as UploadIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { addToAgenda, moveAgenda, removeFromAgenda, uploadMinutes } from "@/actions/committee";
import RiskBadge from "@/components/risk-badge";
import StatusBadge from "@/components/status-badge";
import { STATUS_META } from "@/lib/constants";
import { fmtDateTime, fmtSize } from "@/lib/format";
import type { MeetingDetail } from "@/lib/queries";
import { TRIGGER_LABEL, type CommitteeTrigger } from "@/lib/risk";
import { EditDecision } from "@/components/reports/step-edit-modals";
import DecisionRecordForm from "./decision-record-form";
import DeleteMeetingButton from "./delete-meeting-button";
import EditMeetingButton from "./edit-meeting-modal";

export default function MeetingView({
  meeting,
  canManage,
  canDelete,
  addable,
}: {
  meeting: MeetingDetail;
  canManage: boolean;
  canDelete: boolean;
  addable: { id: number; code: string; title: string }[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [toAdd, setToAdd] = useState<number[]>([]);
  const decisionsByReport = new Map(meeting.decisions.map((d) => [d.reportId, d]));

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "ไม่สำเร็จ");
      toast.success(msg);
      router.refresh();
    });

  return (
    <div className="mx-auto flex max-w-300 flex-col gap-5">
      <div>
        <Link href="/committee" className="mb-2 inline-flex items-center gap-1 text-sm text-ink-muted! hover:text-primary!">
          <ArrowLeft size={14} /> วาระคณะกรรมการ
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="m-0 text-xl font-semibold text-green-dark">การประชุมคณะกรรมการ ครั้งที่ {meeting.meetingNo}</h2>
            <p className="m-0 mt-1 text-sm text-ink-muted">
              {fmtDateTime(meeting.meetingDate)} · {meeting.agenda.length} วาระ · บันทึกมติแล้ว {meeting.decisions.length} · จัดโดย{" "}
              {meeting.createdBy.name}
            </p>
          </div>
          {(canManage || canDelete) && (
            <div className="flex flex-wrap gap-2">
              {canManage && <EditMeetingButton meeting={meeting} />}
              {canDelete && (
                <DeleteMeetingButton meetingId={meeting.id} meetingNo={meeting.meetingNo} decisionCount={meeting.decisions.length} />
              )}
            </div>
          )}
        </div>
      </div>

      <MinutesCard meeting={meeting} canManage={canManage} />

      {canManage && addable.length > 0 && (
        <Card size="small">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-ink">เพิ่มเรื่องเข้าวาระ</span>
            <Select
              mode="multiple"
              value={toAdd}
              onChange={setToAdd}
              placeholder="เลือกเรื่องที่รอเข้าที่ประชุม"
              className="min-w-80 flex-1"
              options={addable.map((a) => ({ value: a.id, label: `${a.code} ${a.title}` }))}
            />
            <Button
              type="primary"
              disabled={!toAdd.length}
              loading={pending}
              onClick={() => run(async () => {
                const r = await addToAgenda(meeting.id, toAdd);
                if (r.ok) setToAdd([]);
                return r;
              }, "เพิ่มเข้าวาระแล้ว")}
            >
              เพิ่ม
            </Button>
          </div>
        </Card>
      )}

      {meeting.agenda.length === 0 ? (
        <Card>
          <Empty description="ยังไม่มีเรื่องในวาระ" />
        </Card>
      ) : (
        meeting.agenda.map((item, idx) => {
          const r = item.report;
          const a = r.assessments[0];
          const triggers = (Array.isArray(a?.triggers) ? a.triggers : []) as CommitteeTrigger[];
          const decision = decisionsByReport.get(r.id);
          const awaiting = !decision && r.status === "COMMITTEE_REVIEW";
          return (
            <Card
              key={item.id}
              title={
                <span className="flex flex-wrap items-center gap-2 py-2 whitespace-normal">
                  <span className="text-ink-muted">วาระที่ {idx + 1}</span>
                  {r.isUrgent && <Siren size={15} className="text-error-text" />}
                  <Link href={`/reports/${r.id}`}>{r.code}</Link>
                  <span className="font-normal whitespace-normal">{r.title}</span>
                </span>
              }
              extra={
                <span className="flex items-center gap-1">
                  {canManage && meeting.agenda.length > 1 && (
                    <>
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowUp size={14} />}
                        disabled={idx === 0 || pending}
                        aria-label="เลื่อนวาระขึ้น"
                        title="เลื่อนขึ้น"
                        onClick={() => run(() => moveAgenda(meeting.id, r.id, "up"), "เลื่อนวาระแล้ว")}
                      />
                      <Button
                        size="small"
                        type="text"
                        icon={<ArrowDown size={14} />}
                        disabled={idx === meeting.agenda.length - 1 || pending}
                        aria-label="เลื่อนวาระลง"
                        title="เลื่อนลง"
                        onClick={() => run(() => moveAgenda(meeting.id, r.id, "down"), "เลื่อนวาระแล้ว")}
                      />
                    </>
                  )}
                  {decision ? (
                    <StatusBadge tone="success">บันทึกมติแล้ว</StatusBadge>
                  ) : canManage ? (
                    <Popconfirm title="ถอดเรื่องนี้ออกจากวาระ?" onConfirm={() => run(() => removeFromAgenda(meeting.id, r.id), "ถอดออกจากวาระแล้ว")}>
                      <Button size="small" type="text" danger>
                        ถอดออก
                      </Button>
                    </Popconfirm>
                  ) : (
                    <StatusBadge tone={STATUS_META[r.status].tone}>{STATUS_META[r.status].label}</StatusBadge>
                  )}
                </span>
              }
            >
              <div className="grid gap-4 text-sm md:grid-cols-3">
                <div>
                  <div className="text-xs text-ink-muted">หน่วยงาน</div>
                  {r.department?.name ?? "—"}
                </div>
                <div>
                  <div className="text-xs text-ink-muted">ผลประเมินหลังแก้ไข</div>
                  {a ? (
                    <span>
                      <RiskBadge score={a.score} /> ({a.likelihood}×{a.impact}) · ซ้ำ {a.recurrenceCount} ครั้ง
                    </span>
                  ) : (
                    "—"
                  )}
                </div>
                <div>
                  <div className="text-xs text-ink-muted">เหตุที่เข้ากรรมการ</div>
                  {triggers.length ? triggers.map((t) => TRIGGER_LABEL[t]).join(", ") : a?.decisionReason || "—"}
                </div>
              </div>
              {r.risk && (
                <div className="mt-3 text-sm">
                  <span className="text-xs text-ink-muted">ทะเบียน </span>
                  <Link href={`/risk-register/${r.risk.id}`}>
                    {r.risk.code} · {r.risk.title}
                  </Link>
                </div>
              )}
              <Collapse
                ghost
                size="small"
                className="mt-2"
                items={[
                  {
                    key: "d",
                    label: "รายละเอียดเหตุการณ์และการแก้ไขล่าสุด",
                    children: (
                      <div className="flex flex-col gap-3 text-sm">
                        <p className="m-0 whitespace-pre-wrap">{r.description}</p>
                        {r.actions[0] && (
                          <div className="rounded-lg bg-page p-3">
                            <div className="mb-1 text-xs text-ink-muted">
                              การแก้ไขครั้งที่ {r.actions[0].round} ·{" "}
                              {r.actions[0].outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
                            </div>
                            <p className="m-0 whitespace-pre-wrap">{r.actions[0].actionTaken}</p>
                            {r.actions[0].unresolvedReason && (
                              <p className="m-0 mt-2 whitespace-pre-wrap">
                                <span className="text-xs text-error-text">เหตุผลที่ยุติปัญหาไม่ได้: </span>
                                {r.actions[0].unresolvedReason}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    ),
                  },
                ]}
              />

              <div className="mt-3 border-t border-line pt-4">
                {decision ? (
                  <div className="text-sm">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-green-dark">มติที่ประชุม (ปิดเรื่องแล้ว)</span>
                      {canManage && <EditDecision decisionId={decision.id} summary={decision.summary} />}
                    </div>
                    <p className="m-0 whitespace-pre-wrap">{decision.summary}</p>
                  </div>
                ) : awaiting && canManage ? (
                  <DecisionRecordForm reportId={r.id} meetingId={meeting.id} disabled={!meeting.minutesKey} risk={r.risk} />
                ) : (
                  <span className="text-sm text-ink-muted">{awaiting ? "รอเลขานุการบันทึกมติ" : "เรื่องนี้ได้รับมติจากการประชุมอื่นแล้ว"}</span>
                )}
              </div>
            </Card>
          );
        })
      )}
    </div>
  );
}

/** รายงานการประชุม: เลขานุการ import ไฟล์ (PDF/Word) ก่อนบันทึกมติและปิดเรื่อง */
function MinutesCard({ meeting, canManage }: { meeting: MeetingDetail; canManage: boolean }) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    const fd = new FormData();
    fd.set("meetingId", String(meeting.id));
    fd.set("file", file);
    setUploading(true);
    try {
      const res = await uploadMinutes(fd);
      if (!res.ok) return void toast.error(res.error);
      toast.success("import รายงานการประชุมแล้ว");
      router.refresh();
    } catch {
      toast.error("อัปโหลดไม่สำเร็จ (ไฟล์อาจใหญ่เกินไป)");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card size="small" title="รายงานการประชุม">
      <div className="flex flex-wrap items-center gap-3">
        {meeting.minutesKey ? (
          <a href={`/api/meetings/${meeting.id}/minutes`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2">
            <FileText size={16} /> {meeting.minutesFileName}
            {meeting.minutesSize != null && <span className="text-xs text-ink-muted">({fmtSize(meeting.minutesSize)})</span>}
          </a>
        ) : (
          <Alert type="warning" showIcon className="flex-1" title="ยังไม่ได้ import รายงานการประชุม — ต้อง import ก่อนบันทึกมติและปิดเรื่อง" />
        )}
        {canManage && (
          <Upload
            accept=".pdf,.doc,.docx"
            showUploadList={false}
            beforeUpload={(file) => {
              void upload(file);
              return false;
            }}
          >
            <Button icon={<UploadIcon size={15} />} loading={uploading}>
              {meeting.minutesKey ? "แทนที่ไฟล์" : "import รายงานการประชุม"}
            </Button>
          </Upload>
        )}
      </div>
    </Card>
  );
}
