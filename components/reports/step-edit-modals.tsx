"use client";

// หน้าต่างแก้ไขข้อมูลย้อนหลังของแต่ละขั้น (ADMIN, SECRETARY) — ทุกการแก้บันทึกลงประวัติ

import { Button, Checkbox, Col, DatePicker, Form, Input, Modal, Radio, Row, Select, Switch, Upload } from "antd";
import type { UploadFile } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { editAction, editClosing, editDecision, editReferral, editReportInfo, editResidual, editScreening } from "@/actions/edit";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import CategoryFields, { type CategoryOption } from "@/components/reports/category-fields";
import LookupFields from "@/components/reports/lookup-fields";
import { MeasuresField, measuresJson } from "@/components/reports/measures-field";
import { UnresolvedReasonField } from "@/components/reports/unresolved-reason";
import { parseMeasures, type Measure } from "@/lib/measures";
import { appendDetails, type LookupOptions, type ReportDetailValues, type TextField } from "@/lib/lookups";
import type { RegisterRow } from "@/lib/queries";
import AssigneeSelect, { type DepartmentOption } from "@/components/reports/assignee-select";

type FileItem = { id: number; fileName: string };
type Result = { ok: boolean; error?: string };

/** ปุ่ม "แก้ไข" + Modal ที่ submit แล้ว refresh หน้า */
function EditModal<V extends object>({
  title,
  initialValues,
  onSubmit,
  children,
  width = 640,
  buttonLabel = "แก้ไข",
}: {
  title: string;
  /** ข้อความบนปุ่ม (ตั้งเมื่อมีปุ่มแก้ไขหลายปุ่มในขั้นเดียวกัน) */
  buttonLabel?: string;
  initialValues: Partial<V>;
  onSubmit: (v: V) => Promise<Result>;
  children: React.ReactNode | ((form: ReturnType<typeof Form.useForm<V>>[0]) => React.ReactNode);
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<V>();
  const router = useRouter();
  // form instance อยู่ข้ามการเปิดแต่ละครั้ง: ทุกครั้งที่เปิดล้างค่าที่ค้าง (เช่น ไฟล์ที่ติ๊กจะลบแล้วกดยกเลิก) แล้วใส่ข้อมูลล่าสุดของเรื่อง
  // ไม่ใช้ preserve={false} เพราะใน StrictMode (dev) antd ล้างค่าในรายการ Form.List (รายละเอียดมาตรการ) ตอน mount ซ้ำ
  // initialValues สร้างใหม่ทุก render จึงไม่ใส่ใน deps กันทับค่าที่กำลังพิมพ์
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(initialValues as Parameters<typeof form.setFieldsValue>[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form]);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await onSubmit(v);
      if (!res.ok) return void toast.error(res.error ?? "บันทึกไม่สำเร็จ");
      toast.success("บันทึกการแก้ไขแล้ว");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("บันทึกไม่สำเร็จ (ไฟล์อาจใหญ่เกินไป)");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="small" icon={<Pencil size={14} />} onClick={() => setOpen(true)}>
        {buttonLabel}
      </Button>
      <Modal
        open={open}
        title={title}
        onCancel={() => setOpen(false)}
        onOk={onOk}
        okText="บันทึกการแก้ไข"
        cancelText="ยกเลิก"
        confirmLoading={saving}
        width={width}
        destroyOnHidden
      >
        <p className="mt-0 text-xs text-ink-muted">การแก้ไขจะบันทึกลงประวัติของเรื่องว่าใครแก้อะไร</p>
        <Form<V> form={form} layout="vertical" requiredMark="optional" initialValues={initialValues}>
          {typeof children === "function" ? children(form) : children}
        </Form>
      </Modal>
    </>
  );
}

