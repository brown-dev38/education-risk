import type { TablePaginationConfig } from "antd";

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

/**
 * แบ่งหน้าตารางแบบเดียวกันทั้งระบบ: เลือกจำนวนแถวต่อหน้าได้ + แสดงจำนวนทั้งหมด
 * (หน้าไม่ยาวจนต้องเลื่อนทั้งหน้าเบราว์เซอร์) — ไม่มีข้อมูล = ไม่แสดงแถบแบ่งหน้า
 */
export function tablePagination(total: number, defaultPageSize = 10): TablePaginationConfig | false {
  if (total === 0) return false;
  return {
    defaultPageSize,
    showSizeChanger: true,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
    showTotal: (t, [from, to]) => `${from}–${to} จาก ${t} รายการ`,
    locale: { items_per_page: "/ หน้า" },
  };
}
