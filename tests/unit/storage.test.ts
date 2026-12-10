import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { ACCEPT_ATTR, MAX_FILE_SIZE, MAX_FILES, readStoredFile, removeFiles, saveFiles, validateFiles } from "../../lib/storage";

const file = (name: string, size = 10, type = "application/octet-stream") => new File([new Uint8Array(size)], name, { type });
const ROOT = path.resolve(process.env.STORAGE_DIR!, "attachments");

describe("validateFiles", () => {
  it("ไม่มีไฟล์ / ไฟล์ถูกต้อง → null", () => {
    assert.equal(validateFiles([]), null);
    assert.equal(validateFiles([file("a.PDF"), file("b.jpg"), file("c.docx")]), null);
  });
  it(`เกิน ${MAX_FILES} ไฟล์`, () => {
    assert.match(validateFiles(Array.from({ length: MAX_FILES + 1 }, (_, i) => file(`${i}.png`))) ?? "", /ไม่เกิน 5 ไฟล์/);
  });
  it("ชนิดไฟล์ไม่อนุญาต (รวมไม่มีนามสกุล)", () => {
    assert.match(validateFiles([file("x.exe")]) ?? "", /ไม่รองรับไฟล์ชนิด \.exe/);
    assert.match(validateFiles([file("x.html")]) ?? "", /\.html/);
    assert.match(validateFiles([file("noext")]) ?? "", /ไม่ทราบ/);
  });
  it("ใหญ่เกิน 10 MB / ว่างเปล่า", () => {
    assert.match(validateFiles([file("big.pdf", MAX_FILE_SIZE + 1)]) ?? "", /ใหญ่เกิน 10 MB/);
    assert.equal(validateFiles([file("ok.pdf", MAX_FILE_SIZE)]), null);
    assert.match(validateFiles([file("empty.pdf", 0)]) ?? "", /ว่างเปล่า/);
  });
  it("ACCEPT_ATTR ครอบคลุมทุกนามสกุลที่อนุญาต", () => {
    assert.equal(ACCEPT_ATTR, ".jpg,.jpeg,.png,.webp,.gif,.pdf,.doc,.docx,.xls,.xlsx");
  });
});

describe("saveFiles / readStoredFile / removeFiles", () => {
  it("บันทึกด้วยชื่อสุ่ม และ mime ตามนามสกุล (ไม่เชื่อค่าจาก browser)", async () => {
    const [saved] = await saveFiles([new File(["hello"], "../../evil/รายงาน.PDF", { type: "text/html" })]);
    assert.equal(saved.fileName, "รายงาน.PDF");
    assert.match(saved.storageKey, /^[0-9a-f-]{36}\.pdf$/);
    assert.equal(saved.mimeType, "application/pdf");
    assert.equal(saved.size, 5);
    assert.ok(existsSync(path.join(ROOT, saved.storageKey)));
    assert.equal((await readStoredFile(saved.storageKey)).toString(), "hello");

    await removeFiles([saved.storageKey]);
    assert.ok(!existsSync(path.join(ROOT, saved.storageKey)));
  });
  it("readStoredFile ไม่ยอมให้หลุดออกนอกโฟลเดอร์", async () => {
    const [saved] = await saveFiles([new File(["x"], "a.png")]);
    await assert.rejects(readStoredFile(`../../${saved.storageKey}x`));
    assert.equal((await readStoredFile(`../../../${saved.storageKey}`)).toString(), "x");
    await removeFiles([saved.storageKey]);
  });
  it("removeFiles ไม่ error เมื่อไม่มีไฟล์", async () => {
    await removeFiles(["not-exist.pdf"]);
  });
});
