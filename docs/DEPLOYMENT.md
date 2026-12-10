# ติดตั้งระบบบน Windows Server + IIS (ครั้งแรก)

เอกสารนี้สำหรับผู้ดูแลเซิร์ฟเวอร์ที่ติดตั้งระบบรายงานและจัดการความเสี่ยงด้านการศึกษาครั้งแรก
งานหลังติดตั้ง ได้แก่ ปิดปรับปรุง อัปเดตเวอร์ชัน สำรองข้อมูล และงานตามเวลา อยู่ใน [OPERATIONS.md](OPERATIONS.md)

## ภาพรวม

```
                         ┌─ medexplore.medicine.up.ac.th ──▶ Node (127.0.0.1:3101)   ← โปรเจกต์เดิม ห้ามแตะ
ผู้ใช้ ──https──▶ IIS ────┤
                         └─ educationrisk.medicine.up.ac.th ──────────────▶ Node (127.0.0.1:3102)   ← ระบบนี้
                                                             ├─▶ MySQL 9.7 (ฐานข้อมูล education_risk)
                                                             ├─▶ storage\attachments (ไฟล์แนบ)
                                                             └─▶ Edge / Chrome (สร้าง PDF)
```

- IIS ทำหน้าที่ reverse proxy อย่างเดียว ได้แก่ รับ HTTPS, ส่งต่อคำขอไปยัง Node และแสดงหน้าปิดปรับปรุง
- Node รับคำขอเฉพาะจาก `127.0.0.1` ภายนอกเรียกพอร์ตของ Node ตรงไม่ได้
- ไฟล์ตั้งค่า IIS อยู่ในโฟลเดอร์ [`deploy/iis/`](../deploy/iis/):
  - `web.config`: กฎ reverse proxy, รับเฉพาะโดเมนของระบบ, หน้าปิดปรับปรุง และ header ความปลอดภัย
  - `maintenance.html`: หน้า "ปิดปรับปรุงระบบ" แบบ static ไม่ต้องพึ่ง Node

### เซิร์ฟเวอร์ที่มีโปรเจกต์อื่นรันอยู่แล้ว

เซิร์ฟเวอร์ production มีโปรเจกต์ **medexplore** รันอยู่แล้ว (IIS site ของตัวเอง → Node พอร์ต **3101**) ระบบนี้ต้องแยกจากโปรเจกต์นั้นทุกส่วน

| ส่วน | medexplore (เดิม) | ระบบนี้ |
|---|---|---|
| IIS site / โดเมน | `medexplore.medicine.up.ac.th` | site ใหม่ `educationrisk.medicine.up.ac.th` (host name binding) |
| พอร์ต Node | 3101 | **3102** (หรือพอร์ตว่างอื่น ต้องตรงกัน 3 จุด: `.env`, NSSM, `web.config`) |
| Windows Service | ของเดิม | `EducationRisk` |
| ฐานข้อมูล | ของเดิม | `education_risk` + ผู้ใช้ MySQL แยก (ไม่ใช้ root) |
| โฟลเดอร์ | ของเดิม | `C:\apps\education-risk`, `C:\inetpub\education-risk`, `D:\education-risk-data` |

**ห้ามเปลี่ยนค่าระดับเซิร์ฟเวอร์ของ IIS / ARR** (Server Proxy Settings, `applicationHost.config`) เพราะมีผลกับ medexplore ด้วย
การตั้งค่าทั้งหมดของระบบนี้อยู่ใน `web.config` ของ site ตัวเองเท่านั้น

ตรวจพอร์ตว่างก่อนเลือก:

```powershell
Get-NetTCPConnection -State Listen | Where-Object LocalPort -in 3100..3110 | Select-Object LocalAddress, LocalPort, OwningProcess
```

## 1. สิ่งที่ต้องมีบนเซิร์ฟเวอร์

ส่วนใหญ่มีอยู่แล้วจากโปรเจกต์เดิม ให้ตรวจว่ามีครบ

