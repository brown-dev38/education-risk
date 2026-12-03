import "server-only";

/** ปีพุทธศักราช */
export function buddhistYear(d = new Date()) {
  return d.getFullYear() + 543;
}

/** รหัสถัดไปแบบ PREFIX-2569-0001 จากรหัสล่าสุดของปีนั้น */
export function nextCode(prefix: string, lastCode: string | null | undefined, width: number, year = buddhistYear()) {
  const last = lastCode ? Number(lastCode.split("-").pop()) : 0;
  return `${prefix}-${year}-${String((Number.isFinite(last) ? last : 0) + 1).padStart(width, "0")}`;
}
