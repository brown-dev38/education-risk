"use client";

import { Button, Input, Modal, Tooltip } from "antd";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { deleteReport } from "@/actions/reports";

/**
 * ลบเรื่อง (ADMIN) ต้องพิมพ์เลขที่เรื่องเพื่อยืนยัน
 * compact = ปุ่มไอคอนในตาราง (ลบแล้วอยู่หน้าเดิม) · ปกติ = ปุ่มในหน้าเรื่อง (ลบแล้วกลับไปหน้าเรื่องทั้งหมด)
 */
export default function DeleteReportButton({ reportId, code, compact = false }: { reportId: number; code: string; compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);

  const onOk = async () => {
    setDeleting(true);
    try {
      const res = await deleteReport(reportId, typed);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`ลบเรื่อง ${code} แล้ว`);
      setOpen(false);
      setTyped("");
      if (!compact) router.push("/reports");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      {compact ? (
        <Tooltip title="ลบเรื่อง">
          <Button size="small" danger type="text" icon={<Trash2 size={15} />} onClick={() => setOpen(true)} aria-label={`ลบเรื่อง ${code}`} />
        </Tooltip>
      ) : (
        <Button danger icon={<Trash2 size={15} />} onClick={() => setOpen(true)}>
          ลบเรื่อง
        </Button>
      )}
      <Modal
        open={open}
        title={`ลบเรื่อง ${code}?`}
        okText="ลบถาวร"
        okButtonProps={{ danger: true, disabled: typed.trim().toUpperCase() !== code }}
        cancelText="ยกเลิก"
        confirmLoading={deleting}
        onOk={onOk}
        onCancel={() => {
          setOpen(false);
          setTyped("");
        }}
      >
        <p className="mt-0 text-sm text-ink">
          ลบเรื่องนี้ถาวรพร้อมข้อมูลทุกขั้น ได้แก่ การคัดกรอง ผลประเมิน ผลแก้ไข การส่งต่อ มติกรรมการ ประวัติ การแจ้งเตือน และไฟล์แนบ{" "}
          <b className="text-error-text">กู้คืนไม่ได้</b>
        </p>
        <p className="text-sm text-ink-muted">รายการทะเบียนความเสี่ยงที่ผูกไว้ยังอยู่ แต่จำนวนเหตุการณ์ของรายการนั้นจะลดลง</p>
        <label className="text-sm text-ink">
          พิมพ์ <b>{code}</b> เพื่อยืนยัน
          <Input className="mt-1" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={code} autoFocus />
        </label>
      </Modal>
    </>
  );
}
