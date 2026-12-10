# เอกสารระบบรายงานและจัดการความเสี่ยงด้านการศึกษา

| เอกสาร | สำหรับ | เนื้อหา |
|---|---|---|
| [USER_GUIDE.md](USER_GUIDE.md) | ผู้ใช้ทุกบทบาท | รายงานเหตุการณ์, งานของหน่วยงาน, งานเลขานุการ, คณะกรรมการ |
| [ADMIN_GUIDE.md](ADMIN_GUIDE.md) | ผู้ดูแลระบบ (ADMIN) | ผู้ใช้งาน, ข้อมูลพื้นฐาน, เกณฑ์เข้าคณะกรรมการ, การลบข้อมูล, บันทึกการใช้งานระบบ |
| [DEPLOYMENT.md](DEPLOYMENT.md) | ผู้ดูแลเซิร์ฟเวอร์ | ติดตั้งครั้งแรกบน Windows Server + IIS (reverse proxy), seed ข้อมูลตั้งต้น production |
| [OPERATIONS.md](OPERATIONS.md) | ผู้ดูแลเซิร์ฟเวอร์ | หน้าปิดปรับปรุง, อัปเดตเวอร์ชัน, สำรอง/กู้คืน, งานแจ้งเตือนตามเวลา, log |
| [DESIGN.md](DESIGN.md) | ทีมพัฒนา / เจ้าของระบบ | ข้อกำหนด: workflow, Risk Matrix, เกณฑ์เข้าคณะกรรมการ, สิทธิ์ |
| [ARCHITECTURE.md](ARCHITECTURE.md) | นักพัฒนา | โครงสร้างโค้ด, โมดูล, หลักการตรวจสิทธิ์ / เปลี่ยนสถานะ / แจ้งเตือน / audit log |
| [ER_DIAGRAM.md](ER_DIAGRAM.md) | นักพัฒนา / ผู้ดูแลฐานข้อมูล | ER diagram ทุกตาราง ความสัมพันธ์ และกฎการลบ |
| [TESTING.md](TESTING.md) | นักพัฒนา | unit test, integration test (ฐานข้อมูลชั่วคราว), การเขียน test ใหม่ |

แผนภาพขั้นตอนต้นฉบับ: [MEDUP_Educational_Risk_Flowchart.png](MEDUP_Educational_Risk_Flowchart.png)

ไฟล์ติดตั้งที่อ้างถึงในเอกสาร:

- [`deploy/iis/web.config`](../deploy/iis/web.config): reverse proxy ของ IIS
- [`deploy/iis/maintenance.html`](../deploy/iis/maintenance.html): หน้าปิดปรับปรุงระบบ
- [`deploy/windows/run-reminders.ps1`](../deploy/windows/run-reminders.ps1): งานแจ้งเตือนรายวัน
