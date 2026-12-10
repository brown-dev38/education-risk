"use server";

// การประชุมกรรมการ: เลขานุการจัดวาระ import รายงานการประชุม บันทึกมติแล้วปิดเรื่อง

import { revalidatePath } from "next/cache";
import { date, fail, int, type ActionResult } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { diffFields } from "@/lib/audit-actions";
import { requireRole } from "@/lib/auth";
import { notify, notifyDepartment } from "@/lib/notify";
import { logRegister } from "@/lib/register-history";
import { prisma } from "@/lib/prisma";
import { removeFiles, saveFiles, validateFiles } from "@/lib/storage";
import { errorMessage, transition, WorkflowError } from "@/lib/workflow-server";

function refresh() {
  revalidatePath("/", "layout");
}

/* ---------------- การประชุมและวาระ ---------------- */

export async function createMeeting(input: { meetingNo: string; meetingDate: string; reportIds?: number[] }): Promise<
  ActionResult<{ id: number }>
> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const meetingNo = input.meetingNo?.trim().slice(0, 100);
  const meetingDate = date(input.meetingDate);
  if (!meetingNo) return fail("กรุณาระบุครั้งที่ประชุม");
  if (!meetingDate) return fail("กรุณาระบุวันที่ประชุม");

  const meeting = await prisma.$transaction(async (tx) => {
    const m = await tx.committeeMeeting.create({ data: { meetingNo, meetingDate, createdById: user.id } });
    const ids = await eligibleReportIds(tx, input.reportIds ?? []);
    if (ids.length) {
      await tx.agendaItem.createMany({ data: ids.map((reportId, i) => ({ meetingId: m.id, reportId, order: i + 1 })) });
    }
    return m;
  });
  refresh();
  return { ok: true, id: meeting.id };
}

/** นำเข้าวาระได้เฉพาะเรื่องที่อยู่ในสถานะรอเข้าที่ประชุม */
async function eligibleReportIds(tx: Pick<typeof prisma, "riskReport">, ids: number[]) {
  if (!ids.length) return [];
  const rows = await tx.riskReport.findMany({ where: { id: { in: ids }, status: "COMMITTEE_REVIEW" }, select: { id: true } });
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => ok.has(id));
}

