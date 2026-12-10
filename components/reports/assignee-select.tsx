"use client";

import { Form, Select } from "antd";
import { useEffect, useRef } from "react";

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
  locked,
  current = [],
}: {
  departments: DepartmentOption[];
  name?: string;
  departmentField?: string;
  /** ข้อความเหตุที่แก้ไม่ได้ (ล็อกช่อง แต่ยังแสดงค่าเดิม) */
  locked?: string | null;
  /** ผู้รับผิดชอบเดิมของเรื่อง (แสดงชื่อได้แม้ย้ายออกจากหน่วยงานแล้ว) */
  current?: Member[];
}) {
  const form = Form.useFormInstance();
  const departmentId = Form.useWatch(departmentField, form) as number | undefined;
  const members = departments.find((d) => d.id === departmentId)?.users ?? [];

  // ตัดผู้รับผิดชอบเฉพาะเมื่อผู้ใช้ "เปลี่ยน" หน่วยงาน (มีค่าเดิมแล้วเปลี่ยนเป็นค่าอื่น)
  // ไม่ตัดตอนเปิดฟอร์มแก้ไข: ช่องนี้อาจ mount หลังฟอร์มใส่ค่าเดิม ขณะ useWatch ยังเป็น undefined
  // ถ้าตัดตอนนั้นจะล้างผู้รับผิดชอบเดิมทิ้ง (บั๊ค: แก้ไขการคัดกรองแล้วไม่แสดงค่าเดิม)
  const prevDept = useRef(departmentId);
  useEffect(() => {
    const prev = prevDept.current;
    prevDept.current = departmentId;
    if (prev === undefined || prev === departmentId) return;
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
        locked
          ? locked
          : departmentId == null
          ? "เลือกหน่วยงานก่อน"
          : members.length === 0
            ? "หน่วยงานนี้ยังไม่มีผู้ใช้ในระบบ"
            : "ผู้ที่ระบุจะได้รับแจ้งเตือนส่วนตัว ทุกคนในหน่วยงานยังเห็นงานนี้ในเมนูงานของหน่วยงาน"
      }
    >
      <Select
        mode="multiple"
        allowClear
        disabled={!!locked || departmentId == null || members.length === 0}
        placeholder="เลือกบุคคลในหน่วยงาน"
        options={[
          ...members.map((m) => ({ value: m.id, label: m.name })),
          ...current.filter((c) => !members.some((m) => m.id === c.id)).map((c) => ({ value: c.id, label: `${c.name} (ไม่อยู่หน่วยงานนี้แล้ว)` })),
        ]}
        showSearch={{ optionFilterProp: "label" }}
        maxCount={20}
      />
    </Form.Item>
  );
}
