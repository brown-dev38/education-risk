import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { pdfResponse, renderOrigin } from "../../lib/pdf";
import { mailEnabled } from "../../lib/mail";

const env = process.env as Record<string, string | undefined>;
const saved = { NODE_ENV: env.NODE_ENV, PORT: env.PORT, PDF_RENDER_ORIGIN: env.PDF_RENDER_ORIGIN };
const req = new Request("https://risk.example.ac.th/api/export/reports/1/pdf");

describe("renderOrigin", () => {
  afterEach(() => Object.assign(env, saved));

  it("ใช้ PDF_RENDER_ORIGIN ถ้าตั้งไว้ (ตัด / ท้าย)", () => {
    env.PDF_RENDER_ORIGIN = " http://10.0.0.5:3000/ ";
    assert.equal(renderOrigin(req), "http://10.0.0.5:3000");
  });
  it("production: 127.0.0.1:PORT ไม่ใช้ Host ของคำขอ", () => {
    delete env.PDF_RENDER_ORIGIN;
    env.NODE_ENV = "production";
    env.PORT = "4000";
    assert.equal(renderOrigin(req), "http://127.0.0.1:4000");
    delete env.PORT;
    assert.equal(renderOrigin(req), "http://127.0.0.1:3000");
  });
  it("dev: origin ของคำขอ", () => {
    delete env.PDF_RENDER_ORIGIN;
    env.NODE_ENV = "development";
    assert.equal(renderOrigin(req), "https://risk.example.ac.th");
  });
});

describe("pdfResponse", () => {
  it("ส่งไฟล์ PDF ให้ดาวน์โหลด ชื่อไฟล์ภาษาไทย encode แล้ว ไม่ cache", async () => {
    const res = pdfResponse(new Uint8Array([37, 80, 68, 70]), "ทะเบียน 1.pdf");
    assert.equal(res.headers.get("Content-Type"), "application/pdf");
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    const cd = res.headers.get("Content-Disposition")!;
    assert.ok(cd.startsWith("attachment;"));
    assert.ok(cd.includes(`filename*=UTF-8''${encodeURIComponent("ทะเบียน 1.pdf")}`));
    assert.ok(!/[^\x20-\x7e]/.test(cd), "header ต้องเป็น ASCII");
    assert.equal(Buffer.from(await res.arrayBuffer()).toString(), "%PDF");
  });
});

describe("mailEnabled", () => {
  it("ไม่ตั้ง SMTP_HOST → ปิดอีเมล (แจ้งเตือนในเว็บอย่างเดียว)", () => assert.equal(mailEnabled(), false));
});
