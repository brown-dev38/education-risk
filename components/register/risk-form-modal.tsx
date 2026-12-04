"use client";

import { Col, Form, Input, Modal, Row, Select } from "antd";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { createRisk, updateRisk, type RiskInput } from "@/actions/register";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import type { RegisterRow } from "@/lib/queries";

type Option = { id: number; name: string };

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
}: {
  open: boolean;
  onClose: () => void;
  initial?: RegisterRow;
  categories: (Option & { departmentId?: number | null })[];
  departments: Option[];
}) {
  const [form] = Form.useForm<RiskInput>();
  // เลือกหมวดแล้ว เติมหน่วยงานเจ้าของตามหมวด ถ้ายังไม่ได้เลือก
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

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = initial ? await updateRisk(initial.id, v) : await createRisk(v);
      if (!res.ok) return void toast.error(res.error);
      toast.success(initial ? "บันทึกการแก้ไขแล้ว" : "เพิ่มรายการทะเบียนแล้ว");
      onClose();
      form.resetFields();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={initial ? `แก้ไข ${initial.code}` : "เพิ่มรายการทะเบียนความเสี่ยง"}
      onCancel={onClose}
      onOk={onOk}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      width={720}
      destroyOnHidden
    >
      <Form<RiskInput>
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
                ownerDepartmentId: initial.ownerDepartmentId,
                likelihood: initial.likelihood,
                impact: initial.impact,
                controls: initial.controls ?? "",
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
            <Form.Item name="categoryId" label="หมวดหมู่" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select options={categories.map((c) => ({ value: c.id, label: c.name }))} onChange={onCategoryChange} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="ownerDepartmentId" label="หน่วยงานเจ้าของ" rules={[{ required: true, message: "กรุณาเลือก" }]}>
              <Select showSearch={{ optionFilterProp: "label" }} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
            </Form.Item>
          </Col>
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
            ระดับปัจจุบัน <RiskBadge score={likelihood * impact} />
          </div>
        ) : null}
        <Form.Item name="controls" label="มาตรการควบคุมที่มีอยู่">
          <Input.TextArea rows={2} maxLength={5000} />
        </Form.Item>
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
