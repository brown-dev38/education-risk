// ข้อมูลพื้นฐานที่ใช้เป็นตัวเลือกในแบบฟอร์มรายงาน (ใช้ได้ทั้ง server และ client)
// - ชั้นปี: เลือกจากรายการเท่านั้น ได้หลายชั้นปี (เก็บเป็นความสัมพันธ์)
// - ช่องอื่น: เลือกจากรายการหรือพิมพ์เอง (เก็บเป็นข้อความในเรื่อง)

export const LOOKUP_KINDS = ["PROGRAM", "SITE", "YEAR_LEVEL", "COURSE", "WITNESS"] as const;
export type LookupKind = (typeof LOOKUP_KINDS)[number];

export const TEXT_KINDS = ["PROGRAM", "SITE", "COURSE", "WITNESS"] as const satisfies readonly LookupKind[];
export type TextKind = (typeof TEXT_KINDS)[number];

/** คอลัมน์ข้อความใน RiskReport ของแต่ละชนิด */
export const TEXT_FIELD = {
  PROGRAM: "program",
  SITE: "site",
  COURSE: "course",
  WITNESS: "witness",
} as const satisfies Record<TextKind, string>;
export type TextField = (typeof TEXT_FIELD)[TextKind];

export const LOOKUP_META: Record<LookupKind, { label: string; placeholder: string; example: string }> = {
  PROGRAM: { label: "หลักสูตร", placeholder: "เลือกหรือพิมพ์หลักสูตร", example: "เช่น แพทยศาสตรบัณฑิต" },
  SITE: {
    label: "หน่วยงานหรือแหล่งฝึก",
    placeholder: "เลือกหรือพิมพ์หน่วยงาน/แหล่งฝึก",
    example: "เช่น โรงพยาบาลมหาวิทยาลัยพะเยา, หอผู้ป่วยอายุรกรรม",
  },
  YEAR_LEVEL: { label: "ชั้นปี", placeholder: "เลือกชั้นปี (เลือกได้หลายชั้นปี)", example: "เช่น ชั้นปีที่ 4" },
  COURSE: {
    label: "รายวิชาหรือกิจกรรม",
    placeholder: "เลือกหรือพิมพ์รายวิชา/กิจกรรม",
    example: "เช่น 361xxx อายุรศาสตร์ 1, กิจกรรมรับน้อง",
  },
  WITNESS: { label: "ผู้พบเห็นเหตุการณ์", placeholder: "เลือกหรือพิมพ์ผู้พบเห็น", example: "เช่น อาจารย์, เจ้าหน้าที่" },
};

export function isLookupKind(v: unknown): v is LookupKind {
  return typeof v === "string" && (LOOKUP_KINDS as readonly string[]).includes(v);
}

export type LookupItem = { id: number; name: string; active: boolean };
export type LookupOptions = Record<LookupKind, LookupItem[]>;

export function emptyLookups(): LookupOptions {
  return Object.fromEntries(LOOKUP_KINDS.map((k) => [k, []])) as unknown as LookupOptions;
}

/** ค่าที่ฟอร์มส่ง: ข้อความ 4 ช่อง + id ชั้นปี */
export type ReportDetailValues = Partial<Record<TextField, string | null>> & { yearLevelIds?: number[] };

export function appendDetails(fd: FormData, v: ReportDetailValues) {
  for (const k of TEXT_KINDS) fd.set(TEXT_FIELD[k], v[TEXT_FIELD[k]]?.trim() ?? "");
  for (const id of v.yearLevelIds ?? []) fd.append("yearLevelIds", String(id));
}

/** แท็บในหน้าตั้งค่าข้อมูลพื้นฐาน */
export const OPTION_TABS = ["CATEGORY", "DEPARTMENT", ...LOOKUP_KINDS, "SCALES", "CRITERIA"] as const;
export type OptionTab = (typeof OPTION_TABS)[number];
