import "server-only";
import { RISK_LEVEL_META, STATUS_META } from "@/lib/constants";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { MEASURE_LABEL, parseMeasures } from "@/lib/measures";
import type { ReportDetail } from "@/lib/queries";
import { levelOf, TRIGGER_LABEL, type CommitteeTrigger, type RiskScales } from "@/lib/risk";

// export เรื่องเดียว (CSV / PDF) — ใช้ข้อมูลจาก getReportDetail ซึ่งตรวจสิทธิ์และปิดชื่อผู้รายงานที่ไม่เปิดเผยแล้ว

export type ExportSection = { title: string; rows: [label: string, value: string][] };

const dash = (v: string | null | undefined) => (v && v.trim() ? v : "—");
const scoreText = (a: { likelihood: number; impact: number; score: number }) =>
  `${a.likelihood} × ${a.impact} = ${a.score} (${RISK_LEVEL_META[levelOf(a.score)].label})`;
const triggerText = (t: unknown) => {
  const list = Array.isArray(t) ? (t as CommitteeTrigger[]) : [];
  return list.length ? list.map((x) => TRIGGER_LABEL[x] ?? x).join(", ") : "ไม่เข้าเกณฑ์";
};
const outcomeText = (o: string) => (o === "RESOLVED" ? "ยุติปัญหาได้" : o === "UNRESOLVED" ? "ยุติปัญหาไม่ได้" : o);

