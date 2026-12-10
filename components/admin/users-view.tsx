"use client";

import { Button, Card, Form, Input, Modal, Popconfirm, Select, Switch, Table } from "antd";
import type { TableColumnsType } from "antd";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import toast from "react-hot-toast";
import { deleteUser, saveUser, type UserInput } from "@/actions/users";
import PageHeader from "@/components/page-header";
import StatusBadge from "@/components/status-badge";
import { ALL_ROLES, ROLE_META } from "@/lib/constants";
import type { Role } from "@/lib/workflow";
import { tablePagination } from "@/lib/table";

type Row = { id: number; email: string; name: string; role: Role; departmentId: number | null; department: string | null; active: boolean };

export default function UsersView({ users, departments, meId }: { users: Row[]; departments: { id: number; name: string }[]; meId: number }) {
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [q, setQ] = useState("");
  const router = useRouter();
  const [deleting, startDelete] = useTransition();

  const remove = (u: Row) =>
    startDelete(async () => {
      const res = await deleteUser(u.id);
      if (!res.ok) return void toast.error(res.error, { duration: 6000 });
      toast.success(`ลบ ${u.name} แล้ว`);
      router.refresh();
    });
  const filtered = useMemo(
    () => users.filter((u) => !q || `${u.name} ${u.email} ${u.department ?? ""}`.toLowerCase().includes(q.toLowerCase())),
    [users, q],
  );

  const columns: TableColumnsType<Row> = [
    {
      title: "ชื่อ",
      dataIndex: "name",
      render: (n: string, u) => (
        <div>
          <div className="font-medium text-ink">{n}</div>
          <div className="text-xs text-ink-muted">{u.email}</div>
        </div>
      ),
    },
    {
      title: "บทบาท",
      dataIndex: "role",
      width: 150,
      filters: ALL_ROLES.map((r) => ({ text: ROLE_META[r].label, value: r })),
      onFilter: (v, u) => u.role === v,
      render: (r: Role) => <StatusBadge tone={ROLE_META[r].tone}>{ROLE_META[r].label}</StatusBadge>,
    },
    { title: "หน่วยงาน", dataIndex: "department", width: 220, render: (d: string | null) => d ?? <span className="text-ink-muted">—</span> },
    {
      title: "สถานะ",
      dataIndex: "active",
      width: 110,
      render: (a: boolean) => <StatusBadge tone={a ? "success" : "error"}>{a ? "ใช้งาน" : "ปิดใช้งาน"}</StatusBadge>,
    },
    {
      title: "",
      key: "actions",
      width: 130,
      render: (_, u) => (
        <span className="flex gap-1">
          <Button size="small" onClick={() => setEditing(u)}>
            แก้ไข
          </Button>
          {u.id !== meId && (
            <Popconfirm
              title={`ลบ ${u.name}?`}
              description="ลบได้เฉพาะบัญชีที่ยังไม่มีประวัติในระบบ ถ้ามีประวัติให้ปิดใช้งานแทน"
              okText="ลบ"
              okButtonProps={{ danger: true }}
              cancelText="ยกเลิก"
              onConfirm={() => remove(u)}
            >
              <Button size="small" danger type="text" icon={<Trash2 size={14} />} loading={deleting} aria-label={`ลบ ${u.name}`} />
            </Popconfirm>
          )}
        </span>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-300">
      <PageHeader
        title="ผู้ใช้งาน"
        description={`${users.filter((u) => u.active).length} บัญชีที่ใช้งาน · ${ALL_ROLES.map((r) => `${ROLE_META[r].label}: ${ROLE_META[r].description}`).join(" · ")}`}
        extra={
          <Button type="primary" icon={<Plus size={16} />} onClick={() => setEditing("new")}>
            เพิ่มผู้ใช้
          </Button>
        }
      />
      <Card styles={{ body: { padding: 0 } }}>
        <div className="p-4">
          <Input.Search allowClear placeholder="ค้นหาชื่อ อีเมล หน่วยงาน" onChange={(e) => setQ(e.target.value)} className="w-full! sm:w-80!" />
        </div>
        <Table<Row>
          rowKey="id"
          columns={columns}
          dataSource={filtered}
          pagination={tablePagination(filtered.length)}
          rowClassName={(u) => (u.active ? "" : "opacity-60")}
          scroll={{ x: 700 }}
        />
      </Card>
      {editing && (
        <UserModal
          key={editing === "new" ? "new" : editing.id}
          row={editing === "new" ? null : editing}
          isSelf={editing !== "new" && editing.id === meId}
          departments={departments}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function UserModal({
  row,
  isSelf,
  departments,
  onClose,
}: {
  row: Row | null;
  isSelf: boolean;
  departments: { id: number; name: string }[];
  onClose: () => void;
}) {
  const [form] = Form.useForm<UserInput>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await saveUser(row?.id ?? null, { ...v, departmentId: v.departmentId ?? null });
      if (!res.ok) return void toast.error(res.error);
      toast.success(
        res.unassigned
          ? `บันทึกแล้ว · ถอดออกจากผู้รับผิดชอบงานที่ยังไม่ปิดของหน่วยงานเดิม ${res.unassigned} เรื่อง (แจ้งเลขานุการแล้ว)`
          : row
            ? "บันทึกแล้ว"
            : "เพิ่มผู้ใช้แล้ว",
        { duration: res.unassigned ? 6000 : 3000 },
      );
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title={row ? `แก้ไข ${row.name}` : "เพิ่มผู้ใช้"} onCancel={onClose} onOk={onOk} okText="บันทึก" cancelText="ยกเลิก" confirmLoading={saving}>
      <Form<UserInput>
        form={form}
        layout="vertical"
        requiredMark="optional"
        initialValues={row ? { ...row, password: "" } : { role: "USER", active: true }}
      >
        <Form.Item name="name" label="ชื่อ-สกุล" rules={[{ required: true, message: "กรุณาระบุชื่อ" }]}>
          <Input maxLength={191} />
        </Form.Item>
        <Form.Item name="email" label="อีเมล (ใช้เข้าสู่ระบบ)" rules={[{ required: true, type: "email", message: "อีเมลไม่ถูกต้อง" }]}>
          <Input maxLength={191} autoComplete="off" />
        </Form.Item>
        <Form.Item name="role" label="บทบาท" rules={[{ required: true }]} extra={isSelf ? "เปลี่ยนบทบาทของตัวเองไม่ได้" : undefined}>
          <Select
            disabled={isSelf}
            options={ALL_ROLES.map((r) => ({ value: r, label: `${ROLE_META[r].label} — ${ROLE_META[r].description}` }))}
          />
        </Form.Item>
        <Form.Item name="departmentId" label="หน่วยงาน">
          <Select allowClear showSearch={{ optionFilterProp: "label" }} options={departments.map((d) => ({ value: d.id, label: d.name }))} />
        </Form.Item>
        <Form.Item
          name="password"
          label={row ? "รหัสผ่านใหม่ (เว้นว่าง = ไม่เปลี่ยน)" : "รหัสผ่าน"}
          rules={[{ required: !row, message: "กรุณาตั้งรหัสผ่าน" }, { min: 8, message: "อย่างน้อย 8 ตัวอักษร" }]}
        >
          <Input.Password autoComplete="new-password" />
        </Form.Item>
        <Form.Item name="active" label="ใช้งาน" valuePropName="checked">
          <Switch disabled={isSelf} />
        </Form.Item>
      </Form>
    </Modal>
  );
}
