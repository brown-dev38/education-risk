import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ReportDetail } from "../../lib/queries";
import { reportSections, sectionsToCsv } from "../../lib/report-export";
import { DEFAULT_SCALES } from "../../lib/risk";

const at = (d: string) => new Date(`${d}T05:00:00.000Z`); // 12:00 น. เวลาไทย

/** เรื่องตัวอย่างที่ผ่านทุกขั้น (เฉพาะฟิลด์ที่ reportSections ใช้) */
function fixture(over: Record<string, unknown> = {}): ReportDetail {
  return {
    code: "RPT-2569-0001",
    title: "นักศึกษาลื่นล้มในห้องปฏิบัติการ",
    status: "CLOSED",
    category: { name: "ความปลอดภัย" },
    topic: { name: "อุบัติเหตุ" },
    occurredAt: at("2026-12-01"),
    createdAt: at("2026-12-02"),
    reporter: { name: "ผู้รายงาน ก" },
    isUrgent: true,
    program: "แพทยศาสตรบัณฑิต",
    yearLevels: [{ name: "ปี 3" }, { name: "ปี 4" }],
    site: null,
    course: "",
    witness: null,
    location: "ห้อง 201",
    reportedSeverity: 3,
    description: "พื้นเปียก",
    immediateAction: null,
    assessments: [
      { stage: "INITIAL", round: 0, likelihood: 2, impact: 3, score: 6, recurrenceCount: 1, triggers: [], decisionReason: null },
      { stage: "RESIDUAL", round: 1, likelihood: 1, impact: 2, score: 2, recurrenceCount: 1, triggers: ["RECURRENCE"], decisionReason: "ปิดได้" },
    ],
    risk: { code: "RR-2569-0001", title: "อุบัติเหตุในห้องปฏิบัติการ" },
    department: { name: "ฝ่ายอาคาร" },
    dueDate: at("2026-12-20"),
    screeningNote: "",
    referral: null,
    actions: [
      {
        round: 1,
        rootCause: "ท่อรั่ว",
        actionTaken: "ซ่อมท่อ",
        measures: [{ type: "PREVENTIVE", detail: "ตรวจท่อทุกเดือน" }],
        outcome: "RESOLVED",
        unresolvedReason: null,
        createdBy: { name: "เจ้าหน้าที่ ข" },
        createdAt: at("2026-12-05"),
      },
    ],
    decisions: [],
    closedAt: at("2026-12-06"),
    closingSummary: "แก้ไขเรียบร้อย",
    duplicateOf: null,
    history: [
      { createdAt: at("2026-12-02"), from: null, to: "SUBMITTED", actor: { name: "ผู้รายงาน ก" }, note: null },
      { createdAt: at("2026-12-03"), from: "SUBMITTED", to: "IN_PROGRESS", actor: { name: "เลขา" }, note: "มอบหมาย" },
      { createdAt: at("2026-12-04"), from: "IN_PROGRESS", to: "IN_PROGRESS", actor: { name: "เลขา" }, note: "แก้ไขผู้รับผิดชอบ" },
    ],
    ...over,
  } as unknown as ReportDetail;
}

const row = (s: ReturnType<typeof reportSections>, title: string, label: string) =>
  s.find((x) => x.title === title)?.rows.find(([l]) => l === label)?.[1];

