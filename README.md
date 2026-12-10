# ระบบรายงานและจัดการความเสี่ยงด้านการศึกษา (MEDUP Educational Risk)

รายงานเหตุการณ์ความเสี่ยงด้านการศึกษา → คัดกรอง → หน่วยงานแก้ไข → ประเมินด้วย Risk Matrix 5×5 → ปิดเรื่องหรือเข้าคณะกรรมการ
พร้อมทะเบียนความเสี่ยง แจ้งเตือน และ export (Excel / CSV / PDF)

Next.js 16 · React 19 · Ant Design 6 · Prisma 7 + MySQL/MariaDB · next-auth

## เริ่มพัฒนา

```bash
npm install
cp .env.example .env          # ตั้ง DATABASE_URL, NEXTAUTH_SECRET
npm run db:migrate            # สร้างตาราง
npm run db:seed               # ข้อมูลตัวอย่าง (เครื่องพัฒนาเท่านั้น)
npm run dev                   # http://localhost:3000
```

## ทดสอบ

```bash
npm test                      # unit test
npm run test:integration      # integration test (สร้างฐานข้อมูลชั่วคราวเอง)
```

## เอกสาร

ดู [docs/README.md](docs/README.md) ซึ่งมีคู่มือผู้ใช้ คู่มือผู้ดูแลระบบ การติดตั้งบน IIS การดูแลระบบ ข้อกำหนด โครงสร้างโค้ด และการทดสอบ
