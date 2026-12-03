import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

/** ไฟล์แนบเก็บนอก public/ ดาวน์โหลดผ่าน /api/attachments/[id] ที่ตรวจสิทธิ์เท่านั้น */
const ROOT = path.resolve(process.cwd(), process.env.STORAGE_DIR ?? "storage", "attachments");

export const MAX_FILE_SIZE = 10 * 1024 * 1024;
export const MAX_FILES = 5;

const ALLOWED: Record<string, string[]> = {
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".gif": ["image/gif"],
  ".pdf": ["application/pdf"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xls": ["application/vnd.ms-excel"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
};

export const ACCEPT_ATTR = Object.keys(ALLOWED).join(",");

export type StoredFile = { fileName: string; storageKey: string; mimeType: string; size: number };

/** ตรวจชนิด/ขนาด คืนข้อความผิดพลาดหรือ null */
export function validateFiles(files: File[]): string | null {
  if (files.length > MAX_FILES) return `แนบได้ไม่เกิน ${MAX_FILES} ไฟล์`;
  for (const f of files) {
    const ext = path.extname(f.name).toLowerCase();
    if (!ALLOWED[ext]) return `ไม่รองรับไฟล์ชนิด ${ext || "ไม่ทราบ"} (${f.name})`;
    if (f.size > MAX_FILE_SIZE) return `ไฟล์ ${f.name} ใหญ่เกิน 10 MB`;
    if (f.size === 0) return `ไฟล์ ${f.name} ว่างเปล่า`;
  }
  return null;
}

export async function saveFiles(files: File[]): Promise<StoredFile[]> {
  await mkdir(ROOT, { recursive: true });
  const saved: StoredFile[] = [];
  try {
    for (const f of files) {
      const ext = path.extname(f.name).toLowerCase();
      const storageKey = `${randomUUID()}${ext}`;
      await writeFile(path.join(ROOT, storageKey), Buffer.from(await f.arrayBuffer()));
      // ใช้ mime ตามนามสกุลที่อนุญาต ไม่เชื่อค่าที่ browser ส่งมา
      saved.push({ fileName: path.basename(f.name), storageKey, mimeType: ALLOWED[ext][0], size: f.size });
    }
  } catch (e) {
    await removeFiles(saved.map((s) => s.storageKey));
    throw e;
  }
  return saved;
}

export async function removeFiles(keys: string[]) {
  await Promise.all(keys.map((k) => unlink(path.join(ROOT, k)).catch(() => {})));
}

export async function readStoredFile(storageKey: string) {
  // storageKey มาจากฐานข้อมูล แต่กันไว้อีกชั้นไม่ให้หลุดออกนอก ROOT
  const full = path.join(ROOT, path.basename(storageKey));
  return readFile(full);
}
