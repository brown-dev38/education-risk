import {
  BookMarked,
  Briefcase,
  ClipboardList,
  FilePlus2,
  FolderHeart,
  Gavel,
  History,
  Inbox,
  LayoutDashboard,
  SlidersHorizontal,
  UserCog,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Role } from "./workflow";

/** roles ว่าง = ทุก role เห็น · needsDepartment = เห็นเฉพาะผู้ที่สังกัดหน่วยงาน */
export type NavItem = { href: string; label: string; icon: ReactNode; roles?: Role[]; needsDepartment?: true };
export type NavViewer = { roles: Role[]; hasDepartment: boolean };
export type NavGroup = { title: string; items: NavItem[] };

const icon = (Icon: typeof Inbox) => <Icon size={18} strokeWidth={1.9} />;

export const navGroups: NavGroup[] = [
  {
    title: "ภาพรวม",
    items: [
      { href: "/dashboard", label: "แดชบอร์ด", icon: icon(LayoutDashboard) },
      { href: "/reports/new", label: "รายงานเหตุการณ์", icon: icon(FilePlus2) },
      { href: "/my-reports", label: "เรื่องที่ฉันรายงาน", icon: icon(FolderHeart) },
    ],
  },
  {
    title: "จัดการเรื่อง",
    items: [
      { href: "/department", label: "งานของหน่วยงาน", icon: icon(Briefcase), needsDepartment: true },
      { href: "/inbox", label: "งานรอดำเนินการ", icon: icon(Inbox), roles: ["SECRETARY", "ADMIN"] },
      { href: "/reports", label: "เรื่องทั้งหมด", icon: icon(ClipboardList), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
      { href: "/risk-register", label: "ทะเบียนความเสี่ยง", icon: icon(BookMarked), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
      { href: "/committee", label: "วาระคณะกรรมการ", icon: icon(Gavel), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
    ],
  },
  {
    title: "บัญชีของฉัน",
    items: [{ href: "/profile", label: "แก้ไขข้อมูลบัญชี", icon: icon(UserCog) }],
  },
  {
    title: "ผู้ดูแลระบบ",
    items: [
      { href: "/admin/users", label: "ผู้ใช้งาน", icon: icon(Users), roles: ["ADMIN"] },
      { href: "/admin/options", label: "ตั้งค่าข้อมูลพื้นฐาน", icon: icon(SlidersHorizontal), roles: ["ADMIN"] },
      { href: "/admin/audit", label: "บันทึกการใช้งานระบบ", icon: icon(History), roles: ["ADMIN"] },
    ],
  },
];

export function canSee(item: NavItem, viewer: NavViewer) {
  if (item.needsDepartment && !viewer.hasDepartment) return false;
  return !item.roles || item.roles.some((r) => viewer.roles.includes(r));
}

/** เมนูที่ผู้ใช้ที่มี roles นี้มองเห็น (ตัดกลุ่มว่างทิ้ง) */
export function navFor(viewer: NavViewer): NavGroup[] {
  return navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, viewer)) }))
    .filter((g) => g.items.length > 0);
}

const allItems = navGroups.flatMap((g) => g.items);

/** หาเมนูที่ตรงกับ path ปัจจุบันมากที่สุด (เช่น /reports/new ชนะ /reports) — ค้นเฉพาะ items ที่ให้มา (ค่าเริ่มต้น: ทุกเมนู) */
export function matchNav(pathname: string, items: NavItem[] = allItems): NavItem | undefined {
  return items
    .filter((i) => pathname === i.href || pathname.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
}

/** หน้ารายละเอียดเรื่อง เปิดได้จากหลายเมนู (งานรอดำเนินการ, งานของหน่วยงาน, เรื่องที่ฉันรายงาน, …) */
const REPORT_LISTS = ["/reports", "/inbox", "/department", "/my-reports"];
const REPORT_DETAIL = /^\/reports\/\d+(\/|$)/;

/**
 * เมนูที่ต้องไฮไลต์ของ path ปัจจุบัน (เฉพาะเมนูที่ผู้ใช้เห็น)
 * - ตรงกับเมนูโดยตรง → เมนูนั้น
 * - หน้ารายละเอียดเรื่อง → คงเมนูที่เปิดมาก่อนหน้า (prev) ถ้ามี ไม่งั้นใช้เมนูที่ตรงตาม path หรือเมนูแรกที่เกี่ยวกับเรื่อง
 * - หน้าอื่นที่ไม่มีเมนู (เช่น แจ้งเตือน, โปรไฟล์) → ไม่ไฮไลต์
 */
export function activeNav(pathname: string, items: NavItem[], prev?: string): string | undefined {
  const exact = items.find((i) => i.href === pathname);
  if (exact) return exact.href;
  if (REPORT_DETAIL.test(pathname)) {
    // คงเมนูเดิมเฉพาะเมนูที่เป็นรายการเรื่อง (มาจากแดชบอร์ด / แจ้งเตือน → ใช้เมนูรายการเรื่องแทน)
    if (prev && REPORT_LISTS.includes(prev) && items.some((i) => i.href === prev)) return prev;
    return REPORT_LISTS.find((h) => items.some((i) => i.href === h));
  }
  return matchNav(pathname, items)?.href;
}
