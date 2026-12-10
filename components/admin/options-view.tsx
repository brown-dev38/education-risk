"use client";

import { Alert, Button, Card, Col, Form, Input, InputNumber, Modal, Popconfirm, Row, Select, Switch, Table, Tabs } from "antd";
import type { TableColumnsType, TableProps } from "antd";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import toast from "react-hot-toast";
import { deleteOption, deleteTopic, moveOption, moveTopic, saveOption, saveTopic, type OptionKind } from "@/actions/lookups";
import { saveRiskScales, saveRiskSettings } from "@/actions/settings";
import PageHeader from "@/components/page-header";
import StatusBadge from "@/components/status-badge";
import { tablePagination } from "@/lib/table";
import { LOOKUP_KINDS, LOOKUP_META, TEXT_KINDS, type OptionTab } from "@/lib/lookups";
import { SCALE_LIMITS, SETTING_LIMITS, type RiskScales, type RiskSettings, type ScaleKind } from "@/lib/risk";

/** departmentId: เฉพาะหมวดความเสี่ยงหลัก = หน่วยงานรับผิดชอบตั้งต้น */
export type TopicRow = {
  id: number;
  name: string;
  active: boolean;
  used: number;
};
/** departmentId, topics: เฉพาะหมวดความเสี่ยงหลัก */
export type OptionRow = {
  id: number;
  name: string;
  active: boolean;
  used: number;
  departmentId?: number | null;
  topics?: TopicRow[];
};

type DeptOption = { value: number; label: string };

/** ตัวเลือกหน่วยงาน: ที่ใช้งานอยู่ + ค่าเดิมของหมวด (ถ้าหน่วยงานถูกปิดใช้งานภายหลัง) */
function deptOptions(departments: OptionRow[], current?: number | null): DeptOption[] {
  return departments
    .filter((d) => d.active || d.id === current)
    .map((d) => ({
      value: d.id,
      label: d.active ? d.name : `${d.name} (ปิดใช้งาน)`,
    }));
}

const KIND_META: Record<OptionKind, { label: string; example: string; hint: string }> = {
  CATEGORY: {
    label: "หมวดความเสี่ยงหลัก",
    example: "เช่น หลักสูตรและการจัดการเรียนการสอน",
    hint: 'ผู้รายงานต้องเลือก 1 หมวดความเสี่ยงหลัก และเลือกประเด็นย่อยของหมวดได้ (ไม่บังคับ) กดปุ่ม "… ประเด็น" เพื่อจัดการประเด็นย่อย · หน่วยงานรับผิดชอบของหมวดจะถูกเลือกให้อัตโนมัติตอนคัดกรอง (เลขานุการเปลี่ยนได้) · ลบได้เฉพาะหมวดที่ยังไม่มีเรื่องหรือรายการทะเบียนใช้ ถ้าใช้แล้วให้ปิดใช้งานแทน',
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
  scales,
  tab,
}: {
  options: Record<OptionKind, OptionRow[]>;
  settings: RiskSettings;
  scales: RiskScales;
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
            {
              key: "SCALES",
              label: "คำอธิบายระดับ 1–5",
              children: <ScalesForm scales={scales} />,
            },
            {
              key: "CRITERIA",
              label: "เกณฑ์เข้าคณะกรรมการ",
              children: <CriteriaForm settings={settings} />,
            },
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
      () =>
        saveOption(null, {
          kind,
          name: n,
          active: true,
          departmentId: isCategory ? departmentId : undefined,
        }),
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
      render: (_, r) => {
        // ลำดับในรายการทั้งหมด (index ของ antd นับเฉพาะหน้าปัจจุบัน)
        const i = rows.findIndex((x) => x.id === r.id);
        return (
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
        );
      },
    },
    {
      title: "ชื่อ",
      dataIndex: "name",
      render: (n: string) => <span className="text-ink">{n}</span>,
    },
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
        pagination={tablePagination(rows.length, 20)}
        rowClassName={(r) => (r.active ? "" : "opacity-60")}
        locale={{ emptyText: `ยังไม่มี${meta.label}` }}
        components={isCategory ? { ExpandIcon: TopicExpandIcon } : undefined}
        expandable={
          isCategory
            ? {
                expandedRowRender: (r) => <TopicTable category={r} />,
                columnTitle: "ประเด็นย่อย",
                columnWidth: 100,
              }
            : undefined
        }
        scroll={{ x: isCategory ? 800 : 560 }}
      />
      <p className="m-0 mt-3 text-xs text-ink-muted">{meta.hint}</p>
      {editing && <EditOptionModal key={editing.id} kind={kind} row={editing} departments={departments} onClose={() => setEditing(null)} />}
    </>
  );
}

