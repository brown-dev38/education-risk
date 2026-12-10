import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import * as E from "@/actions/edit";
import * as C from "@/actions/committee";
import { assess, asUser, failed, form, inbox, iso, notesOf, ok, prisma, record, screen, seed, status, submit, toCommittee, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();
});

const info = (reportId: number, over: Record<string, unknown> = {}) =>
  form({
    reportId,
    title: "หัวข้อใหม่",
    description: "พื้นห้องปฏิบัติการเปียก",
    categoryId: f.catSafety,
    occurredAt: iso(new Date("2026-12-01T03:00:00Z")),
    reportedSeverity: 2,
    ...(over as Record<string, string>),
  });

describe("editReportInfo", () => {
  it("แก้ข้อมูลรายงาน บันทึกฟิลด์ที่เปลี่ยน + ไฟล์ และตั้งเร่งด่วนถือว่ารับทราบ", async () => {
    const id = await submit(f, { files: [new File(["a"], "เดิม.png")] });
    const old = await prisma.attachment.findFirstOrThrow({ where: { reportId: id } });
    asUser(f.users.secretary);
    ok(await E.editReportInfo(info(id, { isUrgent: "true", yearLevelIds: [f.year1], removeIds: [old.id], files: [new File(["b"], "ใหม่.pdf")] })));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id }, include: { attachments: true, yearLevels: true } });
    assert.equal(r.title, "หัวข้อใหม่");
    assert.ok(r.urgentAckAt);
    assert.deepEqual(r.attachments.map((a) => a.fileName), ["ใหม่.pdf"]);
    assert.deepEqual(r.yearLevels.map((y) => y.id), [f.year1]);
    const note = (await notesOf(id)).at(-1)!;
    assert.match(note, /^แก้ไขขั้นรายงานเหตุการณ์: /);
    for (const s of ["หัวข้อ", "วันที่เกิดเหตุ", "เร่งด่วน", "ชั้นปี", "เพิ่มไฟล์ ใหม่.pdf", "ลบไฟล์ เดิม.png"]) assert.ok(note.includes(s), s);
  });

  it("คงชั้นปีเดิมที่ถูกปิดใช้งานภายหลังได้ แต่เพิ่มใหม่ไม่ได้", async () => {
    const id = await submit(f);
    await prisma.riskReport.update({ where: { id }, data: { yearLevels: { connect: { id: f.year2 } } } });
    asUser(f.users.secretary);
    ok(await E.editReportInfo(info(id, { yearLevelIds: [f.year2] })));
    const other = await submit(f);
    asUser(f.users.secretary);
    failed(await E.editReportInfo(info(other, { yearLevelIds: [f.year2] })), /ไม่พบชั้นปี/);
  });

  it("ตรวจข้อมูล และ USER แก้ไม่ได้", async () => {
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await E.editReportInfo(info(id, { title: "" })), /หัวข้อและรายละเอียด/);
    failed(await E.editReportInfo(info(id, { reportedSeverity: "7" })), /1–5/);
    failed(await E.editReportInfo(info(9999)), /ไม่พบเรื่องนี้/);
    asUser(f.users.reporter);
    await assert.rejects(E.editReportInfo(info(id)), /ไม่มีสิทธิ์/);
  });
});

