import "server-only";
import { fmtDate } from "@/lib/format";
import { flushEmails } from "@/lib/mail";
import { departmentRecipients, notify, notifyDepartment, usersWithRole } from "@/lib/notify";
import { prisma } from "@/lib/prisma";

const DAY_MS = 24 * 60 * 60 * 1000;
const REPORT_DUE_SOON_DAYS = 3;
const REGISTER_REVIEW_SOON_DAYS = 7;

/** วันที่ในเขตเวลาไทย (YYYY-MM-DD) สำหรับกันส่งแจ้งเตือนซ้ำ */
function bangkokDayKey(d: Date) {
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export type ReminderSummary = {
  dueSoonReports: number;
  overdueReports: number;
  registerReviewsDue: number;
  notificationsCreated: number;
  emails: Awaited<ReturnType<typeof flushEmails>>;
};

/**
 * งานแจ้งเตือนตามเวลา (Milestone 7):
 * 1. เรื่องที่ใกล้ครบกำหนด (ภายใน 3 วัน) / เกินกำหนด
 * 2. รายการทะเบียนความเสี่ยงที่ใกล้ครบกำหนด (ภายใน 7 วัน) / เลยกำหนดทบทวน
 * 3. กวาดส่งอีเมลที่ยังค้าง (รวมรายการย้อนหลัง 7 วัน)
 */
export async function runScheduledReminders(now = new Date()): Promise<ReminderSummary> {
  const todayKey = bangkokDayKey(now);
  const reportSoonLimit = new Date(now.getTime() + REPORT_DUE_SOON_DAYS * DAY_MS);
  const registerSoonLimit = new Date(now.getTime() + REGISTER_REVIEW_SOON_DAYS * DAY_MS);

  const [reports, registers] = await Promise.all([
    prisma.riskReport.findMany({
      where: {
        status: { in: ["IN_PROGRESS", "EXTERNAL_REFERRAL"] },
        dueDate: { not: null, lte: reportSoonLimit },
      },
      select: {
        id: true,
        code: true,
        title: true,
        isUrgent: true,
        dueDate: true,
        departmentId: true,
        department: { select: { name: true } },
      },
    }),
    prisma.riskRegister.findMany({
      where: {
        status: { in: ["ACTIVE", "MONITORING"] },
        reviewDueAt: { not: null, lte: registerSoonLimit },
      },
      select: {
        id: true,
        code: true,
        title: true,
        ownerDepartmentId: true,
        reviewDueAt: true,
      },
    }),
  ]);

  let dueSoonReports = 0;
  let overdueReports = 0;
  let notificationsCreated = 0;

  await prisma.$transaction(async (tx) => {
    const staffManagers = [...(await usersWithRole(tx, "SECRETARY")), ...(await usersWithRole(tx, "ADMIN"))];

    for (const r of reports) {
      const due = r.dueDate!;
      const isOverdue = due.getTime() < now.getTime();
      if (isOverdue) overdueReports++;
      else dueSoonReports++;

      const dueText = fmtDate(due);
      const urgentPrefix = r.isUrgent ? "🚨 " : "";
      const dedupeKey = isOverdue ? `report-overdue:${r.id}:${todayKey}` : `report-due-soon:${r.id}:${bangkokDayKey(due)}`;
      const deptLabel = r.department?.name ? ` (${r.department.name})` : "";
      const staffMsg = isOverdue
        ? `${urgentPrefix}เกินกำหนด ${r.code}${deptLabel}: ${r.title} (กำหนด ${dueText})`
        : `${urgentPrefix}ใกล้ครบกำหนด ${r.code}${deptLabel}: ${r.title} (กำหนด ${dueText})`;
      const memberMsg = isOverdue
        ? `${urgentPrefix}เรื่อง ${r.code} (${r.title}) เกินกำหนด ${dueText} กรุณาเร่งดำเนินการและบันทึกผลในเมนูงานของหน่วยงาน`
        : `${urgentPrefix}เรื่อง ${r.code} (${r.title}) ใกล้ครบกำหนด ${dueText} กรุณาดำเนินการและบันทึกผลในเมนูงานของหน่วยงาน`;

      notificationsCreated += await notify(tx, staffManagers, staffMsg, r.id, undefined, {
        dedupeKey,
        skipEmailFlush: true,
      });
      if (r.departmentId != null) {
        notificationsCreated += await notifyDepartment(tx, r.departmentId, staffMsg, memberMsg, r.id, undefined, {
          dedupeKey,
          skipEmailFlush: true,
        });
      }
    }

    for (const reg of registers) {
      const due = reg.reviewDueAt!;
      const isOverdue = due.getTime() < now.getTime();
      const dueText = fmtDate(due);
      const dedupeKey = isOverdue ? `register-overdue:${reg.id}:${todayKey}` : `register-due-soon:${reg.id}:${bangkokDayKey(due)}`;
      const msg = isOverdue
        ? `ทะเบียน ${reg.code} เลยกำหนดทบทวน (${dueText}): ${reg.title}`
        : `ทะเบียน ${reg.code} ใกล้ครบกำหนดทบทวน (${dueText}): ${reg.title}`;

      const { staffIds, memberIds } = await departmentRecipients(tx, reg.ownerDepartmentId);
      notificationsCreated += await notify(tx, [...staffManagers, ...staffIds, ...memberIds], msg, null, undefined, {
        dedupeKey,
        skipEmailFlush: true,
      });
    }
  });

  const emails = await flushEmails({ includeOlder: true });

  return {
    dueSoonReports,
    overdueReports,
    registerReviewsDue: registers.length,
    notificationsCreated,
    emails,
  };
}
