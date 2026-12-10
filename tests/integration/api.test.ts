import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { GET as attachment } from "@/app/api/attachments/[id]/route";
import { GET as notifications } from "@/app/api/notifications/route";
import { GET as cronGet, POST as cronPost } from "@/app/api/cron/reminders/route";
import { GET as exportCsv } from "@/app/api/export/reports/[id]/route";
import { GET as exportXlsx } from "@/app/api/export/reports/route";
import { assess, asUser, prisma, record, screen, seed, submit, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const ctx = (id: number | string) => ({ params: Promise.resolve({ id: String(id) }) }) as never;
const req = (url = "http://localhost/x", init?: RequestInit) => new Request(url, init);

describe("GET /api/attachments/[id]", () => {
  let reporterFile: number;
  let deptFile: number;
  beforeEach(async () => {
    const id = await submit(f, { files: [new File(["หลักฐาน"], "รูป.png")] });
    await screen(f, id, { assigneeIds: [f.users.memberA1] });
    const { recordAction } = await import("@/actions/handling");
    const { form, ok } = await import("./helpers");
    asUser(f.users.memberA1);
    ok(await recordAction(form({ reportId: id, actionTaken: "x", outcome: "RESOLVED", files: [new File(["%PDF"], "ผล.pdf")] })));
    reporterFile = (await prisma.attachment.findFirstOrThrow({ where: { stage: "SUBMITTED" } })).id;
    deptFile = (await prisma.attachment.findFirstOrThrow({ where: { stage: "IN_PROGRESS" } })).id;
  });

  it("ไม่ได้ล็อกอิน → 401 · id ไม่ใช่ตัวเลข → 404", async () => {
    asUser(null);
    assert.equal((await attachment(req(), ctx(reporterFile))).status, 401);
    asUser(f.users.secretary);
    assert.equal((await attachment(req(), ctx("abc"))).status, 404);
  });

  it("เจ้าหน้าที่ดาวน์โหลดได้ทุกไฟล์ พร้อม header ปลอดภัย", async () => {
    asUser(f.users.committee);
    const res = await attachment(req(), ctx(reporterFile));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Content-Type"), "image/png");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    assert.match(res.headers.get("Content-Disposition")!, /^inline; filename\*=UTF-8''/);
    assert.equal(await res.text(), "หลักฐาน");
  });

  it("ผู้รายงานเห็นเฉพาะไฟล์ตน · สมาชิกหน่วยงานเห็นทุกไฟล์ · หน่วยงานอื่นไม่เห็น", async () => {
    asUser(f.users.reporter);
    assert.equal((await attachment(req(), ctx(reporterFile))).status, 200);
    assert.equal((await attachment(req(), ctx(deptFile))).status, 404);
    asUser(f.users.memberA2);
    assert.equal((await attachment(req(), ctx(reporterFile))).status, 200);
    assert.equal((await attachment(req(), ctx(deptFile))).status, 200);
    asUser(f.users.memberB);
    assert.equal((await attachment(req(), ctx(deptFile))).status, 404);
  });

  it("ย้ายหน่วยงานแล้ว ยังเปิดไฟล์ของเรื่องที่เคยรับผิดชอบได้", async () => {
    await prisma.user.update({ where: { id: f.users.memberA1 }, data: { departmentId: f.deptB } });
    asUser(f.users.memberA1);
    assert.equal((await attachment(req(), ctx(deptFile))).status, 200);
  });

  it("ไฟล์หายจาก storage → 404", async () => {
    await prisma.attachment.update({ where: { id: deptFile }, data: { storageKey: "missing.pdf" } });
    asUser(f.users.admin);
    assert.equal((await attachment(req(), ctx(deptFile))).status, 404);
  });
});

describe("GET /api/notifications", () => {
  it("จำนวนที่ยังไม่อ่าน + 8 รายการล่าสุดของตนเอง", async () => {
    for (let i = 0; i < 10; i++) await submit(f);
    asUser(null);
    assert.equal((await notifications()).status, 401);
    asUser(f.users.secretary);
    const res = await notifications();
    assert.equal(res.headers.get("Cache-Control"), "no-store");
    const body = await res.json();
    assert.equal(body.unread, 10);
    assert.equal(body.items.length, 8);
    assert.equal(body.items[0].read, false);
  });
});

describe("/api/cron/reminders", () => {
  it("ใช้ CRON_SECRET (Bearer หรือ x-cron-secret) หรือ ADMIN ที่ล็อกอิน", async () => {
    asUser(null);
    assert.equal((await cronPost(req())).status, 401);
    assert.equal((await cronPost(req("http://localhost/x", { headers: { authorization: "Bearer wrong" } }))).status, 401);
    const ok1 = await cronPost(req("http://localhost/x", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } }));
    assert.equal(ok1.status, 200);
    assert.equal((await ok1.json()).ok, true);
    assert.equal((await cronGet(req("http://localhost/x", { headers: { "x-cron-secret": process.env.CRON_SECRET! } }))).status, 200);
    asUser(f.users.secretary);
    assert.equal((await cronGet(req())).status, 401);
    asUser(f.users.admin);
    assert.equal((await cronGet(req())).status, 200);
  });

  it("ไม่ได้ตั้ง CRON_SECRET → 503 (เว้นแต่ ADMIN)", async () => {
    const saved = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      asUser(null);
      assert.equal((await cronGet(req())).status, 503);
      asUser(f.users.admin);
      assert.equal((await cronGet(req())).status, 200);
    } finally {
      process.env.CRON_SECRET = saved;
    }
  });
});

describe("export", () => {
  it("CSV เรื่องเดียว: เฉพาะ staff", async () => {
    const id = await submit(f);
    await screen(f, id);
    await record(f, id);
    await assess(f, id);
    asUser(null);
    assert.equal((await exportCsv(req(), ctx(id))).status, 401);
    asUser(f.users.reporter);
    assert.equal((await exportCsv(req(), ctx(id))).status, 403);
    asUser(f.users.committee);
    assert.equal((await exportCsv(req(), ctx(9999))).status, 404);
    const res = await exportCsv(req(), ctx(id));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type")!, /^text\/csv/);
    const text = await res.text();
    assert.ok(text.includes('"ปิดเรื่อง","สรุปผล","แก้ไขแล้ว"'));
  });

  it("Excel ทั้งหมด: เฉพาะ staff ได้ไฟล์ xlsx", async () => {
    await submit(f);
    asUser(f.users.memberA1);
    assert.equal((await exportXlsx(req("http://localhost/api/export/reports"))).status, 403);
    asUser(f.users.secretary);
    const res = await exportXlsx(req("http://localhost/api/export/reports?status=SUBMITTED"));
    assert.equal(res.status, 200);
    assert.match(res.headers.get("Content-Type")!, /spreadsheetml/);
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 2).toString(), "PK");
  });
});
