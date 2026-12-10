# คู่มือดูแลระบบ (หลังติดตั้ง)

สำหรับผู้ดูแลเซิร์ฟเวอร์ ขั้นตอนติดตั้งครั้งแรกอยู่ใน [DEPLOYMENT.md](DEPLOYMENT.md)
ตัวอย่างในเอกสารนี้ใช้โฟลเดอร์ดังนี้:

| โฟลเดอร์ | เนื้อหา |
|---|---|
| `C:\apps\education-risk` | โค้ด |
| `C:\inetpub\education-risk` | เว็บไซต์ใน IIS |
| `D:\education-risk-data\storage` | ไฟล์แนบ |
| `EducationRisk` | ชื่อ Windows Service (Node พอร์ต 3102) |

เซิร์ฟเวอร์นี้มีโปรเจกต์ medexplore รันอยู่ด้วย ทุกคำสั่งในเอกสารนี้ทำกับ site / service / ฐานข้อมูลของระบบนี้เท่านั้น
การเปิดหน้าปิดปรับปรุง หรือ stop / start service ไม่กระทบ medexplore

## หน้าปิดปรับปรุงระบบ

หน้า [`deploy/iis/maintenance.html`](../deploy/iis/maintenance.html) เป็นไฟล์ static ที่ IIS ส่งเอง ไม่ต้องพึ่ง Node

- แสดงข้อความ "ระบบปิดปรับปรุงชั่วคราว" พร้อมปุ่มลองใหม่
- โหลดหน้าใหม่เองทุก 60 วินาที ผู้ใช้จึงกลับเข้าระบบได้เองเมื่อเปิดระบบแล้ว
- ใช้ใน 2 กรณี:

| กรณี | ทำงานอย่างไร |
|---|---|
| **ปิดปรับปรุงตามแผน** | คัดลอกเป็น `app_offline.htm` ในโฟลเดอร์เว็บไซต์ แล้วทุก URL จะแสดงหน้านี้ |
| **Node หยุด / กำลัง restart** | ARR ตอบ 502/503 แล้ว `web.config` จะแสดงหน้านี้แทนหน้า error ของ IIS โดยอัตโนมัติ |

```powershell
# เปิดโหมดปิดปรับปรุง
copy C:\inetpub\education-risk\maintenance.html C:\inetpub\education-risk\app_offline.htm

# ปิดโหมดปิดปรับปรุง
del C:\inetpub\education-risk\app_offline.htm
```

> แก้ข้อความ เช่น เวลาที่คาดว่าจะเปิดระบบ ได้ที่ `app_offline.htm` โดยตรง หน้านี้ใช้ CSS และรูปแบบ inline ทั้งหมด จึงไม่ต้องมีไฟล์อื่นประกอบ

## อัปเดตเวอร์ชัน

```powershell
cd C:\apps\education-risk

# 1. แจ้งผู้ใช้ และเปิดหน้าปิดปรับปรุง
copy C:\inetpub\education-risk\maintenance.html C:\inetpub\education-risk\app_offline.htm

# 2. สำรองฐานข้อมูลก่อนเสมอ (หัวข้อถัดไป)

# 3. หยุดแอป
nssm stop EducationRisk

# 4. ดึงโค้ดใหม่ ติดตั้ง dependency อัปเดตตาราง และ build
git pull
npm ci
npx prisma migrate deploy
npm run build

# 5. เปิดแอป ตรวจว่าทำงาน แล้วปิดหน้าปิดปรับปรุง
nssm start EducationRisk
Invoke-WebRequest http://127.0.0.1:3102/login   # พอร์ตตาม PORT ใน .env
 -UseBasicParsing | Select-Object StatusCode
del C:\inetpub\education-risk\app_offline.htm
```

- ถ้า `deploy/iis/web.config` หรือ `maintenance.html` ในเวอร์ชันใหม่เปลี่ยน ต้องคัดลอกไปโฟลเดอร์เว็บไซต์ด้วย
- `prisma migrate deploy` ใช้เฉพาะ migration ที่ยังไม่เคยรัน และไม่ลบข้อมูล
- **ห้ามใช้** `prisma migrate dev`, `prisma migrate reset` หรือ `prisma db push` บน production
- ถ้า build ล้มเหลว แอปเดิมยังใช้ไม่ได้เพราะไฟล์ `.next` ถูกเขียนทับไปแล้ว ให้ย้อนโค้ดด้วย `git checkout <เวอร์ชันก่อน>` แล้วทำขั้นตอนที่ 4–5 ซ้ำ

