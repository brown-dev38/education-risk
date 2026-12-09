"use client";

import { Alert, Button, Checkbox, Col, DatePicker, Form, Input, Row, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { screenReport } from "@/actions/reports";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import { RISK_LEVEL_META } from "@/lib/constants";
import type { RegisterRow } from "@/lib/queries";
import AssigneeSelect, { type DepartmentOption } from "./assignee-select";
import { committeeTriggers, levelOf, suggestLikelihood, TRIGGER_LABEL, type RiskSettings } from "@/lib/risk";

type Option = { id: number; name: string };
/** หมวดความเสี่ยงหลัก + หน่วยงานรับผิดชอบตั้งต้น (ตั้งค่าในหน้าตั้งค่าข้อมูลพื้นฐาน) */
type CategoryOption = Option & { departmentId?: number | null };

type Values = {
  /** ไม่เลือก = ยังไม่ผูกทะเบียน */
  riskId?: number | null;
  likelihood?: number;
  impact?: number;
  updateRegister: boolean;
  departmentId?: number;
  assigneeIds?: number[];
  dueDate: Dayjs;
  screeningNote?: string;
};

/**
 * คัดกรอง: เลือกรายการทะเบียน (ไม่บังคับ) + ประเมินเบื้องต้น แล้วมอบหมายหน่วยงาน
 * การเปิดรายการทะเบียนใหม่อยู่ที่ปุ่ม "เพิ่มเข้าทะเบียนความเสี่ยง" ด้านบนของหน้าเรื่อง
 */
export default function ScreeningForm({
  report,
  register,
  categories,
  departments,
  settings,
}: {
  report: {
    id: number;
    riskId: number | null;
    categoryId: number;
    reportedSeverity: number | null;
  };
  register: RegisterRow[];
  categories: CategoryOption[];
  departments: DepartmentOption[];
  settings: RiskSettings;
}) {
  const [form] = Form.useForm<Values>();
  // หน่วยงานรับผิดชอบของหมวด (เฉพาะที่ยังใช้งานอยู่)
  const deptId = categories.find((c) => c.id === report.categoryId)?.departmentId;
  const categoryDept = deptId != null && departments.some((d) => d.id === deptId) ? deptId : undefined;
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const riskId = Form.useWatch("riskId", form);
  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);

  const selected = riskId != null ? register.find((r) => r.id === riskId) : undefined;
  // รวมเรื่องนี้ด้วย
  const recurrence = selected ? selected.recentCount + 1 : 1;
  const suggested = suggestLikelihood(recurrence, settings.recurrenceWindowDays);
  const score = likelihood && impact ? likelihood * impact : null;
  const triggers = score != null ? committeeTriggers({ score, likelihood, impact, recurrenceCount: recurrence }, settings) : [];

  const onRiskChange = (id: number | undefined) => {
    const r = id != null ? register.find((x) => x.id === id) : undefined;
    if (!r) return;
    form.setFieldsValue({
      likelihood: form.getFieldValue("likelihood") ?? r.likelihood,
      impact: form.getFieldValue("impact") ?? r.impact,
      departmentId: form.getFieldValue("departmentId") ?? r.ownerDepartmentId,
    });
  };

  const onFinish = async (v: Values) => {
    setSaving(true);
    try {
      const linked = v.riskId != null;
      const res = await screenReport({
        reportId: report.id,
        riskMode: linked ? "existing" : "none",
        riskId: v.riskId ?? undefined,
        likelihood: v.likelihood!,
        impact: v.impact!,
        updateRegister: linked && v.updateRegister,
        departmentId: v.departmentId!,
        assigneeIds: v.assigneeIds ?? [],
        dueDate: v.dueDate.endOf("day").toISOString(),
        screeningNote: v.screeningNote,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.committeeWatch ? "มอบหมายแล้ว · ติดธงเฝ้าระวังกรรมการ" : "มอบหมายหน่วยงานแล้ว ขั้นถัดไป: หน่วยงานแก้ไข");
      router.refresh();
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
      initialValues={{
        riskId: report.riskId ?? undefined,
        updateRegister: false,
        dueDate: dayjs().add(14, "day"),
        // ตั้งต้นจากความรุนแรงที่ผู้รายงานประเมิน เลขานุการปรับได้
        impact: report.reportedSeverity ?? undefined,
        // หมวดความเสี่ยงหลักกำหนดหน่วยงานรับผิดชอบตั้งต้น เลขานุการเปลี่ยนได้
        departmentId: categoryDept,
      }}
    >
      <h4 className="m-0 mb-2 text-sm font-semibold text-green-dark">1. ทะเบียนความเสี่ยง (ไม่บังคับ)</h4>
      <Form.Item
        name="riskId"
        label="รายการในทะเบียน"
        extra={
          register.length
            ? "ไม่เลือกก็ได้ ผูกภายหลังได้ที่ปุ่มแก้ไขของขั้นคัดกรอง"
            : "ยังไม่มีรายการในทะเบียน เพิ่มได้ที่ปุ่ม “เพิ่มเข้าทะเบียนความเสี่ยง” ด้านบน"
        }
      >
        <Select
          allowClear
          showSearch={{ optionFilterProp: "search" }}
          placeholder="ไม่ผูกกับทะเบียน — หรือค้นหารหัส / ชื่อความเสี่ยง"
          onChange={onRiskChange}
          options={register.map((r) => ({
            value: r.id,
            search: `${r.code} ${r.title}`,
            label: (
              <span className="flex items-center justify-between gap-2">
                <span className="truncate">
                  {r.code} · {r.title}
                </span>
                <span className="shrink-0 text-xs" style={{ color: RISK_LEVEL_META[levelOf(r.latestScore)].fg }}>
                  {RISK_LEVEL_META[levelOf(r.latestScore)].label} · {r.recentCount} ครั้ง
                </span>
              </span>
            ),
          }))}
        />
      </Form.Item>
      {selected && (
        <div className="-mt-2 mb-4 rounded-lg bg-mint p-3 text-sm text-ink">
          ระดับล่าสุดในทะเบียน <RiskBadge score={selected.latestScore} /> · หน่วยงานรับผิดชอบ {selected.ownerDepartment}
          <div className="mt-1 text-ink-muted">
            เกิดใน {settings.recurrenceWindowDays} วันที่ผ่านมา {selected.recentCount} ครั้ง (รวมเรื่องนี้ = {recurrence}) · โอกาสเกิดที่ระบบเสนอ{" "}
            <b className="text-ink">{suggested}</b>
          </div>
        </div>
      )}

      <h4 className="m-0 mt-2 mb-2 text-sm font-semibold text-green-dark">2. ประเมินความเสี่ยงเบื้องต้น</h4>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Form.Item name="likelihood" label="โอกาสเกิด (Likelihood)" rules={[{ required: true, message: "กรุณาเลือก" }]}>
            <RiskScalePicker kind="likelihood" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item
            name="impact"
            label="ผลกระทบ (Impact)"
            rules={[{ required: true, message: "กรุณาเลือก" }]}
            extra={report.reportedSeverity ? `ผู้รายงานประเมินความรุนแรงไว้ระดับ ${report.reportedSeverity}` : undefined}
          >
            <RiskScalePicker kind="impact" />
          </Form.Item>
        </Col>
      </Row>

      {score != null && (
        <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
          คะแนน {likelihood} × {impact} = <RiskBadge score={score} />
        </div>
      )}
      {triggers.length > 0 && (
        <Alert
          type="warning"
          showIcon
          icon={<Eye size={16} />}
          className="mb-4!"
          title="จะติดธงเฝ้าระวังกรรมการ"
          description={`เข้าเกณฑ์: ${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")} — หน่วยงานยังแก้ไขก่อนตาม flowchart และเรื่องจะแสดงในวาระกรรมการล่วงหน้า`}
        />
      )}
      {selected && (
        <Form.Item name="updateRegister" valuePropName="checked" className="mb-4!">
          <Checkbox>ปรับระดับปัจจุบันของรายการทะเบียนเป็นค่าประเมินนี้</Checkbox>
        </Form.Item>
      )}

      <h4 className="m-0 mt-2 mb-2 text-sm font-semibold text-green-dark">3. มอบหมายหน่วยงาน</h4>
      <Row gutter={16}>
        <Col xs={24} md={14}>
          <Form.Item
            name="departmentId"
            label="หน่วยงานรับผิดชอบ"
            rules={[{ required: true, message: "กรุณาเลือกหน่วยงาน" }]}
            extra={categoryDept != null ? "เลือกให้ตามหมวดความเสี่ยงหลักของเรื่อง เปลี่ยนได้" : undefined}
          >
            <Select showSearch={{ optionFilterProp: "label" }} placeholder="เลือกหน่วยงาน" options={deptOptions(departments)} />
          </Form.Item>
        </Col>
        <Col xs={24} md={10}>
          <Form.Item name="dueDate" label="กำหนดเสร็จ" rules={[{ required: true, message: "กรุณาระบุ" }]}>
            <DatePicker format="D MMM BBBB" className="w-full" disabledDate={(d) => d.isBefore(dayjs(), "day")} />
          </Form.Item>
        </Col>
      </Row>
      <AssigneeSelect departments={departments} />
      <Form.Item name="screeningNote" label="หมายเหตุคัดกรอง">
        <Input.TextArea rows={2} maxLength={5000} placeholder="ข้อมูลเพิ่มเติมถึงหน่วยงาน" />
      </Form.Item>

      <div className="flex justify-end border-t border-line pt-4">
        <Button type="primary" htmlType="submit" loading={saving}>
          บันทึกการคัดกรองและมอบหมาย
        </Button>
      </div>
    </Form>
  );
}

/** ตัวเลือกหน่วยงาน */
export function deptOptions(departments: Option[]) {
  return departments.map((d) => ({ value: d.id, label: d.name }));
}
