"use client";

import { Button, DatePicker, Form, Input, Modal } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { updateMeeting } from "@/actions/committee";

type Values = { meetingNo: string; meetingDate: Dayjs };

/** แก้ครั้งที่ / วันเวลาประชุม (เลขานุการ, ADMIN) */
export default function EditMeetingButton({ meeting }: { meeting: { id: number; meetingNo: string; meetingDate: string | Date } }) {
  const [form] = Form.useForm<Values>();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  // ใส่ข้อมูลล่าสุดลงฟอร์มทุกครั้งที่เปิด (form instance อยู่ข้ามการเปิดแต่ละครั้ง)
  useEffect(() => {
    if (open) form.setFieldsValue({ meetingNo: meeting.meetingNo, meetingDate: dayjs(meeting.meetingDate) });
  }, [open, form, meeting.meetingNo, meeting.meetingDate]);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await updateMeeting({ meetingId: meeting.id, meetingNo: v.meetingNo, meetingDate: v.meetingDate.toISOString() });
      if (!res.ok) return void toast.error(res.error);
      toast.success("แก้ไขการประชุมแล้ว");
      setOpen(false);
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button icon={<Pencil size={15} />} onClick={() => setOpen(true)}>
        แก้ไขการประชุม
      </Button>
      <Modal
        open={open}
        title="แก้ไขการประชุม"
        onCancel={() => setOpen(false)}
        onOk={onOk}
        okText="บันทึก"
        cancelText="ยกเลิก"
        confirmLoading={saving}
        destroyOnHidden
      >
        <Form<Values>
          form={form}
          layout="vertical"
          preserve={false}
          initialValues={{ meetingNo: meeting.meetingNo, meetingDate: dayjs(meeting.meetingDate) }}
        >
          <Form.Item name="meetingNo" label="ครั้งที่ประชุม" rules={[{ required: true, whitespace: true, message: "กรุณาระบุ" }]}>
            <Input maxLength={100} />
          </Form.Item>
          <Form.Item
            name="meetingDate"
            label="วันและเวลาประชุม"
            rules={[{ required: true, message: "กรุณาระบุ" }]}
            extra="มติที่บันทึกแล้วในการประชุมนี้จะใช้วันที่ใหม่ด้วย"
          >
            <DatePicker showTime={{ format: "HH:mm" }} format="D MMM BBBB HH:mm" className="w-full" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