describe("editScreening", () => {
  const base = (f: Fixture, reportId: number): E.ScreeningEdit => ({
    reportId,
    riskId: null,
    likelihood: 2,
    impact: 2,
    departmentId: f.deptA,
    assigneeIds: [f.users.memberA1],
    dueDate: iso(new Date("2026-12-31")),
  });

  it("แก้คะแนนเบื้องต้น เปลี่ยนผู้รับผิดชอบ และแจ้งผู้ได้รับมอบหมายใหม่", async () => {
    const id = await submit(f);
    await screen(f, id, { assigneeIds: [f.users.memberA1] });
    asUser(f.users.secretary);
    ok(await E.editScreening({ ...base(f, id), likelihood: 4, impact: 4, assigneeIds: [f.users.memberA2] }));
    const init = await prisma.riskAssessment.findFirstOrThrow({ where: { reportId: id, stage: "INITIAL" } });
    assert.equal(init.score, 16);
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).committeeWatch, true);
    assert.deepEqual((await prisma.reportAssignee.findMany({ where: { reportId: id } })).map((a) => a.userId), [f.users.memberA2]);
    assert.match((await notesOf(id)).at(-1)!, /ประเมินเบื้องต้น 4×4=16, ผู้รับผิดชอบ: MemberA2/);
    assert.ok((await inbox(f.users.memberA2)).some((m) => m.startsWith("คุณได้รับมอบหมาย")));
  });

  it("เปลี่ยนหน่วยงานได้เฉพาะช่วงหน่วยงานดำเนินการและยังไม่บันทึกผล", async () => {
    const id = await submit(f);
    await screen(f, id);
    asUser(f.users.secretary);
    ok(await E.editScreening({ ...base(f, id), departmentId: f.deptB, assigneeIds: [f.users.memberB] }));
    await record(f, id, {}, f.users.memberB);
    asUser(f.users.secretary);
    failed(await E.editScreening({ ...base(f, id), assigneeIds: [] }), /บันทึกผลการแก้ไขแล้ว เปลี่ยนหน่วยงานไม่ได้/);
  });

  it("เรื่องปิดแล้ว: เปลี่ยนหน่วยงาน/ผู้รับผิดชอบไม่ได้ แต่แก้ส่วนอื่นได้ แม้ผู้รับผิดชอบเดิมย้ายหน่วยงานไปแล้ว", async () => {
    const id = await submit(f);
    await screen(f, id, { assigneeIds: [f.users.memberA1] });
    await record(f, id);
    await assess(f, id);
    await prisma.user.update({ where: { id: f.users.memberA1 }, data: { departmentId: f.deptB } });
    asUser(f.users.secretary);
    failed(await E.editScreening({ ...base(f, id), departmentId: f.deptB }), /เรื่องปิดแล้ว เปลี่ยนหน่วยงานไม่ได้/);
    failed(await E.editScreening({ ...base(f, id), assigneeIds: [] }), /เรื่องปิดแล้ว เปลี่ยนผู้รับผิดชอบไม่ได้/);
    ok(await E.editScreening({ ...base(f, id), screeningNote: "หมายเหตุใหม่" }));
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).screeningNote, "หมายเหตุใหม่");
  });

  it("ยังไม่คัดกรอง เปลี่ยนหน่วยงานไม่ได้ · ทะเบียนต้องมีอยู่", async () => {
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await E.editScreening(base(f, id)), /เฉพาะช่วงหน่วยงานดำเนินการ/);
    failed(await E.editScreening({ ...base(f, id), riskId: 9999 }), /ไม่พบรายการทะเบียน/);
  });
});

describe("editReferral", () => {
  it("แก้ข้อมูลส่งต่อภายนอก", async () => {
    const { referReport } = await import("@/actions/reports");
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await E.editReferral({ reportId: id, organization: "x", sentAt: iso(new Date()) }), /ไม่ได้ส่งต่อภายนอก/);
    ok(await referReport({ reportId: id, riskMode: "none", likelihood: 1, impact: 1, updateRegister: false, organization: "ตำรวจ", sentAt: iso(new Date()) }));
    failed(await E.editReferral({ reportId: id, organization: "", sentAt: iso(new Date()) }), /หน่วยงานภายนอกและวันที่ส่ง/);
    ok(await E.editReferral({ reportId: id, organization: "อัยการ", letterNo: "1", sentAt: iso(new Date()), outcome: "สั่งฟ้อง" }));
    assert.equal((await prisma.externalReferral.findUniqueOrThrow({ where: { reportId: id } })).organization, "อัยการ");
    assert.match((await notesOf(id)).at(-1)!, /แก้ไขขั้นส่งต่อภายนอก: หน่วยงานภายนอก, เลขหนังสือ, วันที่ส่ง, ผลจากภายนอก/);
  });
});

