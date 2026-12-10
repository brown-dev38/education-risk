"use server";

import { revalidatePath } from "next/cache";
import { fail, int, str, date, type ActionResult } from "@/lib/action-result";
import { parseAssigneeIds, setAssignees } from "@/lib/assignees";
import { logRegister } from "@/lib/register-history";
import { audit } from "@/lib/audit";
import { getCurrentUser, requireRole } from "@/lib/auth";
import { buddhistYear, nextCode } from "@/lib/codes";
import { notify, notifyDepartment, usersWithRole } from "@/lib/notify";
import { prisma } from "@/lib/prisma";
import { recurrenceFor } from "@/lib/recurrence";
import { calcScore, committeeTriggers, isScale, levelOf, TRIGGER_LABEL, type RiskSettings } from "@/lib/risk";
import { readReportDetails, readTopic } from "@/lib/lookups-server";
import { getRiskSettings } from "@/lib/settings";
import { removeFiles, saveFiles, validateFiles } from "@/lib/storage";
import { errorMessage, transition, WorkflowError } from "@/lib/workflow-server";

/* ------------------------------------------------------------------ */
/* รายงานเหตุการณ์ (ทุก role)                                          */
/* ------------------------------------------------------------------ */

export async function submitReport(formData: FormData): Promise<ActionResult<{ id: number; code: string }>> {
  const user = await getCurrentUser();

  const title = str(formData.get("title"), 200);
  const description = str(formData.get("description"), 5000);
  const location = str(formData.get("location"), 300) || null;
  const categoryId = int(formData.get("categoryId"));
  const occurredAt = date(formData.get("occurredAt"));
  const isUrgent = formData.get("isUrgent") === "true";
  const isAnonymous = formData.get("isAnonymous") === "true";
  const reportedSeverity = int(formData.get("reportedSeverity"));
  const immediateAction = str(formData.get("immediateAction"), 5000) || null;
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);

  if (!title) return fail("กรุณาระบุหัวข้อ");
  if (!description) return fail("กรุณาอธิบายเหตุการณ์");
  if (categoryId == null) return fail("กรุณาเลือกหมวดความเสี่ยงหลัก");
  if (!occurredAt) return fail("กรุณาระบุวันที่เกิดเหตุ");
  if (occurredAt.getTime() > Date.now() + 5 * 60_000) return fail("วันที่เกิดเหตุต้องไม่เป็นอนาคต");
  if (!isScale(reportedSeverity)) return fail("กรุณาประเมินความรุนแรงของผลกระทบ 1–5");
  const fileError = validateFiles(files);
  if (fileError) return fail(fileError);

  const category = await prisma.riskCategory.findFirst({ where: { id: categoryId, active: true } });
  if (!category) return fail("ไม่พบหมวดความเสี่ยงหลักที่เลือก");
  const details = await readReportDetails(formData);
  if (!details.ok) return fail(details.error);
  const topic = await readTopic(formData, categoryId);
  if (!topic.ok) return fail(topic.error);

  const stored = await saveFiles(files);
  try {
    const report = await createWithCode(async (code) =>
      prisma.$transaction(async (tx) => {
        const r = await tx.riskReport.create({
          data: {
            code,
            title,
            description,
            location,
            ...details.text,
            topicId: topic.topicId,
            yearLevels: { connect: details.yearLevelIds.map((id) => ({ id })) },
            reportedSeverity,
            immediateAction,
            categoryId,
            occurredAt,
            isUrgent,
            isAnonymous,
            reporterId: user.id,
            attachments: {
              create: stored.map((s) => ({ ...s, stage: "SUBMITTED" as const, uploadedById: user.id })),
            },
          },
        });
        await tx.statusHistory.create({ data: { reportId: r.id, from: null, to: "SUBMITTED", actorId: user.id } });
        const secretaries = [...(await usersWithRole(tx, "SECRETARY")), ...(await usersWithRole(tx, "ADMIN"))];
        await notify(
          tx,
          secretaries,
          isUrgent ? `🚨 เหตุเร่งด่วน ${code}: ${title}` : `เรื่องใหม่รอคัดกรอง ${code}: ${title}`,
          r.id,
          user.id,
        );
        return r;
      }),
    );
    revalidatePath("/", "layout");
    return { ok: true, id: report.id, code: report.code };
  } catch (e) {
    await removeFiles(stored.map((s) => s.storageKey));
    return fail(errorMessage(e));
  }
}