/** แนบเพิ่ม + เลือกไฟล์เดิมที่จะลบ */
function FilesField({
  existing,
  files,
  setFiles,
  accept,
}: {
  existing: FileItem[];
  files: UploadFile[];
  setFiles: (f: UploadFile[]) => void;
  accept: string;
}) {
  return (
    <>
      {existing.length > 0 && (
        <Form.Item name="removeIds" label="ลบไฟล์เดิม">
          <Checkbox.Group className="flex! flex-col gap-1" options={existing.map((f) => ({ value: f.id, label: f.fileName }))} />
        </Form.Item>
      )}
      <Form.Item label="แนบไฟล์เพิ่ม" extra="ไม่เกิน 10 MB ต่อไฟล์">
        <Upload multiple accept={accept} fileList={files} beforeUpload={() => false} onChange={({ fileList }) => setFiles(fileList)}>
          <Button size="small">เลือกไฟล์</Button>
        </Upload>
      </Form.Item>
    </>
  );
}

function appendFiles(fd: FormData, files: UploadFile[], removeIds?: number[]) {
  for (const f of files) if (f.originFileObj) fd.append("files", f.originFileObj);
  for (const id of removeIds ?? []) fd.append("removeIds", String(id));
}

/* ---------------- รายงานเหตุการณ์ ---------------- */

type InfoV = {
  title: string;
  categoryId: number;
  topicId?: number | null;
  occurredAt: Dayjs;
  location?: string;
  description: string;
  isUrgent: boolean;
  isAnonymous: boolean;
  reportedSeverity?: number | null;
  immediateAction?: string;
  removeIds?: number[];
} & ReportDetailValues;

export function EditReportInfo({
  report,
  categories,
  lookups,
  attachments,
  accept,
}: {
  report: {
    id: number;
    title: string;
    categoryId: number;
    topicId: number | null;
    occurredAt: Date | string;
    location: string | null;
    description: string;
    isUrgent: boolean;
    isAnonymous: boolean;
    reportedSeverity: number | null;
    immediateAction: string | null;
    yearLevels: { id: number }[];
  } & Record<TextField, string | null>;
  categories: CategoryOption[];
  lookups: LookupOptions;
  attachments: FileItem[];
  accept: string;
}) {
  const [files, setFiles] = useState<UploadFile[]>([]);
  return (
    <EditModal<InfoV>
      title="แก้ไขข้อมูลรายงานเหตุการณ์"
      width={720}
      initialValues={{
        ...report,
        location: report.location ?? "",
        immediateAction: report.immediateAction ?? "",
        yearLevelIds: report.yearLevels.map((y) => y.id),
        occurredAt: dayjs(report.occurredAt),
      }}
      onSubmit={(v) => {
        const fd = new FormData();
        fd.set("reportId", String(report.id));
        fd.set("title", v.title);
        fd.set("categoryId", String(v.categoryId));
        fd.set("topicId", v.topicId != null ? String(v.topicId) : "");
        fd.set("occurredAt", v.occurredAt.toISOString());
        fd.set("location", v.location ?? "");
        appendDetails(fd, v);
        fd.set("description", v.description);
        fd.set("reportedSeverity", v.reportedSeverity != null ? String(v.reportedSeverity) : "");
        fd.set("immediateAction", v.immediateAction ?? "");
        fd.set("isUrgent", String(!!v.isUrgent));
        fd.set("isAnonymous", String(!!v.isAnonymous));
        appendFiles(fd, files, v.removeIds);
        return editReportInfo(fd);
      }}
    >
      <Form.Item name="title" label="หัวข้อ" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <Input maxLength={200} />
      </Form.Item>
      <Row gutter={16}>
        <CategoryFields categories={categories} currentTopicId={report.topicId} />
        <Col xs={24} md={12}>
          <Form.Item name="occurredAt" label="วันที่เกิดเหตุ" rules={[{ required: true }]}>
            <DatePicker showTime={{ format: "HH:mm" }} format="D MMM BBBB HH:mm" className="w-full" />
          </Form.Item>
        </Col>
      </Row>
      <LookupFields lookups={lookups} currentYearIds={report.yearLevels.map((y) => y.id)} />
      <Form.Item name="location" label="สถานที่เพิ่มเติม">
        <Input maxLength={300} />
      </Form.Item>
      <Form.Item name="description" label="รายละเอียด" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <Input.TextArea rows={4} maxLength={5000} />
      </Form.Item>
      <Form.Item name="reportedSeverity" label="ความรุนแรงของผลกระทบเบื้องต้น (ผู้รายงานประเมิน)">
        <RiskScalePicker kind="impact" />
      </Form.Item>
      <Form.Item name="immediateAction" label="การช่วยเหลือหรือแก้ไขที่ทำแล้ว">
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
      <div className="flex gap-6">
        <Form.Item name="isUrgent" label="เหตุเร่งด่วน" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Form.Item name="isAnonymous" label="ไม่เปิดเผยชื่อผู้รายงาน" valuePropName="checked">
          <Switch />
        </Form.Item>
      </div>
      <FilesField existing={attachments} files={files} setFiles={setFiles} accept={accept} />
    </EditModal>
  );
}

