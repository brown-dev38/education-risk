import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import * as A from "@/actions/reports";
import { buddhistYear } from "@/lib/codes";
import { asUser, daysAgo, failed, form, inbox, iso, notesOf, ok, prisma, record, screen, seed, status, submit, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const pdf = (name = "หลักฐาน.pdf") => new File(["%PDF-1.4"], name, { type: "application/pdf" });
const storagePath = (key: string) => path.resolve(process.env.STORAGE_DIR!, "attachments", key);

describe("submitReport", () => {
  it("สร้างเรื่อง ER-ปีพ.ศ.-0001 สถานะรอคัดกรอง บันทึกประวัติ และแจ้งเลขานุการ / ADMIN", async () => {
    const id = await submit(f, { isUrgent: true, topicId: f.topic, yearLevelIds: [f.year1] as unknown as string, program: "  แพทย์   ศาสตร์ " });
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id }, include: { yearLevels: true } });
    assert.equal(r.code, `ER-${buddhistYear()}-0001`);
    assert.equal(r.status, "SUBMITTED");
    assert.equal(r.topicId, f.topic);
    assert.equal(r.program, "แพทย์ ศาสตร์");
    assert.deepEqual(r.yearLevels.map((y) => y.id), [f.year1]);
    assert.deepEqual(await notesOf(id), [""]);
    assert.match((await inbox(f.users.secretary))[0], /^🚨 เหตุเร่งด่วน ER-/);
    assert.equal((await inbox(f.users.admin)).length, 1);
    assert.equal((await inbox(f.users.reporter)).length, 0, "ไม่แจ้งผู้กระทำเอง");
  });

  it("เลขที่เรียงต่อกัน", async () => {
    await submit(f);
    const id2 = await submit(f);
    assert.match((await prisma.riskReport.findUniqueOrThrow({ where: { id: id2 } })).code, /-0002$/);
  });

  it("แนบไฟล์: บันทึกไฟล์และ attachment ขั้น SUBMITTED", async () => {
    const id = await submit(f, { files: [pdf()] });
    const [a] = await prisma.attachment.findMany({ where: { reportId: id } });
    assert.equal(a.stage, "SUBMITTED");
    assert.equal(a.fileName, "หลักฐาน.pdf");
    assert.ok(existsSync(storagePath(a.storageKey)));
  });

  it("ตรวจข้อมูลที่จำเป็น", async () => {
    asUser(f.users.reporter);
    const base = { title: "x", description: "y", categoryId: f.catSafety, occurredAt: iso(daysAgo(1)), reportedSeverity: 3 };
    failed(await A.submitReport(form({ ...base, title: "" })), /หัวข้อ/);
    failed(await A.submitReport(form({ ...base, description: " " })), /อธิบายเหตุการณ์/);
    failed(await A.submitReport(form({ ...base, categoryId: null })), /หมวดความเสี่ยงหลัก/);
    failed(await A.submitReport(form({ ...base, occurredAt: "x" })), /วันที่เกิดเหตุ/);
    failed(await A.submitReport(form({ ...base, occurredAt: iso(daysAgo(-1)) })), /ไม่เป็นอนาคต/);
    failed(await A.submitReport(form({ ...base, reportedSeverity: 6 })), /ความรุนแรง/);
    failed(await A.submitReport(form({ ...base, categoryId: 9999 })), /ไม่พบหมวด/);
    failed(await A.submitReport(form({ ...base, files: [new File(["x"], "a.exe")] })), /ไม่รองรับไฟล์/);
    failed(await A.submitReport(form({ ...base, yearLevelIds: [f.year2] })), /ไม่พบชั้นปี/);
    failed(await A.submitReport(form({ ...base, categoryId: f.catCurriculum, topicId: f.topic })), /ประเด็นย่อย/);
    assert.equal(await prisma.riskReport.count(), 0);
  });

  it("ต้องล็อกอิน", async () => {
    asUser(null);
    await assert.rejects(A.submitReport(form({})), /REDIRECT \/login/);
  });
});

