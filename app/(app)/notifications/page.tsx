import type { Metadata } from "next";
import NotificationList from "@/components/notification-list";
import PageHeader from "@/components/page-header";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "การแจ้งเตือน" };

export default async function NotificationsPage() {
  const user = await getCurrentUser();
  const rows = await prisma.notification.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { report: { select: { code: true } } },
  });
  return (
    <div className="mx-auto max-w-250">
      <PageHeader title="การแจ้งเตือน" description="200 รายการล่าสุด" />
      <NotificationList
        items={rows.map((n) => ({
          id: n.id,
          message: n.message,
          reportId: n.reportId,
          createdAt: n.createdAt.toISOString(),
          read: n.readAt != null,
        }))}
      />
    </div>
  );
}
