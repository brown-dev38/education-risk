"use client";

import { Segmented, Switch } from "antd";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** ตัวกรองงานของหน่วยงาน: กำลังดำเนินการ / ประวัติ + เฉพาะที่มอบหมายให้ฉัน (เก็บใน URL) */
export default function DepartmentFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Segmented
        value={params.get("view") === "history" ? "history" : "open"}
        onChange={(v) => set("view", v === "history" ? "history" : null)}
        options={[
          { value: "open", label: "กำลังดำเนินการ" },
          { value: "history", label: "ประวัติ (เสร็จแล้ว)" },
        ]}
      />
      <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
        <Switch size="small" checked={params.get("mine") === "1"} onChange={(c) => set("mine", c ? "1" : null)} />
        เฉพาะที่มอบหมายให้ฉัน
      </label>
    </div>
  );
}
