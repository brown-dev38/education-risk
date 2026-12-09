"use client";

import { DatePicker, Form, Input, Modal, Row, Col, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { reviewRisk } from "@/actions/register";
import RiskBadge from "@/components/risk-badge";
import RiskScalePicker from "@/components/risk-scale-picker";
import type { RegisterRow } from "@/lib/queries";
import { REGISTER_STATUS } from "./risk-form-modal";

type Values = {
  measures: string;
  likelihood?: number;
  impact?: number;
  status: RegisterRow["status"];
  reviewDueAt?: Dayjs | null;
  note?: string;
};

/** ทบทวนรายการทะเบียนและออกมาตรการ (บันทึกเป็นประวัติแต่ละครั้ง) */
export default function ReviewModal({ open, row, onClose }: { open: boolean; row: RegisterRow; onClose: () => void }) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const l = Form.useWatch("likelihood", form);
  const i = Form.useWatch("impact", form);

  // เติมค่าปัจจุบันทุกครั้งที่เปิด
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue({
      likelihood: row.residualLikelihood ?? row.likelihood,
      impact: row.residualImpact ?? row.impact,
      status: row.status,
      reviewDueAt: row.reviewDueAt ? dayjs(row.reviewDueAt) : null,
    });
  }, [open, row, form]);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await reviewRisk({
        riskId: row.id,
        measures: v.measures,
        likelihood: v.likelihood ?? null,
        impact: v.impact ?? null,
        status: v.status,
        reviewDueAt: v.reviewDueAt ? v.reviewDueAt.endOf("day").toISOString() : null,
        note: v.note,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกการทบทวนและมาตรการแล้ว");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const before = row.residualScore ?? row.score;
  return (
    <Modal
      open={open}
      title={`ทบทวน / ออกมาตรการ · ${row.code}`}
      onCancel={onClose}
      onOk={onOk}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
      width={720}
    >
      <Form<Values> form={form} layout="vertical" requiredMark="optional" disabled={saving}>
        <Form.Item
          name="measures"
          label="มาตรการที่ออกครั้งนี้"
          rules={[{ required: true, whitespace: true, message: "กรุณาระบุมาตรการ" }]}
          extra="บันทึกเป็นประวัติการออกมาตรการ และต่อท้ายในช่องมาตรการเพิ่มเติมของรายการทะเบียน"
        >
          <Input.TextArea rows={4} maxLength={5000} placeholder="เช่น ตรวจสภาพรถก่อนออกเดินทางทุกครั้ง และจัดทำแผนสำรองการเดินทาง" />
        </Form.Item>
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name="likelihood" label="โอกาสเกิดคงเหลือ (หลังมาตรการ)">
              <RiskScalePicker kind="likelihood" />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="impact" label="ผลกระทบคงเหลือ (หลังมาตรการ)">
              <RiskScalePicker kind="impact" />
            </Form.Item>
          </Col>
        </Row>
        {l && i ? (
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            ระดับคงเหลือ <RiskBadge score={before} /> → <RiskBadge score={l * i} />
            {l * i === before && <span className="text-xs text-ink-muted">(คงเดิม)</span>}
          </div>
        ) : null}
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name="status" label="สถานะรายการ">
              <Select options={Object.entries(REGISTER_STATUS).map(([value, m]) => ({ value, label: m.label }))} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="reviewDueAt" label="ทบทวนครั้งถัดไป">
              <DatePicker format="D MMM BBBB" className="w-full" />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item name="note" label="หมายเหตุ">
          <Input.TextArea rows={2} maxLength={1000} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