describe("editAction", () => {
  it("แก้ผลรอบล่าสุด: ผลเปลี่ยน → คำนวณเกณฑ์ของการประเมินใหม่ (คงคำตัดสินเดิม)", async () => {
    const id = await submit(f);
    await screen(f, id);
    asUser(f.users.secretary);
    failed(await E.editAction(form({ reportId: id, actionTaken: "x", outcome: "RESOLVED" })), /ยังไม่มีผลการแก้ไข/);
    await record(f, id);
    await assess(f, id);
    asUser(f.users.secretary);
    failed(await E.editAction(form({ reportId: id, actionTaken: "x", outcome: "UNRESOLVED" })), /เหตุผล/);
    ok(await E.editAction(form({ reportId: id, actionTaken: "ซ่อมใหม่", outcome: "UNRESOLVED", unresolvedReason: "รอ", measures: JSON.stringify([{ type: "CORRECTIVE", detail: "x" }]) })));
    const res = await prisma.riskAssessment.findFirstOrThrow({ where: { stage: "RESIDUAL" } });
    assert.deepEqual(res.triggers, ["UNRESOLVED"]);
    assert.equal(res.needsCommittee, false);
    assert.equal(await status(id), "CLOSED");
    assert.match((await notesOf(id)).at(-1)!, /การแก้ไข, ผลการแก้ไข, เหตุผลที่ยุติปัญหาไม่ได้, มาตรการแก้ไขและป้องกัน/);
  });
});

describe("editResidual", () => {
  it("แก้คะแนนอย่างเดียว: ปรับทะเบียน + บันทึกประวัติ", async () => {
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 3, currentImpact: 3, currentScore: 9, currentLevel: "MEDIUM" },
    });
    const id = await submit(f);
    await screen(f, id);
    await prisma.riskReport.update({ where: { id }, data: { riskId: risk.id } });
    await record(f, id);
    await assess(f, id);
    asUser(f.users.secretary);
    ok(await E.editResidual({ reportId: id, likelihood: 2, impact: 2, toCommittee: false }));
    assert.equal((await prisma.riskAssessment.findFirstOrThrow({ where: { stage: "RESIDUAL" } })).score, 4);
    assert.equal((await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id } })).residualScore, 4);
    assert.match((await notesOf(id)).at(-1)!, /แก้ไขขั้นประเมิน: ประเมินหลังแก้ไข 2×2=4/);
  });

  it("ไม่ทับทะเบียนถ้ามีเหตุการณ์ทะเบียนใหม่กว่า", async () => {
    const risk = await prisma.riskRegister.create({
      data: { code: "RR-1", title: "t", description: "d", categoryId: f.catSafety, ownerDepartmentId: f.deptA, currentLikelihood: 3, currentImpact: 3, currentScore: 9, currentLevel: "MEDIUM" },
    });
    const id = await submit(f);
    await screen(f, id);
    await prisma.riskReport.update({ where: { id }, data: { riskId: risk.id } });
    await record(f, id);
    await assess(f, id);
    const { reviewRisk } = await import("@/actions/register");
    await new Promise((r) => setTimeout(r, 1100));
    asUser(f.users.secretary);
    ok(await reviewRisk({ riskId: risk.id, measures: "ทบทวน", likelihood: 3, impact: 1, status: "ACTIVE" }));
    ok(await E.editResidual({ reportId: id, likelihood: 2, impact: 2, toCommittee: false }));
    assert.equal((await prisma.riskRegister.findUniqueOrThrow({ where: { id: risk.id } })).residualScore, 3);
  });

  it("ปิดเรื่อง → เข้าคณะกรรมการ: ล้างการปิด แจ้งกรรมการ", async () => {
    const id = await submit(f);
    await screen(f, id);
    await record(f, id);
    await assess(f, id);
    asUser(f.users.secretary);
    failed(await E.editResidual({ reportId: id, likelihood: 1, impact: 2, toCommittee: true }), /ระบบเสนอไม่เข้าคณะกรรมการ/);
    ok(await E.editResidual({ reportId: id, likelihood: 1, impact: 2, toCommittee: true, reason: "ประเด็นอ่อนไหว" }));
    const r = await prisma.riskReport.findUniqueOrThrow({ where: { id } });
    assert.equal(r.status, "COMMITTEE_REVIEW");
    assert.equal(r.closedAt, null);
    assert.equal(r.closingSummary, null);
    assert.match((await notesOf(id)).at(-1)!, /ปิดเรื่อง → เข้าคณะกรรมการ · เหตุผล: ประเด็นอ่อนไหว · สรุปผลเดิม: แก้ไขแล้ว/);
    assert.match((await inbox(f.users.committee)).at(-1)!, /^เรื่องรอเข้าที่ประชุม/);
  });

  it("เข้าคณะกรรมการ → ปิดเรื่อง: ต้องสรุปผล ถอดออกจากวาระ · มีมติแล้วเปลี่ยนไม่ได้", async () => {
    const id = await toCommittee(f);
    asUser(f.users.secretary);
    const m = ok(await C.createMeeting({ meetingNo: "1", meetingDate: iso(new Date()), reportIds: [id] })).id;
    failed(await E.editResidual({ reportId: id, likelihood: 1, impact: 1, toCommittee: false }), /สรุปผลการดำเนินการ/);
    ok(await E.editResidual({ reportId: id, likelihood: 1, impact: 1, toCommittee: false, closingSummary: "จบ" }));
    assert.equal(await status(id), "CLOSED");
    assert.equal(await prisma.agendaItem.count({ where: { meetingId: m } }), 0);

    const id2 = await toCommittee(f);
    asUser(f.users.secretary);
    ok(await C.uploadMinutes(form({ meetingId: m, file: [new File(["%PDF"], "m.pdf")] })));
    ok(await C.recordDecision({ reportId: id2, meetingId: m, summary: "x" }));
    failed(await E.editResidual({ reportId: id2, likelihood: 1, impact: 1, toCommittee: false, closingSummary: "x" }), /มีมติคณะกรรมการแล้ว/);
  });

  it("ยังไม่มีผลประเมิน", async () => {
    const id = await submit(f);
    asUser(f.users.secretary);
    failed(await E.editResidual({ reportId: id, likelihood: 1, impact: 1, toCommittee: false }), /ยังไม่มีผลการประเมิน/);
  });
});

