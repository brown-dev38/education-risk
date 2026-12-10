"use client";

import { Button, Card, Empty } from "antd";
import { CheckCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { markNotificationsRead } from "@/actions/notifications";
import { fmtDateTime } from "@/lib/format";
import type { BellItem } from "./notification-bell";

export default function NotificationList({ items }: { items: BellItem[] }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const unread = items.filter((i) => !i.read).length;
  return (
    <Card
      styles={{ body: { padding: 0 } }}
      title={`ยังไม่อ่าน ${unread} รายการ`}
      extra={
        unread > 0 && (
          <Button icon={<CheckCheck size={14} />} loading={pending} onClick={() =>
              start(async () => {
                await markNotificationsRead();
                router.refresh();
              })
            }>
            อ่านทั้งหมด
          </Button>
        )
      }
    >
      {items.length === 0 ? (
        <Empty className="py-10" description="ไม่มีการแจ้งเตือน" />
      ) : (
        <ul className="m-0 list-none p-0">
          {items.map((n) => (
            <li key={n.id} className={`flex gap-3 border-b border-line px-5 py-3 ${n.read ? "" : "bg-mint/50"}`}>
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-badge"}`} />
              <div className="min-w-0 flex-1">
                {n.reportId ? (
                  <Link
                    href={`/reports/${n.reportId}`}
                    onClick={() => {
                      if (!n.read) void markNotificationsRead([n.id]).catch(() => undefined);
                    }}
                    className={n.read ? "text-ink-muted!" : "text-ink!"}
                  >
                    {n.message}
                  </Link>
                ) : (
                  <span className={n.read ? "text-ink-muted" : "text-ink"}>{n.message}</span>
                )}
                <div className="text-xs text-ink-muted">{fmtDateTime(n.createdAt)}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
