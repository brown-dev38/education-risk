"use client";

import { Button, Checkbox, Col, DatePicker, Form, Input, Row, Select } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { recordDecision } from "@/actions/committee";

export type LinkedRegisterForDecision = {
  id: number;
  code: string;
  title: string;
  status: "ACTIVE" | "MONITORING" | "RETIRED";
  extraMeasures: string | null;
  indicators: string | null;
  reviewDueAt: Date | string | null;
  ownerDepartment: { name: string };
};

type Values = {
  summary: string;
  messageToReporter?: string;
  updateRegister?: boolean;
  regStatus?: "ACTIVE" | "MONITORING";
  extraMeasures?: string;
  indicators?: string;
  reviewDueAt?: Dayjs | null;
};

/** เลขานุการบันทึกมติของเรื่องในวาระ แล้วปิดเรื่อง (และอัปเดตมาตรการลงทะเบียนความเสี่ยงได้ในขั้นตอนเดียว) */
export default function DecisionRecordForm({
  reportId,
  meetingId,
  disabled,
  risk,
}: {
  reportId: number;
  meetingId: number;
  disabled: boolean;
  risk?: LinkedRegisterForDecision | null;
}) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const updateRegister = Form.useWatch("updateRegister", form);

  const onFinish = async (v: Values) => {
    setSaving(true);
    try {
      const res = await recordDecision({
        reportId,
        meetingId,
        summary: v.summary,
        messageToReporter: v.messageToReporter,
        registerUpdate:
          risk && v.updateRegister
            ? {
                status: v.regStatus ?? "MONITORING",
                extraMeasures: v.extraMeasures,
                indicators: v.indicators,
                reviewDueAt: v.reviewDueAt ? v.reviewDueAt.endOf("day").toISOString() : null,
              }
            : undefined,
      });
      if (!res.ok) return void toast.error(res.error);
      toast.success(risk && v.updateRegister ? "บันทึกมติ ปิดเรื่อง และอัปเดตทะเบียนแล้ว" : "บันทึกมติและปิดเรื่องแล้ว");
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
      disabled={saving || disabled}
      onFinish={onFinish}
      initialValues={{
        updateRegister: false,
        regStatus: "MONITORING",
        extraMeasures: risk?.extraMeasures ?? "",
        indicators: risk?.indicators ?? "",
        reviewDueAt: risk?.reviewDueAt ? dayjs(risk.reviewDueAt) : dayjs().add(90, "day"),
      }}
    >
      <Form.Item name="summary" label="มติที่ประชุม" rules={[{ required: true, message: "กรุณาสรุปมติ" }]}>
        <Input.TextArea rows={2} maxLength={5000} placeholder="เช่น รับทราบ ให้หน่วยงานติดตามผลในทะเบียนความเสี่ยงทุกภาคการศึกษา" />
      </Form.Item>
      <Form.Item name="messageToReporter" label="ข้อความแจ้งผู้รายงาน">
        <Input.TextArea rows={1} maxLength={500} />
      </Form.Item>

      {risk && risk.status !== "RETIRED" && (
        <div className="mb-4 rounded-xl border border-line bg-mint/40 p-3">
          <Form.Item name="updateRegister" valuePropName="checked" className="mb-0!">
            <Checkbox>
              อัปเดตมาตรการและการติดตามในทะเบียนความเสี่ยง{" "}
              <span className="font-medium text-green-dark">
                {risk.code} · {risk.ownerDepartment.name}
              </span>
            </Checkbox>
          </Form.Item>
          {updateRegister && (
            <div className="mt-3">
              <Row gutter={12}>
                <Col xs={24} md={12}>
                  <Form.Item name="regStatus" label="สถานะทะเบียนหลังมติ">
                    <Select
                      options={[
                        { value: "MONITORING", label: "เฝ้าติดตาม (ตามมติกรรมการ)" },
                        { value: "ACTIVE", label: "ใช้งาน" },
                      ]}
                    />
                  </Form.Item>
                </Col>
                <Col xs={24} md={12}>
                  <Form.Item name="reviewDueAt" label="กำหนดทบทวน">
                    <DatePicker format="D MMM BBBB" className="w-full" />
                  </Form.Item>
                </Col>
              </Row>
              <Form.Item name="extraMeasures" label="มาตรการเพิ่มเติมตามมติ">
                <Input.TextArea rows={2} maxLength={5000} placeholder="มาตรการป้องกันการเกิดซ้ำที่คณะกรรมการกำหนด" />
              </Form.Item>
              <Form.Item name="indicators" label="ตัวชี้วัดหรือวิธีติดตาม" className="mb-0!">
                <Input.TextArea rows={2} maxLength={5000} placeholder="เช่น จำนวนเหตุการณ์ซ้ำต่อภาคการศึกษา, ผลการตรวจประเมิน" />
              </Form.Item>
            </div>
          )}
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        {disabled && <span className="text-xs text-ink-muted">import รายงานการประชุมก่อน</span>}
        <Button type="primary" htmlType="submit" loading={saving}>
          บันทึกมติและปิดเรื่อง
        </Button>
      </div>
    </Form>
  );
}