/** สร้างเลขที่ ER-2569-0001 ถ้าชน unique (ส่งพร้อมกัน) ลองใหม่ */
async function createWithCode<T>(create: (code: string) => Promise<T>): Promise<T> {
  const prefix = `ER-${buddhistYear()}-`;
  for (let attempt = 0; attempt < 5; attempt++) {
    const last = await prisma.riskReport.findFirst({
      where: { code: { startsWith: prefix } },
      orderBy: { code: "desc" },
      select: { code: true },
    });
    try {
      return await create(nextCode("ER", last?.code, 4));
    } catch (e) {
      if ((e as { code?: string }).code === "P2002") continue;
      throw e;
    }
  }
  throw new Error("สร้างเลขที่เรื่องไม่สำเร็จ");
}

/* ------------------------------------------------------------------ */
/* คัดกรอง: ผูกทะเบียน + ประเมินเบื้องต้น + มอบหมาย (SECRETARY)          */
/* ------------------------------------------------------------------ */

/** ผูกทะเบียน + ประเมินเบื้องต้น (ใช้ทั้งตอนคัดกรองมอบหมาย และตอนส่งต่อภายนอก) */
export type InitialAssessmentInput = {
  /** none = ยังไม่ผูกทะเบียน (ผูกภายหลังได้ที่แก้ไขการคัดกรอง) */
  riskMode: "none" | "existing" | "new";
  riskId?: number;
  newRisk?: { title: string; description: string; categoryId: number; ownerDepartmentId: number };
  likelihood: number;
  impact: number;
  /** ปรับระดับปัจจุบันของรายการทะเบียนเป็นค่าประเมินนี้ */
  updateRegister: boolean;
};

export type ScreenInput = InitialAssessmentInput & {
  reportId: number;
  departmentId: number;
  /** ผู้รับผิดชอบรายบุคคลในหน่วยงาน (ไม่บังคับ) */
  assigneeIds?: number[];
  dueDate: string;
  screeningNote?: string;
};

type Tx = Parameters<Parameters<typeof transition>[3]>[0];
type TxReport = Parameters<Parameters<typeof transition>[3]>[1];

/**
 * สร้าง/เลือกรายการทะเบียน นับการเกิดซ้ำ บันทึกการประเมินเบื้องต้น (round 0)
 * และแจ้งกรรมการถ้าเข้าเกณฑ์ข้อ 5.5 (ติดธงเฝ้าระวัง)
 */
