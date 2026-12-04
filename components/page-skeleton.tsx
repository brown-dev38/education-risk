/** โครงหน้าระหว่างโหลด (ใช้ใน loading.tsx) — ไม่อ่าน cookie/ข้อมูล จึงแสดงได้ทันทีตอนเปลี่ยนหน้า */
export default function PageSkeleton() {
  return (
    <div className="mx-auto flex max-w-350 animate-pulse flex-col gap-5" aria-busy="true" aria-label="กำลังโหลด">
      <div>
        <div className="h-6 w-64 rounded bg-line" />
        <div className="mt-2 h-4 w-96 max-w-full rounded bg-line/70" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 rounded-xl border border-line bg-white" />
        ))}
      </div>
      <div className="h-80 rounded-xl border border-line bg-white" />
    </div>
  );
}
