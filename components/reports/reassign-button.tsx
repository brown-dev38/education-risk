"use client";

import { Button, DatePicker, Form, Input, Modal, Select } from "antd";
import type { Dayjs } from "dayjs";
import { ArrowLeftRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { reassignDepartment } from "@/actions/reports";
import AssigneeSelect, { type DepartmentOption } from "./assignee-select";
import { deptOptions } from "./screening-form";

type Values = { departmentId: number; assigneeIds?: number[]; dueDate?: Dayjs; reason: string };

/** ผู้คัดกรองเปลี่ยนหน่วยงานรับผิดชอบ (ระหว่างหน่วยงานดำเนินการ) */
export default function ReassignButton({
  reportId,
  currentDepartmentId,
  departments,
}: {
  reportId: number;
  currentDepartmentId: number | null;
  departments: DepartmentOption[];
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<Values>();
  const router = useRouter();

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await reassignDepartment({ reportId, departmentId: v.departmentId, assigneeIds: v.assigneeIds ?? [], reason: v.reason, dueDate: v.dueDate?.endOf("day").toISOString() });
      if (!res.ok) return void toast.error(res.error);
      toast.success("เปลี่ยนหน่วยงานแล้ว แจ้งหน่วยงานใหม่แล้ว");
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button size="small" icon={<ArrowLeftRight size={14} />} onClick={() => setOpen(true)}>
        เปลี่ยนหน่วยงาน
      </Button>
      <Modal open={open} title="เปลี่ยนหน่วยงานรับผิดชอบ" onCancel={() => setOpen(false)} onOk={onOk} okText="เปลี่ยน" cancelText="ยกเลิก" confirmLoading={saving} destroyOnHidden>
        <p className="mt-0 text-sm text-ink-muted">ผลประเมินเบื้องต้นและทะเบียนคงเดิม · ผู้รับผิดชอบเดิมจะถูกแทนที่ด้วยรายชื่อใหม่</p>
        <Form<Values> form={form} layout="vertical" requiredMark="optional" preserve={false}>
          <Form.Item name="departmentId" label="หน่วยงานใหม่" rules={[{ required: true, message: "กรุณาเลือกหน่วยงาน" }]}>
            <Select
              showSearch={{ optionFilterProp: "label" }}
              options={deptOptions(departments.filter((d) => d.id !== currentDepartmentId))}
            />
          </Form.Item>
          <AssigneeSelect departments={departments} />
          <Form.Item name="dueDate" label="กำหนดเสร็จใหม่" extra="เว้นว่าง = ใช้วันเดิม">
            <DatePicker format="D MMM BBBB" className="w-full" />
          </Form.Item>
          <Form.Item name="reason" label="เหตุผล" rules={[{ required: true, message: "กรุณาระบุเหตุผล" }]}>
            <Input.TextArea rows={2} maxLength={1000} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