export async function addToAgenda(meetingId: number, reportIds: number[]): Promise<ActionResult> {
  await requireRole("SECRETARY", "ADMIN");
  try {
    await prisma.$transaction(async (tx) => {
      const meeting = await tx.committeeMeeting.findUnique({ where: { id: meetingId }, include: { agenda: true } });
      if (!meeting) throw new WorkflowError("ไม่พบการประชุม");
      const existing = new Set(meeting.agenda.map((a) => a.reportId));
      const ids = (await eligibleReportIds(tx, reportIds)).filter((id) => !existing.has(id));
      let order = meeting.agenda.reduce((m, a) => Math.max(m, a.order), 0);
      if (ids.length) {
        await tx.agendaItem.createMany({ data: ids.map((reportId) => ({ meetingId, reportId, order: ++order })) });
      }
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  refresh();
  return { ok: true };
}

export async function removeFromAgenda(meetingId: number, reportId: number): Promise<ActionResult> {
  await requireRole("SECRETARY", "ADMIN");
  const decided = await prisma.committeeDecision.count({ where: { meetingId, reportId } });
  if (decided) return fail("บันทึกมติของเรื่องนี้แล้ว ถอดออกจากวาระไม่ได้");
  await prisma.agendaItem.deleteMany({ where: { meetingId, reportId } });
  refresh();
  return { ok: true };
}

/** แก้ครั้งที่ / วันเวลาประชุม — มติที่บันทึกแล้วใช้วันที่ประชุมเป็นวันที่มติ จึงปรับตามด้วย */
export async function updateMeeting(input: { meetingId: number; meetingNo: string; meetingDate: string }): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const id = int(input.meetingId);
  const meetingNo = input.meetingNo?.trim().slice(0, 100);
  const meetingDate = date(input.meetingDate);
  if (id == null) return fail("ไม่พบการประชุม");
  if (!meetingNo) return fail("กรุณาระบุครั้งที่ประชุม");
  if (!meetingDate) return fail("กรุณาระบุวันที่ประชุม");

  try {
    await prisma.$transaction(async (tx) => {
      const found = await tx.committeeMeeting.findUnique({ where: { id }, select: { id: true, meetingNo: true, meetingDate: true } });
      if (!found) throw new WorkflowError("ไม่พบการประชุม");
      await tx.committeeMeeting.update({ where: { id }, data: { meetingNo, meetingDate } });
      await tx.committeeDecision.updateMany({ where: { meetingId: id }, data: { decidedAt: meetingDate } });
      return found;
    }).then((before) =>
      audit({
        action: "committee.meeting_update",
        actor: user,
        target: { type: "meeting", id, label: `ครั้งที่ ${meetingNo}` },
        summary: `แก้ไขการประชุมครั้งที่ ${meetingNo}`,
        detail: { changes: diffFields({ meetingNo: "ครั้งที่", meetingDate: "วันที่ประชุม" }, before, { meetingNo, meetingDate }) },
      }),
    );
  } catch (e) {
    return fail(errorMessage(e));
  }
  refresh();
  return { ok: true };
}

/** เลื่อนลำดับวาระขึ้น / ลง (สลับกับวาระข้างเคียง แล้วเรียงเลขใหม่ 1..n) */
export async function moveAgenda(meetingId: number, reportId: number, dir: "up" | "down"): Promise<ActionResult> {
  await requireRole("SECRETARY", "ADMIN");
  try {
    await prisma.$transaction(async (tx) => {
      const items = await tx.agendaItem.findMany({ where: { meetingId }, orderBy: [{ order: "asc" }, { id: "asc" }] });
      const i = items.findIndex((a) => a.reportId === reportId);
      if (i < 0) throw new WorkflowError("ไม่พบเรื่องนี้ในวาระ");
      const j = dir === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= items.length) return;
      [items[i], items[j]] = [items[j], items[i]];
      for (const [k, a] of items.entries()) {
        if (a.order !== k + 1) await tx.agendaItem.update({ where: { id: a.id }, data: { order: k + 1 } });
      }
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  refresh();
  return { ok: true };
}

/* ---------------- รายงานการประชุม (import ไฟล์) ---------------- */

export async function uploadMinutes(formData: FormData): Promise<ActionResult> {
  await requireRole("SECRETARY", "ADMIN");
  const meetingId = int(formData.get("meetingId"));
  const file = formData.get("file");
  if (meetingId == null) return fail("ไม่พบการประชุม");
  if (!(file instanceof File) || file.size === 0) return fail("กรุณาเลือกไฟล์รายงานการประชุม");
  const fileError = validateFiles([file]);
  if (fileError) return fail(fileError);

  const meeting = await prisma.committeeMeeting.findUnique({ where: { id: meetingId } });
  if (!meeting) return fail("ไม่พบการประชุม");

  const [stored] = await saveFiles([file]);
  try {
    await prisma.committeeMeeting.update({
      where: { id: meetingId },
      data: { minutesKey: stored.storageKey, minutesFileName: stored.fileName, minutesMimeType: stored.mimeType, minutesSize: stored.size },
    });
  } catch (e) {
    await removeFiles([stored.storageKey]);
    return fail(errorMessage(e));
  }
  // แทนที่ไฟล์เดิม: ลบไฟล์เก่าหลังบันทึกไฟล์ใหม่สำเร็จ
  if (meeting.minutesKey) await removeFiles([meeting.minutesKey]);
  refresh();
  return { ok: true };
}

/* ---------------- บันทึกมติและปิดเรื่อง ---------------- */

export type DecisionRecordInput = {
  reportId: number;
  meetingId: number;
  summary: string;
  messageToReporter?: string;
  registerUpdate?: {
    status: "ACTIVE" | "MONITORING";
    extraMeasures?: string | null;
    indicators?: string | null;
    reviewDueAt?: string | null;
  };
};

/** บันทึกมติของเรื่องในวาระ แล้วปิดเรื่อง (ต้อง import รายงานการประชุมก่อน) */
export async function recordDecision(input: DecisionRecordInput): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const summary = input.summary?.trim().slice(0, 5000);
  const message = input.messageToReporter?.trim().slice(0, 500);
  if (!summary) return fail("กรุณาสรุปมติที่ประชุม");

  const ru = input.registerUpdate;
  let reviewDueAt: Date | null = null;
  if (ru) {
    if (ru.status !== "ACTIVE" && ru.status !== "MONITORING") return fail("สถานะทะเบียนไม่ถูกต้อง");
    if (ru.reviewDueAt) {
      reviewDueAt = date(ru.reviewDueAt);
      if (!reviewDueAt) return fail("วันที่กำหนดทบทวนไม่ถูกต้อง");
    }
  }

  try {
    await transition(input.reportId, "closeCommittee", user, async (tx, report) => {
      const meeting = await tx.committeeMeeting.findUnique({ where: { id: input.meetingId } });
      if (!meeting) throw new WorkflowError("ไม่พบการประชุม");
      if (!meeting.minutesKey) throw new WorkflowError("กรุณา import รายงานการประชุมก่อนบันทึกมติ");
      await tx.agendaItem.upsert({
        where: { meetingId_reportId: { meetingId: meeting.id, reportId: report.id } },
        update: {},
        create: { meetingId: meeting.id, reportId: report.id, order: (await tx.agendaItem.count({ where: { meetingId: meeting.id } })) + 1 },
      });
      await tx.committeeDecision.create({
        data: { reportId: report.id, meetingId: meeting.id, summary, recordedById: user.id, decidedAt: meeting.meetingDate },
      });

      let registerNote = "";
      if (ru && report.riskId != null) {
        const reg = await tx.riskRegister.update({
          where: { id: report.riskId },
          data: {
            status: ru.status,
            extraMeasures: ru.extraMeasures?.trim().slice(0, 5000) || null,
            indicators: ru.indicators?.trim().slice(0, 5000) || null,
            reviewDueAt,
            reviewedAt: new Date(),
          },
          select: { code: true, title: true, ownerDepartmentId: true },
        });
        registerNote = ` · อัปเดตมาตรการในทะเบียน ${reg.code}`;
        await logRegister(tx, {
          riskId: report.riskId,
          event: "COMMITTEE",
          actorId: user.id,
          reportId: report.id,
          measures: ru.extraMeasures,
          note: `มติที่ประชุม ${meeting.meetingNo} (${report.code}): ${summary}`,
        });
        await notifyDepartment(
          tx,
          reg.ownerDepartmentId,
          `มติที่ประชุม ${meeting.meetingNo} อัปเดตมาตรการทะเบียน ${reg.code} (${report.code}): ${summary}`,
          `มติที่ประชุม ${meeting.meetingNo} กำหนดมาตรการติดตามในทะเบียน ${reg.code} (${reg.title}) กรุณาดำเนินการตามมติ`,
          report.id,
          user.id,
        );
      }

      await notify(tx, [report.reporterId], `ปิดเรื่อง ${report.code} แล้ว${message ? `: ${message}` : ""}`, report.id, user.id);
      return {
        note: `มติที่ประชุม ${meeting.meetingNo}: ${summary}${registerNote}`,
        data: { closingSummary: `มติที่ประชุม ${meeting.meetingNo}: ${summary}`, closedAt: new Date() },
      };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  refresh();
  return { ok: true };
}

/* ---------------- ลบการประชุม (ADMIN) ---------------- */

/**
 * ลบการประชุมที่ยังไม่มีมติ: วาระถูกลบตาม (เรื่องกลับไปรอเข้าที่ประชุม) และลบไฟล์รายงานการประชุม
 * ถ้าบันทึกมติแล้วลบไม่ได้ เพราะมติเป็นที่มาของการปิดเรื่อง
 */
export async function deleteMeeting(meetingId: number): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  const id = int(meetingId);
  if (id == null) return fail("ไม่พบการประชุม");
  const meeting = await prisma.committeeMeeting.findUnique({
    where: { id },
    select: { id: true, meetingNo: true, minutesKey: true, _count: { select: { decisions: true } } },
  });
  if (!meeting) return fail("ไม่พบการประชุม");
  if (meeting._count.decisions) return fail(`การประชุมนี้บันทึกมติแล้ว ${meeting._count.decisions} เรื่อง ลบไม่ได้`);

  try {
    // นับมติซ้ำใน transaction กันกรณีมีคนบันทึกมติระหว่างนี้
    await prisma.$transaction(async (tx) => {
      if (await tx.committeeDecision.count({ where: { meetingId: id } })) throw new WorkflowError("การประชุมนี้บันทึกมติแล้ว ลบไม่ได้");
      await tx.agendaItem.deleteMany({ where: { meetingId: id } });
      await tx.committeeMeeting.delete({ where: { id } });
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  if (meeting.minutesKey) await removeFiles([meeting.minutesKey]);
  console.info(`[deleteMeeting] ครั้งที่ ${meeting.meetingNo} ลบโดยผู้ใช้ #${user.id}`);
  await audit({ action: "committee.meeting_delete", actor: user, target: { type: "meeting", id, label: `ครั้งที่ ${meeting.meetingNo}` }, summary: `ลบการประชุมครั้งที่ ${meeting.meetingNo}` });
  refresh();
  return { ok: true };
}
