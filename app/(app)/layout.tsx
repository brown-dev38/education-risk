import { Suspense } from "react";
import Image from "next/image";
import { cookies } from "next/headers";
import AppShell from "@/components/app-shell";
import { RiskScalesProvider } from "@/components/risk-scales-context";
import { SIDER_COOKIE } from "@/lib/constants";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getRiskScales } from "@/lib/settings";

/**
 * antd อ่าน Date.now()/Math.random() ระหว่าง render และ shell ต้องอ่าน session
 * จึงให้ทั้งส่วนนี้ render ตอน request ผ่าน Suspense (cacheComponents)
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <ShellWithUser>{children}</ShellWithUser>
    </Suspense>
  );
}

async function ShellWithUser({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const [unread, latest, cookieStore, scales] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    prisma.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    cookies(),
    getRiskScales(),
  ]);
  return (
    <RiskScalesProvider scales={scales}>
      <AppShell
        user={{
          name: user.name,
          email: user.email,
          roles: user.roles,
          departmentName: user.departmentName,
          hasDepartment: user.departmentId != null,
        }}
        unread={unread}
        notifications={latest.map((n) => ({
          id: n.id,
          message: n.message,
          reportId: n.reportId,
          createdAt: n.createdAt.toISOString(),
          read: n.readAt != null,
        }))}
        initialCollapsed={cookieStore.get(SIDER_COOKIE)?.value === "1"}
      >
        {children}
      </AppShell>
    </RiskScalesProvider>
  );
}

function ShellFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-page">
      <div className="flex flex-col items-center gap-3 text-ink-muted">
        <span className="flex h-20 w-20 animate-pulse items-center justify-center rounded-full bg-white shadow-sm">
          <Image src="/logo.png" alt="" width={60} height={60} priority />
        </span>
        <span className="text-sm">กำลังโหลด…</span>
      </div>
    </div>
  );
}