describe("screenReport", () => {
  it("มอบหมายหน่วยงาน + ผู้รับผิดชอบ + ประเมินเบื้องต้น และแจ้งผู้เกี่ยวข้อง", async () => {
    const id = await submit(f);
    const r = await screen(f, id, { assigneeIds: [f.users.memberA1], screeningNote: "ด่วน" });
    assert.equal(r.committeeWatch, false);
    const rep = await prisma.riskReport.findUniqueOrThrow({ where: { id }, include: { assessments: true, assignees: true } });
    assert.equal(rep.status, "IN_PROGRESS");
    assert.equal(rep.departmentId, f.deptA);
    assert.equal(rep.screeningNote, "ด่วน");
    assert.deepEqual(rep.assignees.map((a) => a.userId), [f.users.memberA1]);
    assert.equal(rep.assessments[0].stage, "INITIAL");
    assert.equal(rep.assessments[0].score, 4);
    assert.equal(rep.assessments[0].recurrenceCount, 1);
    assert.match((await notesOf(id))[1], /มอบหมาย หน่วยงาน A \(ผู้รับผิดชอบ: MemberA1\) · ประเมินเบื้องต้น 2×2=4/);
    assert.match((await inbox(f.users.reporter))[0], /ส่งให้หน่วยงาน Aดำเนินการแล้ว/);
    const a1 = await inbox(f.users.memberA1);
    assert.ok(a1.some((m) => m.startsWith("คุณได้รับมอบหมาย")));
    assert.ok((await inbox(f.users.memberA2)).some((m) => /^มอบหมาย .* ให้หน่วยงาน A/.test(m)));
    assert.equal((await inbox(f.users.memberB)).length, 0);
  });

  it("เข้าเกณฑ์กรรมการ → ติดธงเฝ้าระวังและแจ้งกรรมการ", async () => {
    const id = await submit(f);
    const r = await screen(f, id, { likelihood: 4, impact: 3 });
    assert.equal(r.committeeWatch, true);
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).committeeWatch, true);
    assert.match((await inbox(f.users.committee))[0], /^เฝ้าระวัง .*คะแนนความเสี่ยงสูง, โอกาสเกิดสูง/);
  });

  it("สร้างรายการทะเบียนใหม่ RR-ปี-001 และนับเกิดซ้ำกับเรื่องในทะเบียนเดียวกัน", async () => {
    const id1 = await submit(f);
    await screen(f, id1, {
      riskMode: "new",
      newRisk: { title: "พื้นลื่น", description: "พื้นเปียก", categoryId: f.catSafety, ownerDepartmentId: f.deptA },
    });
    const risk = await prisma.riskRegister.findFirstOrThrow();
    assert.equal(risk.code, `RR-${buddhistYear()}-001`);
    assert.equal(risk.currentScore, 4);

    for (const n of [2, 3]) {
      const id = await submit(f);
      await screen(f, id, { riskMode: "existing", riskId: risk.id, updateRegister: n === 3, likelihood: 3, impact: 3 });
      const a = await prisma.riskAssessment.findFirstOrThrow({ where: { reportId: id } });
      assert.equal(a.recurrenceCount, n);
    }
    const a3 = await prisma.riskAssessment.findFirstOrThrow({ where: { recurrenceCount: 3 } });
    assert.deepEqual(a3.triggers, ["RECURRENCE"]);
    assert.equal((await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id } })).currentScore, 9, "updateRegister ปรับระดับ");
  });

  it("ปฏิเสธ: ไม่มีสิทธิ์ / ค่าไม่ถูกต้อง / ผู้รับผิดชอบต่างหน่วยงาน / ทะเบียนเลิกใช้ / สถานะเปลี่ยนแล้ว", async () => {
    const id = await submit(f);
    asUser(f.users.committee);
    await assert.rejects(A.screenReport({} as A.ScreenInput), /ไม่มีสิทธิ์/);
    asUser(f.users.secretary);
    const base: A.ScreenInput = { reportId: id, riskMode: "none", likelihood: 2, impact: 2, updateRegister: false, departmentId: f.deptA, dueDate: iso(new Date()) };
    failed(await A.screenReport({ ...base, likelihood: 0 }), /1–5/);
    failed(await A.screenReport({ ...base, dueDate: "" }), /กำหนดเสร็จ/);
    failed(await A.screenReport({ ...base, departmentId: 999 }), /ไม่พบหน่วยงาน/);
    failed(await A.screenReport({ ...base, assigneeIds: [f.users.memberB] }), /ผู้รับผิดชอบต้องเป็นผู้ใช้ที่ใช้งานอยู่ในหน่วยงาน/);
    const retired = await prisma.riskRegister.create({
      data: { code: "RR-X", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 1, currentImpact: 1, currentScore: 1, currentLevel: "LOW", status: "RETIRED" },
    });
    failed(await A.screenReport({ ...base, riskMode: "existing", riskId: retired.id }), /ทะเบียนที่ใช้งานอยู่/);
    failed(await A.screenReport({ ...base, riskMode: "new", newRisk: { title: "", description: "", categoryId: f.catSafety, ownerDepartmentId: f.deptA } }), /ชื่อและรายละเอียด/);
    assert.equal(await status(id), "SUBMITTED", "transaction ย้อนกลับทั้งหมด");
    assert.equal(await prisma.riskAssessment.count(), 0);
    ok(await A.screenReport(base));
    failed(await A.screenReport(base), /สถานะของเรื่องเปลี่ยนไปแล้ว/);
  });
});