describe("reportSections", () => {
  it("เรื่องที่ปิดแล้ว มีครบทุกส่วนตามลำดับ workflow", () => {
    assert.deepEqual(
      reportSections(fixture(), DEFAULT_SCALES).map((s) => s.title),
      ["ข้อมูลรายงานเหตุการณ์", "คัดกรอง / มอบหมาย", "หน่วยงานแก้ไข + ประเมิน", "ปิดเรื่อง", "ประวัติการดำเนินการ"],
    );
  });
  it("ข้อมูลรายงาน: ค่าว่างแสดง — ชั้นปีหลายค่า และระดับความรุนแรงพร้อมชื่อระดับ", () => {
    const s = reportSections(fixture(), DEFAULT_SCALES);
    const t = "ข้อมูลรายงานเหตุการณ์";
    assert.equal(row(s, t, "สถานะ"), "ปิดเรื่อง");
    assert.equal(row(s, t, "ชั้นปี"), "ปี 3, ปี 4");
    assert.equal(row(s, t, "หน่วยงานหรือแหล่งฝึก"), "—");
    assert.equal(row(s, t, "รายวิชาหรือกิจกรรม"), "—");
    assert.equal(row(s, t, "เหตุเร่งด่วน"), "ใช่");
    assert.equal(row(s, t, "ความรุนแรงเบื้องต้น (ผู้รายงาน)"), `3 — ${DEFAULT_SCALES.impact[2].label}`);
  });
  it("ผู้รายงานไม่เปิดเผย", () => {
    assert.equal(row(reportSections(fixture({ reporter: null }), DEFAULT_SCALES), "ข้อมูลรายงานเหตุการณ์", "ผู้รายงาน"), "ไม่เปิดเผย");
  });
  it("คัดกรอง: คะแนน ระดับ และเกณฑ์", () => {
    const s = reportSections(fixture(), DEFAULT_SCALES);
    assert.equal(row(s, "คัดกรอง / มอบหมาย", "ประเมินเบื้องต้น"), "2 × 3 = 6 (ปานกลาง)");
    assert.equal(row(s, "คัดกรอง / มอบหมาย", "เกณฑ์เข้าคณะกรรมการ"), "ไม่เข้าเกณฑ์");
    assert.equal(row(s, "คัดกรอง / มอบหมาย", "หน่วยงานรับผิดชอบ"), "ฝ่ายอาคาร");
  });
  it("ผลแก้ไข: มาตรการ ผลประเมิน และเหตุผลที่ต่างจากระบบ", () => {
    const s = reportSections(fixture(), DEFAULT_SCALES);
    const t = "หน่วยงานแก้ไข + ประเมิน";
    assert.equal(row(s, t, "มาตรการป้องกัน 1"), "ตรวจท่อทุกเดือน");
    assert.equal(row(s, t, "ผลการแก้ไข"), "ยุติปัญหาได้");
    assert.equal(row(s, t, "ประเมินหลังแก้ไข"), "1 × 2 = 2 (ต่ำ)");
    assert.equal(row(s, t, "เกณฑ์เข้าคณะกรรมการ"), "เกิดซ้ำบ่อย");
    assert.equal(row(s, t, "เหตุผลที่ต่างจากระบบเสนอ"), "ปิดได้");
  });
  it("หลายรอบ: หัวข้อมีเลขรอบ และยุติไม่ได้แสดงเหตุผล", () => {
    const base = fixture();
    const second = { ...base.actions[0], round: 2, outcome: "UNRESOLVED", unresolvedReason: "รองบประมาณ" };
    const s = reportSections(fixture({ actions: [base.actions[0], second] }), DEFAULT_SCALES);
    assert.ok(s.some((x) => x.title === "หน่วยงานแก้ไข + ประเมิน (รอบ 1)"));
    assert.equal(row(s, "หน่วยงานแก้ไข + ประเมิน (รอบ 2)", "เหตุผลที่ยุติปัญหาไม่ได้"), "รองบประมาณ");
    assert.equal(row(s, "หน่วยงานแก้ไข + ประเมิน (รอบ 2)", "ผลการแก้ไข"), "ยุติปัญหาไม่ได้");
  });
  it("มติคณะกรรมการ", () => {
    const s = reportSections(
      fixture({ decisions: [{ summary: "ให้ปรับปรุงพื้น", meeting: { meetingNo: "3/2569", meetingDate: at("2026-12-05") } }] }),
      DEFAULT_SCALES,
    );
    assert.equal(row(s, "มติคณะกรรมการ", "มติ"), "ให้ปรับปรุงพื้น");
    assert.match(row(s, "มติคณะกรรมการ", "การประชุม") ?? "", /^ครั้งที่ 3\/2569 · 5 ธ\.ค\. 2569/);
  });
  it("ส่งต่อภายนอก: หัวข้อประเมินเบื้องต้น ไม่มีหน่วยงานรับผิดชอบ", () => {
    const s = reportSections(
      fixture({
        status: "EXTERNAL_REFERRAL",
        department: null,
        actions: [],
        referral: { organization: "สำนักงานตำรวจ", letterNo: null, sentAt: at("2026-12-03"), respondedAt: null, outcome: null },
      }),
      DEFAULT_SCALES,
    );
    assert.deepEqual(s.map((x) => x.title), ["ข้อมูลรายงานเหตุการณ์", "ประเมินเบื้องต้น", "ส่งต่อภายนอก", "ประวัติการดำเนินการ"]);
    assert.equal(row(s, "ประเมินเบื้องต้น", "หน่วยงานรับผิดชอบ"), undefined);
    assert.equal(row(s, "ส่งต่อภายนอก", "วันที่ตอบกลับ"), "ยังไม่ตอบกลับ");
  });
  it("ยกเลิก / รวมเรื่องซ้ำ", () => {
    const s = reportSections(
      fixture({
        status: "CANCELLED",
        assessments: [],
        risk: null,
        department: null,
        actions: [],
        history: [],
        duplicateOf: { code: "RPT-2569-0002", title: "เรื่องเดิม" },
        closingSummary: "ซ้ำ",
      }),
      DEFAULT_SCALES,
    );
    assert.deepEqual(s.map((x) => x.title), ["ข้อมูลรายงานเหตุการณ์", "ยกเลิก / รวมเรื่องซ้ำ"]);
    assert.equal(row(s, "ยกเลิก / รวมเรื่องซ้ำ", "รวมซ้ำกับเรื่อง"), "RPT-2569-0002 เรื่องเดิม");
  });
  it("ประวัติ: แสดงการเปลี่ยนสถานะ ผู้ทำ และหมายเหตุ", () => {
    const rows = reportSections(fixture(), DEFAULT_SCALES).find((x) => x.title === "ประวัติการดำเนินการ")!.rows.map((r) => r[1]);
    assert.deepEqual(rows, ["รอคัดกรอง · ผู้รายงาน ก", "รอคัดกรอง → หน่วยงานดำเนินการ · เลขา · มอบหมาย", "หน่วยงานดำเนินการ · เลขา · แก้ไขผู้รับผิดชอบ"]);
  });
});

