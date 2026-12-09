"use client";

import { Button, Card, Descriptions, Form, Input } from "antd";
import { KeyRound, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { changePassword, updateProfile } from "@/actions/profile";
import StatusBadge from "@/components/status-badge";
import { ROLE_META } from "@/lib/constants";
import type { Role } from "@/lib/workflow";

type ProfileUser = { name: string; email: string; roles: Role[]; departmentName: string | null };

export default function ProfileView({ user }: { user: ProfileUser }) {
  return (
    <div className="flex flex-col gap-5">
      <AccountCard user={user} />
      <PasswordCard />
    </div>
  );
}

function AccountCard({ user }: { user: ProfileUser }) {
  const [form] = Form.useForm<{ name: string }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onFinish = async (v: { name: string }) => {
    setSaving(true);
    try {
      const res = await updateProfile({ name: v.name });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกชื่อแล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="ข้อมูลบัญชี">
      <Descriptions
        column={1}
        size="small"
        className="mb-4"
        items={[
          { key: "email", label: "อีเมล (ใช้เข้าสู่ระบบ)", children: user.email },
          { key: "dept", label: "หน่วยงาน", children: user.departmentName ?? <span className="text-ink-muted">ไม่สังกัดหน่วยงาน</span> },
          {
            key: "roles",
            label: "สิทธิ์",
            children: (
              <span className="flex flex-wrap gap-1">
                {user.roles.map((r) => (
                  <StatusBadge key={r} tone={ROLE_META[r].tone}>
                    {ROLE_META[r].label}
                  </StatusBadge>
                ))}
              </span>
            ),
          },
        ]}
      />
      <Form form={form} layout="vertical" initialValues={{ name: user.name }} onFinish={onFinish} disabled={saving}>
        <Form.Item name="name" label="ชื่อ-สกุล" rules={[{ required: true, whitespace: true, message: "กรุณาระบุชื่อ-สกุล" }]}>
          <Input maxLength={191} />
        </Form.Item>
        <div className="flex justify-end">
          <Button type="primary" htmlType="submit" icon={<Save size={15} />} loading={saving}>
            บันทึก
          </Button>
        </div>
      </Form>
    </Card>
  );
}

type PasswordValues = { current: string; next: string; confirm: string };

function PasswordCard() {
  const [form] = Form.useForm<PasswordValues>();
  const [saving, setSaving] = useState(false);

  const onFinish = async (v: PasswordValues) => {
    setSaving(true);
    try {
      const res = await changePassword({ current: v.current, next: v.next });
      if (!res.ok) return void toast.error(res.error);
      toast.success("เปลี่ยนรหัสผ่านแล้ว ใช้รหัสใหม่ในการเข้าสู่ระบบครั้งถัดไป");
      form.resetFields();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="เปลี่ยนรหัสผ่าน">
      <Form<PasswordValues> form={form} layout="vertical" onFinish={onFinish} disabled={saving} autoComplete="off">
        <Form.Item name="current" label="รหัสผ่านปัจจุบัน" rules={[{ required: true, message: "กรุณาระบุรหัสผ่านปัจจุบัน" }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item
          name="next"
          label="รหัสผ่านใหม่"
          rules={[
            { required: true, message: "กรุณาระบุรหัสผ่านใหม่" },
            { min: 8, message: "อย่างน้อย 8 ตัวอักษร" },
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item
          name="confirm"
          label="ยืนยันรหัสผ่านใหม่"
          dependencies={["next"]}
          rules={[
            { required: true, message: "กรุณายืนยันรหัสผ่านใหม่" },
            ({ getFieldValue }) => ({
              validator: (_, value) =>
                !value || value === getFieldValue("next") ? Promise.resolve() : Promise.reject(new Error("รหัสผ่านไม่ตรงกัน")),
            }),
          ]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <div className="flex justify-end">
          <Button type="primary" htmlType="submit" icon={<KeyRound size={15} />} loading={saving}>
            เปลี่ยนรหัสผ่าน
          </Button>
        </div>
      </Form>
    </Card>
  );
}
