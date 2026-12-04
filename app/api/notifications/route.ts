import { getApiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** กระดิ่งแจ้งเตือนดึงข้อมูลล่าสุดเป็นระยะ (จำนวนที่ยังไม่อ่าน + 8 รายการล่าสุดของผู้ใช้) */
export async function GET() {
  const user = await getApiUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const [unread, latest] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 8 }),
  ]);
  return Response.json(
    {
      unread,
      items: latest.map((n) => ({
        id: n.id,
        message: n.message,
        reportId: n.reportId,
        createdAt: n.createdAt.toISOString(),
        read: n.readAt != null,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