describe("sectionsToCsv", () => {
  it("มี BOM หัวตาราง 3 คอลัมน์ และขึ้นบรรทัดแบบ CRLF", () => {
    const csv = sectionsToCsv([{ title: "ส่วน ก", rows: [["หัวข้อ", "ค่า"]] }]);
    assert.ok(csv.startsWith("﻿"));
    assert.equal(csv, '﻿"ส่วน","หัวข้อ","ข้อมูล"\r\n"ส่วน ก","หัวข้อ","ค่า"\r\n');
  });
  it("escape เครื่องหมายคำพูด และคงขึ้นบรรทัดในเซลล์", () => {
    const csv = sectionsToCsv([{ title: "s", rows: [["l", 'เขาพูดว่า "ไม่"\r\nบรรทัด 2']] }]);
    assert.ok(csv.includes('"เขาพูดว่า ""ไม่""\nบรรทัด 2"'));
  });
  it("กัน CSV injection: ค่าที่ขึ้นต้นด้วย = + - @ ถูกเติม '", () => {
    for (const v of ["=1+1", "+cmd", "-2", "@SUM(A1)", "\tx"]) {
      assert.ok(sectionsToCsv([{ title: "s", rows: [["l", v]] }]).includes(`"'${v}"`), v);
    }
    assert.ok(sectionsToCsv([{ title: "s", rows: [["l", "ปกติ = ดี"]] }]).includes('"ปกติ = ดี"'));
  });
});
