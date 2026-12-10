import "server-only";

/**
 * จำกัดจำนวนครั้งที่ล้มเหลวต่อ key ในช่วงเวลา (เก็บในหน่วยความจำของ process)
 * ใช้กันการเดารหัสผ่าน: เหมาะกับเซิร์ฟเวอร์ตัวเดียว ถ้ารันหลาย instance ควรย้ายไปเก็บใน Redis / DB
 */
type Entry = { count: number; resetAt: number };
const buckets = new Map<string, Entry>();

function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
}

/** ถูกล็อกอยู่ไหม (ครบ limit ภายใน window) */
export function isLimited(key: string, limit: number) {
  const e = buckets.get(key);
  if (!e) return false;
  if (e.resetAt <= Date.now()) {
    buckets.delete(key);
    return false;
  }
  return e.count >= limit;
}

/** นับความล้มเหลว 1 ครั้ง */
export function hit(key: string, windowMs: number) {
  const now = Date.now();
  sweep(now);
  const e = buckets.get(key);
  if (!e || e.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else e.count += 1;
}

export function reset(key: string) {
  buckets.delete(key);
}