/* ---------------- ประเด็นย่อยของหมวดความเสี่ยงหลัก ---------------- */

type ExpandIconProps<R> = React.ComponentProps<NonNullable<NonNullable<TableProps<R>["components"]>["ExpandIcon"]>>;

/** ปุ่มขยายแถวหมวดความเสี่ยงหลัก (antd 6: components.ExpandIcon) แสดงจำนวนประเด็นย่อยที่ใช้งาน */
function TopicExpandIcon(props: ExpandIconProps<OptionRow>) {
  // type "all" = ปุ่มขยายทุกแถวที่หัวคอลัมน์ ไม่ใช้
  if (props.type !== "row") return null;
  return (
    <Button size="small" type={props.expanded ? "primary" : "default"} ghost={props.expanded} onClick={props.onClick}>
      {props.record.topics?.filter((t) => t.active).length ?? 0} ประเด็น
    </Button>
  );
}

function TopicTable({ category }: { category: OptionRow }) {
  const router = useRouter();
  const rows = category.topics ?? [];
  const [name, setName] = useState("");
  const [editing, setEditing] = useState<TopicRow | null>(null);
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
    if (!n) return void toast.error("กรุณาระบุชื่อประเด็นย่อย");
    run(
      () => saveTopic(null, { categoryId: category.id, name: n, active: true }),
      `เพิ่ม "${n}" แล้ว`,
      () => setName(""),
    );
  };

  return (
    <div className="rounded-lg border border-line bg-page p-4">
      <div className="mb-3 text-sm font-medium text-green-dark">ประเด็นย่อยของ “{category.name}”</div>
      <div className="mb-3 flex flex-wrap gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPressEnter={add}
          maxLength={191}
          placeholder="เพิ่มประเด็นย่อย เช่น ตารางสอนเปลี่ยนกะทันหัน"
          className="w-full! sm:w-110!"
          disabled={pending}
        />
        <Button icon={<Plus size={16} />} onClick={add} loading={pending}>
          เพิ่มประเด็นย่อย
        </Button>
      </div>
      {rows.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {rows.map((t, i) => (
            <li key={t.id} className={`flex items-center gap-2 rounded-md bg-white px-2 py-1.5 ${t.active ? "" : "opacity-60"}`}>
              <Button
                size="small"
                type="text"
                icon={<ArrowUp size={14} />}
                disabled={i === 0 || pending}
                onClick={() => run(() => moveTopic(t.id, -1))}
                aria-label={`เลื่อน ${t.name} ขึ้น`}
              />
              <Button
                size="small"
                type="text"
                icon={<ArrowDown size={14} />}
                disabled={i === rows.length - 1 || pending}
                onClick={() => run(() => moveTopic(t.id, 1))}
                aria-label={`เลื่อน ${t.name} ลง`}
              />
              <span className="min-w-0 flex-1 text-ink">{t.name}</span>
              {t.used > 0 && <span className="text-xs text-ink-muted">{t.used} เรื่อง</span>}
              {!t.active && <StatusBadge tone="error">ปิดใช้งาน</StatusBadge>}
              <Button size="small" onClick={() => setEditing(t)}>
                แก้ไข
              </Button>
              {t.used === 0 && (
                <Popconfirm
                  title={`ลบ "${t.name}"?`}
                  okText="ลบ"
                  okButtonProps={{ danger: true }}
                  cancelText="ยกเลิก"
                  onConfirm={() => run(() => deleteTopic(t.id), `ลบ "${t.name}" แล้ว`)}
                >
                  <Button size="small" danger type="text" icon={<Trash2 size={14} />} disabled={pending} aria-label={`ลบ ${t.name}`} />
                </Popconfirm>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="text-sm text-ink-muted">ยังไม่มีประเด็นย่อย ผู้รายงานจะเลือกได้เฉพาะหมวดความเสี่ยงหลัก</div>
      )}
      {editing && <EditTopicModal key={editing.id} categoryId={category.id} row={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EditTopicModal({ categoryId, row, onClose }: { categoryId: number; row: TopicRow; onClose: () => void }) {
  const [form] = Form.useForm<{ name: string; active: boolean }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await saveTopic(row.id, { categoryId, ...v });
      if (!res.ok) return void toast.error(res.error);
      toast.success("บันทึกแล้ว");
      onClose();
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open title="แก้ไขประเด็นย่อย" onCancel={onClose} onOk={onOk} okText="บันทึก" cancelText="ยกเลิก" confirmLoading={saving}>
      <Form form={form} layout="vertical" initialValues={{ name: row.name, active: row.active }}>
        <Form.Item
          name="name"
          label="ชื่อประเด็นย่อย"
          rules={[{ required: true, whitespace: true, message: "กรุณาระบุชื่อ" }]}
          extra={row.used ? `ใช้อยู่ใน ${row.used} เรื่อง การแก้ชื่อจะเปลี่ยนชื่อที่แสดงในเรื่องเหล่านั้นด้วย` : undefined}
        >
          <Input maxLength={191} />
        </Form.Item>
        <Form.Item name="active" label="ใช้งาน (แสดงในแบบฟอร์ม)" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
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
  const [form] = Form.useForm<{
    name: string;
    active: boolean;
    departmentId?: number | null;
  }>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const textKind = isTextKind(kind);

  const onOk = async () => {
    const v = await form.validateFields();
    setSaving(true);
    try {
      const res = await saveOption(row.id, {
        kind,
        ...v,
        departmentId: v.departmentId ?? null,
      });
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
    <Modal
      open
      title={`แก้ไข${KIND_META[kind].label}`}
      onCancel={onClose}
      onOk={onOk}
      okText="บันทึก"
      cancelText="ยกเลิก"
      confirmLoading={saving}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          name: row.name,
          active: row.active,
          departmentId: row.departmentId ?? undefined,
        }}
      >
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

/* ---------------- คำอธิบายระดับ 1–5 ---------------- */

const SCALE_TITLE: Record<ScaleKind, string> = {
  likelihood: "โอกาสเกิด (Likelihood)",
  impact: "ผลกระทบ (Impact)",
};

/** ข้อความที่แสดงเมื่อชี้ที่ตัวเลข 1–5 ในฟอร์มประเมินและฟอร์มรายงาน */
function ScalesForm({ scales }: { scales: RiskScales }) {
  const [form] = Form.useForm<RiskScales>();
  const router = useRouter();
  const [saving, setSaving] = useState(false);

  const onFinish = async (values: RiskScales) => {
    setSaving(true);
    try {
      const res = await saveRiskScales(values);
      if (!res.ok) return void toast.error(res.error, { duration: 6000 });
      toast.success("บันทึกคำอธิบายระดับแล้ว");
      router.refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Form<RiskScales> form={form} layout="vertical" initialValues={scales} onFinish={onFinish} disabled={saving}>
      <Alert
        type="info"
        showIcon
        className="mb-5"
        title="ข้อความที่แสดงเมื่อชี้ที่ตัวเลข 1–5"
        description="ใช้ในแบบฟอร์มรายงาน (ความรุนแรงเบื้องต้น) การคัดกรอง และการประเมินหลังแก้ไข · แก้ได้เฉพาะข้อความ คะแนน = โอกาสเกิด × ผลกระทบ และเกณฑ์ที่ระบบเสนอโอกาสเกิดจากความถี่ยังเหมือนเดิม"
      />
      <Row gutter={[24, 8]}>
        {(["likelihood", "impact"] as const).map((kind) => (
          <Col key={kind} xs={24} xl={12}>
            <h4 className="m-0 mb-3 text-sm font-semibold text-green-dark">{SCALE_TITLE[kind]}</h4>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="mb-3 flex gap-3">
                <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mint font-semibold text-green-dark">
                  {i + 1}
                </span>
                <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[140px_1fr]">
                  <Form.Item
                    name={[kind, i, "label"]}
                    className="mb-0!"
                    rules={[
                      {
                        required: true,
                        whitespace: true,
                        message: "กรุณาระบุชื่อระดับ",
                      },
                    ]}
                  >
                    <Input placeholder="ชื่อระดับ" maxLength={SCALE_LIMITS.label} aria-label={`${SCALE_TITLE[kind]} ระดับ ${i + 1} ชื่อ`} />
                  </Form.Item>
                  <Form.Item name={[kind, i, "hint"]} className="mb-0!">
                    <Input.TextArea
                      placeholder="คำอธิบาย / เกณฑ์"
                      autoSize={{ minRows: 1, maxRows: 4 }}
                      maxLength={SCALE_LIMITS.hint}
                      aria-label={`${SCALE_TITLE[kind]} ระดับ ${i + 1} คำอธิบาย`}
                    />
                  </Form.Item>
                </div>
              </div>
            ))}
          </Col>
        ))}
      </Row>
      <Button type="primary" htmlType="submit" loading={saving}>
        บันทึกคำอธิบายระดับ
      </Button>
    </Form>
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
            คะแนน ≥ <b>{v.committeeScore}</b> หรือผลกระทบ ≥ <b>{v.committeeImpact}</b> หรือโอกาสเกิด ≥ <b>{v.committeeLikelihood}</b> หรือเกิดซ้ำ
            ≥ <b>{v.recurrenceThreshold}</b> เรื่องใน <b>{v.recurrenceWindowDays}</b> วัน หรือยุติปัญหาไม่ได้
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
