"use client";

// ขั้นหน่วยงานแก้ไข (ผลการแก้ไข + มาตรการแก้ไขและป้องกัน) และขั้นประเมิน (Risk Matrix หลังแก้ไข + ตัดสินใจ) แยกเป็นคนละฟอร์ม

import { Alert, Button, Col, Form, Input, Radio, Row, Upload } from "antd";
import type { FormInstance, UploadFile } from "antd";
import { CheckCircle2, Gavel, Paperclip, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { assessResult, recordAction } from "@/actions/handling";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import { MeasuresField, measuresJson } from "@/components/reports/measures-field";
import { UnresolvedReason, UnresolvedReasonField } from "@/components/reports/unresolved-reason";
import type { Measure } from "@/lib/measures";
import { committeeTriggers, suggestLikelihood, TRIGGER_LABEL, type RiskSettings } from "@/lib/risk";

const MAX_MB = 10;

function H({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h4 className="m-0 mt-2 mb-3 text-sm font-semibold text-green-dark">
      {n}. {children}
    </h4>
  );
}

/* ---------------- 1. หน่วยงานแก้ไข ---------------- */

type ActionValues = {
  rootCause?: string;
  actionTaken: string;
  outcome: "RESOLVED" | "UNRESOLVED";
  unresolvedReason?: string;
  measures?: Measure[];
};

export function RecordActionForm({
  reportId,
  departmentName,
  accept,
  maxFiles,
}: {
  reportId: number;
  departmentName: string | null;
  accept: string;
  maxFiles: number;
}) {
  const [form] = Form.useForm<ActionValues>();
  const router = useRouter();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [saving, setSaving] = useState(false);

  const onFinish = async (v: ActionValues) => {
    const fd = new FormData();
    fd.set("reportId", String(reportId));
    fd.set("rootCause", v.rootCause ?? "");
    fd.set("actionTaken", v.actionTaken);
    fd.set("outcome", v.outcome);
    fd.set("unresolvedReason", v.outcome === "UNRESOLVED" ? (v.unresolvedReason ?? "") : "");
    fd.set("measures", measuresJson(v.measures));
    for (const f of files) if (f.originFileObj) fd.append("files", f.originFileObj);

    setSaving(true);
    try {
      const res = await recordAction(fd);
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกผลการแก้ไขแล้ว ขั้นถัดไป: ประเมิน");
      router.refresh();
    } catch {
      toast.error("บันทึกไม่สำเร็จ (ไฟล์อาจใหญ่เกินไป)");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<ActionValues> form={form} layout="vertical" requiredMark="optional" disabled={saving} onFinish={onFinish}>
      <H n={1}>ผลการแก้ไขของ{departmentName ?? "หน่วยงาน"}</H>
      <Form.Item name="rootCause" label="สาเหตุของปัญหา">
        <Input.TextArea rows={2} maxLength={5000} />
      </Form.Item>
      <Form.Item name="actionTaken" label="การแก้ไขที่หน่วยงานดำเนินการ" rules={[{ required: true, message: "กรุณาระบุการแก้ไข" }]}>
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
      <MeasuresField />
      <Form.Item name="outcome" label="ผลการแก้ไข" rules={[{ required: true, message: "กรุณาเลือก" }]}>
        <Radio.Group>
          <Radio value="RESOLVED">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={15} className="text-[#2c6b3c]" /> ยุติปัญหาได้
            </span>
          </Radio>
          <Radio value="UNRESOLVED">
            <span className="inline-flex items-center gap-1.5">
              <XCircle size={15} className="text-error-text" /> ยุติปัญหาไม่ได้
            </span>
          </Radio>
        </Radio.Group>
      </Form.Item>
      <UnresolvedReasonField />
      <Form.Item label="หลักฐานการแก้ไข" extra={`ไม่เกิน ${MAX_MB} MB ต่อไฟล์ สูงสุด ${maxFiles} ไฟล์`}>
        <Upload.Dragger
          multiple
          accept={accept}
          fileList={files}
          maxCount={maxFiles}
          beforeUpload={(file) => {
            if (file.size > MAX_MB * 1024 * 1024) {
              toast.error(`${file.name} ใหญ่เกิน ${MAX_MB} MB`);
              return Upload.LIST_IGNORE;
            }
            return false;
          }}
          onChange={({ fileList }) => setFiles(fileList)}
        >
          <div className="flex flex-col items-center gap-1 py-1 text-ink-muted">
            <Paperclip size={20} className="text-primary" />
            <span className="text-sm">ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์</span>
          </div>
        </Upload.Dragger>
      </Form.Item>

      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" htmlType="submit" loading={saving}>
          บันทึกผลการแก้ไข
        </Button>
      </div>
    </Form>
  );
}

/* ---------------- 2. ประเมิน ---------------- */

type AssessValues = {
  likelihood: number;
  impact: number;
  toCommittee: boolean;
  reason?: string;
  closingSummary?: string;
  messageToReporter?: string;
};

export function AssessForm({
  reportId,
  outcome,
  unresolvedReason,
  initialScore,
  recurrenceNow,
  registerCode,
  settings,
}: {
  reportId: number;
  /** ผลการแก้ไขที่หน่วยงานบันทึกไว้ */
  outcome: "RESOLVED" | "UNRESOLVED";
  unresolvedReason?: string | null;
  initialScore: number | null;
  recurrenceNow: number;
  /** รหัสรายการทะเบียนที่ผูก (null = ยังไม่ผูก) */
  registerCode: string | null;
  settings: RiskSettings;
}) {
  const [form] = Form.useForm<AssessValues>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);
  const toCommittee = Form.useWatch("toCommittee", form);
  const [touchedDecision, setTouchedDecision] = useState(false);

  const score = likelihood && impact ? likelihood * impact : null;
  const triggers = score != null ? committeeTriggers({ score, likelihood, impact, recurrenceCount: recurrenceNow, outcome }, settings) : [];
  const suggested = score != null ? triggers.length > 0 : undefined;
  const overridden = suggested !== undefined && toCommittee !== undefined && toCommittee !== suggested;

  useSuggestedDecision(form, suggested, touchedDecision);

  const onFinish = async (v: AssessValues) => {
    setSaving(true);
    try {
      const res = await assessResult({
        reportId,
        likelihood: v.likelihood,
        impact: v.impact,
        toCommittee: !!v.toCommittee,
        reason: v.reason,
        closingSummary: v.closingSummary,
        messageToReporter: v.messageToReporter,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.closed ? "ประเมินและปิดเรื่องแล้ว แจ้งผู้รายงานแล้ว" : "ประเมินแล้ว ส่งเข้าวาระคณะกรรมการ");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<AssessValues>
      form={form}
      layout="vertical"
      requiredMark="optional"
      disabled={saving}
      onFinish={onFinish}
    >
      <H n={1}>ประเมิน Risk Matrix หลังแก้ไข</H>
      <div className="mb-4 rounded-lg bg-mint p-3 text-sm text-ink">
        ตอนคัดกรอง <RiskBadge score={initialScore} /> · ผลการแก้ไข{" "}
        <b className={outcome === "RESOLVED" ? "text-[#2c6b3c]" : "text-error-text"}>
          {outcome === "RESOLVED" ? "ยุติปัญหาได้" : "ยุติปัญหาไม่ได้"}
        </b>{" "}
        · เกิดซ้ำ {settings.recurrenceWindowDays} วันล่าสุด <b>{recurrenceNow}</b> ครั้ง (โอกาสเกิดที่ระบบเสนอ{" "}
        <b>{suggestLikelihood(recurrenceNow, settings.recurrenceWindowDays)}</b>)
        {outcome === "UNRESOLVED" && <UnresolvedReason reason={unresolvedReason} className="mt-2 bg-white" />}
      </div>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item name="likelihood" label="โอกาสเกิด (Likelihood)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
            <RiskScalePicker kind="likelihood" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="impact" label="ผลกระทบ (Impact)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
            <RiskScalePicker kind="impact" />
          </Form.Item>
        </Col>
      </Row>
      {score != null && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          คะแนน {likelihood} × {impact} = <RiskBadge score={score} />
        </div>
      )}
      {registerCode && (
        <p className="mt-0 mb-4 text-xs text-ink-muted">
          {`ระดับคงเหลือของทะเบียน ${registerCode} จะปรับเป็นค่านี้อัตโนมัติ และบันทึกในประวัติของรายการทะเบียน`}
        </p>
      )}

      <H n={2}>ยังรุนแรง เกิดบ่อย หรือยุติปัญหาไม่ได้?</H>
      {suggested === undefined ? (
        <p className="mt-0 text-sm text-ink-muted">ประเมินคะแนนก่อน ระบบจะเสนอคำตอบให้</p>
      ) : (
        <Alert
          type={suggested ? "warning" : "success"}
          showIcon
          className="mb-4!"
          title={suggested ? `ระบบเสนอ: เข้าคณะกรรมการ (${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")})` : "ระบบเสนอ: ปิดเรื่องได้ (ไม่เข้าเกณฑ์ข้อใด)"}
        />
      )}
      <Form.Item name="toCommittee" rules={[{ required: true, message: "กรุณาเลือก" }]}>
        <Radio.Group className="flex! flex-col gap-2" onChange={() => setTouchedDecision(true)}>
          <Radio value={false}>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={15} /> ไม่ใช่ — ปิดเรื่อง
            </span>
          </Radio>
          <Radio value={true}>
            <span className="inline-flex items-center gap-1.5">
              <Gavel size={15} /> ใช่ — นำเข้าที่ประชุมคณะกรรมการ
            </span>
          </Radio>
        </Radio.Group>
      </Form.Item>
      {overridden && (
        <Form.Item name="reason" label="เหตุผลที่เลือกต่างจากที่ระบบเสนอ" rules={[{ required: true, message: "กรุณาระบุเหตุผล" }]}>
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
      )}
      {toCommittee === false && (
        <>
          <Form.Item name="closingSummary" label="สรุปผลการดำเนินการ" rules={[{ required: true, message: "กรุณาสรุปผล" }]}>
            <Input.TextArea rows={2} maxLength={5000} />
          </Form.Item>
          <Form.Item name="messageToReporter" label="ข้อความแจ้งผู้รายงาน" extra="ส่งเป็นการแจ้งเตือนถึงผู้รายงาน">
            <Input.TextArea rows={2} maxLength={500} />
          </Form.Item>
        </>
      )}

      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" htmlType="submit" loading={saving} danger={toCommittee === true}>
          {toCommittee ? "บันทึกการประเมินและส่งเข้าคณะกรรมการ" : "บันทึกการประเมินและปิดเรื่อง"}
        </Button>
      </div>
    </Form>
  );
}

/** ตั้งคำตอบ "เข้าคณะกรรมการ?" ตามที่ระบบเสนอ จนกว่าผู้ใช้จะเลือกเอง */
function useSuggestedDecision(form: FormInstance<AssessValues>, suggested: boolean | undefined, touched: boolean) {
  useEffect(() => {
    if (suggested !== undefined && !touched) form.setFieldValue("toCommittee", suggested);
  }, [suggested, touched, form]);
}
