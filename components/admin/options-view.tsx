"use client";

import { Alert, Button, Card, Col, Form, Input, InputNumber, Modal, Popconfirm, Row, Select, Switch, Table, Tabs } from "antd";
import type { TableColumnsType } from "antd";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { deleteOption, moveOption, saveOption, type OptionKind } from "@/actions/lookups";
import { saveRiskSettings } from "@/actions/settings";
import PageHeader from "@/components/page-header";
import StatusBadge from "@/components/status-badge";
import { LOOKUP_KINDS, LOOKUP_META, TEXT_KINDS, type OptionTab } from "@/lib/lookups";
import { SETTING_LIMITS, type RiskSettings } from "@/lib/risk";

/** departmentId: เฉพาะหมวดหมู่ = หน่วยงานรับผิดชอบตั้งต้น */
export type OptionRow = { id: number; name: string; active: boolean; used: number; departmentId?: number | null };

type DeptOption = { value: number; label: string };

/** ตัวเลือกหน่วยงาน: ที่ใช้งานอยู่ + ค่าเดิมของหมวด (ถ้าหน่วยงานถูกปิดใช้งานภายหลัง) */
function deptOptions(departments: OptionRow[], current?: number | null): DeptOption[] {
  return departments
    .filter((d) => d.active || d.id === current)
    .map((d) => ({ value: d.id, label: d.active ? d.name : `${d.name} (ปิดใช้งาน)` }));
}

const KIND_META: Record<OptionKind, { label: string; example: string; hint: string }> = {
  CATEGORY: {
    label: "หมวดหมู่งาน",
    example: "เช่น หลักสูตรและการจัดการเรียนการสอน",
    hint: "ผู้รายงานต้องเลือก 1 หมวดหมู่ · หน่วยงานรับผิดชอบของหมวดจะถูกเลือกให้อัตโนมัติตอนคัดกรอง (เลขานุการเปลี่ยนได้) · ลบได้เฉพาะหมวดที่ยังไม่มีเรื่องหรือรายการทะเบียนใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน",
  },
  DEPARTMENT: {
    label: "หน่วยงาน",
    example: "เช่น ภาควิชาอายุรศาสตร์, งานบริการการศึกษา",
    hint: "หน่วยงานรับผิดชอบที่เลขานุการมอบหมายให้แก้ไข เจ้าของรายการทะเบียน และสังกัดของผู้ใช้ (คนละรายการกับ หน่วยงานหรือแหล่งฝึก ที่เกิดเหตุ) · ลบได้เฉพาะหน่วยงานที่ยังไม่มีเรื่อง ทะเบียน หรือผู้ใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน",
  },
  ...(Object.fromEntries(
    LOOKUP_KINDS.map((k) => [
      k,
      {
        label: LOOKUP_META[k].label,
        example: LOOKUP_META[k].example,
        hint:
          k === "YEAR_LEVEL"
            ? "ผู้รายงานเลือกได้หลายชั้นปี (เลือกจากรายการนี้เท่านั้น) · ลบได้เฉพาะชั้นปีที่ยังไม่มีเรื่องใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน"
            : "เป็นตัวเลือกช่วยกรอก ผู้รายงานพิมพ์ค่าอื่นเองได้ · เรื่องเก็บเป็นข้อความ การลบหรือแก้ชื่อรายการจึงไม่เปลี่ยนข้อมูลในเรื่องเก่า",
      },
    ]),
  ) as Record<(typeof LOOKUP_KINDS)[number], { label: string; example: string; hint: string }>),
};

/** ช่องที่ผู้รายงานพิมพ์เองได้ (เรื่องเก็บเป็นข้อความ ไม่ผูกกับรายการ) */
const isTextKind = (k: OptionKind) => (TEXT_KINDS as readonly string[]).includes(k);

const KINDS: OptionKind[] = ["CATEGORY", "DEPARTMENT", ...LOOKUP_KINDS];

export default function OptionsView({
  options,
  settings,
  tab,
}: {
  options: Record<OptionKind, OptionRow[]>;
  settings: RiskSettings;
  tab: OptionTab;
}) {
  const router = useRouter();
  const [active, setActive] = useState<OptionTab>(tab);

  return (
    <div className="mx-auto max-w-300">
      <PageHeader title="ตั้งค่าข้อมูลพื้นฐาน" description="ตัวเลือกในแบบฟอร์มรายงานเหตุการณ์ และเกณฑ์การนำเรื่องเข้าคณะกรรมการ" />
      <Card styles={{ body: { paddingTop: 8 } }}>
        <Tabs
          activeKey={active}
          onChange={(k) => {
            setActive(k as OptionTab);
            router.replace(`/admin/options?tab=${k}`, { scroll: false });
          }}
          items={[
            ...KINDS.map((k) => ({
              key: k,
              label: (
                <span>
                  {KIND_META[k].label} <span className="text-ink-muted">({options[k].filter((o) => o.active).length})</span>
                </span>
              ),
              children: <OptionTable kind={k} rows={options[k]} departments={options.DEPARTMENT} />,
            })),
            { key: "CRITERIA", label: "เกณฑ์เข้าคณะกรรมการ", children: <CriteriaForm settings={settings} /> },
          ]}
        />
      </Card>
    </div>
  );
}

