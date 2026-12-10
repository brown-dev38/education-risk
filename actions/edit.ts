"use server";

// แก้ไขข้อมูลย้อนหลังของแต่ละขั้น (ADMIN, SECRETARY) — ไม่เปลี่ยนสถานะเรื่อง ยกเว้นแก้ผลการประเมิน (ปิดเรื่อง ↔ เข้าคณะกรรมการ)
// ทุกการแก้บันทึกลง StatusHistory (from = to = สถานะปัจจุบัน) ว่าใครแก้ขั้นไหน ฟิลด์อะไร

import { revalidatePath } from "next/cache";
import { date, fail, int, str, type ActionResult } from "@/lib/action-result";
import { parseAssigneeIds, setAssignees } from "@/lib/assignees";
import { notify, usersWithRole } from "@/lib/notify";
import { requireRole, type CurrentUser } from "@/lib/auth";
import { Prisma } from "@/lib/generated/prisma/client";
import { parseMeasures } from "@/lib/measures";
import { prisma } from "@/lib/prisma";
import { calcScore, committeeTriggers, isScale, levelOf, TRIGGER_LABEL } from "@/lib/risk";
import { LOOKUP_META, TEXT_FIELD, TEXT_KINDS } from "@/lib/lookups";
import { readReportDetails, readTopic } from "@/lib/lookups-server";
import { applyAssessmentToRegister } from "@/lib/register-history";
import { getRiskSettings } from "@/lib/settings";
import { MAX_FILES, removeFiles, saveFiles, validateFiles, type StoredFile } from "@/lib/storage";
import { errorMessage, WorkflowError } from "@/lib/workflow-server";

type Tx = Prisma.TransactionClient;

const editor = () => requireRole("SECRETARY", "ADMIN");

/** ชื่อฟิลด์ที่เปลี่ยน (เทียบค่าเดิม/ใหม่) สำหรับบันทึกประวัติ */
function changed(labels: Record<string, string>, before: Record<string, unknown>, after: Record<string, unknown>) {
  const norm = (v: unknown) => (v instanceof Date ? v.getTime() : v ?? null);
  return Object.keys(labels).filter((k) => k in after && norm(before[k]) !== norm(after[k])).map((k) => labels[k]);
}

async function logEdit(tx: Tx, reportId: number, actor: CurrentUser, step: string, fields: string[], extra?: string) {
  const report = await tx.riskReport.findUniqueOrThrow({ where: { id: reportId }, select: { status: true } });
  const what = [fields.length ? fields.join(", ") : null, extra].filter(Boolean).join(" · ");
  await tx.statusHistory.create({
    data: { reportId, from: report.status, to: report.status, actorId: actor.id, note: `แก้ไขขั้น${step}: ${what || "ไม่มีการเปลี่ยนแปลง"}` },
  });
}

/** เพิ่มไฟล์ใหม่ + ลบไฟล์ที่เลือก (เฉพาะไฟล์ของขั้นนั้นในเรื่องนั้น) */
async function syncFiles(
  tx: Tx,
  reportId: number,
  stage: "SUBMITTED" | "IN_PROGRESS",
  actor: CurrentUser,
  stored: StoredFile[],
  removeIds: number[],
) {
  const toRemove = removeIds.length
    ? await tx.attachment.findMany({ where: { id: { in: removeIds }, reportId, stage } })
    : [];
  if (toRemove.length) await tx.attachment.deleteMany({ where: { id: { in: toRemove.map((a) => a.id) } } });
  if (stored.length) {
    await tx.attachment.createMany({ data: stored.map((s) => ({ ...s, reportId, stage, uploadedById: actor.id })) });
  }
  const count = await tx.attachment.count({ where: { reportId, stage } });
  if (count > MAX_FILES * 2) throw new WorkflowError(`ไฟล์แนบของขั้นนี้มากเกินไป (สูงสุด ${MAX_FILES * 2} ไฟล์)`);
  const notes = [
    stored.length ? `เพิ่มไฟล์ ${stored.map((s) => s.fileName).join(", ")}` : null,
    toRemove.length ? `ลบไฟล์ ${toRemove.map((a) => a.fileName).join(", ")}` : null,
  ].filter(Boolean);
  return { removedKeys: toRemove.map((a) => a.storageKey), note: notes.join(" · ") };
}

