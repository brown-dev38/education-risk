"use client";

import { AutoComplete, Button, Col, DatePicker, Divider, Form, Input, Modal, Row, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { createRisk, updateRisk, type RiskInput } from "@/actions/register";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import { LOOKUP_META, type LookupItem } from "@/lib/lookups";
import type { RegisterRow } from "@/lib/queries";

type Option = { id: number; name: string };
type FormValues = Omit<RiskInput, "reviewDueAt"> & { reviewDueAt?: Dayjs | null };

export const REGISTER_STATUS: Record<RegisterRow["status"], { label: string; tone: "success" | "warning" | "neutral" }> = {
  ACTIVE: { label: "ใช้งาน", tone: "success" },
  MONITORING: { label: "เฝ้าติดตาม", tone: "warning" },
  RETIRED: { label: "เลิกใช้", tone: "neutral" },
};

/** เพิ่ม / แก้ไขรายการทะเบียน (เลขานุการ) */
export default function RiskFormModal({
  open,
  onClose,
  initial,
  categories,
  departments,
  programs = [],
}: {
  open: boolean;
  onClose: () => void;
  initial?: RegisterRow;
  categories: (Option & { departmentId?: number | null })[];
  departments: Option[];
  /** ตัวเลือกหลักสูตรจากหน้าตั้งค่า (พิมพ์เองได้) */
  programs?: LookupItem[];
}) {
  const [form] = Form.useForm<FormValues>();
  // เลือกหมวดแล้ว เติมหน่วยงานรับผิดชอบตามหมวด ถ้ายังไม่ได้เลือก
  const onCategoryChange = (id: number) => {
    const dept = categories.find((c) => c.id === id)?.departmentId;
    if (dept != null && departments.some((d) => d.id === dept) && !form.getFieldValue("ownerDepartmentId")) {
      form.setFieldValue("ownerDepartmentId", dept);
    }
  };
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const likelihood = Form.useWatch("likelihood", form);
  const impact = Form.useWatch("impact", form);
  const residualLikelihood = Form.useWatch("residualLikelihood", form);
  const residualImpact = Form.useWatch("residualImpact", form);

  const onOk = async () => {
    const v = await form.validateFields();
    const input: RiskInput = {
      ...v,
      residualLikelihood: v.residualLikelihood ?? null,
      residualImpact: v.residualImpact ?? null,
      reviewDueAt: v.reviewDueAt ? v.reviewDueAt.endOf("day").toISOString() : null,
    };
    setSaving(true);
    try {
      const res = initial ? await updateRisk(initial.id, input) : await createRisk(input);
      if (!res.ok) return void toast.error(res.error);
      toast.success(initial ? "บันทึกการแก้ไขแล้ว" : "เพิ่มรายการทะเบียนแล้ว");
      onClose();
      form.resetFields();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  // โอกาสเกิด/ผลกระทบคงเหลือ ไม่บังคับ แต่ถ้าระบุต้องระบุทั้งคู่
  const pairRule = (other: "residualLikelihood" | "residualImpact") => ({
    validator: (_: unknown, value?: number | null) =>
      value == null && form.getFieldValue(other) != null ? Promise.reject(new Error("กรุณาระบุให้ครบทั้งคู่")) : Promise.resolve(),
  });

  return (
    <Modal
      open={open}
      title={initial ? `แก้ไข / ทบทวน ${initial.code}` : "เพิ่มรายการทะเบียนความเสี่ยง"}
      onCancel={onClose}
      onOk={onOk}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      width={760}
      destroyOnHidden
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        requiredMark="optional"
        preserve={false}
        initialValues={
          initial
            ? {
                title: initial.title,
                description: initial.description,
                categoryId: initial.categoryId,
                program: initial.program ?? undefined,
                ownerDepartmentId: initial.ownerDepartmentId,
                riskNature: initial.riskNature ?? "",
                likelihood: initial.likelihood,
                impact: initial.impact,
                controls: initial.controls ?? "",
                extraMeasures: initial.extraMeasures ?? "",
                indicators: initial.indicators ?? "",
                reviewDueAt: initial.reviewDueAt ? dayjs(initial.reviewDueAt) : null,
                residualLikelihood: initial.residualLikelihood ?? undefined,
                residualImpact: initial.residualImpact ?? undefined,
                status: initial.status,
              }
            : { status: "ACTIVE" }
        }
      >
        <Form.Item name="title" label="ชื่อความเสี่ยง" rules={[{ required: true, message: "กรุณาระบุ" }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="description" label="รายละเอียด" rules={[{ required: true, message: "กรุณาระบุ" }]}>
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name="categoryId" label="หมวดความเสี่ยงหลัก" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select options={categories.map((c) => ({ value: c.id, label: c.name }))} onChange={onCategoryChange} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="program" label={LOOKUP_META.PROGRAM.label}>
              <AutoComplete
                allowClear
                placeholder={LOOKUP_META.PROGRAM.placeholder}
                maxLength={191}
                options={programs.filter((o) => o.active).map((o) => ({ value: o.name }))}
                showSearch={{
                  filterOption: (input, option) => String(option?.value ?? "").toLowerCase().includes(input.trim().toLowerCase()),
                }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="ownerDepartmentId" label="หน่วยงานรับผิดชอบ" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select showSearch={{ optionFilterProp: "label" }} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="reviewDueAt" label="กำหนดทบทวน (วันที่)">
              <DatePicker format="D MMM BBBB" className="w-full" placeholder="เลือกวันที่" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="riskNature" label="ลักษณะความเสี่ยงและผลกระทบที่อาจเกิด">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>

        <Divider titlePlacement="start" className="mt-0!">
          ระดับก่อนมาตรการ
        </Divider>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name="likelihood" label="โอกาสเกิด" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <RiskScalePicker kind="likelihood" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="impact" label="ผลกระทบ" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <RiskScalePicker kind="impact" />
            </Form.Item>
          </Col>
        </Row>
        {likelihood && impact ? (
          <div className="-mt-2 mb-4 text-sm">
            ระดับก่อนมาตรการ <RiskBadge score={likelihood * impact} />
          </div>
        ) : null}
        <Form.Item name="controls" label="มาตรการควบคุมที่มีอยู่">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
        <Form.Item name="extraMeasures" label="มาตรการเพิ่มเติม">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
        <Form.Item name="indicators" label="ตัวชี้วัดหรือวิธีติดตาม">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>

        <Divider titlePlacement="start">ระดับคงเหลือหลังประเมินหรือทบทวน</Divider>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item
              name="residualLikelihood"
              label="โอกาสเกิดคงเหลือ"
              dependencies={["residualImpact"]}
              rules={[pairRule("residualImpact")]}
            >
              <RiskScalePicker kind="likelihood" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item
              name="residualImpact"
              label="ผลกระทบคงเหลือ"
              dependencies={["residualLikelihood"]}
              rules={[pairRule("residualLikelihood")]}
            >
              <RiskScalePicker kind="impact" />
            </Form.Item>
          </Col>
        </Row>
        <div className="-mt-2 mb-4 flex items-center gap-2 text-sm">
          {residualLikelihood && residualImpact ? (
            <>
              ระดับคงเหลือ <RiskBadge score={residualLikelihood * residualImpact} />
            </>
          ) : (
            <span className="text-ink-muted">ไม่บังคับ ระบุหลังประเมินหรือทบทวนผลของมาตรการ</span>
          )}
          {(residualLikelihood != null || residualImpact != null) && (
            <Button
              size="small"
              type="link"
              onClick={() => form.setFieldsValue({ residualLikelihood: undefined, residualImpact: undefined })}
            >
              ล้างค่า
            </Button>
          )}
        </div>

        {initial && (
          <Form.Item name="status" label="สถานะ">
            <Select
              options={(Object.keys(REGISTER_STATUS) as RegisterRow["status"][]).map((s) => ({
                value: s,
                label: REGISTER_STATUS[s].label,
              }))}
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
}