/* ---------------- คัดกรอง ---------------- */

type ScreenV = {
  riskId: number | null;
  likelihood: number;
  impact: number;
  departmentId: number | null;
  assigneeIds?: number[];
  dueDate: Dayjs | null;
  screeningNote?: string;
};

export function EditScreening({
  reportId,
  initial,
  register,
  departments,
  assessmentOnly = false,
}: {
  reportId: number;
  initial: {
    riskId: number | null;
    likelihood?: number;
    impact?: number;
    departmentId: number | null;
    assigneeIds: number[];
    dueDate: Date | string | null;
    screeningNote: string | null;
  };
  register: RegisterRow[];
  departments: DepartmentOption[];
  /** เรื่องส่งต่อภายนอก: แก้เฉพาะทะเบียน + ประเมินเบื้องต้น (ไม่มีหน่วยงานภายใน/กำหนดเสร็จ) */
  assessmentOnly?: boolean;
}) {
  return (
    <EditModal<ScreenV>
      title={assessmentOnly ? "แก้ไขการประเมินเบื้องต้น" : "แก้ไขการคัดกรอง"}
      buttonLabel={assessmentOnly ? "แก้ไขการประเมิน" : undefined}
      width={720}
      initialValues={{
        riskId: initial.riskId,
        likelihood: initial.likelihood,
        impact: initial.impact,
        departmentId: initial.departmentId,
        assigneeIds: initial.assigneeIds,
        dueDate: initial.dueDate ? dayjs(initial.dueDate) : null,
        screeningNote: initial.screeningNote ?? "",
      }}
      onSubmit={(v) =>
        editScreening({
          reportId,
          riskId: v.riskId ?? null,
          likelihood: v.likelihood,
          impact: v.impact,
          ...(assessmentOnly
            ? {
                departmentId: initial.departmentId,
                assigneeIds: initial.assigneeIds,
                dueDate: initial.dueDate ? new Date(initial.dueDate).toISOString() : null,
                screeningNote: initial.screeningNote ?? undefined,
              }
            : {
                departmentId: v.departmentId ?? null,
                assigneeIds: v.assigneeIds ?? [],
                dueDate: v.dueDate ? v.dueDate.endOf("day").toISOString() : null,
                screeningNote: v.screeningNote,
              }),
        })
      }
    >
      {(form) => <ScreeningFields form={form} register={register} departments={departments} assessmentOnly={assessmentOnly} />}
    </EditModal>
  );
}