## สำรองและกู้คืนข้อมูล

ข้อมูลของระบบมี **2 ส่วน** ต้องสำรองคู่กันเสมอ

| ส่วน | ตำแหน่ง | สำรองด้วย |
|---|---|---|
| ฐานข้อมูล | MySQL / MariaDB | `mysqldump` |
| ไฟล์แนบและรายงานการประชุม | `STORAGE_DIR\attachments` | คัดลอกโฟลเดอร์ (robocopy) |

ไฟล์ `.env` ก็ควรเก็บสำเนาไว้ในที่ปลอดภัยแยกต่างหาก เพราะมี secret ทั้งหมด

### ตั้งงานสำรองรายวัน

สร้างไฟล์ `C:\apps\backup-education-risk.ps1` ตามตัวอย่างนี้ แล้วตั้ง Task Scheduler ให้รันทุกคืน

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmm"
$dest  = "E:\backups\education-risk\$stamp"
New-Item -ItemType Directory -Force $dest | Out-Null

# ฐานข้อมูล: ใช้ไฟล์ option แทนการใส่รหัสในคำสั่ง (ไฟล์นี้ต้องจำกัดสิทธิ์อ่าน)
#   C:\apps\mysql-backup.cnf
#   [client]
#   user=edrisk
#   password=<รหัส>
& "C:\Program Files\MySQL\MySQL Server 9.7\bin\mysqldump.exe" --defaults-extra-file=C:\apps\mysql-backup.cnf `
  --single-transaction --routines --default-character-set=utf8mb4 education_risk `
  --result-file="$dest\education_risk.sql"

# ไฟล์แนบ
robocopy D:\education-risk-data\storage "$dest\storage" /E /R:2 /W:5 /NFL /NDL | Out-Null

# เก็บย้อนหลัง 30 วัน
Get-ChildItem E:\backups\education-risk -Directory | Where-Object CreationTime -lt (Get-Date).AddDays(-30) | Remove-Item -Recurse -Force
```

> ควรคัดลอกข้อมูลสำรองไปเก็บนอกเซิร์ฟเวอร์ด้วย เช่น NAS หรือ storage ของหน่วยงาน และทดลองกู้คืนบนเครื่องทดสอบอย่างน้อยภาคการศึกษาละครั้ง

### กู้คืน

```powershell
copy C:\inetpub\education-risk\maintenance.html C:\inetpub\education-risk\app_offline.htm
nssm stop EducationRisk
& "C:\Program Files\MySQL\MySQL Server 9.7\bin\mysql.exe" --defaults-extra-file=C:\apps\mysql-backup.cnf education_risk -e "source E:/backups/education-risk/<stamp>/education_risk.sql"
robocopy "E:\backups\education-risk\<stamp>\storage" D:\education-risk-data\storage /MIR
nssm start EducationRisk
del C:\inetpub\education-risk\app_offline.htm
```

## งานแจ้งเตือนตามเวลา

endpoint `POST /api/cron/reminders` ทำ 3 อย่าง:

1. แจ้งเรื่องที่ใกล้ครบกำหนดภายใน 3 วัน และเรื่องที่เกินกำหนด ไปยังเลขานุการ / ADMIN และหน่วยงานรับผิดชอบ
2. แจ้งรายการทะเบียนที่ใกล้ครบกำหนดทบทวนภายใน 7 วัน หรือเลยกำหนดแล้ว
3. ส่งอีเมลที่ค้าง (ถ้าตั้ง SMTP)

การแจ้งเตือนเดียวกันส่งไม่เกินวันละครั้ง (dedupe) จึงเรียกซ้ำได้โดยไม่สร้างข้อความซ้ำ

ตั้งค่าใน **Task Scheduler** → Create Task:

| ช่อง | ค่า |
|---|---|
| General | Run whether user is logged on or not |
| Triggers | Daily เวลา 07:00 |
| Actions → Program | `powershell.exe` |
| Actions → Arguments | `-NoProfile -ExecutionPolicy Bypass -File "C:\apps\education-risk\deploy\windows\run-reminders.ps1"` |

- สคริปต์อ่าน `CRON_SECRET` จาก `.env` และ `PORT` จาก `.env` แล้วเรียก `http://127.0.0.1:<PORT>/api/cron/reminders`
- ผลแต่ละครั้งบันทึกใน `logs\reminders.log`
- ADMIN ที่ล็อกอินอยู่ก็เรียก endpoint นี้ได้ ใช้ทดสอบได้