/** ข้อมูลทุกขั้นของเรื่อง แบ่งเป็นส่วน ๆ ตามลำดับ workflow (ส่วนที่ยังไม่มีข้อมูลจะไม่ใส่) */
export function reportSections(r: ReportDetail, scales: RiskScales): ExportSection[] {
  const sections: ExportSection[] = [];
  const severity = r.reportedSeverity
    ? `${r.reportedSeverity} — ${scales.impact[r.reportedSeverity - 1]?.label ?? ""}`
    : "—";

  sections.push({
    title: "ข้อมูลรายงานเหตุการณ์",
    rows: [
      ["เลขที่", r.code],
      ["หัวข้อ", r.title],
      ["สถานะ", STATUS_META[r.status].label],
      ["หมวดความเสี่ยงหลัก", r.category.name],
      ["ประเด็นย่อย", dash(r.topic?.name)],
      ["วันที่เกิดเหตุ", fmtDateTime(r.occurredAt)],
      ["วันที่รายงาน", fmtDateTime(r.createdAt)],
      ["ผู้รายงาน", r.reporter ? r.reporter.name : "ไม่เปิดเผย"],
      ["เหตุเร่งด่วน", r.isUrgent ? "ใช่" : "ไม่ใช่"],
      ["หลักสูตร", dash(r.program)],
      ["ชั้นปี", dash(r.yearLevels.map((y) => y.name).join(", "))],
      ["หน่วยงานหรือแหล่งฝึก", dash(r.site)],
      ["รายวิชาหรือกิจกรรม", dash(r.course)],
      ["ผู้พบเห็นเหตุการณ์", dash(r.witness)],
      ["สถานที่เพิ่มเติม", dash(r.location)],
      ["ความรุนแรงเบื้องต้น (ผู้รายงาน)", severity],
      ["รายละเอียดเหตุการณ์", r.description],
      ["การช่วยเหลือหรือแก้ไขที่ทำแล้ว", dash(r.immediateAction)],
    ],
  });

  const initial = r.assessments.find((a) => a.stage === "INITIAL");
  if (initial || r.risk || r.department) {
    sections.push({
      title: r.referral ? "ประเมินเบื้องต้น" : "คัดกรอง / มอบหมาย",
      rows: [
        ["ทะเบียนความเสี่ยง", r.risk ? `${r.risk.code} ${r.risk.title}` : "—"],
        ["ประเมินเบื้องต้น", initial ? scoreText(initial) : "—"],
        ["เกิดซ้ำ (ตอนประเมิน)", initial ? `${initial.recurrenceCount} ครั้ง` : "—"],
        ["เกณฑ์เข้าคณะกรรมการ", initial ? triggerText(initial.triggers) : "—"],
        ...(r.referral
          ? []
          : ([
              ["หน่วยงานรับผิดชอบ", dash(r.department?.name)],
              ["กำหนดเสร็จ", r.dueDate ? fmtDate(r.dueDate) : "—"],
              ["หมายเหตุคัดกรอง", dash(r.screeningNote)],
            ] as [string, string][])),
      ],
    });
  }

  if (r.referral) {
    const f = r.referral;
    sections.push({
      title: "ส่งต่อภายนอก",
      rows: [
        ["หน่วยงานภายนอก", f.organization],
        ["เลขที่หนังสือ", dash(f.letterNo)],
        ["วันที่ส่ง", fmtDate(f.sentAt)],
        ["วันที่ตอบกลับ", f.respondedAt ? fmtDate(f.respondedAt) : "ยังไม่ตอบกลับ"],
        ["ผลจากภายนอก", dash(f.outcome)],
      ],
    });
  }

  const residuals = r.assessments.filter((a) => a.stage === "RESIDUAL");
  r.actions.forEach((a, i) => {
    const res = residuals.find((x) => x.round === a.round) ?? residuals[i];
    sections.push({
      title: r.actions.length > 1 ? `หน่วยงานแก้ไข + ประเมิน (รอบ ${a.round})` : "หน่วยงานแก้ไข + ประเมิน",
      rows: [
        ["สาเหตุ", dash(a.rootCause)],
        ["การแก้ไข", a.actionTaken],
        ...parseMeasures(a.measures).map((m, k) => [`มาตรการ${MEASURE_LABEL[m.type]} ${k + 1}`, m.detail] as [string, string]),
        ["ผลการแก้ไข", outcomeText(a.outcome)],
        ...(a.unresolvedReason ? [["เหตุผลที่ยุติปัญหาไม่ได้", a.unresolvedReason] as [string, string]] : []),
        ["บันทึกโดย", a.createdBy.name],
        ["วันที่บันทึก", fmtDateTime(a.createdAt)],
        ...(res
          ? ([
              ["ประเมินหลังแก้ไข", scoreText(res)],
              ["เกิดซ้ำ", `${res.recurrenceCount} ครั้ง`],
              ["เกณฑ์เข้าคณะกรรมการ", triggerText(res.triggers)],
              ...(res.decisionReason ? [["เหตุผลที่ต่างจากระบบเสนอ", res.decisionReason]] : []),
            ] as [string, string][])
          : []),
      ],
    });
  });

  r.decisions.forEach((d) => {
    sections.push({
      title: "มติคณะกรรมการ",
      rows: [
        ["การประชุม", `ครั้งที่ ${d.meeting.meetingNo} · ${fmtDateTime(d.meeting.meetingDate)}`],
        ["มติ", d.summary],
      ],
    });
  });

  if (r.status === "CLOSED") {
    sections.push({
      title: "ปิดเรื่อง",
      rows: [
        ["วันที่ปิด", r.closedAt ? fmtDateTime(r.closedAt) : "—"],
        ["สรุปผล", dash(r.closingSummary)],
      ],
    });
  } else if (r.status === "CANCELLED") {
    sections.push({
      title: "ยกเลิก / รวมเรื่องซ้ำ",
      rows: [
        ["วันที่ยกเลิก", r.closedAt ? fmtDateTime(r.closedAt) : "—"],
        ...(r.duplicateOf ? [["รวมซ้ำกับเรื่อง", `${r.duplicateOf.code} ${r.duplicateOf.title}`] as [string, string]] : []),
        ["เหตุผล", dash(r.closingSummary)],
      ],
    });
  }

  if (r.history.length) {
    sections.push({
      title: "ประวัติการดำเนินการ",
      rows: r.history.map((h) => [
        fmtDateTime(h.createdAt),
        [
          h.from && h.from !== h.to ? `${STATUS_META[h.from].label} → ${STATUS_META[h.to].label}` : STATUS_META[h.to].label,
          h.actor.name,
          h.note,
        ]
          .filter(Boolean)
          .join(" · "),
      ]),
    });
  }
  return sections;
}

/** CSV (UTF-8 + BOM ให้ Excel อ่านภาษาไทยได้) 3 คอลัมน์: ส่วน, หัวข้อ, ข้อมูล */
export function sectionsToCsv(sections: ExportSection[]) {
  // ข้อความที่ขึ้นต้นด้วย = + - @ (หรือ tab / CR) Excel จะตีความเป็นสูตร: เติม ' นำหน้ากัน CSV injection
  const safe = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
  const cell = (v: string) => `"${safe(v).replace(/"/g, '""').replace(/\r?\n/g, "\n")}"`;
  const lines = [["ส่วน", "หัวข้อ", "ข้อมูล"].map(cell).join(",")];
  for (const s of sections) for (const [label, value] of s.rows) lines.push([s.title, label, value].map(cell).join(","));
  return "﻿" + lines.join("\r\n") + "\r\n";
}
