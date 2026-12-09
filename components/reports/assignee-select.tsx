"use client";

import { Form, Select } from "antd";
import { useEffect } from "react";

type Member = { id: number; name: string };
/** หน่วยงาน + ผู้ใช้ที่ใช้งานอยู่ในหน่วยงาน (จาก getFormOptions) */
export type DepartmentOption = { id: number; name: string; users?: Member[] };

/**
 * ช่อง "ผู้รับผิดชอบ (ไม่บังคับ)" — ใช้ใน Form ที่มีฟิลด์ departmentId
 * ตัวเลือกกรองตามหน่วยงานที่เลือก และตัดคนที่ไม่อยู่หน่วยงานใหม่ออกเมื่อเปลี่ยนหน่วยงาน
 */
export default function AssigneeSelect({
  departments,
  name = "assigneeIds",
  departmentField = "departmentId",
}: {
  departments: DepartmentOption[];
  name?: string;
  departmentField?: string;
}) {
  const form = Form.useFormInstance();
  const departmentId = Form.useWatch(departmentField, form) as number | undefined;
  const members = departments.find((d) => d.id === departmentId)?.users ?? [];

  useEffect(() => {
    const current = (form.getFieldValue(name) as number[] | undefined) ?? [];
    const allowed = new Set(members.map((m) => m.id));
    const kept = current.filter((id) => allowed.has(id));
    if (kept.length !== current.length) form.setFieldValue(name, kept);
    // ตรวจเฉพาะเมื่อเปลี่ยนหน่วยงาน
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [departmentId]);

  return (
    <Form.Item
      name={name}
      label="ผู้รับผิดชอบ (ไม่บังคับ)"
      extra={
        departmentId == null
          ? "เลือกหน่วยงานก่อน"
          : members.length === 0
            ? "หน่วยงานนี้ยังไม่มีผู้ใช้ในระบบ"
            : "ผู้ที่ระบุจะได้รับแจ้งเตือนส่วนตัว ทุกคนในหน่วยงานยังเห็นงานนี้ในเมนูงานของหน่วยงาน"
      }
    >
      <Select
        mode="multiple"
        allowClear
        disabled={departmentId == null || members.length === 0}
        placeholder="เลือกบุคคลในหน่วยงาน"
        options={members.map((m) => ({ value: m.id, label: m.name }))}
        showSearch={{ optionFilterProp: "label" }}
        maxCount={20}
      />
    </Form.Item>
  );
}
