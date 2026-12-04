import type { Metadata } from "next";
import Image from "next/image";
import { Suspense } from "react";
import LoginForm from "@/components/login-form";

export const metadata: Metadata = { title: "เข้าสู่ระบบ" };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen">
      {/* แถบซ้าย: สีเดียวกับ sidebar */}
      <section className="hidden w-[42%] max-w-130 flex-col justify-between bg-sidebar p-10 text-sidebar-fg lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white shadow-sm">
            <Image src="/logo.png" alt="โลโก้คณะแพทยศาสตร์ มหาวิทยาลัยพะเยา" width={44} height={44} priority />
          </span>
          <div className="leading-snug">
            <div className="font-semibold text-white">คณะแพทยศาสตร์</div>
            <div className="text-sm">มหาวิทยาลัยพะเยา</div>
          </div>
        </div>
        <div>
          <h1 className="m-0 text-4xl font-bold text-white">
            Education <span className="text-brand-red-light">Risk</span>
          </h1>
          <p className="mt-2 mb-8 text-lg">ระบบความเสี่ยงด้านการศึกษา</p>
          <ol className="m-0 flex list-none flex-col gap-3 p-0 text-sm">
            {["ผู้พบเหตุรายงาน", "เลขานุการคัดกรองและส่งหน่วยงาน", "หน่วยงานแก้ไข เลขานุการบันทึกผลและประเมิน", "เรื่องสูงหรือซ้ำบ่อย นำเข้าคณะกรรมการ"].map(
              (step, i) => (
                <li key={step} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-active-menu text-xs font-semibold text-white">
                    {i + 1}
                  </span>
                  {step}
                </li>
              ),
            )}
          </ol>
        </div>
        <div className="text-xs text-sidebar-muted">หน่วยงานแก้ไขก่อน แล้วจึงพิจารณามาตรการป้องกันการเกิดซ้ำ</div>
      </section>

      <section className="flex flex-1 items-center justify-center bg-page p-6">
        <div className="w-full max-w-100">
          <div className="mb-6 flex flex-col items-center text-center lg:hidden">
            <span className="mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-white shadow-sm">
              <Image src="/logo.png" alt="" width={50} height={50} />
            </span>
            <div className="text-2xl font-bold text-green-dark">
              Education <span className="text-brand-red">Risk</span>
            </div>
            <div className="text-sm text-ink-muted">ระบบความเสี่ยงด้านการศึกษา</div>
          </div>
          <div className="rounded-2xl border border-line bg-white p-8 shadow-sm">
            <h2 className="m-0 text-xl font-semibold text-green-dark">เข้าสู่ระบบ</h2>
            <p className="mt-1 mb-6 text-sm text-ink-muted">ใช้อีเมลและรหัสผ่านที่ได้รับจากผู้ดูแลระบบ</p>
            <Suspense>
              <LoginForm />
            </Suspense>
          </div>
        </div>
      </section>
    </main>
  );
}
