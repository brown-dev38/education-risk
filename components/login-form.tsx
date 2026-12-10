"use client";

import { Alert, Button, Form, Input } from "antd";
import { Lock, Mail } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { useState } from "react";

type Values = { email: string; password: string };

/** กัน open redirect: รับเฉพาะ path ภายในเว็บ */
function safeCallback(url: string | null) {
  return url && url.startsWith("/") && !url.startsWith("//") ? url : "/dashboard";
}

export default function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const onFinish = async (values: Values) => {
    setLoading(true);
    setError(null);
    const res = await signIn("credentials", { ...values, redirect: false });
    setLoading(false);
    if (!res || res.error) {
      setError(
        res?.error === "RATE_LIMITED"
          ? "เข้าสู่ระบบผิดหลายครั้งเกินไป กรุณารอประมาณ 15 นาทีแล้วลองใหม่"
          : "อีเมลหรือรหัสผ่านไม่ถูกต้อง",
      );
      return;
    }
    router.replace(safeCallback(params.get("callbackUrl")));
    router.refresh();
  };

  return (
    <Form<Values> layout="vertical" requiredMark={false} onFinish={onFinish} disabled={loading}>
      {error && <Alert type="error" showIcon title={error} className="mb-4!" />}
      <Form.Item name="email" label="อีเมล" rules={[{ required: true, message: "กรุณากรอกอีเมล" }]}>
        <Input prefix={<Mail size={16} className="text-ink-muted" />} autoComplete="username" autoFocus />
      </Form.Item>
      <Form.Item name="password" label="รหัสผ่าน" rules={[{ required: true, message: "กรุณากรอกรหัสผ่าน" }]}>
        <Input.Password prefix={<Lock size={16} className="text-ink-muted" />} autoComplete="current-password" />
      </Form.Item>
      <Button type="primary" htmlType="submit" block size="large" loading={loading} className="mt-2">
        เข้าสู่ระบบ
      </Button>
    </Form>
  );
}