function OptionTable({ kind, rows, departments }: { kind: OptionKind; rows: OptionRow[]; departments: OptionRow[] }) {
  const router = useRouter();
  const meta = KIND_META[kind];
  const textKind = isTextKind(kind);
  const isCategory = kind === "CATEGORY";
  const deptName = new Map(departments.map((d) => [d.id, d.name]));
  const [name, setName] = useState("");
  const [departmentId, setDepartmentId] = useState<number | null>(null);
  const [editing, setEditing] = useState<OptionRow | null>(null);
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, success?: string, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error ?? "ไม่สำเร็จ", { duration: 6000 });
      after?.();
      if (success) toast.success(success);
      router.refresh();
    });

  const add = () => {
    const n = name.trim();
    if (!n) return void toast.error("กรุณาระบุชื่อ");
    run(
      () => saveOption(null, { kind, name: n, active: true, departmentId: isCategory ? departmentId : undefined }),
      `เพิ่ม "${n}" แล้ว`,
      () => {
        setName("");
        setDepartmentId(null);
      },
    );
  };

  const columns: TableColumnsType<OptionRow> = [
    {
      title: "ลำดับ",
      key: "order",
      width: 90,
      render: (_, r, i) => (
        <span className="flex gap-0.5">
          <Button
            size="small"
            type="text"
            icon={<ArrowUp size={14} />}
            disabled={i === 0 || pending}
            onClick={() => run(() => moveOption(kind, r.id, -1))}
            aria-label={`เลื่อน ${r.name} ขึ้น`}
          />
          <Button
            size="small"
            type="text"
            icon={<ArrowDown size={14} />}
            disabled={i === rows.length - 1 || pending}
            onClick={() => run(() => moveOption(kind, r.id, 1))}
            aria-label={`เลื่อน ${r.name} ลง`}
          />
        </span>
      ),
    },
    { title: "ชื่อ", dataIndex: "name", render: (n: string) => <span className="text-ink">{n}</span> },
    ...(isCategory
      ? [
          {
            title: "หน่วยงานรับผิดชอบ",
            dataIndex: "departmentId",
            width: 240,
            render: (id: number | null) =>
              id != null ? deptName.get(id) : <span className="text-ink-muted">— ไม่กำหนด (เลขาฯ เลือกเอง)</span>,
          },
        ]
      : []),
    {
      title: "ใช้ในเรื่อง",
      dataIndex: "used",
      width: 110,
      align: "right",
      render: (u: number) => (u ? u.toLocaleString("th-TH") : <span className="text-ink-muted">—</span>),
    },
    {
      title: "สถานะ",
      dataIndex: "active",
      width: 110,
      render: (a: boolean) => <StatusBadge tone={a ? "success" : "error"}>{a ? "ใช้งาน" : "ปิดใช้งาน"}</StatusBadge>,
    },
    {
      title: "",
      key: "actions",
      width: 110,
      render: (_, r) => (
        <span className="flex gap-1">
          <Button size="small" onClick={() => setEditing(r)}>
            แก้ไข
          </Button>
          {(textKind || r.used === 0) && (
            <Popconfirm
              title={`ลบ "${r.name}"?`}
              description={textKind && r.used ? `${r.used} เรื่องที่ใช้ค่านี้ยังเก็บข้อความเดิมไว้` : undefined}
              okText="ลบ"
              okButtonProps={{ danger: true }}
              cancelText="ยกเลิก"
              onConfirm={() => run(() => deleteOption(kind, r.id), `ลบ "${r.name}" แล้ว`)}
            >
              <Button size="small" danger type="text" icon={<Trash2 size={14} />} disabled={pending} aria-label={`ลบ ${r.name}`} />
            </Popconfirm>
          )}
        </span>
      ),
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPressEnter={add}
          maxLength={191}
          placeholder={`เพิ่ม${meta.label} ${meta.example}`}
          className="w-full! sm:w-110!"
          disabled={pending}
        />
        {isCategory && (
          <Select
            allowClear
            showSearch={{ optionFilterProp: "label" }}
            placeholder="หน่วยงานรับผิดชอบ (ไม่บังคับ)"
            value={departmentId ?? undefined}
            onChange={(v) => setDepartmentId(v ?? null)}
            options={deptOptions(departments)}
            className="w-full! sm:w-72!"
            disabled={pending}
          />
        )}
        <Button type="primary" icon={<Plus size={16} />} onClick={add} loading={pending}>
          เพิ่ม
        </Button>
      </div>
      <Table<OptionRow>
        rowKey="id"
        size="middle"
        columns={columns}
        dataSource={rows}
        pagination={false}
        rowClassName={(r) => (r.active ? "" : "opacity-60")}
        locale={{ emptyText: `ยังไม่มี${meta.label}` }}
        scroll={{ x: isCategory ? 800 : 560 }}
      />
      <p className="m-0 mt-3 text-xs text-ink-muted">{meta.hint}</p>
      {editing && (
        <EditOptionModal key={editing.id} kind={kind} row={editing} departments={departments} onClose={() => setEditing(null)} />
      )}
    </>
  );
}