describe("referReport / closeReferral", () => {
  it("ส่งต่อภายนอก แล้วปิดเมื่อได้รับผล", async () => {
    const { closeReferral } = await import("@/actions/closing");
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await A.referReport({ reportId: id, riskMode: "none", likelihood: 2, impact: 2, updateRegister: false, organization: " ", sentAt: iso(new Date()) }), /หน่วยงานภายนอก/);
    ok(await A.referReport({ reportId: id, riskMode: "none", likelihood: 2, impact: 2, updateRegister: false, organization: "ตำรวจ", letterNo: "อว 1/2569", sentAt: iso(new Date()), note: "ด่วน" }));
    assert.equal(await status(id), "EXTERNAL_REFERRAL");
    assert.equal((await prisma.externalReferral.findUniqueOrThrow({ where: { reportId: id } })).letterNo, "อว 1/2569");
    assert.match((await notesOf(id))[1], /ส่งต่อ ตำรวจ · ประเมินเบื้องต้น 2×2=4 · ด่วน/);

    failed(await closeReferral({ reportId: id, respondedAt: "", outcome: "x" }), /วันที่ได้รับตอบกลับ/);
    failed(await closeReferral({ reportId: id, respondedAt: iso(new Date()), outcome: " " }), /สรุปผล/);
    ok(await closeReferral({ reportId: id, respondedAt: iso(new Date()), outcome: "จับกุมแล้ว" }));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id }, include: { referral: true } });
    assert.equal(r.status, "CLOSED");
    assert.equal(r.closingSummary, "จับกุมแล้ว");
    assert.equal(r.referral?.outcome, "จับกุมแล้ว");
    assert.ok((await inbox(f.users.reporter)).some((m) => m.includes("หน่วยงานภายนอกดำเนินการ")));
  });
});