| โปรแกรม | สถานะบนเครื่องนี้ | หมายเหตุ |
|---|---|---|
| Node.js LTS (ขั้นต่ำ 20.9) | มีแล้ว (ตรวจด้วย `node -v`) | ถ้าโปรเจกต์เดิมต้องใช้ Node คนละเวอร์ชัน ให้ใช้ `node.exe` แยกใน NSSM ได้ |
| MySQL | มีแล้ว (MySQL 9.7, localhost:3306) | |
| IIS + URL Rewrite 2.1 + ARR 3 | มีแล้ว และเปิด proxy แล้ว | ตรวจที่ IIS Manager → ชื่อเซิร์ฟเวอร์ → Application Request Routing Cache → Server Proxy Settings → **Enable proxy** ต้องติ๊กอยู่ |
| Microsoft Edge หรือ Google Chrome | ตรวจ | ใช้สร้างไฟล์ PDF |
| NSSM 2.24 | ตรวจ | ใช้รัน Node เป็น Windows Service ([nssm.cc](https://nssm.cc)) |
| Git (ไม่บังคับ) | | ถ้าดึงโค้ดจาก repository |

## 2. ฐานข้อมูล

เปิด MySQL Workbench (Local instance MySQL97) แล้วสร้างฐานข้อมูลและผู้ใช้เฉพาะของระบบนี้
**ไม่ใช้ root และไม่ใช้ผู้ใช้ของโปรเจกต์เดิม**

```sql
CREATE DATABASE education_risk CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'edrisk'@'localhost' IDENTIFIED BY '<รหัสผ่านที่คาดเดายาก>';
GRANT ALL PRIVILEGES ON education_risk.* TO 'edrisk'@'localhost';
FLUSH PRIVILEGES;
```

> สิทธิ์ `ALL` ให้เฉพาะฐานข้อมูล `education_risk` เท่านั้น ผู้ใช้นี้มองไม่เห็นฐานข้อมูลของ medexplore

## 3. วางโค้ดและตั้งค่า

แนะนำให้วางโค้ดที่ `C:\apps\education-risk` และเก็บไฟล์แนบไว้นอกโฟลเดอร์โค้ด เช่น `D:\education-risk-data\storage`
แยกไว้เพื่อให้อัปเดตโค้ดได้โดยไม่กระทบไฟล์แนบ

```powershell
cd C:\apps
git clone <repository> education-risk      # หรือคัดลอกโฟลเดอร์โค้ดมาวาง
cd education-risk
npm ci
copy .env.example .env
notepad .env
```

### ค่าใน `.env`

| ตัวแปร | จำเป็น | ค่าตัวอย่าง / คำอธิบาย |
|---|---|---|
| `DATABASE_URL` | ✔ | `mysql://edrisk:<รหัส>@localhost:3306/education_risk` (รหัสที่มีอักขระพิเศษต้อง URL-encode เช่น `@` → `%40`) |
| `NEXTAUTH_URL` | ✔ | URL จริงที่ผู้ใช้เปิด เช่น `https://educationrisk.medicine.up.ac.th` ต้องเป็น **https** เพื่อให้ cookie ล็อกอินเป็นแบบ Secure |
| `NEXTAUTH_SECRET` | ✔ | สุ่มอย่างน้อย 32 ไบต์ (ดูคำสั่งด้านล่าง) **ห้ามใช้ค่าเดียวกับเครื่องพัฒนาหรือโปรเจกต์อื่น** |
| `CRON_SECRET` | ✔ | สุ่มเหมือน `NEXTAUTH_SECRET` ใช้กับงานแจ้งเตือนตามเวลา |
| `PORT` | ✔ | `3102` ต้องตรงกับ NSSM และ `web.config` ระบบใช้ค่านี้สร้าง PDF (`http://127.0.0.1:PORT`) และสคริปต์แจ้งเตือนรายวันก็อ่านค่านี้ |
| `STORAGE_DIR` | แนะนำ | `D:/education-risk-data/storage` (ไม่ตั้ง = `./storage` ในโฟลเดอร์โค้ด) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | ไม่บังคับ | ส่งอีเมลแจ้งเตือน ถ้าไม่ตั้ง `SMTP_HOST` ระบบจะแจ้งเตือนในเว็บอย่างเดียว |
| `PDF_BROWSER_PATH` | ไม่บังคับ | ระบบหา Edge / Chrome ในตำแหน่งมาตรฐานเอง ถ้าหาไม่เจอให้ตั้ง เช่น `C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe` |
| `PDF_RENDER_ORIGIN` | ไม่บังคับ | ไม่ต้องตั้ง (ใช้ `http://127.0.0.1:PORT` เอง) |
| `SEED_PASSWORD` | ✘ | ใช้กับ seed ตัวอย่างบนเครื่องพัฒนาเท่านั้น **ห้ามรัน `npm run db:seed` บน production** |

สร้างค่าสุ่ม:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

จำกัดสิทธิ์ไฟล์ `.env` ให้อ่านได้เฉพาะ Administrators และบัญชีที่รัน service:

```powershell
icacls .env /inheritance:r /grant:r "Administrators:F" "SYSTEM:R"
```

## 4. สร้างตารางและข้อมูลตั้งต้น

ข้อมูลตั้งต้นของ production มาจากเครื่องที่ตั้งค่าไว้แล้ว (เครื่องพัฒนา) และนำมาเฉพาะข้อมูลที่ต้องใช้จริง

- ผู้ใช้งาน พร้อมบทบาท หน่วยงาน และ hash รหัสผ่าน (ผู้ใช้ล็อกอินด้วยรหัสเดิมได้)
- หน่วยงาน
- หมวดความเสี่ยงหลักและประเด็นย่อย
- ข้อมูลพื้นฐาน ได้แก่ หลักสูตร แหล่งฝึก ชั้นปี รายวิชา และผู้พบเห็น
- ทะเบียนความเสี่ยงพร้อมประวัติ (ไม่รวมลิงก์ไปเรื่องที่รายงาน)
- เกณฑ์เข้าคณะกรรมการและคำอธิบายระดับ 1–5

เรื่องที่รายงาน การประชุม การแจ้งเตือน และไฟล์แนบ **ไม่ถูกนำไป**

**ที่เครื่องพัฒนา:**

```powershell
npm run db:export-production
# ได้ไฟล์ prisma/seed-data/production.json
```

> ไฟล์นี้มีอีเมลและ hash รหัสผ่านของผู้ใช้ และอยู่ใน `.gitignore` แล้ว **ห้าม commit หรือส่งทางอีเมล / แชต**
> ให้คัดลอกไปเซิร์ฟเวอร์ผ่านช่องทางที่ปลอดภัย เช่น RDP หรือ SFTP แล้วลบทิ้งเมื่อนำเข้าเสร็จ

**ที่เซิร์ฟเวอร์** (วางไฟล์ไว้ที่ `C:\apps\education-risk\prisma\seed-data\production.json`):

```powershell
npx prisma migrate deploy        # สร้างตารางทั้งหมด (เฉพาะฐานข้อมูลใน DATABASE_URL)
npm run db:seed-production       # นำเข้าข้อมูลตั้งต้น
del prisma\seed-data\production.json
```

- `db:seed-production` ทำงานเฉพาะเมื่อฐานข้อมูลยังไม่มีผู้ใช้และไม่มีเรื่องที่รายงาน
- ถ้ารันซ้ำ คำสั่งจะหยุดเองโดยไม่ทับข้อมูล
- id ทุกตารางคงเดิม ความสัมพันธ์ระหว่างผู้ใช้ หน่วยงาน หมวด และทะเบียนจึงตรงกับต้นทาง

**หลังนำเข้า:** ให้ ADMIN ล็อกอินแล้วตรวจหน้า "ผู้ใช้งาน" และ "ตั้งค่าข้อมูลพื้นฐาน"
แนะนำให้ผู้ใช้ทุกคนเปลี่ยนรหัสผ่านที่เมนู "แก้ไขข้อมูลบัญชี"

## 5. Build และทดสอบรัน

```powershell
npm run build
$env:PORT = "3102"; npm run start:server     # = next start -H 127.0.0.1 (พอร์ตจาก PORT)
```

เปิด `http://127.0.0.1:3102` บนเซิร์ฟเวอร์เพื่อตรวจว่าหน้า login ขึ้น แล้วกด Ctrl+C หยุด
ระหว่างนี้ medexplore (`127.0.0.1:3101`) ต้องยังทำงานปกติ

> `next start` อ่านพอร์ตจากตัวแปร `PORT` ของ process เท่านั้น ไม่ได้อ่านจาก `.env`
> จึงต้องตั้ง `PORT` ทั้งใน `.env` (ใช้สร้าง PDF / สคริปต์แจ้งเตือน) และใน NSSM (ใช้ bind พอร์ต) ให้ตรงกัน

## 6. รัน Node เป็น Windows Service (NSSM)

```powershell
nssm install EducationRisk "C:\Program Files\nodejs\node.exe" "node_modules\next\dist\bin\next start -H 127.0.0.1"
nssm set EducationRisk AppDirectory C:\apps\education-risk
nssm set EducationRisk AppEnvironmentExtra NODE_ENV=production PORT=3102
nssm set EducationRisk DisplayName "Education Risk (Next.js :3102)"
nssm set EducationRisk Start SERVICE_AUTO_START
nssm set EducationRisk AppStdout C:\apps\education-risk\logs\app.log
nssm set EducationRisk AppStderr C:\apps\education-risk\logs\app-error.log
nssm set EducationRisk AppRotateFiles 1
nssm set EducationRisk AppRotateBytes 10485760
nssm start EducationRisk
```

- ใช้ชื่อ service ที่ไม่ซ้ำกับของ medexplore
- รันได้แค่ **instance เดียว**: ตัวจำกัดการเดารหัสผ่าน (rate limit) เก็บสถานะในหน่วยความจำของ process
- บัญชีที่รัน service ต้องเขียนโฟลเดอร์ `STORAGE_DIR` และ `logs` ได้
- service ต้องเปิด Edge / Chrome แบบ headless ได้ เพื่อสร้าง PDF

## 7. ตั้งค่า IIS

### 7.1 ARR (ไม่ต้องแก้)

ARR เปิด proxy อยู่แล้วจากโปรเจกต์เดิม **ไม่ต้องและไม่ควรแก้ Server Proxy Settings**

| ค่า | ใช้ได้กับระบบนี้เพราะ |
|---|---|
| Time-out ค่าเริ่มต้น 120 วินาที | พอสำหรับสร้าง PDF |
| Reverse rewrite host | ไม่กระทบ เพราะระบบ redirect ตาม `NEXTAUTH_URL` |
| Host header | ไม่ต้องตั้ง preserve เพราะ `web.config` ส่งโดเมนจริงให้ Node ผ่าน `X-Forwarded-Host` (แบบเดียวกับ medexplore) |

### 7.2 อนุญาต server variables

URL Rewrite จะยอมให้ `web.config` ตั้ง header เหล่านี้ได้ก็ต่อเมื่อชื่อนั้นอยู่ในรายการที่อนุญาตระดับเซิร์ฟเวอร์

| ชื่อ | สถานะ |
|---|---|
| `HTTP_X_FORWARDED_HOST`, `HTTP_X_FORWARDED_PROTO`, `HTTP_X_FORWARDED_FOR` | น่าจะอนุญาตไว้แล้วเพราะ medexplore ใช้อยู่ |
| `HTTP_X_REAL_IP` | ต้องเพิ่ม |

การเพิ่มชื่อในรายการนี้**ไม่กระทบ**โปรเจกต์อื่น ตรวจและเพิ่มเฉพาะที่ยังไม่มี (PowerShell แบบ Administrator):

```powershell
$appcmd = "$env:windir\system32\inetsrv\appcmd.exe"
$have = & $appcmd list config -section:system.webServer/rewrite/allowedServerVariables /commit:apphost
foreach ($v in "HTTP_X_FORWARDED_PROTO","HTTP_X_FORWARDED_HOST","HTTP_X_FORWARDED_FOR","HTTP_X_REAL_IP") {
  if (-not ($have -match "name=`"$v`"")) {
    & $appcmd set config -section:system.webServer/rewrite/allowedServerVariables /+"[name='$v']" /commit:apphost
  }
}
```

ถ้าขาดชื่อใด จะเปิดเว็บแล้วได้ **HTTP 500.50**

### 7.3 แก้ `web.config` ให้ตรงกับเซิร์ฟเวอร์

เปิด `deploy\iis\web.config` แล้วค้นคำว่า **"แก้ตรงนี้"** ซึ่งมี 2 จุด

1. กฎ **Reject unknown host**: ตั้งเป็น `educationrisk\.medicine\.up\.ac\.th` แล้ว (ถ้าเปลี่ยนโดเมน ให้ใส่ `\` หน้าจุดทุกตัว)
   - คำขอที่ Host ไม่ตรงจะได้ 400 กันการเรียกผ่าน IP หรือการปลอม Host header เหมือนที่ medexplore ทำ
2. กฎ **Reverse proxy to Next.js**: พอร์ต `3102` ให้ตรงกับ `PORT`

### 7.4 สร้างเว็บไซต์ (site ใหม่ ไม่แก้ site ของ medexplore)

1. สร้างโฟลเดอร์ของเว็บไซต์ `C:\inetpub\education-risk` (แยกจากโฟลเดอร์โค้ดและจากโฟลเดอร์ของ medexplore)
2. คัดลอก `web.config` (ที่แก้แล้ว) และ `maintenance.html` ไปวางในโฟลเดอร์นั้น
3. IIS Manager → Sites → **Add Website…**
   - Site name: `education-risk`
   - Physical path: `C:\inetpub\education-risk`
   - Binding:
     - **https** พอร์ต 443
     - **Host name** = `educationrisk.medicine.up.ac.th`
     - ✔ **Require Server Name Indication** (จำเป็นเมื่อหลาย site ใช้ 443 ร่วมกัน)
     - เลือกใบรับรอง SSL ของโดเมนนี้ (ถ้าเป็น wildcard `*.medicine.up.ac.th` ใช้ใบเดียวกับ medexplore ได้)
   - Application pool: สร้างใหม่ชื่อ `education-risk`, **.NET CLR version = No Managed Code**
4. เพิ่ม binding **http** พอร์ต 80 พร้อม host name เดียวกัน แล้วเพิ่มกฎนี้ไว้**ใต้** "Reject unknown host" ใน `web.config` เพื่อ redirect ไป https

```xml
<rule name="Force HTTPS" stopProcessing="true">
  <match url="(.*)" />
  <conditions><add input="{HTTPS}" pattern="off" /></conditions>
  <action type="Redirect" url="https://{HTTP_HOST}/{R:1}" redirectType="Permanent" />
