"use client";

import { Alert, Button, Checkbox, Col, DatePicker, Form, Input, Radio, Row, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { Eye } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { referReport, screenReport, type InitialAssessmentInput } from "@/actions/reports";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import { RISK_LEVEL_META } from "@/lib/constants";
import type { RegisterRow } from "@/lib/queries";
import { committeeTriggers, levelOf, suggestLikelihood, TRIGGER_LABEL, type RiskSettings } from "@/lib/risk";

type Option = { id: number; name: string };
/** หมวดความเสี่ยงหลัก + หน่วยงานรับผิดชอบตั้งต้น (ตั้งค่าในหน้าตั้งค่าข้อมูลพื้นฐาน) */
type CategoryOption = Option & { departmentId?: number | null };

type Values = {
  riskMode: "none" | "existing" | "new";
  riskId?: number;
  newTitle?: string;
  newDescription?: string;
  newCategoryId?: number;
  newOwnerDepartmentId?: number;
  likelihood?: number;
  impact?: number;
  updateRegister: boolean;
  // ส่งต่อภายนอก
  organization?: string;
  letterNo?: string;
  sentAt?: Dayjs;
  referNote?: string;
  departmentId?: number;
  dueDate: Dayjs;
  screeningNote?: string;
};

/**
 * คัดกรอง: ผูกทะเบียน + ประเมินเบื้องต้น แล้ว
 * - mode "assign": มอบหมายหน่วยงานภายใน
 * - mode "refer": ส่งต่อหน่วยงานภายนอก (ยังต้องประเมิน Risk Matrix เหมือนกัน)
 */
export default function ScreeningForm({
  mode = "assign",
  report,
  register,
  categories,
  departments,
  settings,
}: {
  mode?: "assign" | "refer";
  report: {
    id: number;
    title: string;
    description: string;
    categoryId: number;
    reportedSeverity: number | null;
  };
  register: RegisterRow[];
  categories: CategoryOption[];
  departments: Option[];
  settings: RiskSettings;
}) {
  const [form] = Form.useForm<Values>();
  // หน่วยงานรับผิดชอบของหมวด (เฉพาะที่ยังใช้งานอยู่)
  const deptOfCategory = (categoryId?: number) => {
    const id = categories.find((c) => c.id === categoryId)?.departmentId;
    return id != null && departments.some((d) => d.id === id) ? id : undefined;
  };
  const categoryDept = deptOfCategory(report.categoryId);
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const riskMode = Form.useWatch("riskMode", form);
  const riskId = Form.useWatch("riskId", form);
  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);

  const selected = riskMode === "existing" ? register.find((r) => r.id === riskId) : undefined;
  // รวมเรื่องนี้ด้วย
  const recurrence = riskMode === "existing" ? (selected ? selected.recentCount + 1 : null) : 1;
  const suggested = recurrence != null ? suggestLikelihood(recurrence, settings.recurrenceWindowDays) : null;
  const score = likelihood && impact ? likelihood * impact : null;
  const triggers =
    score != null && recurrence != null ? committeeTriggers({ score, likelihood, impact, recurrenceCount: recurrence }, settings) : [];

  const onRiskChange = (id: number) => {
    const r = register.find((x) => x.id === id);
    if (!r) return;
    form.setFieldsValue({
      likelihood: form.getFieldValue("likelihood") ?? r.likelihood,
      impact: form.getFieldValue("impact") ?? r.impact,
      departmentId: form.getFieldValue("departmentId") ?? r.ownerDepartmentId,
    });
  };

  const onFinish = async (v: Values) => {
    setSaving(true);
    const assessment: InitialAssessmentInput = {
      riskMode: v.riskMode,
      riskId: v.riskId,
      newRisk:
        v.riskMode === "new"
          ? {
              title: v.newTitle ?? "",
              description: v.newDescription ?? "",
              categoryId: v.newCategoryId!,
              ownerDepartmentId: v.newOwnerDepartmentId!,
            }
          : undefined,
      likelihood: v.likelihood!,
      impact: v.impact!,
      updateRegister: v.riskMode === "existing" && v.updateRegister,
    };
    try {
      if (mode === "refer") {
        const res = await referReport({
          ...assessment,
          reportId: report.id,
          organization: v.organization ?? "",
          letterNo: v.letterNo,
          sentAt: (v.sentAt ?? dayjs()).toISOString(),
          note: v.referNote,
        });
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.committeeWatch ? "ส่งต่อภายนอกแล้ว · ติดธงเฝ้าระวังกรรมการ" : "บันทึกการส่งต่อภายนอกแล้ว");
        router.refresh();
        return;
      }
      const res = await screenReport({
        reportId: report.id,
        riskMode: v.riskMode,
        riskId: v.riskId,
        newRisk:
          v.riskMode === "new"
            ? {
                title: v.newTitle ?? "",
                description: v.newDescription ?? "",
                categoryId: v.newCategoryId!,
                ownerDepartmentId: v.newOwnerDepartmentId!,
              }
            : undefined,
        likelihood: v.likelihood!,
        impact: v.impact!,
        updateRegister: v.riskMode === "existing" && v.updateRegister,
        departmentId: v.departmentId!,
        dueDate: v.dueDate.endOf("day").toISOString(),
        screeningNote: v.screeningNote,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(res.committeeWatch ? "มอบหมายแล้ว · ติดธงเฝ้าระวังกรรมการ" : "มอบหมายหน่วยงานแล้ว");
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
        riskMode: "none",
        updateRegister: false,
        dueDate: dayjs().add(14, "day"),
        sentAt: dayjs(),
        newTitle: report.title,
        newDescription: report.description,
        newCategoryId: report.categoryId,
        // ตั้งต้นจากความรุนแรงที่ผู้รายงานประเมิน เลขานุการปรับได้
        impact: report.reportedSeverity ?? undefined,
        // หมวดความเสี่ยงหลักกำหนดหน่วยงานรับผิดชอบตั้งต้น เลขานุการเปลี่ยนได้
        departmentId: categoryDept,
        newOwnerDepartmentId: categoryDept,
      }}
    >
      <h4 className="m-0 mb-2 text-sm font-semibold text-green-dark">1. ผูกกับทะเบียนความเสี่ยง (ไม่บังคับ)</h4>
      <Form.Item name="riskMode" className="mb-3!">
        <Radio.Group
          optionType="button"
          options={[
            { value: "none", label: "ยังไม่ผูก" },
            {
              value: "existing",
              label: "เลือกรายการที่มีอยู่",
              disabled: register.length === 0,
            },
            { value: "new", label: "เปิดรายการใหม่" },
          ]}
        />
      </Form.Item>

      {riskMode === "none" ? (
        <p className="-mt-1 mb-4 text-sm text-ink-muted">ผูกกับรายการทะเบียนภายหลังได้ที่ปุ่มแก้ไขของขั้นคัดกรอง</p>
      ) : riskMode === "existing" ? (
        <>
          <Form.Item name="riskId" label="รายการในทะเบียน" rules={[{ required: true, message: "กรุณาเลือกรายการทะเบียน" }]}>
            <Select
              showSearch={{ optionFilterProp: "search" }}
              placeholder="ค้นหารหัสหรือชื่อความเสี่ยง"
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
        </>
      ) : (
        <Row gutter={12}>
          <Col span={24}>
            <Form.Item name="newTitle" label="ชื่อความเสี่ยง" rules={[{ required: true, message: "กรุณาระบุชื่อ" }]}>
              <Input maxLength={200} placeholder="เขียนเป็นความเสี่ยงทั่วไป ไม่ใช่เหตุการณ์เฉพาะครั้ง" />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="newDescription" label="รายละเอียด" rules={[{ required: true, message: "กรุณาระบุรายละเอียด" }]}>
              <Input.TextArea rows={2} maxLength={5000} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="newCategoryId" label="หมวดความเสี่ยงหลัก" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select
                options={categories.map((c) => ({
                  value: c.id,
                  label: c.name,
                }))}
                onChange={(id: number) => {
                  const dept = deptOfCategory(id);
                  if (dept != null) form.setFieldValue("newOwnerDepartmentId", dept);
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="newOwnerDepartmentId" label="หน่วยงานรับผิดชอบ" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select
                showSearch={{ optionFilterProp: "label" }}
                options={departments.map((d) => ({
                  value: d.id,
                  label: d.name,
                }))}
                onChange={(id) => !form.getFieldValue("departmentId") && form.setFieldValue("departmentId", id)}
              />
            </Form.Item>
          </Col>
        </Row>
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
          description={
            mode === "refer"
              ? `เข้าเกณฑ์: ${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")} — หน่วยงานภายนอกยังดำเนินการตามปกติ และเรื่องจะแสดงในหน้าวาระกรรมการ (เฝ้าระวังล่วงหน้า)`
              : `เข้าเกณฑ์: ${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")} — หน่วยงานยังแก้ไขก่อนตาม flowchart และเรื่องจะแสดงในวาระกรรมการล่วงหน้า`
          }
        />
      )}
      {riskMode === "existing" && selected && (
        <Form.Item name="updateRegister" valuePropName="checked" className="mb-4!">
          <Checkbox>ปรับระดับปัจจุบันของรายการทะเบียนเป็นค่าประเมินนี้</Checkbox>
        </Form.Item>
      )}

      {mode === "refer" ? (
        <>
          <h4 className="m-0 mt-2 mb-2 text-sm font-semibold text-green-dark">3. ส่งต่อหน่วยงานภายนอก</h4>
          <p className="mt-0 text-sm text-ink-muted">
            ใช้เมื่อเรื่องอยู่นอกอำนาจของคณะ เช่น ต้องส่งให้โรงพยาบาลหรือหน่วยงานของมหาวิทยาลัย ระบบจะติดตามจนได้รับผลตอบกลับ
          </p>
          <Form.Item name="organization" label="หน่วยงานภายนอก" rules={[{ required: true, whitespace: true, message: "กรุณาระบุหน่วยงาน" }]}>
            <Input maxLength={200} />
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="letterNo" label="เลขที่หนังสือ">
                <Input maxLength={100} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="sentAt" label="วันที่ส่ง" rules={[{ required: true, message: "กรุณาระบุ" }]}>
                <DatePicker format="D MMM BBBB" className="w-full" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="referNote" label="หมายเหตุ">
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
          <div className="flex justify-end border-t border-line pt-4">
            <Button type="primary" htmlType="submit" loading={saving}>
              บันทึกการประเมินและส่งต่อภายนอก
            </Button>
          </div>
        </>
      ) : (
        <>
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
          <Form.Item name="screeningNote" label="หมายเหตุคัดกรอง">
            <Input.TextArea rows={2} maxLength={5000} placeholder="ข้อมูลเพิ่มเติมถึงหน่วยงาน" />
          </Form.Item>

          <div className="flex justify-end border-t border-line pt-4">
            <Button type="primary" htmlType="submit" loading={saving}>
              บันทึกการคัดกรองและมอบหมาย
            </Button>
          </div>
        </>
      )}
    </Form>
  );
}

/** ตัวเลือกหน่วยงาน */
export function deptOptions(departments: Option[]) {
  return departments.map((d) => ({ value: d.id, label: d.name }));
}