describe("addReportToRegister", () => {
  it("สร้างรายการทะเบียนจากเรื่อง ใช้ผลประเมินหลังแก้ไขเป็นระดับคงเหลือ และบันทึกประวัติทะเบียน", async () => {
    const id = await submit(f);
    await screen(f, id);
    await record(f, id);
    const { assess } = await import("./helpers");
    await assess(f, id, { likelihood: 1, impact: 3 });
    asUser(f.users.secretary);
    const r = ok(await A.addReportToRegister({ reportId: id, title: "พื้นลื่น", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, likelihood: 3, impact: 4 }));
    const risk = await prisma.riskRegister.findUniqueOrThrow({ where: { id: r.riskId }, include: { history: true } });
    assert.equal(risk.currentScore, 12);
    assert.equal(risk.currentLevel, "HIGH");
    assert.equal(risk.residualScore, 3);
    assert.equal(risk.history[0].event, "CREATE");
    assert.equal(risk.history[0].reportId, id);
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).riskId, risk.id);
    failed(await A.addReportToRegister({ reportId: id, title: "x", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, likelihood: 1, impact: 1 }), /ผูกกับทะเบียนแล้ว/);
  });

  it("ตรวจข้อมูล และไม่รับเรื่องที่ยกเลิก", async () => {
    const id = await submit(f);
    asUser(f.users.secretary);
    const base = { reportId: id, title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, likelihood: 1, impact: 1 };
    failed(await A.addReportToRegister({ ...base, title: "" }), /ชื่อความเสี่ยง/);
    failed(await A.addReportToRegister({ ...base, impact: 9 }), /1–5/);
    ok(await A.cancelReport({ reportId: id, reason: "ซ้ำ" }));
    failed(await A.addReportToRegister(base), /ถูกยกเลิกแล้ว/);
  });
});

describe("setUrgent / acknowledgeUrgent", () => {
  it("ตั้งเร่งด่วนภายหลัง: รับทราบทันที แจ้งเลขานุการและหน่วยงาน", async () => {
    const id = await submit(f);
    await screen(f, id);
    asUser(f.users.admin);
    ok(await A.setUrgent(id, true));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id } });
    assert.equal(r.isUrgent, true);
    assert.ok(r.urgentAckAt);
    assert.ok((await inbox(f.users.secretary)).some((m) => m.startsWith("🚨 เหตุเร่งด่วน")));
    assert.ok((await inbox(f.users.memberA2)).some((m) => m.includes("กรุณาดำเนินการทันที")));
    ok(await A.setUrgent(id, true)); // ซ้ำ: ไม่มีอะไรเปลี่ยน
    assert.equal((await notesOf(id)).filter((n) => n === "ตั้งเป็นเหตุเร่งด่วน").length, 1);
    ok(await A.setUrgent(id, false));
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).urgentAckAt, null);
  });

  it("รับทราบเหตุเร่งด่วนครั้งเดียว และปิดเรื่องแล้วตั้งไม่ได้", async () => {
    const id = await submit(f, { isUrgent: true });
    asUser(f.users.secretary);
    ok(await A.acknowledgeUrgent(id));
    ok(await A.acknowledgeUrgent(id));
    assert.equal((await notesOf(id)).filter((n) => n === "รับทราบเหตุเร่งด่วน").length, 1);
    ok(await A.cancelReport({ reportId: id, reason: "x" }));
    failed(await A.setUrgent(id, false), /ปิดหรือยกเลิกแล้ว/);
  });
});