function EditOptionModal({
  kind,
  row,
  departments,
  onClose,
}: {
  kind: OptionKind;
  row: OptionRow;
  departments: OptionRow[];
  onClose: () => void;
}) {
  const [form] = Form.useForm<{ name: string; active: boolean; departmentId?: number | null }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const textKind = isTextKind(kind);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await saveOption(row.id, { kind, ...v, departmentId: v.departmentId ?? null });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกแล้ว");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const renameNote = !row.used
    ? undefined
    : textKind
      ? `ใช้อยู่ใน ${row.used} เรื่อง เรื่องเหล่านั้นยังแสดงชื่อเดิม (เก็บเป็นข้อความ)`
      : `ใช้อยู่ใน ${row.used} รายการ การแก้ชื่อจะเปลี่ยนชื่อที่แสดงในเรื่องเหล่านั้นด้วย`;

  return (
    <Modal open title={`แก้ไข${KIND_META[kind].label}`} onCancel={onClose} onOk={onOk} okText="บันทึก" cancelText="ยกเลิก" confirmLoading={saving}>
      <Form form={form} layout="vertical" initialValues={{ name: row.name, active: row.active, departmentId: row.departmentId ?? undefined }}>
        <Form.Item name="name" label="ชื่อ" rules={[{ required: true, whitespace: true, message: "กรุณาระบุชื่อ" }]} extra={renameNote}>
          <Input maxLength={191} />
        </Form.Item>
        {kind === "CATEGORY" && (
          <Form.Item
            name="departmentId"
            label="หน่วยงานรับผิดชอบ"
            extra="ตอนคัดกรอง ระบบเลือกหน่วยงานนี้ให้ตามหมวดของเรื่อง เลขานุการเปลี่ยนได้ · เว้นว่าง = เลขานุการเลือกเอง"
          >
            <Select allowClear showSearch={{ optionFilterProp: "label" }} options={deptOptions(departments, row.departmentId)} />
          </Form.Item>
        )}
        <Form.Item name="active" label="ใช้งาน (แสดงในแบบฟอร์ม)" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/* ---------------- เกณฑ์เข้าคณะกรรมการ ---------------- */

function CriteriaForm({ settings }: { settings: RiskSettings }) {
  const [form] = Form.useForm<RiskSettings>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const v = Form.useWatch([], form) ?? settings;

  const onFinish = async (values: RiskSettings) => {
    setSaving(true);
    try {
      const res = await saveRiskSettings(values);
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกเกณฑ์แล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  const num = (name: keyof RiskSettings, label: string, unit: string) => (
    <Col xs={24} sm={12} lg={8}>
      <Form.Item name={name} label={label} rules={[{ required: true, message: "กรุณาระบุ" }]}>
        <InputNumber min={SETTING_LIMITS[name].min} max={SETTING_LIMITS[name].max} precision={0} className="w-full!" suffix={unit} />
      </Form.Item>
    </Col>
  );

  return (
    <div className="max-w-220">
      <Alert
        type="info"
        showIcon
        className="mb-5"
        title="เรื่องเข้าคณะกรรมการเมื่อเข้าเกณฑ์ข้อใดข้อหนึ่ง (OR)"
        description={
          <span>
            คะแนน ≥ <b>{v.committeeScore}</b> หรือผลกระทบ ≥ <b>{v.committeeImpact}</b> หรือโอกาสเกิด ≥ <b>{v.committeeLikelihood}</b>{" "}
            หรือเกิดซ้ำ ≥ <b>{v.recurrenceThreshold}</b> เรื่องใน <b>{v.recurrenceWindowDays}</b> วัน หรือยุติปัญหาไม่ได้
            <br />
            <span className="text-ink-muted">ใช้กับการประเมินครั้งถัดไป ไม่เปลี่ยนผลประเมินที่บันทึกไว้แล้ว</span>
          </span>
        }
      />
      <Form<RiskSettings> form={form} layout="vertical" initialValues={settings} onFinish={onFinish} disabled={saving}>
        <Row gutter={16}>
          {num("committeeScore", "คะแนนความเสี่ยง (โอกาสเกิด × ผลกระทบ) ≥", "คะแนน")}
          {num("committeeImpact", "ผลกระทบ ≥", "ระดับ")}
          {num("committeeLikelihood", "โอกาสเกิด ≥", "ระดับ")}
          {num("recurrenceThreshold", "เกิดซ้ำ ≥", "เรื่อง")}
          {num("recurrenceWindowDays", "ภายใน", "วัน")}
        </Row>
        <Button type="primary" htmlType="submit" loading={saving}>
          บันทึกเกณฑ์
        </Button>
      </Form>
    </div>
  );
}