function filesFrom(fd: FormData) {
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  const removeIds = fd
    .getAll("removeIds")
    .map((v) => int(v))
    .filter((v): v is number => v != null);
  return { files, removeIds };
}

async function withFiles(files: File[], run: (stored: StoredFile[]) => Promise<string[]>): Promise<ActionResult> {
  const err = validateFiles(files);
  if (err) return fail(err);
  const stored = await saveFiles(files);
  try {
    const removedKeys = await run(stored);
    await removeFiles(removedKeys); // ลบไฟล์จริงหลัง commit สำเร็จ
  } catch (e) {
    await removeFiles(stored.map((s) => s.storageKey));
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- ขั้นรายงานเหตุการณ์ ---------------- */

export async function editReportInfo(fd: FormData): Promise<ActionResult> {
  const user = await editor();
  const reportId = int(fd.get("reportId"));
  const data = {
    title: str(fd.get("title"), 200),
    description: str(fd.get("description"), 5000),
    location: str(fd.get("location"), 300) || null,
    categoryId: int(fd.get("categoryId")),
    occurredAt: date(fd.get("occurredAt")),
    isUrgent: fd.get("isUrgent") === "true",
    isAnonymous: fd.get("isAnonymous") === "true",
    reportedSeverity: int(fd.get("reportedSeverity")),
    immediateAction: str(fd.get("immediateAction"), 5000) || null,
  };
  if (reportId == null) return fail("ไม่พบเรื่อง");
  if (!data.title || !data.description) return fail("กรุณาระบุหัวข้อและรายละเอียด");
  if (data.categoryId == null) return fail("กรุณาเลือกหมวดความเสี่ยงหลัก");
  if (!data.occurredAt) return fail("กรุณาระบุวันที่เกิดเหตุ");
  // เรื่องเก่าที่ยังไม่มีความรุนแรง เว้นว่างได้ ถ้าระบุต้องเป็น 1–5
  if (data.reportedSeverity != null && !isScale(data.reportedSeverity)) return fail("ความรุนแรงต้องเป็น 1–5");
  const current = await prisma.riskReport.findUnique({ where: { id: reportId }, include: { yearLevels: { select: { id: true } } } });
  if (!current) return fail("ไม่พบเรื่องนี้");
  const details = await readReportDetails(
    fd,
    current.yearLevels.map((y) => y.id),
  );
  if (!details.ok) return fail(details.error);
  const topic = await readTopic(fd, data.categoryId, current.topicId);
  if (!topic.ok) return fail(topic.error);
  const { files, removeIds } = filesFrom(fd);

  return withFiles(files, (stored) =>
    prisma.$transaction(async (tx) => {
      const before = await tx.riskReport.findUnique({ where: { id: reportId }, include: { yearLevels: { select: { id: true } } } });
      if (!before) throw new WorkflowError("ไม่พบเรื่องนี้");
      const update = { ...data, ...details.text, topicId: topic.topicId, categoryId: data.categoryId!, occurredAt: data.occurredAt! };
      const yearKey = (ids: number[]) => [...ids].sort((a, b) => a - b).join(",");
      const yearsChanged = yearKey(before.yearLevels.map((y) => y.id)) !== yearKey(details.yearLevelIds);
      await tx.riskReport.update({
        where: { id: reportId },
        // ตั้งเป็นเร่งด่วนครั้งแรกโดยผู้แก้ ถือว่ารับทราบแล้ว
        data: {
          ...update,
          yearLevels: { set: details.yearLevelIds.map((id) => ({ id })) },
          ...(update.isUrgent && !before.isUrgent ? { urgentAckAt: new Date() } : {}),
        },
      });
      const f = await syncFiles(tx, reportId, "SUBMITTED", user, stored, removeIds);
      const fields = changed(
        {
          title: "หัวข้อ",
          description: "รายละเอียด",
          location: "สถานที่",
          ...Object.fromEntries(TEXT_KINDS.map((k) => [TEXT_FIELD[k], LOOKUP_META[k].label])),
          reportedSeverity: "ความรุนแรงเบื้องต้น",
          immediateAction: "การช่วยเหลือที่ทำแล้ว",
          categoryId: "หมวดความเสี่ยงหลัก",
          topicId: "ประเด็นย่อย",
          occurredAt: "วันที่เกิดเหตุ",
          isUrgent: "เร่งด่วน",
          isAnonymous: "การเปิดเผยตัวตน",
        },
        before,
        update,
      );
      if (yearsChanged) fields.push(LOOKUP_META.YEAR_LEVEL.label);
      await logEdit(tx, reportId, user, "รายงานเหตุการณ์", fields, f.note);
      return f.removedKeys;
    }),
  );
}

/* ---------------- ขั้นคัดกรอง ---------------- */

export type ScreeningEdit = {
  reportId: number;
  riskId: number | null;
  likelihood: number;
  impact: number;
  departmentId: number | null;
  /** ผู้รับผิดชอบรายบุคคล (แทนที่รายการเดิม) — ต้องอยู่ในหน่วยงานที่เลือก */
  assigneeIds?: number[];
  dueDate: string | null;
  screeningNote?: string;
};

export async function editScreening(input: ScreeningEdit): Promise<ActionResult> {
  const user = await editor();
  if (!isScale(input.likelihood) || !isScale(input.impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)");
  const dueDate = input.dueDate ? date(input.dueDate) : null;
  const settings = await getRiskSettings();
  const score = calcScore(input.likelihood, input.impact);

  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.riskReport.findUnique({
        where: { id: input.reportId },
        include: { assessments: { where: { stage: "INITIAL" }, take: 1 } },
      });
      if (!before) throw new WorkflowError("ไม่พบเรื่องนี้");
      if (input.riskId != null && !(await tx.riskRegister.findUnique({ where: { id: input.riskId } }))) {
        throw new WorkflowError("ไม่พบรายการทะเบียน");
      }
      // หน่วยงาน / ผู้รับผิดชอบ เป็นประวัติว่าใครดำเนินการ: ล็อกตามสถานะ (ตรงกับที่ฟอร์มปิดช่องไว้)
      const terminal = before.status === "CLOSED" || before.status === "CANCELLED";
      if (input.departmentId !== before.departmentId) {
        if (terminal) throw new WorkflowError("เรื่องปิดแล้ว เปลี่ยนหน่วยงานไม่ได้");
        if (before.status !== "IN_PROGRESS") throw new WorkflowError("เปลี่ยนหน่วยงานได้เฉพาะช่วงหน่วยงานดำเนินการ");
        if (await tx.actionReport.count({ where: { reportId: before.id } })) {
          throw new WorkflowError("หน่วยงานบันทึกผลการแก้ไขแล้ว เปลี่ยนหน่วยงานไม่ได้");
        }
      }
      const currentAssignees = (await tx.reportAssignee.findMany({ where: { reportId: before.id }, select: { userId: true } })).map((a) => a.userId);
      const nextAssignees = parseAssigneeIds(input.assigneeIds);
      const sameAssignees =
        input.departmentId === before.departmentId &&
        currentAssignees.length === nextAssignees.length &&
        currentAssignees.every((id) => nextAssignees.includes(id));
      if (terminal && !sameAssignees) throw new WorkflowError("เรื่องปิดแล้ว เปลี่ยนผู้รับผิดชอบไม่ได้");

      const initial = before.assessments[0];
      const triggers = committeeTriggers({ score, likelihood: input.likelihood, impact: input.impact, recurrenceCount: initial?.recurrenceCount ?? 1 }, settings);

      const update = {
        riskId: input.riskId,
        departmentId: input.departmentId,
        dueDate,
        screeningNote: input.screeningNote?.trim().slice(0, 5000) || null,
        committeeWatch: triggers.length > 0,
      };
      await tx.riskReport.update({ where: { id: before.id }, data: update });

      let scoreChanged = false;
      if (initial) {
        scoreChanged = initial.likelihood !== input.likelihood || initial.impact !== input.impact;
        if (scoreChanged) {
          await tx.riskAssessment.update({
            where: { id: initial.id },
            data: { likelihood: input.likelihood, impact: input.impact, score, level: levelOf(score), triggers, systemSuggested: triggers.length > 0, needsCommittee: triggers.length > 0 },
          });
        }
      } else {
        scoreChanged = true;
        await tx.riskAssessment.create({
          data: {
            reportId: before.id,
            round: 0,
            stage: "INITIAL",
            likelihood: input.likelihood,
            impact: input.impact,
            score,
            level: levelOf(score),
            recurrenceCount: 1,
            triggers,
            needsCommittee: triggers.length > 0,
            systemSuggested: triggers.length > 0,
            assessedById: user.id,
          },
        });
      }

      const fields = changed(
        { riskId: "ทะเบียน", departmentId: "หน่วยงาน", dueDate: "กำหนดเสร็จ", screeningNote: "หมายเหตุ" },
        before,
        update,
      );
      if (scoreChanged) fields.push(`ประเมินเบื้องต้น ${input.likelihood}×${input.impact}=${score}`);

      // ผู้รับผิดชอบรายบุคคล (ไม่มีหน่วยงาน = ล้างรายชื่อ)
      // รายชื่อเดิมไม่เปลี่ยน: ไม่ตรวจซ้ำ — ผู้รับผิดชอบเดิมอาจย้ายหน่วยงานไปแล้ว (เก็บไว้เป็นประวัติ) ซึ่ง setAssignees จะไม่ยอมรับ
      if (!sameAssignees) {
        const assigned = await setAssignees(tx, before.id, input.departmentId, nextAssignees, user.id);
        if (assigned.added.length || assigned.removed.length) {
          fields.push(`ผู้รับผิดชอบ: ${assigned.names.length ? assigned.names.join(", ") : "ไม่ระบุ"}`);
        }
        await notify(tx, assigned.added, `คุณได้รับมอบหมายให้รับผิดชอบ ${before.code}: ${before.title}`, before.id, user.id);
      }
      await logEdit(tx, before.id, user, "คัดกรอง", fields);
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export type ReferralEdit = { reportId: number; organization: string; letterNo?: string; sentAt: string; respondedAt?: string | null; outcome?: string };

export async function editReferral(input: ReferralEdit): Promise<ActionResult> {
  const user = await editor();
  const organization = input.organization?.trim().slice(0, 200);
  const sentAt = date(input.sentAt);
  if (!organization || !sentAt) return fail("กรุณาระบุหน่วยงานภายนอกและวันที่ส่ง");
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.externalReferral.findUnique({ where: { reportId: input.reportId } });
      if (!before) throw new WorkflowError("เรื่องนี้ไม่ได้ส่งต่อภายนอก");
      const update = {
        organization,
        letterNo: input.letterNo?.trim().slice(0, 100) || null,
        sentAt,
        respondedAt: input.respondedAt ? date(input.respondedAt) : null,
        outcome: input.outcome?.trim().slice(0, 5000) || null,
      };
      await tx.externalReferral.update({ where: { id: before.id }, data: update });
      const fields = changed(
        { organization: "หน่วยงานภายนอก", letterNo: "เลขหนังสือ", sentAt: "วันที่ส่ง", respondedAt: "วันที่ตอบกลับ", outcome: "ผลจากภายนอก" },
        before,
        update,
      );
      await logEdit(tx, input.reportId, user, "ส่งต่อภายนอก", fields);
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- ขั้นหน่วยงานแก้ไข ---------------- */

/** แก้ผลการแก้ไขรอบล่าสุด (สาเหตุ การแก้ไข ผล มาตรการ ไฟล์) ได้ทั้งก่อนและหลังประเมิน */
export async function editAction(fd: FormData): Promise<ActionResult> {
  const user = await editor();
  const reportId = int(fd.get("reportId"));
  const rootCause = str(fd.get("rootCause"), 5000) || null;
  const actionTaken = str(fd.get("actionTaken"), 5000);
  const rawOutcome = fd.get("outcome");
  const reasonRaw = str(fd.get("unresolvedReason"), 5000);
  const measures = parseMeasures(fd.get("measures"));
  if (reportId == null) return fail("ไม่พบเรื่อง");
  if (!actionTaken) return fail("กรุณาระบุการแก้ไข");
  if (rawOutcome !== "RESOLVED" && rawOutcome !== "UNRESOLVED") return fail("กรุณาระบุผลการแก้ไข");
  const outcome: "RESOLVED" | "UNRESOLVED" = rawOutcome;
  if (outcome === "UNRESOLVED" && !reasonRaw) return fail("กรุณาระบุเหตุผลที่ยุติปัญหาไม่ได้");
  const unresolvedReason = outcome === "UNRESOLVED" ? reasonRaw : null;
  const { files, removeIds } = filesFrom(fd);
  const settings = await getRiskSettings();

  return withFiles(files, (stored) =>
    prisma.$transaction(async (tx) => {
      const action = await tx.actionReport.findFirst({ where: { reportId }, orderBy: { round: "desc" } });
      if (!action) throw new WorkflowError("ยังไม่มีผลการแก้ไขให้แก้");

      const actionUpdate = { rootCause, actionTaken, outcome, unresolvedReason };
      await tx.actionReport.update({
        where: { id: action.id },
        data: { ...actionUpdate, measures: measures.length ? measures : Prisma.DbNull },
      });
      const fields = changed({ rootCause: "สาเหตุ", actionTaken: "การแก้ไข", outcome: "ผลการแก้ไข", unresolvedReason: "เหตุผลที่ยุติปัญหาไม่ได้" }, action, actionUpdate);
      if (JSON.stringify(parseMeasures(action.measures)) !== JSON.stringify(measures)) fields.push("มาตรการแก้ไขและป้องกัน");

      // ผลการแก้ไขเปลี่ยน → คำนวณเกณฑ์ของการประเมินรอบนี้ใหม่เพื่ออ้างอิง (คงคำตัดสินเดิม เพราะสถานะเรื่องไม่เปลี่ยน)
      if (action.outcome !== outcome) {
        const residual = await tx.riskAssessment.findFirst({ where: { reportId, stage: "RESIDUAL", round: action.round } });
        if (residual) {
          const triggers = committeeTriggers(
            { score: residual.score, likelihood: residual.likelihood, impact: residual.impact, recurrenceCount: residual.recurrenceCount, outcome },
            settings,
          );
          await tx.riskAssessment.update({ where: { id: residual.id }, data: { triggers, systemSuggested: triggers.length > 0 } });
        }
      }
      const f = await syncFiles(tx, reportId, "IN_PROGRESS", user, stored, removeIds);
      await logEdit(tx, reportId, user, "หน่วยงานแก้ไข", fields, f.note);
      return f.removedKeys;
    }),
  );
}

/* ---------------- ขั้นประเมิน ---------------- */

export type ResidualEdit = {
  reportId: number;
  likelihood: number;
  impact: number;
  /** ผลการประเมิน: true = เข้าคณะกรรมการ, false = ปิดเรื่อง (เปลี่ยนได้ถ้ายังไม่มีมติกรรมการ) */
  toCommittee: boolean;
  /** เหตุผลเมื่อเลือกต่างจากที่ระบบเสนอ */
  reason?: string;
  /** สรุปผลเมื่อเปลี่ยนเป็นปิดเรื่อง */
  closingSummary?: string;
};

/**
 * แก้การประเมินหลังแก้ไขรอบล่าสุด: คะแนน + ผลการประเมิน (เข้า / ไม่เข้าคณะกรรมการ)
 * - ปิดเรื่อง → เข้าคณะกรรมการ: เรื่องต้องปิดแบบไม่เข้ากรรมการ (CLOSED) → กลับเป็นรอคณะกรรมการ
 * - เข้าคณะกรรมการ → ปิดเรื่อง: เรื่องต้องยังรอคณะกรรมการและยังไม่มีมติ → ปิดเรื่อง + ถอดออกจากวาระ
 */
export async function editResidual(input: ResidualEdit): Promise<ActionResult> {
  const user = await editor();
  const { likelihood, impact } = input;
  if (!isScale(likelihood) || !isScale(impact)) return fail("กรุณาประเมินโอกาสเกิดและผลกระทบ (1–5)");
  const toCommittee = input.toCommittee === true;
  const reason = input.reason?.trim().slice(0, 5000) || null;
  const closingSummary = input.closingSummary?.trim().slice(0, 5000) ?? "";
  const settings = await getRiskSettings();
  const score = calcScore(likelihood, impact);
  try {
    await prisma.$transaction(async (tx) => {
      const residual = await tx.riskAssessment.findFirst({ where: { reportId: input.reportId, stage: "RESIDUAL" }, orderBy: { round: "desc" } });
      if (!residual) throw new WorkflowError("ยังไม่มีผลการประเมินให้แก้");
      const report = await tx.riskReport.findUniqueOrThrow({
        where: { id: input.reportId },
        select: { id: true, code: true, title: true, status: true, riskId: true, reporterId: true, closingSummary: true, _count: { select: { decisions: true } } },
      });
      const action = await tx.actionReport.findFirst({ where: { reportId: input.reportId, round: residual.round } });
      const triggers = committeeTriggers(
        { score, likelihood, impact, recurrenceCount: residual.recurrenceCount, outcome: action?.outcome },
        settings,
      );
      const suggested = triggers.length > 0;
      const switching = toCommittee !== residual.needsCommittee;
      if (toCommittee !== suggested && !reason) {
        throw new WorkflowError(
          suggested
            ? `ระบบเสนอให้เข้าคณะกรรมการ (${triggers.map((t) => TRIGGER_LABEL[t]).join(", ")}) ถ้าจะปิดเรื่องต้องระบุเหตุผล`
            : "ระบบเสนอไม่เข้าคณะกรรมการ ถ้าจะส่งเข้าต้องระบุเหตุผล",
        );
      }
      if (switching) {
        if (report._count.decisions > 0) throw new WorkflowError("เรื่องนี้มีมติคณะกรรมการแล้ว เปลี่ยนผลการประเมินไม่ได้");
        if (toCommittee && report.status !== "CLOSED") throw new WorkflowError("สถานะของเรื่องเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่");
        if (!toCommittee && report.status !== "COMMITTEE_REVIEW") throw new WorkflowError("สถานะของเรื่องเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่");
        if (!toCommittee && !closingSummary) throw new WorkflowError("กรุณาสรุปผลการดำเนินการเพื่อปิดเรื่อง");
      }

      const scoreChanged = residual.likelihood !== likelihood || residual.impact !== impact;
      const reasonChanged = (residual.decisionReason ?? null) !== reason;
      if (!scoreChanged && !switching && !reasonChanged) return;

      await tx.riskAssessment.update({
        where: { id: residual.id },
        data: {
          likelihood,
          impact,
          score,
          level: levelOf(score),
          triggers,
          systemSuggested: suggested,
          needsCommittee: toCommittee,
          decisionReason: toCommittee !== suggested ? reason : null,
        },
      });

      const fields = [
        scoreChanged ? `ประเมินหลังแก้ไข ${likelihood}×${impact}=${score}` : null,
        !switching && reasonChanged ? "เหตุผล" : null,
      ].filter((x): x is string => !!x);

      if (switching) {
        const from = report.status;
        const to = toCommittee ? "COMMITTEE_REVIEW" : "CLOSED";
        const updated = await tx.riskReport.updateMany({
          where: { id: report.id, status: from },
          data: toCommittee ? { status: to, closedAt: null, closingSummary: null } : { status: to, closedAt: new Date(), closingSummary },
        });
        if (updated.count !== 1) throw new WorkflowError("เรื่องนี้ถูกดำเนินการไปแล้ว กรุณาโหลดหน้าใหม่");
        // ปิดเรื่องแล้ว: ถอดออกจากวาระที่ยังไม่มีมติ
        if (!toCommittee) await tx.agendaItem.deleteMany({ where: { reportId: report.id } });
        await tx.statusHistory.create({
          data: {
            reportId: report.id,
            from,
            to,
            actorId: user.id,
            note: [
              `แก้ไขผลการประเมิน: ${toCommittee ? "ปิดเรื่อง → เข้าคณะกรรมการ" : "เข้าคณะกรรมการ → ปิดเรื่อง"}`,
              ...fields,
              reason ? `เหตุผล: ${reason}` : null,
              toCommittee && report.closingSummary ? `สรุปผลเดิม: ${report.closingSummary}` : null,
              !toCommittee ? closingSummary : null,
            ]
              .filter(Boolean)
              .join(" · "),
          },
        });
        if (toCommittee) {
          const committee = await usersWithRole(tx, "COMMITTEE");
          await notify(tx, committee, `เรื่องรอเข้าที่ประชุม ${report.code}: ${report.title}`, report.id, user.id);
        } else {
          await notify(tx, [report.reporterId], `ปิดเรื่อง ${report.code} แล้ว`, report.id, user.id);
        }
      } else {
        await logEdit(tx, input.reportId, user, "ประเมิน", fields);
      }

      if (!scoreChanged) return;
      // ทะเบียน: ปรับตามเฉพาะเมื่อยังไม่มีเหตุการณ์ทะเบียนที่ใหม่กว่าการประเมินนี้
      await applyAssessmentToRegister(tx, {
        riskId: report.riskId,
        reportId: report.id,
        reportCode: report.code,
        round: residual.round,
        likelihood,
        impact,
        actorId: user.id,
        note: `แก้ไขผลประเมินหลังแก้ไข ${report.code} รอบที่ ${residual.round}`,
        onlyIfLatestSince: residual.createdAt,
      });
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/* ---------------- มติกรรมการ / สรุปตอนปิด ---------------- */

export async function editDecision(input: { decisionId: number; summary: string }): Promise<ActionResult> {
  const user = await editor();
  const summary = input.summary?.trim().slice(0, 5000);
  if (!summary) return fail("กรุณาระบุมติ");
  try {
    await prisma.$transaction(async (tx) => {
      const d = await tx.committeeDecision.findUnique({ where: { id: input.decisionId }, include: { meeting: true } });
      if (!d) throw new WorkflowError("ไม่พบมติ");
      await tx.committeeDecision.update({ where: { id: d.id }, data: { summary } });
      await logEdit(tx, d.reportId, user, "คณะกรรมการ", d.summary !== summary ? [`มติที่ประชุม ${d.meeting.meetingNo}`] : []);
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function editClosing(input: { reportId: number; closingSummary: string }): Promise<ActionResult> {
  const user = await editor();
  const closingSummary = input.closingSummary?.trim().slice(0, 5000);
  if (!closingSummary) return fail("กรุณาสรุปผล");
  try {
    await prisma.$transaction(async (tx) => {
      const r = await tx.riskReport.findUnique({ where: { id: input.reportId } });
      if (!r) throw new WorkflowError("ไม่พบเรื่องนี้");
      if (r.status !== "CLOSED" && r.status !== "CANCELLED") throw new WorkflowError("เรื่องนี้ยังไม่ปิด");
      await tx.riskReport.update({ where: { id: r.id }, data: { closingSummary } });
      await logEdit(tx, r.id, user, "ปิดเรื่อง", r.closingSummary !== closingSummary ? ["สรุปผล"] : []);
    });
  } catch (e) {
    return fail(errorMessage(e));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