describe("reassignDepartment", () => {
  it("โอนงานไปหน่วยงานอื่น แทนที่ผู้รับผิดชอบ และแจ้งหน่วยงานใหม่", async () => {
    const id = await submit(f);
    await screen(f, id, { assigneeIds: [f.users.memberA1] });
    asUser(f.users.secretary);
    failed(await A.reassignDepartment({ reportId: id, departmentId: f.deptB, reason: " " }), /เหตุผล/);
    failed(await A.reassignDepartment({ reportId: id, departmentId: f.deptB, assigneeIds: [f.users.memberA1], reason: "x" }), /ผู้รับผิดชอบต้องเป็น/);
    ok(await A.reassignDepartment({ reportId: id, departmentId: f.deptB, assigneeIds: [f.users.memberB], reason: "มอบผิด" }));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id }, include: { assignees: true } });
    assert.equal(r.departmentId, f.deptB);
    assert.deepEqual(r.assignees.map((a) => a.userId), [f.users.memberB]);
    assert.match((await notesOf(id)).at(-1)!, /เปลี่ยนหน่วยงานเป็น หน่วยงาน B \(ผู้รับผิดชอบ: MemberB\): มอบผิด/);
    assert.ok((await inbox(f.users.memberB)).some((m) => m.startsWith("คุณได้รับมอบหมาย")));
  });

  it("เปลี่ยนได้เฉพาะช่วงหน่วยงานดำเนินการ", async () => {
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await A.reassignDepartment({ reportId: id, departmentId: f.deptB, reason: "x" }), /เฉพาะเรื่องที่หน่วยงานกำลังดำเนินการ/);
  });
});

describe("searchDuplicateTargets / cancelReport", () => {
  it("ค้นเรื่องหลัก (ไม่รวมตัวเองและเรื่องที่ยกเลิก) แล้วรวมเรื่องซ้ำ", async () => {
    const main = await submit(f, { title: "ไฟฟ้าดับ" });
    const dup = await submit(f, { title: "ไฟฟ้าดับอีก" });
    asUser(f.users.secretary);
    assert.deepEqual((await A.searchDuplicateTargets(dup, "ไฟฟ้า")).map((r) => r.id), [main]);
    failed(await A.cancelReport({ reportId: dup, reason: "" }), /เหตุผล/);
    failed(await A.cancelReport({ reportId: dup, reason: "x", duplicateOfId: dup }), /ตัวเอง/);
    ok(await A.cancelReport({ reportId: dup, reason: "เรื่องเดียวกัน", duplicateOfId: main }));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id: dup } });
    assert.equal(r.status, "CANCELLED");
    assert.equal(r.duplicateOfId, main);
    assert.match(r.closingSummary!, /^รวมเรื่องซ้ำกับ ER-.*: เรื่องเดียวกัน/);
    assert.deepEqual(await A.searchDuplicateTargets(main, ""), []);
    failed(await A.cancelReport({ reportId: main, reason: "x", duplicateOfId: dup }), /ถูกยกเลิกแล้ว/);
  });

  it("USER ค้นหาไม่ได้", async () => {
    asUser(f.users.reporter);
    await assert.rejects(A.searchDuplicateTargets(1, ""), /ไม่มีสิทธิ์/);
  });
});

describe("deleteReport", () => {
  it("ADMIN ลบถาวรพร้อมข้อมูลทุกขั้นและไฟล์ เมื่อพิมพ์เลขที่ตรง", async () => {
    const id = await submit(f, { files: [pdf()] });
    await screen(f, id, { assigneeIds: [f.users.memberA1] });
    await record(f, id);
    const key = (await prisma.attachment.findFirstOrThrow({ where: { reportId: id } })).storageKey;
    const code = (await prisma.riskReport.findUniqueOrThrow({ where: { id } })).code;

    asUser(f.users.secretary);
    await assert.rejects(A.deleteReport(id, code), /ไม่มีสิทธิ์/);
    asUser(f.users.admin);
    failed(await A.deleteReport(id, "ผิด"), /พิมพ์เลขที่/);
    ok(await A.deleteReport(id, code.toLowerCase()));
    assert.equal(await prisma.riskReport.count(), 0);
    assert.equal(await prisma.statusHistory.count(), 0);
    assert.equal(await prisma.notification.count({ where: { reportId: id } }), 0);
    assert.equal(await prisma.reportAssignee.count(), 0);
    assert.ok(!existsSync(storagePath(key)));
    failed(await A.deleteReport(id, code), /ไม่พบ/);
  });
});
