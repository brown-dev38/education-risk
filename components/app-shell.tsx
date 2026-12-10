"use client";

import { Avatar, Button, Dropdown, Layout, Menu, Tooltip } from "antd";
import type { MenuProps } from "antd";
import { ChevronDown, FilePlus2, LogOut, Menu as MenuIcon, Siren, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "next-auth/react";
import { useMemo, useState } from "react";
import NotificationBell, { type BellItem } from "@/components/notification-bell";
import { ROLE_META, SIDER_COOKIE } from "@/lib/constants";
import { activeNav, navFor, type NavItem } from "@/lib/navigation";
import type { Role } from "@/lib/workflow";

const { Header, Sider, Content, Footer } = Layout;

const SIDER_WIDTH = 264;
const SIDER_COLLAPSED_WIDTH = 76; // ย่อเหลือเฉพาะไอคอน ไม่ซ่อนทั้งหมด

export type ShellUser = {
  name: string;
  email: string;
  roles: Role[];
  departmentName: string | null;
  hasDepartment: boolean;
};

const toMenuItem = (item: NavItem) => ({
  key: item.href,
  icon: item.icon,
  label: <Link href={item.href}>{item.label}</Link>,
});

function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "");
}

export default function AppShell({
  user,
  unread,
  notifications,
  initialCollapsed,
  children,
}: {
  user: ShellUser;
  unread: number;
  notifications: BellItem[];
  initialCollapsed: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);

  const groups = useMemo(
    () => navFor({ roles: user.roles, hasDepartment: user.hasDepartment }),
    [user.roles, user.hasDepartment],
  );
  const visibleItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  // เมนูที่ไฮไลต์: คำนวณใหม่เมื่อ path เปลี่ยน โดยจำเมนูก่อนหน้าไว้ (เข้าหน้ารายละเอียดเรื่องจากเมนูไหน ไฮไลต์เมนูนั้นค้างไว้)
  const [active, setActive] = useState(() => ({ path: pathname, href: activeNav(pathname, visibleItems) }));
  if (active.path !== pathname) {
    setActive({ path: pathname, href: activeNav(pathname, visibleItems, active.href) });
  }
  const current = visibleItems.find((i) => i.href === active.href);

  // ขยาย: แสดงชื่อกลุ่ม / ย่อ: เหลือไอคอนคั่นด้วยเส้น
  const menuItems: MenuProps["items"] = useMemo(
    () =>
      collapsed
        ? groups.flatMap((group, i) => [
            ...(i > 0 ? [{ type: "divider" as const, key: `d-${group.title}`, className: "mx-4! my-2! border-white/10!" }] : []),
            ...group.items.map(toMenuItem),
          ])
        : groups.map((group) => ({
            type: "group" as const,
            key: group.title,
            label: group.title,
            children: group.items.map(toMenuItem),
          })),
    [collapsed, groups],
  );

  const primaryRole = (["ADMIN", "SECRETARY", "COMMITTEE", "USER"] as const).find((r) => user.roles.includes(r)) ?? "USER";

  const userMenu: MenuProps["items"] = [
    {
      key: "info",
      disabled: true,
      label: (
        <div className="py-1 leading-snug">
          <div className="text-sm font-medium text-ink">{user.name}</div>
          <div className="text-xs text-ink-muted">{user.email}</div>
          {user.departmentName && <div className="text-xs text-ink-muted">{user.departmentName}</div>}
          <div className="mt-1 text-xs text-ink-muted">{user.roles.map((r) => ROLE_META[r].label).join(", ")}</div>
        </div>
      ),
    },
    { type: "divider" },
    {
      key: "profile",
      icon: <UserRound size={16} />,
      label: <Link href="/profile">ข้อมูลของฉัน</Link>,
    },
    {
      key: "logout",
      icon: <LogOut size={16} />,
      label: "ออกจากระบบ",
      danger: true,
      onClick: () => signOut({ callbackUrl: "/login" }),
    },
  ];

  // จำสถานะ sidebar ไว้ใน cookie ให้ server render ตรงตั้งแต่แรก (ไม่กระพริบ)
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDER_COOKIE}=${next ? "1" : "0"}; path=/; max-age=31536000; samesite=lax`;
  };

  return (
    <Layout className="min-h-screen">
      <Sider
        width={SIDER_WIDTH}
        collapsedWidth={SIDER_COLLAPSED_WIDTH}
        collapsible
        collapsed={collapsed}
        trigger={null}
        breakpoint="lg"
        onBreakpoint={(broken) => broken && setCollapsed(true)}
        className="app-sider sticky! top-0 h-dvh! overflow-hidden"
      >
        <div className="flex h-full flex-col">
          <Link
            href="/dashboard"
            className={`flex h-20 shrink-0 items-center gap-3 border-b border-white/10 ${collapsed ? "justify-center px-0" : "px-4"}`}
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white shadow-sm">
              <Image src="/logo.png" alt="โลโก้คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา" width={38} height={38} priority />
            </span>
            {!collapsed && (
              <div className="min-w-0 leading-snug">
                <div className="text-[15px] font-semibold text-white">คณะแพทยศาสตร์</div>
                <div className="text-[13px] text-sidebar-fg">มหาวิทยาลัยพะเยา</div>
              </div>
            )}
          </Link>

          {/* เลื่อนเฉพาะรายการเมนู โลโก้และกล่องเหตุเร่งด่วนอยู่กับที่ */}
          <div className="app-sider-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <Menu
              theme="dark"
              mode="inline"
              items={menuItems}
              selectedKeys={current ? [current.href] : []}
              className="mt-2 border-none!"
            />
          </div>

          {/* หมายเหตุจาก flowchart: เหตุเร่งด่วน */}
          <div className="shrink-0 border-t border-white/10 p-3">
            {collapsed ? (
              <Tooltip placement="right" title="เหตุเร่งด่วน: ช่วยเหลือและแจ้งผู้รับผิดชอบทันที">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 text-badge">
                  <Siren size={18} />
                </div>
              </Tooltip>
            ) : (
              <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs leading-relaxed text-sidebar-fg">
                <div className="mb-1 flex items-center gap-1.5 font-semibold text-badge">
                  <Siren size={14} /> เหตุเร่งด่วน
                </div>
                ช่วยเหลือและแจ้งผู้รับผิดชอบทันที แล้วจึงรายงานในระบบ
              </div>
            )}
          </div>
        </div>
      </Sider>

      <Layout className="min-w-0">
        <Header className="sticky top-0 z-10 flex items-center gap-3 border-b border-line">
          <Button
            type="text"
            aria-label={collapsed ? "ขยายเมนู" : "ย่อเมนู"}
            icon={<MenuIcon size={20} />}
            onClick={toggle}
            className="text-ink-muted!"
          />
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-lg font-bold text-green-dark">
              Education <span className="text-brand-red">Risk</span>
            </div>
            <div className="truncate text-xs text-ink-muted">ระบบความเสี่ยงด้านการศึกษา</div>
          </div>

          <Link href="/reports/new" className="hidden sm:block">
            <Button type="primary" icon={<FilePlus2 size={16} />}>
              รายงานเหตุการณ์
            </Button>
          </Link>

          <NotificationBell unread={unread} items={notifications} />

          <Dropdown menu={{ items: userMenu }} trigger={["click"]} placement="bottomRight">
            <button className="flex cursor-pointer items-center gap-2 rounded-full py-1 pr-2 pl-1 hover:bg-mint">
              <Avatar className="bg-mint! text-green-dark!">{initials(user.name)}</Avatar>
              <span className="hidden text-left leading-tight md:block">
                <span className="block text-sm font-medium text-ink">{user.name}</span>
                <span className="block text-xs text-ink-muted">{ROLE_META[primaryRole].label}</span>
              </span>
              <ChevronDown size={14} className="hidden text-ink-muted md:block" />
            </button>
          </Dropdown>
        </Header>

        <Content className="p-4 md:p-6">
          {current && <span className="sr-only">{current.label}</span>}
          {children}
        </Content>

        <Footer className="flex flex-col gap-1 border-t border-line bg-transparent! px-4! py-3! text-[11px]! leading-relaxed! text-ink-muted! sm:flex-row sm:items-center sm:justify-between md:px-6!">
          <span>
            <span className="font-semibold text-green-dark">
              Education <span className="text-brand-red">Risk</span>
            </span>{" "}
            · ระบบความเสี่ยงด้านการศึกษา
          </span>
          <span>© 2026 คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา</span>
        </Footer>
      </Layout>
    </Layout>
  );
}
