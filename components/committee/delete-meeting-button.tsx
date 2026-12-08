"use client";

import { Button, Popconfirm, Tooltip } from "antd";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { deleteMeeting } from "@/actions/committee";

/**
 * ลบการประชุม (ADMIN) — ลบได้เฉพาะการประชุมที่ยังไม่บันทึกมติ
 * compact = ปุ่มไอคอนในตาราง (ลบแล้วอยู่หน้าเดิม) · ปกติ = ปุ่มในหน้าการประชุม (ลบแล้วกลับไปหน้าวาระ)
 */
export default function DeleteMeetingButton({
  meetingId,
  meetingNo,
  decisionCount,
  compact = false,
}: {
  meetingId: number;
  meetingNo: string;
  decisionCount: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const locked = decisionCount > 0;
  const lockedText = `บันทึกมติแล้ว ${decisionCount} เรื่อง ลบการประชุมไม่ได้`;

  const onConfirm = async () => {
    setDeleting(true);
    try {
      const res = await deleteMeeting(meetingId);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`ลบการประชุมครั้งที่ ${meetingNo} แล้ว`);
      if (!compact) router.push("/committee");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  const button = compact ? (
    <Button
      size="small"
      danger
      type="text"
      icon={<Trash2 size={15} />}
      disabled={locked}
      loading={deleting}
      aria-label={`ลบการประชุมครั้งที่ ${meetingNo}`}
    />
  ) : (
    <Button danger icon={<Trash2 size={15} />} disabled={locked} loading={deleting}>
      ลบการประชุม
    </Button>
  );

  if (locked) {
    return (
      <Tooltip title={lockedText}>
        <span className="inline-block">{button}</span>
      </Tooltip>
    );
  }
  return (
    <Popconfirm
      title={`ลบการประชุมครั้งที่ ${meetingNo}?`}
      description={
        <div className="max-w-72 text-sm">
          เรื่องในวาระจะกลับไปอยู่ในรายการรอเข้าที่ประชุม และไฟล์รายงานการประชุมจะถูกลบ กู้คืนไม่ได้
        </div>
      }
      okText="ลบ"
      okButtonProps={{ danger: true }}
      cancelText="ยกเลิก"
      onConfirm={onConfirm}
    >
      {compact ? <Tooltip title="ลบการประชุม">{button}</Tooltip> : button}
    </Popconfirm>
  );
}
