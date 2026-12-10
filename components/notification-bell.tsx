"use client";

import { Badge, Button, Empty, Popover } from "antd";
import { Bell, CheckCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { markNotificationsRead } from "@/actions/notifications";
import { fmtDateTime } from "@/lib/format";

export type BellItem = {
  id: number;
  message: string;
  reportId: number | null;
  createdAt: string;
  read: boolean;
};

/** ดึงใหม่ทุก 30 วินาที (เฉพาะตอนแท็บเปิดอยู่) และทันทีที่กลับมาที่แท็บ */
const POLL_MS = 30_000;

type BellData = { unread: number; items: BellItem[] };

export default function NotificationBell(initial: BellData) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  // ข้อมูลจาก server ตอนโหลดหน้า ใช้จนกว่าจะดึงครั้งแรกสำเร็จ
  const [live, setLive] = useState<BellData | null>(null);
  const { unread, items } = live ?? initial;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) setLive((await res.json()) as BellData);
    } catch {
      // เครือข่ายขัดข้องชั่วคราว ลองใหม่รอบถัดไป
    }
  }, []);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [refresh]);

  const markRead = (ids?: number[]) =>
    start(async () => {
      await markNotificationsRead(ids);
      await refresh();
    });

  const openItem = (n: BellItem) => {
    setOpen(false);
    // เปลี่ยนหน้าก่อน แล้วค่อยทำเครื่องหมายอ่าน (ไม่ใช้ transition เพื่อไม่ให้หน่วงการเปลี่ยนหน้า)
    router.push(n.reportId ? `/reports/${n.reportId}` : "/notifications");
    if (!n.read) {
      setLive({ unread: Math.max(0, unread - 1), items: items.map((x) => (x.id === n.id ? { ...x, read: true } : x)) });
      void markNotificationsRead([n.id]).then(refresh, () => undefined);
    }
  };

  const content = (
    <div className="w-[min(380px,85vw)]">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <span className="font-semibold text-green-dark">การแจ้งเตือน</span>
        {unread > 0 && (
          <Button size="small" type="text" icon={<CheckCheck size={14} />} loading={pending} onClick={() => markRead()}>
            อ่านทั้งหมด
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="ไม่มีการแจ้งเตือน" className="py-6" />
      ) : (
        <ul className="m-0 max-h-96 list-none overflow-y-auto p-0">
          {items.map((n) => (
            <li key={n.id}>
              <button
                onClick={() => openItem(n)}
                className={`flex w-full cursor-pointer gap-2 border-0 border-b border-line px-3 py-2.5 text-left hover:bg-mint ${n.read ? "bg-white" : "bg-mint/50"}`}
              >
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-badge"}`} />
                <span className="min-w-0">
                  <span className={`block text-sm ${n.read ? "text-ink-muted" : "text-ink"}`}>{n.message}</span>
                  <span className="block text-xs text-ink-muted">{fmtDateTime(n.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Link href="/notifications" onClick={() => setOpen(false)} className="block px-3 py-2 text-center text-sm">
        ดูทั้งหมด
      </Link>
    </div>
  );

  return (
    <Popover
      content={content}
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void refresh();
      }}
      styles={{ container: { padding: 0 } }}
    >
      <Badge count={unread} size="small" offset={[-4, 4]} color="#e07a4f">
        <Button type="text" aria-label={`การแจ้งเตือน ${unread} รายการที่ยังไม่อ่าน`} icon={<Bell size={20} />} className="text-green-dark!" />
      </Badge>
    </Popover>
  );
}