async function recordInitialAssessment(
  tx: Tx,
  report: TxReport,
  user: { id: number },
  input: InitialAssessmentInput,
  settings: RiskSettings,
) {
  const score = calcScore(input.likelihood, input.impact);
  const level = levelOf(score);

  // 1) รายการทะเบียน (ไม่บังคับ)
  let riskId: number | null = null;
  if (input.riskMode === "new") {
    const nr = input.newRisk;
    if (!nr?.title?.trim() || !nr.description?.trim()) throw new WorkflowError("กรุณากรอกชื่อและรายละเอียดรายการทะเบียนใหม่");
    const prefix = `RR-${buddhistYear()}-`;
    const last = await tx.riskRegister.findFirst({
      where: { code: { startsWith: prefix } },
      orderBy: { code: "desc" },
      select: { code: true },
    });
    const created = await tx.riskRegister.create({
      data: {
        code: nextCode("RR", last?.code, 3),
        title: nr.title.trim().slice(0, 200),
        description: nr.description.trim().slice(0, 5000),
        categoryId: nr.categoryId,
        ownerDepartmentId: nr.ownerDepartmentId,
        currentLikelihood: input.likelihood,
        currentImpact: input.impact,
        currentScore: score,
        currentLevel: level,
      },
    });
    riskId = created.id;
  } else if (input.riskMode === "existing") {
    const existing = input.riskId != null ? await tx.riskRegister.findUnique({ where: { id: input.riskId } }) : null;
    if (!existing || existing.status === "RETIRED") throw new WorkflowError("กรุณาเลือกรายการทะเบียนที่ใช้งานอยู่");
    riskId = existing.id;
    if (input.updateRegister) {
      await tx.riskRegister.update({
        where: { id: riskId },
        data: { currentLikelihood: input.likelihood, currentImpact: input.impact, currentScore: score, currentLevel: level },
      });
    }
  }

  // 2) การเกิดซ้ำ: เรื่องอื่นในทะเบียนเดียวกัน + เรื่องนี้
  const recurrenceCount = await recurrenceFor(tx, {
    riskId,
    report,
    asOf: report.occurredAt,
    windowDays: settings.recurrenceWindowDays,
  });

  // 3) ธงเฝ้าระวังกรรมการ (ประเมินเบื้องต้นเข้าเกณฑ์ 5.5)
  const triggers = committeeTriggers({ score, likelihood: input.likelihood, impact: input.impact, recurrenceCount }, settings);
  const committeeWatch = triggers.length > 0;

  await tx.riskAssessment.create({
    data: {
      reportId: report.id,
      round: 0,
      stage: "INITIAL",
      likelihood: input.likelihood,
      impact: input.impact,
      score,
      level,
      recurrenceCount,
      triggers,
      needsCommittee: committeeWatch,
      systemSuggested: committeeWatch,
      assessedById: user.id,
    },
  });

  if (committeeWatch) {
    const committee = await usersWithRole(tx, "COMMITTEE");
    await notify(tx, committee, `เฝ้าระวัง ${report.code}: ${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")}`, report.id, user.id);
  }
  return { riskId, score, committeeWatch };
}

