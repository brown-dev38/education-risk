"use client";

import { Button, Input, Modal, Tooltip } from "antd";
import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import toast from "react-hot-toast";
import { deleteRisk } from "@/actions/register";

/**
 * ลบรายการทะเบียนความเสี่ยง (ADMIN) ต้องพิมพ์รหัสทะเบียนเพื่อยืนยัน
 * compact = ปุ่มไอคอนในตาราง (ลบแล้วอยู่หน้าเดิม) · ปกติ = ปุ่มในหน้ารายการ (ลบแล้วกลับไปหน้าทะเบียน)
 */
export default function DeleteRiskButton({
  riskId,
  code,
  linkedReports,
  compact = false,
}: {
  riskId: number;
  code: string;
  linkedReports: number;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);

  const close = () => {
    setOpen(false);
    setTyped("");
  };

  const onOk = async () => {
    setDeleting(true);
    try {
      const res = await deleteRisk(riskId, typed);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.unlinked ? `ลบ ${code} แล้ว · ปลดการผูก ${res.unlinked} เรื่อง` : `ลบ ${code} แล้ว`);
      close();
      if (!compact) router.push("/risk-register");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      {compact ? (
        <Tooltip title="ลบรายการทะเบียน">
          <Button size="small" danger type="text" icon={<Trash2 size={15} />} onClick={() => setOpen(true)} aria-label={`ลบ ${code}`} />
        </Tooltip>
      ) : (
        <Button danger icon={<Trash2 size={15} />} onClick={() => setOpen(true)}>
          ลบรายการ
        </Button>
      )}
      <Modal
        open={open}
        title={`ลบรายการทะเบียน ${code}?`}
        okText="ลบถาวร"
        okButtonProps={{ danger: true, disabled: typed.trim().toUpperCase() !== code.toUpperCase() }}
        cancelText="ยกเลิก"
        confirmLoading={deleting}
        onOk={onOk}
        onCancel={close}
      >
        <p className="mt-0 text-sm text-ink">
          ลบรายการนี้ถาวรพร้อมประวัติการประเมิน ทบทวน และมาตรการของรายการ <b className="text-error-text">กู้คืนไม่ได้</b>
        </p>
        {linkedReports > 0 ? (
          <p className="text-sm text-ink-muted">
            มี <b>{linkedReports} เรื่อง</b>ที่ผูกกับรายการนี้ เรื่องเหล่านั้น<b>ไม่ถูกลบ</b> แต่จะไม่ผูกกับทะเบียนอีก (ผูกใหม่ได้ที่แก้ไขการคัดกรอง)
            และจะไม่ถูกนับเป็นการเกิดซ้ำของรายการใด
          </p>
        ) : (
          <p className="text-sm text-ink-muted">ยังไม่มีเรื่องผูกกับรายการนี้</p>
        )}
        <p className="text-sm text-ink-muted">ถ้าแค่ไม่ใช้รายการนี้แล้ว แนะนำให้ทบทวนแล้วตั้งสถานะ &ldquo;เลิกใช้&rdquo; แทน เพื่อเก็บประวัติไว้</p>
        <label className="text-sm text-ink">
          พิมพ์ <b>{code}</b> เพื่อยืนยัน
          <Input className="mt-1" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={code} autoFocus />
        </label>
      </Modal>
    </>
  );
}