function ScreeningFields({
  form,
  register,
  departments,
  assessmentOnly,
}: {
  form: ReturnType<typeof Form.useForm<ScreenV>>[0];
  register: RegisterRow[];
  departments: DepartmentOption[];
  assessmentOnly: boolean;
}) {
  const l = Form.useWatch("likelihood", form);
  const i = Form.useWatch("impact", form);
  return (
    <>
      <Form.Item name="riskId" label="รายการทะเบียน">
        <Select
          allowClear
          showSearch={{ optionFilterProp: "label" }}
          options={register.map((r) => ({ value: r.id, label: `${r.code} · ${r.title}` }))}
        />
      </Form.Item>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item name="likelihood" label="โอกาสเกิด (เบื้องต้น)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
            <RiskScalePicker kind="likelihood" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="impact" label="ผลกระทบ (เบื้องต้น)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
            <RiskScalePicker kind="impact" />
          </Form.Item>
        </Col>
      </Row>
      {l && i ? (
        <div className="-mt-2 mb-3 text-sm">
          คะแนน <RiskBadge score={l * i} />
        </div>
      ) : null}
      {!assessmentOnly && (
        <>
          <Row gutter={16}>
            <Col xs={24} md={14}>
              <Form.Item name="departmentId" label="หน่วยงาน">
                <Select
                  allowClear
                  showSearch={{ optionFilterProp: "label" }}
                  options={departments.map((d) => ({ value: d.id, label: d.name }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={10}>
              <Form.Item name="dueDate" label="กำหนดเสร็จ">
                <DatePicker format="D MMM BBBB" className="w-full" />
              </Form.Item>
            </Col>
          </Row>
          <AssigneeSelect departments={departments} />
          <Form.Item name="screeningNote" label="หมายเหตุคัดกรอง">
            <Input.TextArea rows={2} maxLength={5000} />
          </Form.Item>
        </>
      )}
    </>
  );
}

/* ---------------- ส่งต่อภายนอก ---------------- */

type ReferV = { organization: string; letterNo?: string; sentAt: Dayjs; respondedAt?: Dayjs | null; outcome?: string };

export function EditReferral({
  reportId,
  referral,
}: {
  reportId: number;
  referral: {
    organization: string;
    letterNo: string | null;
    sentAt: Date | string;
    respondedAt: Date | string | null;
    outcome: string | null;
  };
}) {
  return (
    <EditModal<ReferV>
      title="แก้ไขการส่งต่อภายนอก"
      buttonLabel="แก้ไขการส่งต่อ"
      initialValues={{
        organization: referral.organization,
        letterNo: referral.letterNo ?? "",
        sentAt: dayjs(referral.sentAt),
        respondedAt: referral.respondedAt ? dayjs(referral.respondedAt) : null,
        outcome: referral.outcome ?? "",
      }}
      onSubmit={(v) =>
        editReferral({
          reportId,
          organization: v.organization,
          letterNo: v.letterNo,
          sentAt: v.sentAt.toISOString(),
          respondedAt: v.respondedAt ? v.respondedAt.toISOString() : null,
          outcome: v.outcome,
        })
      }
    >
      <Form.Item name="organization" label="หน่วยงานภายนอก" rules={[{ required: true }]}>
        <Input maxLength={200} />
      </Form.Item>
      <Row gutter={16}>
        <Col xs={24} md={8}>
          <Form.Item name="letterNo" label="เลขที่หนังสือ">
            <Input maxLength={100} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="sentAt" label="วันที่ส่ง" rules={[{ required: true }]}>
            <DatePicker format="D MMM BBBB" className="w-full" />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="respondedAt" label="วันที่ตอบกลับ">
            <DatePicker format="D MMM BBBB" className="w-full" />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item name="outcome" label="ผลจากหน่วยงานภายนอก">
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
    </EditModal>
  );
}

/* ---------------- หน่วยงานแก้ไข ---------------- */

type ActionV = {
  rootCause?: string;
  actionTaken: string;
  outcome: "RESOLVED" | "UNRESOLVED";
  unresolvedReason?: string;
  measures?: Measure[];
  removeIds?: number[];
};

export function EditAction({
  reportId,
  initial,
  attachments,
  accept,
}: {
  reportId: number;
  initial: { rootCause: string | null; actionTaken: string; outcome: "RESOLVED" | "UNRESOLVED"; unresolvedReason: string | null; measures: unknown };
  attachments: FileItem[];
  accept: string;
}) {
  const [files, setFiles] = useState<UploadFile[]>([]);
  return (
    <EditModal<ActionV>
      title="แก้ไขผลการแก้ไขของหน่วยงาน"
      width={720}
      initialValues={{
        ...initial,
        rootCause: initial.rootCause ?? "",
        unresolvedReason: initial.unresolvedReason ?? "",
        measures: parseMeasures(initial.measures),
      }}
      onSubmit={(v) => {
        const fd = new FormData();
        fd.set("reportId", String(reportId));
        fd.set("rootCause", v.rootCause ?? "");
        fd.set("actionTaken", v.actionTaken);
        fd.set("outcome", v.outcome);
        fd.set("unresolvedReason", v.outcome === "UNRESOLVED" ? (v.unresolvedReason ?? "") : "");
        fd.set("measures", measuresJson(v.measures));
        appendFiles(fd, files, v.removeIds);
        return editAction(fd);
      }}
    >
      <p className="mt-0 text-xs text-ink-muted">แก้ข้อมูลอย่างเดียว ไม่เปลี่ยนสถานะเรื่องหรือคำตัดสินว่าเข้า/ไม่เข้าคณะกรรมการที่บันทึกไว้แล้ว</p>
      <Form.Item name="rootCause" label="สาเหตุ">
        <Input.TextArea rows={2} maxLength={5000} />
      </Form.Item>
      <Form.Item name="actionTaken" label="การแก้ไข" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <Input.TextArea rows={3} maxLength={5000} />
      </Form.Item>
      <MeasuresField />
      <Form.Item name="outcome" label="ผลการแก้ไข" rules={[{ required: true }]}>
        <Radio.Group
          options={[
            { value: "RESOLVED", label: "ยุติปัญหาได้" },
            { value: "UNRESOLVED", label: "ยุติปัญหาไม่ได้" },
          ]}
        />
      </Form.Item>
      <UnresolvedReasonField />
      <FilesField existing={attachments} files={files} setFiles={setFiles} accept={accept} />
    </EditModal>
  );
}

/* ---------------- ประเมิน ---------------- */

export function EditResidual({ reportId, initial }: { reportId: number; initial: { likelihood: number; impact: number } }) {
  return (
    <EditModal<{ likelihood: number; impact: number }>
      title="แก้ไขการประเมินหลังแก้ไข"
      initialValues={initial}
      onSubmit={(v) => editResidual({ reportId, likelihood: v.likelihood, impact: v.impact })}
    >
      <p className="mt-0 text-xs text-ink-muted">แก้คะแนนอย่างเดียว ไม่เปลี่ยนสถานะเรื่องหรือคำตัดสินว่าเข้า/ไม่เข้าคณะกรรมการที่บันทึกไว้แล้ว</p>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item name="likelihood" label="โอกาสเกิด (หลังแก้ไข)" rules={[{ required: true }]}>
            <RiskScalePicker kind="likelihood" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item name="impact" label="ผลกระทบ (หลังแก้ไข)" rules={[{ required: true }]}>
            <RiskScalePicker kind="impact" />
          </Form.Item>
        </Col>
      </Row>
    </EditModal>
  );
}

/* ---------------- มติกรรมการ / สรุปตอนปิด ---------------- */

export function EditDecision({ decisionId, summary }: { decisionId: number; summary: string }) {
  return (
    <EditModal<{ summary: string }>
      title="แก้ไขมติที่ประชุม"
      initialValues={{ summary }}
      onSubmit={(v) => editDecision({ decisionId, summary: v.summary })}
    >
      <Form.Item name="summary" label="มติที่ประชุม" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <Input.TextArea rows={4} maxLength={5000} />
      </Form.Item>
    </EditModal>
  );
}

export function EditClosing({ reportId, closingSummary }: { reportId: number; closingSummary: string }) {
  return (
    <EditModal<{ closingSummary: string }>
      title="แก้ไขสรุปผลตอนปิดเรื่อง"
      initialValues={{ closingSummary }}
      onSubmit={(v) => editClosing({ reportId, closingSummary: v.closingSummary })}
    >
      <Form.Item name="closingSummary" label="สรุปผลการดำเนินการ" rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <Input.TextArea rows={4} maxLength={5000} />
      </Form.Item>
    </EditModal>
  );
}
