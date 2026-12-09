"use client";

import { Form, Input } from "antd";

/** ช่องเหตุผลที่ยุติปัญหาไม่ได้ — แสดงและบังคับกรอกเมื่อเลือก outcome = UNRESOLVED (ใช้ภายใน antd Form) */
export function UnresolvedReasonField() {
  const form = Form.useFormInstance();
  const outcome = Form.useWatch("outcome", form);
  if (outcome !== "UNRESOLVED") return null;
  return (
    <Form.Item
      name="unresolvedReason"
      label="เหตุผลที่ยุติปัญหาไม่ได้"
      rules={[{ required: true, whitespace: true, message: "กรุณาระบุเหตุผลที่ยุติปัญหาไม่ได้" }]}
      extra="เช่น ต้องใช้งบประมาณหรืออำนาจตัดสินใจเกินระดับหน่วยงาน ต้องประสานหลายหน่วยงาน หรือรอปัจจัยภายนอก"
    >
      <Input.TextArea rows={3} maxLength={5000} />
    </Form.Item>
  );
}

/** แสดงเหตุผลที่ยุติปัญหาไม่ได้ */
export function UnresolvedReason({ reason, className = "" }: { reason: string | null | undefined; className?: string }) {
  if (!reason) return null;
  return (
    <div className={`rounded-lg border border-error-text/20 bg-error-text/5 px-3 py-2 text-sm ${className}`}>
      <div className="text-xs text-error-text">เหตุผลที่ยุติปัญหาไม่ได้</div>
      <div className="whitespace-pre-wrap text-ink">{reason}</div>
    </div>
  );
}