describe("editDecision / editClosing", () => {
  it("แก้มติ และสรุปตอนปิด", async () => {
    const id = await toCommittee(f);
    asUser(f.users.secretary);
    failed(await E.editClosing({ reportId: id, closingSummary: "x" }), /ยังไม่ปิด/);
    const m = ok(await C.createMeeting({ meetingNo: "7/2569", meetingDate: iso(new Date()), reportIds: [id] })).id;
    ok(await C.uploadMinutes(form({ meetingId: m, file: [new File(["%PDF"], "m.pdf")] })));
    ok(await C.recordDecision({ reportId: id, meetingId: m, summary: "เดิม" }));
    const d = await prisma.committeeDecision.findFirstOrThrow();
    failed(await E.editDecision({ decisionId: d.id, summary: " " }), /ระบุมติ/);
    failed(await E.editDecision({ decisionId: 9999, summary: "x" }), /ไม่พบมติ/);
    ok(await E.editDecision({ decisionId: d.id, summary: "ใหม่" }));
    assert.equal((await prisma.committeeDecision.findFirstOrThrow()).summary, "ใหม่");
    assert.match((await notesOf(id)).at(-1)!, /แก้ไขขั้นคณะกรรมการ: มติที่ประชุม 7\/2569/);
    ok(await E.editClosing({ reportId: id, closingSummary: "สรุปใหม่" }));
    assert.equal((await prisma.riskReport.findUniqueOrThrow({ where: { id } })).closingSummary, "สรุปใหม่");
    ok(await E.editClosing({ reportId: id, closingSummary: "สรุปใหม่" }));
    assert.equal((await notesOf(id)).at(-1), "แก้ไขขั้นปิดเรื่อง: ไม่มีการเปลี่ยนแปลง");
  });
});