## ล้างข้อมูลทดสอบ

ถ้าเคยทดลองใช้บนฐานข้อมูลจริงก่อนเปิดใช้งาน ล้างเฉพาะข้อมูลการใช้งานได้ โดยคงผู้ใช้ ทะเบียนความเสี่ยง และการตั้งค่าไว้

```powershell
# สำรองก่อนเสมอ แล้วจึงรัน
npm run db:clear-data -- --yes
```

สิ่งที่ถูกลบ:

- เรื่องที่รายงานทั้งหมด พร้อมผลแก้ไข ผลประเมิน มติ การส่งต่อ ประวัติ และผู้รับผิดชอบ
- การประชุมและวาระ
- การแจ้งเตือน
- บันทึกการใช้งานระบบ (audit log) ช่วงทดสอบ
- ไฟล์ใน `STORAGE_DIR\attachments`

ลบแล้วกู้คืนไม่ได้ นอกจากจากข้อมูลสำรอง

## log และการตรวจสอบ

| ที่ไหน | มีอะไร |
|---|---|
| `logs\app.log`, `logs\app-error.log` | log ของ Next.js (NSSM) เช่น error ที่ซ่อนจากผู้ใช้ ("เกิดข้อผิดพลาด กรุณาลองใหม่") |
| `logs\reminders.log` | ผลงานแจ้งเตือนรายวัน |
| IIS logs (`C:\inetpub\logs\LogFiles`) | คำขอทั้งหมด พร้อม URL ที่ rewrite แล้ว |
| เมนู **บันทึกการใช้งานระบบ** (ADMIN) | ตาราง `AuditLog`: เข้าสู่ระบบ ผู้ใช้ ตั้งค่า การลบ การส่งออก พร้อม IP · และประวัติของทุกเรื่อง |
| หน้าเรื่อง → ประวัติ | audit trail ว่าใครทำอะไรกับเรื่องเมื่อไร รวมการแก้ไขย้อนหลัง |
| หน้าทะเบียน → ประวัติ | ประวัติการปรับระดับและมาตรการของรายการทะเบียน |

ข้อความใน log ที่ควรรู้จัก:

- `[deleteReport] ER-… ลบโดยผู้ใช้ #id`: ADMIN ลบเรื่องถาวร
- `[deleteRisk] RR-… ลบโดยผู้ใช้ #id (ปลดการผูก n เรื่อง)`: ADMIN ลบรายการทะเบียน
- `[deleteMeeting] ครั้งที่ … ลบโดยผู้ใช้ #id`: ADMIN ลบการประชุม
- `[audit] บันทึก … ไม่สำเร็จ`: เขียน audit log ไม่ได้ (งานหลักสำเร็จแล้ว) ตรวจการเชื่อมต่อฐานข้อมูล

### ขนาดของ audit log

ตาราง `AuditLog` โตขึ้นเรื่อย ๆ ระบบไม่ลบให้อัตโนมัติ ถ้าหน่วยงานกำหนดระยะเก็บรักษาแล้ว ลบรายการเก่าด้วย SQL หลังสำรองข้อมูล เช่น เก็บไว้ 2 ปี:

```sql
DELETE FROM AuditLog WHERE createdAt < DATE_SUB(NOW(), INTERVAL 2 YEAR);
```

## ความปลอดภัยที่ต้องดูแลต่อเนื่อง

- อัปเดต Windows, Node.js LTS, MySQL และ Edge / Chrome อย่างสม่ำเสมอ
- ตรวจ `npm audit --omit=dev` ทุกครั้งที่อัปเดต
  - ทำบนเครื่องพัฒนาแล้ว commit `package-lock.json`
  - **ห้าม** รัน `npm audit fix` บนเซิร์ฟเวอร์
- เปลี่ยน `NEXTAUTH_SECRET` เมื่อสงสัยว่ารั่ว ผู้ใช้ทุกคนจะต้องล็อกอินใหม่
- ผู้ใช้ที่ลาออกหรือย้ายงาน ให้ "ปิดใช้งาน" บัญชีที่หน้าผู้ใช้งาน
  - มีผลทันทีโดยไม่ต้องรอ session หมดอายุ
  - ประวัติการดำเนินการยังคงอยู่