export async function screenReport(input: ScreenInput): Promise<ActionResult<{ committeeWatch: boolean }>> {
  const user = await requireRole("SECRETARY", "ADMIN");

  if (!isScale(input.likelihood) || !isScale(input.impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)");
  const departmentId = int(input.departmentId);
  if (departmentId == null) return fail("กรุณาเลือกหน่วยงานรับผิดชอบ");
  const dueDate = date(input.dueDate);
  if (!dueDate) return fail("กรุณาระบุกำหนดเสร็จ");
  const dept = await prisma.department.findFirst({ where: { id: departmentId, active: true } });
  if (!dept) return fail("ไม่พบหน่วยงานที่เลือก");
  const settings = await getRiskSettings();
  let committeeWatch = false;

  try {
    await transition(input.reportId, "assign", user, async (tx, report) => {
      const a = await recordInitialAssessment(tx, report, user, input, settings);
      committeeWatch = a.committeeWatch;
      const assigned = await setAssignees(tx, report.id, departmentId, parseAssigneeIds(input.assigneeIds), user.id);

      // แจ้งผู้รายงานและสมาชิกในหน่วยงานที่ได้รับมอบหมาย
      await notify(tx, [report.reporterId], `เรื่อง ${report.code} ส่งให้${dept.name}ดำเนินการแล้ว`, report.id, user.id);
      const urgentPrefix = report.isUrgent ? "🚨 เหตุเร่งด่วน " : "";
      await notifyDepartment(
        tx,
        departmentId,
        `${urgentPrefix}มอบหมาย ${report.code} ให้${dept.name}: ${report.title}`,
        `${urgentPrefix}มอบหมาย ${report.code} (${report.title}) ให้${dept.name}ดำเนินการ กรุณาบันทึกผลในเมนูงานของหน่วยงาน`,
        report.id,
        user.id,
      );
      await notify(tx, assigned.added, `${urgentPrefix}คุณได้รับมอบหมายให้รับผิดชอบ ${report.code}: ${report.title}`, report.id, user.id);

      return {
        note: `มอบหมาย ${dept.name}${assigned.names.length ? ` (ผู้รับผิดชอบ: ${assigned.names.join(", ")})` : ""} · ประเมินเบื้องต้น ${input.likelihood}×${input.impact}=${a.score}`,
        data: {
          riskId: a.riskId,
          departmentId,
          dueDate,
          screeningNote: input.screeningNote?.trim().slice(0, 5000) || null,
          committeeWatch,
        },
      };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }

  revalidatePath("/", "layout");
  return { ok: true, committeeWatch };
}

/* ------------------------------------------------------------------ */
/* ส่งต่อภายนอก (SECRETARY, ADMIN) — บังคับผูกทะเบียน + ประเมินเบื้องต้น เหมือนคัดกรอง */
/* ------------------------------------------------------------------ */

export type ReferInput = InitialAssessmentInput & {
  reportId: number;
  organization: string;
  letterNo?: string;
  sentAt: string;
  note?: string;
};

export async function referReport(input: ReferInput): Promise<ActionResult<{ committeeWatch: boolean }>> {
  const user = await requireRole("SECRETARY", "ADMIN");
  if (!isScale(input.likelihood) || !isScale(input.impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)");
  const organization = input.organization?.trim().slice(0, 200);
  const sentAt = date(input.sentAt);
  if (!organization) return fail("กรุณาระบุหน่วยงานภายนอก");
  if (!sentAt) return fail("กรุณาระบุวันที่ส่ง");
  const settings = await getRiskSettings();
  let committeeWatch = false;

  try {
    await transition(input.reportId, "refer", user, async (tx, report) => {
      const a = await recordInitialAssessment(tx, report, user, input, settings);
      committeeWatch = a.committeeWatch;
      await tx.externalReferral.create({
        data: { reportId: report.id, organization, letterNo: input.letterNo?.trim().slice(0, 100) || null, sentAt },
      });
      await notify(tx, [report.reporterId], `เรื่อง ${report.code} ส่งต่อให้ ${organization} ดำเนินการ`, report.id, user.id);
      return {
        note: `ส่งต่อ ${organization} · ประเมินเบื้องต้น ${input.likelihood}×${input.impact}=${a.score}${input.note?.trim() ? ` · ${input.note.trim()}` : ""}`,
        data: { riskId: a.riskId, committeeWatch },
      };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true, committeeWatch };
}

/* ------------------------------------------------------------------ */
/* เพิ่มเข้าทะเบียนความเสี่ยง (SECRETARY, ADMIN) — เปิดรายการใหม่จากเรื่องนี้แล้วผูกไว้ */
/* ------------------------------------------------------------------ */

export type AddToRegisterInput = {
  reportId: number;
  title: string;
  description: string;
  categoryId: number;
  ownerDepartmentId: number;
  likelihood: number;
  impact: number;
};

export async function addReportToRegister(input: AddToRegisterInput): Promise<ActionResult<{ riskId: number; code: string }>> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const title = input.title?.trim().slice(0, 200);
  const description = input.description?.trim().slice(0, 5000);
  const categoryId = int(input.categoryId);
  const ownerDepartmentId = int(input.ownerDepartmentId);
  if (!title) return fail("กรุณาระบุชื่อความเสี่ยง");
  if (!description) return fail("กรุณาระบุรายละเอียด");
  if (categoryId == null) return fail("กรุณาเลือกหมวดความเสี่ยงหลัก");
  if (ownerDepartmentId == null) return fail("กรุณาเลือกหน่วยงานรับผิดชอบ");
  if (!isScale(input.likelihood) || !isScale(input.impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)");
  const score = calcScore(input.likelihood, input.impact);

  try {
    const created = await prisma.$transaction(async (tx) => {
      const report = await tx.riskReport.findUnique({ where: { id: input.reportId }, select: { id: true, status: true, riskId: true } });
      if (!report) throw new WorkflowError("ไม่พบเรื่องนี้");
      if (report.status === "CANCELLED") throw new WorkflowError("เรื่องนี้ถูกยกเลิกแล้ว");
      if (report.riskId != null) throw new WorkflowError("เรื่องนี้ผูกกับทะเบียนแล้ว กรุณาโหลดหน้าใหม่");

      // ก่อนมาตรการ = ค่าจากฟอร์ม (ตั้งต้นจากการประเมินเบื้องต้นตอนคัดกรอง)
      // คงเหลือ = ผลประเมินหลังแก้ไขรอบล่าสุดของเรื่องนี้ (ถ้ามี) — ไม่ต้องกรอกซ้ำ
      const residual = await tx.riskAssessment.findFirst({
        where: { reportId: report.id, stage: "RESIDUAL" },
        orderBy: [{ round: "desc" }, { createdAt: "desc" }],
        select: { likelihood: true, impact: true, score: true },
      });

      const prefix = `RR-${buddhistYear()}-`;
      const last = await tx.riskRegister.findFirst({ where: { code: { startsWith: prefix } }, orderBy: { code: "desc" }, select: { code: true } });
      const risk = await tx.riskRegister.create({
        data: {
          code: nextCode("RR", last?.code, 3),
          title,
          description,
          categoryId,
          ownerDepartmentId,
          currentLikelihood: input.likelihood,
          currentImpact: input.impact,
          currentScore: score,
          currentLevel: levelOf(score),
          ...(residual
            ? {
                residualLikelihood: residual.likelihood,
                residualImpact: residual.impact,
                residualScore: residual.score,
                residualLevel: levelOf(residual.score),
              }
            : {}),
        },
        select: { id: true, code: true },
      });
      await logRegister(tx, {
        riskId: risk.id,
        event: "CREATE",
        actorId: user.id,
        reportId: report.id,
        level: residual ? { likelihood: residual.likelihood, impact: residual.impact } : null,
        note: `สร้างจากเรื่อง · ก่อนมาตรการ ${input.likelihood}×${input.impact}=${score}${residual ? " · คงเหลือจากผลประเมินหลังแก้ไขของเรื่อง" : ""}`,
      });
      // ผูกแบบมีเงื่อนไข กันกดซ้ำพร้อมกัน
      const linked = await tx.riskReport.updateMany({ where: { id: report.id, riskId: null }, data: { riskId: risk.id } });
      if (linked.count !== 1) throw new WorkflowError("เรื่องนี้ผูกกับทะเบียนแล้ว กรุณาโหลดหน้าใหม่");
      await tx.statusHistory.create({
        data: {
          reportId: report.id,
          from: report.status,
          to: report.status,
          actorId: user.id,
          note: `เพิ่มเข้าทะเบียนความเสี่ยง ${risk.code} ${title} (ก่อนมาตรการ ${input.likelihood}×${input.impact}=${score}${residual ? ` · คงเหลือ ${residual.likelihood}×${residual.impact}=${residual.score}` : ""})`,
        },
      });
      return risk;
    });
    revalidatePath("/", "layout");
    return { ok: true, riskId: created.id, code: created.code };
  } catch (e) {
    return fail(errorMessage(e));
  }
}

/* ------------------------------------------------------------------ */
/* ธงเร่งด่วน (SECRETARY ตั้งภายหลัง / รับทราบ)                           */
/* ------------------------------------------------------------------ */

export async function setUrgent(reportId: number, urgent: boolean): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  try {
    await prisma.$transaction(async (tx) => {
      const report = await tx.riskReport.findUnique({ where: { id: reportId } });
      if (!report) throw new WorkflowError("ไม่พบเรื่องนี้");
      if (report.status === "CLOSED" || report.status === "CANCELLED") throw new WorkflowError("เรื่องปิดหรือยกเลิกแล้ว");
      if (report.isUrgent === urgent) return;
      await tx.riskReport.update({
        where: { id: reportId },
        // ผู้คัดกรองเป็นผู้ตั้งเอง ถือว่ารับทราบแล้ว
        data: { isUrgent: urgent, urgentAckAt: urgent ? new Date() : null },
      });
      await tx.statusHistory.create({
        data: { reportId, from: report.status, to: report.status, actorId: user.id, note: urgent ? "ตั้งเป็นเหตุเร่งด่วน" : "ยกเลิกเหตุเร่งด่วน" },
      });
      if (urgent) {
        const staff = [...(await usersWithRole(tx, "SECRETARY")), ...(await usersWithRole(tx, "ADMIN"))];
        await notify(tx, staff, `🚨 เหตุเร่งด่วน ${report.code}: ${report.title}`, report.id, user.id);
        if (report.departmentId != null) {
          await notifyDepartment(
            tx,
            report.departmentId,
            `🚨 เหตุเร่งด่วน ${report.code}: ${report.title}`,
            `🚨 เหตุเร่งด่วน ${report.code} (${report.title}) กรุณาดำเนินการทันทีและบันทึกผลในเมนูงานของหน่วยงาน`,
            report.id,
            user.id,
          );
        }
      }
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function acknowledgeUrgent(reportId: number): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const res = await prisma.riskReport.updateMany({
    where: { id: reportId, isUrgent: true, urgentAckAt: null },
    data: { urgentAckAt: new Date() },
  });
  if (res.count === 1) {
    const r = await prisma.riskReport.findUnique({ where: { id: reportId }, select: { status: true } });
    await prisma.statusHistory.create({
      data: { reportId, from: r!.status, to: r!.status, actorId: user.id, note: "รับทราบเหตุเร่งด่วน" },
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* เปลี่ยนหน่วยงานรับผิดชอบ (SECRETARY) — กรณีมอบหมายผิดหน่วยงาน */
/* ------------------------------------------------------------------ */

export async function reassignDepartment(input: {
  reportId: number;
  departmentId: number;
  assigneeIds?: number[];
  dueDate?: string;
  reason: string;
}): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const departmentId = int(input.departmentId);
  const reason = input.reason?.trim().slice(0, 1000);
  const dueDate = input.dueDate ? date(input.dueDate) : null;
  if (departmentId == null) return fail("กรุณาเลือกหน่วยงาน");
  if (!reason) return fail("กรุณาระบุเหตุผล");

  const dept = await prisma.department.findFirst({ where: { id: departmentId, active: true } });
  if (!dept) return fail("ไม่พบหน่วยงานที่เลือก");

  try {
    await prisma.$transaction(async (tx) => {
      const report = await tx.riskReport.findUnique({ where: { id: input.reportId } });
      if (!report) throw new WorkflowError("ไม่พบเรื่องนี้");
      // เปลี่ยนได้ระหว่างหน่วยงานดำเนินการ (ก่อนบันทึกผล)
      const changed = await tx.riskReport.updateMany({
        where: { id: report.id, status: "IN_PROGRESS" },
        data: { departmentId, ...(dueDate ? { dueDate } : {}) },
      });
      if (changed.count !== 1) throw new WorkflowError("เปลี่ยนหน่วยงานได้เฉพาะเรื่องที่หน่วยงานกำลังดำเนินการ");
      // ผู้รับผิดชอบเดิมอยู่หน่วยงานเก่า: แทนที่ด้วยรายชื่อใหม่ (ว่างได้)
      const assigned = await setAssignees(tx, report.id, departmentId, parseAssigneeIds(input.assigneeIds), user.id);
      const who = assigned.names.length ? ` (ผู้รับผิดชอบ: ${assigned.names.join(", ")})` : "";
      await tx.statusHistory.create({
        data: { reportId: report.id, from: report.status, to: "IN_PROGRESS", actorId: user.id, note: `เปลี่ยนหน่วยงานเป็น ${dept.name}${who}: ${reason}` },
      });
      const urgentPrefix = report.isUrgent ? "🚨 เหตุเร่งด่วน " : "";
      await notify(tx, assigned.added, `${urgentPrefix}คุณได้รับมอบหมายให้รับผิดชอบ ${report.code}: ${report.title}`, report.id, user.id);
      await notifyDepartment(
        tx,
        departmentId,
        `${urgentPrefix}โอนงาน ${report.code} ให้${dept.name}: ${report.title}`,
        `${urgentPrefix}โอนงาน ${report.code} (${report.title}) ให้${dept.name}ดำเนินการ (${reason})`,
        report.id,
        user.id,
      );
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* ยกเลิก / รวมเรื่องซ้ำ (SECRETARY, ADMIN) — คงประวัติ audit trail   */
/* ------------------------------------------------------------------ */

export async function searchDuplicateTargets(excludeId: number, query: string) {
  await requireRole("SECRETARY", "ADMIN");
  const q = query.trim().slice(0, 100);
  const rows = await prisma.riskReport.findMany({
    where: {
      id: { not: excludeId },
      status: { not: "CANCELLED" },
      ...(q ? { OR: [{ code: { contains: q } }, { title: { contains: q } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { id: true, code: true, title: true, status: true },
  });
  return rows;
}

export async function cancelReport(input: {
  reportId: number;
  reason: string;
  duplicateOfId?: number | null;
}): Promise<ActionResult> {
  const user = await requireRole("SECRETARY", "ADMIN");
  const reason = input.reason?.trim().slice(0, 5000) ?? "";
  const duplicateOfId = input.duplicateOfId != null ? int(input.duplicateOfId) : null;
  if (!reason) return fail("กรุณาระบุเหตุผลในการยกเลิกหรือรวมเรื่องซ้ำ");
  if (duplicateOfId === input.reportId) return fail("ไม่สามารถรวมซ้ำกับเรื่องตัวเองได้");

  try {
    await transition(input.reportId, "cancel", user, async (tx, report) => {
      let duplicateCode: string | null = null;
      if (duplicateOfId != null) {
        const target = await tx.riskReport.findUnique({
          where: { id: duplicateOfId },
          select: { id: true, code: true, status: true },
        });
        if (!target || target.status === "CANCELLED") {
          throw new WorkflowError("ไม่พบเรื่องหลักที่ต้องการรวมซ้ำ หรือเรื่องนั้นถูกยกเลิกแล้ว");
        }
        duplicateCode = target.code;
      }

      const summary = duplicateCode ? `รวมเรื่องซ้ำกับ ${duplicateCode}: ${reason}` : `ยกเลิกเรื่อง: ${reason}`;
      await notify(tx, [report.reporterId], `${report.code} ${summary}`, report.id, user.id);

      return {
        note: summary,
        data: {
          duplicateOfId,
          closingSummary: summary,
          closedAt: new Date(),
        },
      };
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* ลบเรื่อง (ADMIN) — ลบถาวรพร้อมข้อมูลทุกขั้นและไฟล์แนบ กู้คืนไม่ได้      */
/* ------------------------------------------------------------------ */

export async function deleteReport(reportId: number, confirmCode: string): Promise<ActionResult> {
  const user = await requireRole("ADMIN");
  const id = int(reportId);
  if (id == null) return fail("ไม่พบเรื่องนี้");
  const report = await prisma.riskReport.findUnique({
    where: { id },
    select: { id: true, code: true, title: true, attachments: { select: { storageKey: true } } },
  });
  if (!report) return fail("ไม่พบเรื่องนี้");
  // ยืนยันด้วยเลขที่เรื่อง กันกดลบผิดเรื่อง
  if (String(confirmCode ?? "").trim().toUpperCase() !== report.code) return fail(`กรุณาพิมพ์เลขที่ ${report.code} ให้ตรงเพื่อยืนยัน`);

  try {
    await prisma.$transaction([
      prisma.notification.deleteMany({ where: { reportId: id } }),
      prisma.comment.deleteMany({ where: { reportId: id } }),
      prisma.statusHistory.deleteMany({ where: { reportId: id } }),
      prisma.attachment.deleteMany({ where: { reportId: id } }),
      prisma.committeeDecision.deleteMany({ where: { reportId: id } }),
      prisma.agendaItem.deleteMany({ where: { reportId: id } }),
      prisma.externalReferral.deleteMany({ where: { reportId: id } }),
      prisma.riskAssessment.deleteMany({ where: { reportId: id } }),
      prisma.actionReport.deleteMany({ where: { reportId: id } }),
      prisma.riskReport.delete({ where: { id } }),
    ]);
  } catch (e) {
    console.error(e);
    return fail("ลบไม่สำเร็จ");
  }
  // ไฟล์ลบหลังข้อมูลในฐานข้อมูลลบสำเร็จแล้วเท่านั้น
  await removeFiles(report.attachments.map((a) => a.storageKey));
  console.info(`[deleteReport] ${report.code} "${report.title}" ลบโดยผู้ใช้ #${user.id}`);
  await audit({
    action: "report.delete",
    actor: user,
    target: { type: "report", id: report.id, label: `${report.code} ${report.title}` },
    summary: `ลบเรื่อง ${report.code} ถาวร (ไฟล์แนบ ${report.attachments.length} ไฟล์)`,
  });
  revalidatePath("/", "layout");
  return { ok: true };
}
