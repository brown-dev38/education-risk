import {
  BookMarked,
  ClipboardList,
  FilePlus2,
  FolderHeart,
  Gavel,
  Inbox,
  LayoutDashboard,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import type { ReactNode } from "react";
import type { Role } from "./workflow";

/** roles ว่าง = ทุก role เห็น */
export type NavItem = { href: string; label: string; icon: ReactNode; roles?: Role[] };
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
      { href: "/inbox", label: "งานรอดำเนินการ", icon: icon(Inbox), roles: ["SECRETARY", "ADMIN"] },
      { href: "/reports", label: "เรื่องทั้งหมด", icon: icon(ClipboardList), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
      { href: "/risk-register", label: "ทะเบียนความเสี่ยง", icon: icon(BookMarked), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
      { href: "/committee", label: "วาระคณะกรรมการ", icon: icon(Gavel), roles: ["SECRETARY", "ADMIN", "COMMITTEE"] },
    ],
  },
  {
    title: "ผู้ดูแลระบบ",
    items: [
      { href: "/admin/users", label: "ผู้ใช้งาน", icon: icon(Users), roles: ["ADMIN"] },
      { href: "/admin/options", label: "ตั้งค่าข้อมูลพื้นฐาน", icon: icon(SlidersHorizontal), roles: ["ADMIN"] },
    ],
  },
];

export function canSee(item: NavItem, roles: Role[]) {
  return !item.roles || item.roles.some((r) => roles.includes(r));
}

/** เมนูที่ผู้ใช้ที่มี roles นี้มองเห็น (ตัดกลุ่มว่างทิ้ง) */
export function navFor(roles: Role[]): NavGroup[] {
  return navGroups
    .map((g) => ({ ...g, items: g.items.filter((i) => canSee(i, roles)) }))
    .filter((g) => g.items.length > 0);
}

const allItems = navGroups.flatMap((g) => g.items);

/** หาเมนูที่ตรงกับ path ปัจจุบันมากที่สุด (เช่น /reports/new ชนะ /reports) */
export function matchNav(pathname: string): NavItem | undefined {
  return allItems
    .filter((i) => pathname === i.href || pathname.startsWith(i.href + "/"))
    .sort((a, b) => b.href.length - a.href.length)[0];
}
