"use client";

// เลขานุการบันทึกผลการแก้ไขแทนหน่วยงาน + ประเมินหลังแก้ไข + เลือกปิดเรื่องหรือเข้าคณะกรรมการ (ฟอร์มเดียว)

import { Alert, Button, Checkbox, Col, Form, Input, Radio, Row, Upload } from "antd";
import type { UploadFile } from "antd";
import { CheckCircle2, Gavel, Paperclip, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { recordResult } from "@/actions/handling";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import { committeeTriggers, suggestLikelihood, TRIGGER_LABEL, type RiskSettings } from "@/lib/risk";

const MAX_MB = 10;

type Values = {
  rootCause?: string;
  actionTaken: string;
  outcome: "RESOLVED" | "UNRESOLVED";
  likelihood: number;
  impact: number;
  toCommittee: boolean;
  reason?: string;
  closingSummary?: string;
  messageToReporter?: string;
  updateRegister: boolean;
};

function H({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <h4 className="m-0 mt-2 mb-3 text-sm font-semibold text-green-dark">
      {n}. {children}
    </h4>
  );
}

export function RecordResultForm({
  reportId,
  departmentName,
  initialScore,
  recurrenceNow,
  hasRegister,
  settings,
  accept,
  maxFiles,
}: {
  reportId: number;
  departmentName: string | null;
  initialScore: number | null;
  recurrenceNow: number;
  hasRegister: boolean;
  settings: RiskSettings;
  accept: string;
  maxFiles: number;
}) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [saving, setSaving] = useState(false);

  const outcome = Form.useWatch("outcome", form);
  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);
  const toCommittee = Form.useWatch("toCommittee", form);
  const [touchedDecision, setTouchedDecision] = useState(false);

  const score = likelihood && impact ? likelihood * impact : null;
  const triggers = score != null && outcome ? committeeTriggers({ score, likelihood, impact, recurrenceCount: recurrenceNow, outcome }, settings) : [];
  const suggested = score != null && outcome ? triggers.length > 0 : undefined;
  const overridden = suggested !== undefined && toCommittee !== undefined && toCommittee !== suggested;

  // ตั้งคำตอบตามที่ระบบเสนอ จนกว่าผู้ใช้จะเลือกเอง
  useEffect(() => {
    if (suggested !== undefined && !touchedDecision) form.setFieldValue("toCommittee", suggested);
  }, [suggested, touchedDecision, form]);

  const onFinish = async (v: Values) => {
    const fd = new FormData();
    fd.set("reportId", String(reportId));
    fd.set("rootCause", v.rootCause ?? "");
    fd.set("actionTaken", v.actionTaken);
    fd.set("outcome", v.outcome);
    fd.set("likelihood", String(v.likelihood));
    fd.set("impact", String(v.impact));
    fd.set("toCommittee", String(!!v.toCommittee));
    fd.set("reason", v.reason ?? "");
    fd.set("closingSummary", v.closingSummary ?? "");
    fd.set("messageToReporter", v.messageToReporter ?? "");
    fd.set("updateRegister", String(hasRegister && !!v.updateRegister));
    for (const f of files) if (f.originFileObj) fd.append("files", f.originFileObj);

    setSaving(true);
    try {
      const res = await recordResult(fd);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.closed ? "บันทึกผลและปิดเรื่องแล้ว แจ้งผู้รายงานแล้ว" : "บันทึกผลแล้ว ส่งเข้าวาระคณะกรรมการ");
      router.refresh();
    } catch {
      toast.error("บันทึกไม่สำเร็จ (ไฟล์อาจใหญ่เกินไป)");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<Values>
      form={form}
      layout="vertical"
      requiredMark="optional"
      disabled={saving}
      onFinish={onFinish}
      initialValues={{ updateRegister: false }}
    >
      <H n={1}>ผลการแก้ไขของ{departmentName ?? "หน่วยงาน"}</H>
      <Form.Item name="rootCause" label="สาเหตุของปัญหา">
        <Input.TextArea rows={2} maxLength={5000} />
      </Form.Item>
      <Form.Item name="actionTaken" label="การแก้ไขที่หน่วยงานดำเนินการ" rules={[{ required: true, message: "กรุณาระบุการแก้ไข" }]}>
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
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

      <H n={2}>ประเมิน Risk Matrix หลังแก้ไข</H>
      <div className="mb-4 rounded-lg bg-mint p-3 text-sm text-ink">
        ตอนคัดกรอง <RiskBadge score={initialScore} /> · เกิดซ้ำ {settings.recurrenceWindowDays} วันล่าสุด <b>{recurrenceNow}</b> ครั้ง
        (โอกาสเกิดที่ระบบเสนอ <b>{suggestLikelihood(recurrenceNow, settings.recurrenceWindowDays)}</b>)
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
      {hasRegister && (
        <Form.Item name="updateRegister" valuePropName="checked">
          <Checkbox>ปรับระดับปัจจุบันของรายการทะเบียนตามผลประเมินนี้</Checkbox>
        </Form.Item>
      )}

      <H n={3}>ยังรุนแรง เกิดบ่อย หรือยุติปัญหาไม่ได้?</H>
      {suggested === undefined ? (
        <p className="mt-0 text-sm text-ink-muted">เลือกผลการแก้ไขและประเมินคะแนนก่อน ระบบจะเสนอคำตอบให้</p>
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
          {toCommittee ? "บันทึกผลและส่งเข้าคณะกรรมการ" : "บันทึกผลและปิดเรื่อง"}
        </Button>
      </div>
    </Form>
  );
}