</rule>
```

> โดเมนใหม่ต้องมี DNS ชี้มาที่เซิร์ฟเวอร์นี้ก่อน (ขอจากผู้ดูแล DNS ของคณะ)
> ใช้ host name binding เท่านั้น **อย่าตั้ง binding แบบไม่มี host name บน 443** เพราะจะแย่งคำขอของ medexplore

### 7.5 ขนาดไฟล์อัปโหลด

`web.config` ของ site นี้ตั้ง `maxAllowedContentLength` = 55 MB (ไฟล์แนบ 5 ไฟล์ × 10 MB) ตรงกับ `next.config.ts`
ค่านี้มีผลเฉพาะ site นี้ ไม่กระทบค่า 6 MiB ของ medexplore

ถ้าจะเพิ่มขนาด ต้องแก้ 3 จุดให้ตรงกัน:

1. `web.config`
2. `UPLOAD_LIMIT` ใน `next.config.ts`
3. `MAX_FILE_SIZE` / `MAX_FILES` ใน `lib/storage.ts`

## 8. งานแจ้งเตือนตามเวลา

ตั้ง Task Scheduler ให้เรียก [`deploy/windows/run-reminders.ps1`](../deploy/windows/run-reminders.ps1) วันละครั้ง
สคริปต์อ่าน `PORT` และ `CRON_SECRET` จาก `.env` เอง (ดูขั้นตอนใน [OPERATIONS.md](OPERATIONS.md#งานแจ้งเตือนตามเวลา))

## 9. ตรวจหลังติดตั้ง (checklist)

- [ ] **medexplore ยังเปิดได้ปกติ** ทั้งหน้าเว็บและการอัปโหลด
- [ ] เปิด `https://educationrisk.medicine.up.ac.th` ได้ หน้า login แสดงโลโก้และฟอนต์ถูกต้อง
- [ ] เปิดด้วย IP ของเซิร์ฟเวอร์หรือโดเมนอื่นแล้วได้ 400 (กฎ Reject unknown host)
- [ ] ล็อกอินด้วยบัญชี ADMIN ได้ และหน้าผู้ใช้งานแสดงรายชื่อครบ
- [ ] `http://educationrisk.medicine.up.ac.th` redirect ไป https
- [ ] รายงานเหตุการณ์พร้อมแนบรูปได้ แล้วเปิดดูไฟล์แนบได้ (ไฟล์อยู่ใน `STORAGE_DIR\attachments`)
- [ ] ดาวน์โหลด PDF ของเรื่อง และ PDF ของทะเบียนความเสี่ยงได้ (ถ้าไม่ได้ ให้ตรวจว่า `PORT` ใน `.env` ตรงกับพอร์ตที่ Node รันจริง)
- [ ] Export Excel ได้
- [ ] รัน `run-reminders.ps1` ด้วยมือแล้ว `logs\reminders.log` มีบรรทัด `OK`
- [ ] หยุด service (`nssm stop EducationRisk`) แล้วเปิดเว็บ ต้องเห็นหน้า "ปิดปรับปรุงระบบ" แทน error 502 และ medexplore ต้องไม่ได้รับผลกระทบ จากนั้น `nssm start EducationRisk`
- [ ] เรียก `http://<IP เซิร์ฟเวอร์>:3102` จากเครื่องอื่นต้อง**ไม่**ได้ เพราะ Node รับเฉพาะ 127.0.0.1
- [ ] ลบข้อมูลทดสอบที่สร้างระหว่างตรวจ (ADMIN ลบเรื่องได้ที่หน้าเรื่อง)
- [ ] ตั้งงานสำรองข้อมูลตาม [OPERATIONS.md](OPERATIONS.md#สำรองและกู้คืนข้อมูล)

## ปัญหาที่พบบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
|---|---|
| HTTP 500.50 URL Rewrite Module Error | ยังไม่อนุญาต server variable บางตัว (ข้อ 7.2) |
| HTTP 400 "Unexpected host" | โดเมนในกฎ Reject unknown host ไม่ตรงกับที่เปิด (ข้อ 7.3) |
| เปิดโดเมนระบบนี้แล้วขึ้นหน้าของ medexplore (หรือกลับกัน) | binding ของ site ใดไม่มี host name หรือไม่ได้ติ๊ก SNI (ข้อ 7.4) |
| HTTP 502.3 / เห็นหน้าปิดปรับปรุงตลอด | Node ไม่ได้รัน ให้ดู `logs\app-error.log` และ `nssm status EducationRisk` · พอร์ตใน `web.config` ไม่ตรงกับ NSSM · หรือมีไฟล์ `app_offline.htm` ค้างในโฟลเดอร์เว็บไซต์ |
| service เริ่มไม่ได้: `EADDRINUSE` | พอร์ตชนกับโปรแกรมอื่น (เช่น 3101 ของ medexplore) ให้เลือกพอร์ตใหม่แล้วแก้ทั้ง 3 จุด |
| ล็อกอินแล้วเด้งกลับหน้า login | `NEXTAUTH_URL` ไม่ตรงกับ URL ที่เปิดจริง หรือเปิดด้วย http ทั้งที่ตั้งเป็น https |
| อัปโหลดไฟล์ใหญ่แล้วได้ 404.13 | ไฟล์เกิน `maxAllowedContentLength` ของ IIS |
| ดาวน์โหลด PDF ไม่ได้ "ไม่พบ Chrome / Edge" | ติดตั้ง Edge / Chrome หรือตั้ง `PDF_BROWSER_PATH` แล้ว restart service |
| ดาวน์โหลด PDF ได้หน้า login หรือ error | `PORT` ใน `.env` ไม่ตรงกับพอร์ตที่ service รันจริง |
| ข้อความ "ลองเข้าสู่ระบบผิดหลายครั้ง" | ระบบล็อก 15 นาที (10 ครั้งต่ออีเมล / 50 ครั้งต่อ IP) หรือ restart service เพื่อล้างทันที |
