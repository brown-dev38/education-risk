import type { ThemeConfig } from "antd";

/**
 * โทนสีของโปรเจกต์ (เขียว) — ใช้ค่าเดียวกันนี้ทั้งใน antd theme และ CSS variables ใน globals.css
 */
export const palette = {
  primary: "#32745b", // ปุ่มหลัก, focus ของ input, colorPrimary
  primaryHover: "#245e47",
  greenDark: "#204d3c", // หัวข้อ, ชื่อบน top bar, ไอคอนหลัก
  activeMenu: "#2f6a52", // พื้นเมนู sidebar ที่เลือก
  mint: "#edf5ef", // พื้นอ่อน, สถานะที่เลือก
  ink: "#243e34", // ตัวอักษรหลัก
  inkMuted: "#6e7d73", // ตัวอักษรรอง
  line: "#e1e8dc", // เส้นขอบการ์ด/input
  page: "#f3f6f1", // พื้นหลังหน้า
  card: "#ffffff",

  sidebarBg: "#17392d",
  sidebarFg: "#c9ddd1",
  sidebarMuted: "#7fa592",
  sidebarHover: "#ffffff12",
  focusRing: "#f2c46d",
  badge: "#e07a4f",

  danger: "#b14a33",
  dangerHover: "#923a26",
  error: "#b8432a",
  errorText: "#a3391f",
  alertBorder: "#ecc5b9",
  alertBg: "#fffaf8",
} as const;

/** สี badge สถานะ: พื้นอ่อน + ตัวอักษรเข้ม */
export const BADGE_TONES = {
  warning: { bg: "#fdf0dc", fg: "#8a5a12" },
  info: { bg: "#e6effa", fg: "#2d5a8a" },
  success: { bg: "#e3f2e6", fg: "#2c6b3c" },
  error: { bg: "#fbe6e1", fg: "#9c3820" },
  neutral: { bg: "#eef2eb", fg: "#4f6248" },
} as const;

export type BadgeTone = keyof typeof BADGE_TONES;

export const antdTheme: ThemeConfig = {
  token: {
    colorPrimary: palette.primary,
    colorPrimaryHover: palette.primaryHover,
    colorInfo: palette.primary,
    colorSuccess: "#2c6b3c",
    colorError: palette.error,
    colorLink: palette.primary,
    colorLinkHover: palette.primaryHover,
    colorText: palette.ink,
    colorTextHeading: palette.greenDark,
    colorTextSecondary: palette.inkMuted,
    colorBorder: "#dde4d8",
    colorBorderSecondary: palette.line,
    colorBgLayout: palette.page,
    controlItemBgActive: palette.mint,
    borderRadius: 10,
    fontFamily: "var(--font-inter), var(--font-thai), system-ui, sans-serif",
    fontSize: 15,
  },
  components: {
    Layout: {
      headerBg: palette.card,
      // ต้องเท่ากับความสูงหัว sidebar (h-20 ใน app-shell.tsx) ให้เส้นขอบล่างตรงกัน
      headerHeight: 80,
      headerPadding: "0 20px",
      siderBg: palette.sidebarBg,
      bodyBg: palette.page,
    },
    Menu: {
      darkItemBg: palette.sidebarBg,
      darkSubMenuItemBg: palette.sidebarBg,
      darkItemColor: palette.sidebarFg,
      darkItemHoverBg: palette.sidebarHover,
      darkItemHoverColor: "#ffffff",
      darkItemSelectedBg: palette.activeMenu,
      darkItemSelectedColor: "#ffffff",
      darkGroupTitleColor: palette.sidebarMuted,
      itemBorderRadius: 10,
      itemMarginInline: 10,
      iconSize: 18,
      collapsedIconSize: 18,
      activeBarBorderWidth: 0,
    },
    Button: {
      dangerColor: "#ffffff",
      colorErrorHover: palette.dangerHover,
    },
    Card: {
      headerFontSize: 16,
    },
    Table: {
      headerBg: palette.mint,
      headerColor: palette.greenDark,
    },
  },
};
