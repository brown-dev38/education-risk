"use client";

import { Button, Popconfirm } from "antd";
import { Siren } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import toast from "react-hot-toast";
import { acknowledgeUrgent, setUrgent } from "@/actions/reports";

/** เลขานุการ: ตั้ง/ยกเลิกเหตุเร่งด่วน และบันทึกเวลารับทราบ */
export default function UrgentControls({
  reportId,
  isUrgent,
  acknowledged,
}: {
  reportId: number;
  isUrgent: boolean;
  acknowledged: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error ?? "ไม่สำเร็จ");
      else {
        toast.success(msg);
        router.refresh();
      }
    });

  return (
    <div className="flex flex-wrap gap-2">
      {isUrgent && !acknowledged && (
        <Button danger type="primary" loading={pending} onClick={() => run(() => acknowledgeUrgent(reportId), "บันทึกการรับทราบแล้ว")}>
          รับทราบเหตุเร่งด่วน
        </Button>
      )}
      <Popconfirm
        title={isUrgent ? "ยกเลิกสถานะเร่งด่วน?" : "ตั้งเป็นเหตุเร่งด่วน?"}
        description={isUrgent ? undefined : "ระบบจะแจ้งหน่วยงานที่รับผิดชอบทันที"}
        onConfirm={() => run(() => setUrgent(reportId, !isUrgent), isUrgent ? "ยกเลิกเร่งด่วนแล้ว" : "ตั้งเป็นเร่งด่วนแล้ว")}
        okText="ยืนยัน"
        cancelText="ยกเลิก"
      >
        <Button icon={<Siren size={15} />} loading={pending} danger={!isUrgent}>
          {isUrgent ? "ยกเลิกเร่งด่วน" : "ตั้งเป็นเร่งด่วน"}
        </Button>
      </Popconfirm>
    </div>
  );
}
