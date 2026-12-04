"use client";

import { Button, Card, Checkbox, Col, DatePicker, Form, Input, Row, Select, Steps, Switch, Upload } from "antd";
import type { UploadFile } from "antd";
import { Paperclip, ShieldCheck, Siren } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import dayjs, { type Dayjs } from "dayjs";
import { submitReport } from "@/actions/reports";
import LookupFields from "@/components/reports/lookup-fields";
import RiskScalePicker from "@/components/risk-scale-picker";
import { appendDetails, type LookupOptions, type ReportDetailValues } from "@/lib/lookups";

type FormValues = {
  title: string;
  categoryId: number;
  occurredAt: Dayjs;
  location?: string;
  description: string;
  isUrgent: boolean;
  isAnonymous: boolean;
  reportedSeverity: number;
  immediateAction?: string;
} & ReportDetailValues;

const MAX_MB = 10;

export default function ReportForm({
  categories,
  lookups,
  accept,
  maxFiles,
}: {
  categories: { id: number; name: string }[];
  lookups: LookupOptions;
  accept: string;
  maxFiles: number;
}) {
  const [form] = Form.useForm<FormValues>();
  const router = useRouter();
  const isUrgent = Form.useWatch("isUrgent", form);
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const onFinish = async (v: FormValues) => {
    const fd = new FormData();
    fd.set("title", v.title);
    fd.set("categoryId", String(v.categoryId));
    fd.set("occurredAt", v.occurredAt.toISOString());
    fd.set("location", v.location ?? "");
    fd.set("reportedSeverity", String(v.reportedSeverity));
    fd.set("immediateAction", v.immediateAction ?? "");
    appendDetails(fd, v);
    fd.set("description", v.description);
    fd.set("isUrgent", String(!!v.isUrgent));
    fd.set("isAnonymous", String(!!v.isAnonymous));
    for (const f of files) if (f.originFileObj) fd.append("files", f.originFileObj);

    setSubmitting(true);
    try {
      const res = await submitReport(fd);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`ส่งรายงานแล้ว เลขที่ ${res.code}`);
      router.push(`/reports/${res.id}`);
    } catch {
      toast.error("ส่งรายงานไม่สำเร็จ (ไฟล์อาจใหญ่เกินไป) กรุณาลองใหม่");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-300">
      <div className="mb-5">
        <h2 className="m-0 text-xl font-semibold text-ink">รายงานเหตุการณ์ความเสี่ยงด้านการศึกษา</h2>
        <p className="m-0 mt-1 text-sm text-ink-muted">
          กรอกข้อมูลเท่าที่ทราบ เลขานุการจะคัดกรองและส่งต่อหน่วยงานที่เกี่ยวข้อง
        </p>
      </div>

      <Row gutter={[20, 20]}>
        <Col xs={24} lg={16}>
          <Card>
            <Form<FormValues>
              disabled={submitting}
              form={form}
              layout="vertical"
              requiredMark="optional"
              initialValues={{ isUrgent: false, isAnonymous: false, occurredAt: dayjs() }}
              onFinish={onFinish}
            >
              <Form.Item name="title" label="หัวข้อเหตุการณ์" rules={[{ required: true, message: "กรุณาระบุหัวข้อ" }]}>
                <Input placeholder="สรุปเหตุการณ์สั้น ๆ" maxLength={200} />
              </Form.Item>

              <Row gutter={16}>
                <Col xs={24} md={12}>
                  <Form.Item name="categoryId" label="หมวดหมู่" rules={[{ required: true, message: "กรุณาเลือกหมวดหมู่" }]}>
                    <Select
                      placeholder="เลือกหมวดหมู่"
                      options={categories.map((c) => ({ value: c.id, label: c.name }))}
                      showSearch={{ optionFilterProp: "label" }}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item
                    name="occurredAt"
                    label="วันและเวลาที่เกิดเหตุ"
                    rules={[{ required: true, message: "กรุณาระบุวันที่เกิดเหตุ" }]}
                  >
                    <DatePicker
                      showTime={{ format: "HH:mm" }}
                      format="D MMM BBBB HH:mm"
                      className="w-full"
                      disabledDate={(d) => d.isAfter(dayjs(), "day")}
                    />
                  </Form.Item>
                </Col>
              </Row>

              <LookupFields lookups={lookups} />

              <Form.Item name="location" label="สถานที่เพิ่มเติม">
                <Input placeholder="เช่น ห้องเรียน 2, หอผู้ป่วยศัลยกรรมชาย เตียง 5" maxLength={300} />
              </Form.Item>

              <Form.Item
                name="description"
                label="รายละเอียดเหตุการณ์"
                rules={[{ required: true, message: "กรุณาอธิบายเหตุการณ์" }]}
              >
                <Input.TextArea
                  rows={6}
                  showCount
                  maxLength={3000}
                  placeholder="เกิดอะไรขึ้น ใครได้รับผลกระทบ อย่างไร"
                />
              </Form.Item>

              <Form.Item
                name="reportedSeverity"
                label="ความรุนแรงของผลกระทบเบื้องต้น"
                rules={[{ required: true, message: "กรุณาประเมินความรุนแรง 1–5" }]}
                extra="ประเมินตามที่เห็น เลขานุการจะทบทวนอีกครั้งตอนคัดกรอง"
              >
                <RiskScalePicker kind="impact" />
              </Form.Item>

              <Form.Item name="immediateAction" label="การช่วยเหลือหรือแก้ไขที่ทำแล้ว">
                <Input.TextArea
                  rows={3}
                  showCount
                  maxLength={3000}
                  placeholder="เช่น ปฐมพยาบาลและส่งห้องฉุกเฉิน, แจ้งอาจารย์ผู้ควบคุม, ปรับตารางสอบชั่วคราว"
                />
              </Form.Item>

              <Form.Item label="หลักฐานประกอบ" extra={`รูปภาพ, PDF, Word, Excel ไม่เกิน ${MAX_MB} MB ต่อไฟล์ สูงสุด ${maxFiles} ไฟล์`}>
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
                  <div className="flex flex-col items-center gap-1 py-2 text-ink-muted">
                    <Paperclip size={22} className="text-primary" />
                    <span className="text-sm">ลากไฟล์มาวาง หรือคลิกเพื่อเลือกไฟล์</span>
                  </div>
                </Upload.Dragger>
              </Form.Item>

              <div
                className={`mb-4 rounded-xl border p-4 transition-colors ${
                  isUrgent ? "border-alert-border bg-alert-bg" : "border-line bg-mint/60"
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-1.5 font-medium text-ink">
                      <Siren size={16} className="text-error-text" /> เหตุเร่งด่วน
                    </div>
                    <div className="mt-0.5 text-sm text-ink-muted">
                      มีผู้ได้รับอันตราย หรือต้องการความช่วยเหลือทันที ระบบจะแจ้งเลขานุการทันที
                    </div>
                  </div>
                  <Form.Item name="isUrgent" valuePropName="checked" noStyle>
                    <Switch aria-label="เหตุเร่งด่วน" />
                  </Form.Item>
                </div>
              </div>

              <Form.Item name="isAnonymous" valuePropName="checked">
                <Checkbox>ไม่เปิดเผยชื่อผู้รายงานต่อคณะกรรมการ (เลขานุการยังเห็นชื่อ)</Checkbox>
              </Form.Item>

              <div className="flex justify-end gap-2 border-t border-line pt-4">
                <Button onClick={() => router.back()}>ยกเลิก</Button>
                <Button type="primary" htmlType="submit" danger={!!isUrgent} loading={submitting}>
                  {isUrgent ? "ส่งรายงานเร่งด่วน" : "ส่งรายงาน"}
                </Button>
              </div>
            </Form>
          </Card>
        </Col>

        <Col xs={24} lg={8}>
          <div className="flex flex-col gap-5 lg:sticky lg:top-[104px]">
            <Card title="หลังส่งรายงาน">
              <Steps
                orientation="vertical"
                size="small"
                current={0}
                items={[
                  { title: "เลขานุการคัดกรอง", content: "ประเมินเบื้องต้นและส่งให้หน่วยงานที่เกี่ยวข้อง" },
                  { title: "หน่วยงานแก้ไข", content: "ดำเนินการแก้ไขพร้อมรายงานผล" },
                  { title: "ประเมิน Risk Matrix", content: "ความเสี่ยงสูง เกิดซ้ำบ่อย หรือยุติไม่ได้ จะนำเข้าที่ประชุมคณะกรรมการ" },
                  { title: "แจ้งผลและปิดเรื่อง", content: "คุณจะได้รับแจ้งผลเมื่อปิดเรื่อง" },
                ]}
              />
            </Card>
            <div className="flex gap-3 rounded-xl bg-mint p-4 text-sm text-green-dark">
              <ShieldCheck size={20} className="shrink-0" />
              <span>ข้อมูลผู้รายงานถูกเก็บเป็นความลับ ใช้เพื่อติดตามและแจ้งผลการดำเนินการเท่านั้น</span>
            </div>
          </div>
        </Col>
      </Row>
    </div>
  );
}
