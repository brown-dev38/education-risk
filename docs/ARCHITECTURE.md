# โครงสร้างระบบ (สำหรับนักพัฒนา)

เอกสารนี้อธิบายว่าโค้ดจัดวางอย่างไรและแต่ละส่วนทำงานร่วมกันอย่างไร
ส่วนข้อกำหนดทางธุรกิจ ได้แก่ workflow, Risk Matrix และเกณฑ์เข้าคณะกรรมการ อยู่ใน [DESIGN.md](DESIGN.md)

## เทคโนโลยี

| ส่วน | ใช้ |
|---|---|
| Framework | Next.js 16 (App Router, `cacheComponents`, Server Actions, `proxy.ts`) |
| UI | React 19, Ant Design 6, Tailwind CSS 4, lucide-react, react-hot-toast (กราฟแดชบอร์ดวาดเองด้วย SVG) |
| Auth | next-auth 4 (Credentials, JWT session) + bcrypt |
| ฐานข้อมูล | MySQL / MariaDB ผ่าน Prisma 7 (driver adapter `@prisma/adapter-mariadb`) client สร้างไว้ที่ `lib/generated/prisma` |
| PDF | puppeteer-core เปิด Edge / Chrome ที่ติดตั้งในเครื่อง พิมพ์หน้า `(print)` ของระบบเอง |
| Excel | exceljs |
| อีเมล | nodemailer (ไม่บังคับ) |

> Next.js เวอร์ชันนี้ต่างจากเวอร์ชันเก่าหลายจุด เช่น middleware เปลี่ยนชื่อเป็น `proxy.ts` และมี `cacheComponents`
> ก่อนแก้โค้ดส่วนที่เกี่ยวกับ Next ให้อ่านเอกสารใน `node_modules/next/dist/docs/` (ดู `AGENTS.md`)

## โครงสร้างโฟลเดอร์

```
app/
  (app)/            หน้าที่ต้องล็อกอิน (มี AppShell: เมนูข้าง + กระดิ่งแจ้งเตือน)
    dashboard/  reports/  my-reports/  inbox/  department/  risk-register/
    committee/  notifications/  profile/  admin/{users,options,…}
  (print)/export/   หน้าสำหรับพิมพ์ / แปลงเป็น PDF (ไม่มีเมนู)
  api/              route handler: ไฟล์แนบ, export (Excel/CSV/PDF), แจ้งเตือน, cron, next-auth
  login/
actions/            Server Actions (ทุกการเขียนข้อมูลผ่านที่นี่)
components/         UI แยกตามหน้า (reports/, register/, committee/, admin/, …)
lib/                ตรรกะหลัก (ดูตารางด้านล่าง)
prisma/             schema, migrations, seed ตัวอย่าง (dev), seed-production
scripts/            export ข้อมูลตั้งต้น production, ล้างข้อมูลทดสอบ
deploy/             ไฟล์ติดตั้ง IIS + สคริปต์ Windows
tests/              unit/ และ integration/ (ดู TESTING.md)
proxy.ts            redirect ไป /login ถ้ายังไม่ล็อกอิน
```

## โมดูลใน `lib/`

| ไฟล์ | หน้าที่ | ฝั่ง |
|---|---|---|
| `workflow.ts` | ตาราง transition (สถานะ, บทบาทที่ทำได้) ไม่มี import ใช้ได้ทุกที่ | ทั้งคู่ |
| `workflow-server.ts` | `transition()`: เปลี่ยนสถานะแบบมีเงื่อนไข + StatusHistory ใน transaction เดียว, `WorkflowError` | server |
| `risk.ts` | Risk Matrix, ระดับ, นับเกิดซ้ำ, เกณฑ์เข้าคณะกรรมการ, คำอธิบายระดับ | ทั้งคู่ |
| `access.ts` | ใครเห็นเรื่องไหน (`reportScope`), สมาชิกหน่วยงาน, ผู้เคยมีส่วนร่วม, การปิดชื่อผู้รายงาน | server |
| `auth.ts` | next-auth options, `getCurrentUser`, `requireRole`, จำกัดการล็อกอินผิด | server |
| `queries.ts` | query สำหรับหน้า (ทุกฟังก์ชันรับ `user` และกรองตามสิทธิ์) | server |
| `notify.ts` | สร้างแจ้งเตือนในระบบ + คิวอีเมล (`after()` ส่งหลัง commit) | server |
| `assignees.ts` | ตั้งผู้รับผิดชอบรายบุคคล (ต้องอยู่หน่วยงานที่รับเรื่อง) | server |
| `register-history.ts` | ประวัติทะเบียน (append-only) และปรับระดับคงเหลือจากผลประเมิน | server |
| `recurrence.ts` | นับเกิดซ้ำจากเรื่องในทะเบียนเดียวกัน | server |
| `reminders.ts` | งานแจ้งเตือนตามเวลา (cron) | server |
| `settings.ts` | อ่านเกณฑ์/คำอธิบายระดับจากตาราง Setting (ค่าเสียใช้ค่าตั้งต้น) | server |
| `storage.ts` | ไฟล์แนบ: ตรวจชนิด/ขนาด, ชื่อไฟล์สุ่ม, เก็บนอก `public/` | server |
| `pdf.ts` | สร้าง PDF ด้วยเบราว์เซอร์ในเครื่อง | server |
| `export.ts`, `report-export.ts` | ข้อมูลสำหรับ Excel และ CSV / PDF ของเรื่องเดียว | server |
| `rate-limit.ts` | นับความล้มเหลวในหน่วยความจำ (instance เดียว) | server |
| `audit.ts` | `audit()`: บันทึก AuditLog พร้อม IP จาก header (ไม่โยน error) | server |
| `audit-actions.ts` | รหัสเหตุการณ์ ชื่อ สีป้าย และ `diffFields()` หาค่าที่เปลี่ยน | ทั้งคู่ |
| `audit-queries.ts` | ตัวกรองและ query ของหน้า `/admin/audit` (แบ่งหน้าที่ server) | server |
| `navigation.tsx` | เมนูตามบทบาท และเมนูที่ไฮไลต์ | client |
| `constants.ts`, `format.ts`, `lookups.ts`, `measures.ts`, `table.ts`, `theme.ts` | ป้าย สี รูปแบบวันที่ ตัวช่วยฟอร์ม/ตาราง | ทั้งคู่ |

ไฟล์ที่ขึ้นต้นด้วย `import "server-only"` ห้าม import จาก component ฝั่ง client

## หลักการสำคัญ

### 1. ทุกการเขียนข้อมูลผ่าน Server Action และตรวจสิทธิ์ทุกครั้ง

- ทุก action เริ่มด้วย `requireRole(...)` หรือ `getCurrentUser()`
- action โหลดบทบาทและหน่วยงานล่าสุดจากฐานข้อมูลทุกครั้ง ADMIN จึงเปลี่ยนสิทธิ์หรือปิดบัญชีได้ทันที
- ผลลัพธ์เป็น `ActionResult` คือ `{ ok: true, … }` หรือ `{ ok: false, error }`
- ข้อความ error ที่ส่งให้ผู้ใช้มาจาก `WorkflowError` เท่านั้น error อื่นถูกซ่อนและ log ไว้ (`errorMessage()`)

### 2. การเปลี่ยนสถานะผ่าน `transition()` เท่านั้น

ภายใน transaction เดียว `transition()` ทำสิ่งเหล่านี้:

1. ตรวจ from → to และบทบาทตามตารางใน `lib/workflow.ts`
2. `updateMany where status = from` กันการกดซ้ำหรือสองคนทำพร้อมกัน ถ้านับได้ไม่ใช่ 1 จะแจ้ง "ถูกดำเนินการไปแล้ว"
3. บันทึก `StatusHistory`

การแก้ไขย้อนหลัง (`actions/edit.ts`) ไม่เปลี่ยนสถานะ แต่บันทึก StatusHistory (from = to) ว่าใครแก้ฟิลด์ใด
ยกเว้นการแก้ผลประเมินระหว่าง "ปิดเรื่อง ↔ เข้าคณะกรรมการ"

### 3. ขอบเขตการเห็นข้อมูล

| ผู้ใช้ | เห็นเรื่องไหน | ข้อมูลที่ถูกตัดออก |
|---|---|---|
| ADMIN / SECRETARY | ทุกเรื่อง | ไม่มี |
| COMMITTEE | ทุกเรื่อง | ชื่อผู้รายงานของเรื่องที่ไม่ระบุตัวตน (ทุกจุด: ผู้รายงาน, ผู้แนบไฟล์, ประวัติ, ผู้ประเมิน) |
| สมาชิกหน่วยงานที่รับเรื่อง หรือผู้ที่เคยรับผิดชอบ / บันทึกผล (ย้ายหน่วยงานแล้ว อ่านอย่างเดียว) | เรื่องเหล่านั้น | ผลประเมิน, มติ, วาระ, ทะเบียน |
| ผู้รายงาน | เรื่องที่ตนรายงาน | ผลประเมิน, หมายเหตุคัดกรอง, ผู้รับผิดชอบ และไฟล์ที่ผู้อื่นแนบ เมื่อปิดเรื่องแล้วจึงเห็นการแก้ไขของหน่วยงาน (ไม่รวมสาเหตุ) |

- ตรรกะอยู่ที่ `reportScope()` และ `getReportDetail()`
- route ดาวน์โหลดไฟล์แนบใช้เงื่อนไขชุดเดียวกัน
- หน้าพิมพ์และ PDF ใช้ `getReportDetail()` จึงได้สิทธิ์เดียวกับหน้าเว็บ

### 4. แจ้งเตือน

- `notify()` สร้างแถว Notification ใน transaction เดียวกับการเปลี่ยนแปลง จึงไม่มีแจ้งเตือนของงานที่ rollback
- อีเมลส่งหลังตอบผู้ใช้ผ่าน `after()` และจองทีละรายการกันส่งซ้ำ
- กระดิ่งดึง `/api/notifications` เป็นระยะ
- ผู้ใช้ทั่วไปได้ลิงก์ไปหน้าเรื่องเฉพาะเมื่อเปิดเรื่องนั้นได้จริง (`notifyDepartment`)

### 5. บันทึกการใช้งานระบบ (audit log)

มีประวัติสองชั้น ADMIN ดูทั้งสองได้ที่ `/admin/audit`

| ตาราง | บันทึกอะไร | เขียนที่ไหน |
|---|---|---|
| `StatusHistory` | ทุกการเปลี่ยนสถานะและการแก้ไขของเรื่อง | `transition()` / `logEdit()` ใน transaction เดียวกับการเปลี่ยนแปลง |
| `AuditLog` | เหตุการณ์นอกเรื่อง: เข้าสู่ระบบ (สำเร็จ / ไม่สำเร็จ / ถูกระงับ), ออกจากระบบ, ผู้ใช้, ตั้งค่า, ข้อมูลพื้นฐาน, ทะเบียน, ลบเรื่อง, การประชุม, ส่งออกข้อมูล | `audit()` **หลัง** การเปลี่ยนแปลงสำเร็จ |

เมื่อเพิ่ม action ใหม่ที่ควรตรวจสอบย้อนหลังได้:

1. เพิ่มรหัสใน `AUDIT_ACTIONS` ([lib/audit-actions.ts](../lib/audit-actions.ts)) รูปแบบ `หมวด.เหตุการณ์` โดยหมวดต้องอยู่ใน `AUDIT_GROUPS`
2. เรียก `await audit({ action, actor: user, target, summary, detail })` หลังบันทึกสำเร็จ
   - ใช้ `diffFields()` เก็บเฉพาะค่าที่เปลี่ยน
   - ห้ามใส่รหัสผ่าน token หรือเนื้อหาไฟล์ใน `detail`
3. เพิ่ม integration test ใน [tests/integration/audit.test.ts](../tests/integration/audit.test.ts)

`audit()` จับ error เอง ถ้าบันทึกไม่ได้จะเขียน `[audit] …` ลง log แต่งานหลักยังสำเร็จ

### 6. ไฟล์แนบ

- เก็บใน `STORAGE_DIR/attachments` ด้วยชื่อ UUID และใช้ MIME ตามนามสกุลที่อนุญาตเท่านั้น
- ดาวน์โหลดผ่าน `/api/attachments/[id]` ซึ่งตรวจสิทธิ์และส่ง header `nosniff`
- ไฟล์จริงถูกลบหลัง transaction commit สำเร็จ ถ้า transaction ล้มเหลวจะลบไฟล์ที่เพิ่งบันทึกทิ้ง

### 7. PDF

- route `/api/export/**/pdf` เปิดหน้า `(print)` ของระบบเองด้วย cookie ของผู้ใช้ที่ขอ จึงได้สิทธิ์เดียวกัน
- ใน production เปิดผ่าน `http://127.0.0.1:PORT` เสมอ ไม่เชื่อ Host header ของคำขอ

## เพิ่ม / แก้ไขฐานข้อมูล

```bash
# แก้ prisma/schema.prisma แล้ว
npx prisma migrate dev --name <ชื่อการเปลี่ยนแปลง>   # สร้าง migration + generate client
```

- migration ที่ใส่ข้อมูลตั้งต้นต้องเขียน SQL เองในไฟล์ migration
- ถ้าเพิ่มตาราง "ข้อมูลตั้งค่า" ใหม่ที่ต้องย้ายไป production ด้วย ต้องเพิ่มใน `prisma/production-data.ts` ทั้งฝั่ง export และ seed
  - และเพิ่ม `DATA_VERSION` ถ้าโครงสร้างไฟล์เปลี่ยน

## เพิ่มหน้า / route

- หลังเพิ่ม route ให้รัน `npx next typegen` เพื่ออัปเดต type ของ `PageProps` / `RouteContext`
- หน้าที่ต้องล็อกอินวางใน `app/(app)/` และเรียก `getCurrentUser()` หรือ `requireRole()` ในหน้าเสมอ
  - `proxy.ts` แค่ redirect เท่านั้น ไม่ได้ตรวจสิทธิ์
- เมนูเพิ่มที่ `lib/navigation.tsx` (กำหนด `roles` / `needsDepartment`)

## คำสั่งที่ใช้บ่อย

| คำสั่ง | ใช้ทำอะไร |
|---|---|
| `npm run dev` | รัน dev server |
| `npm run db:migrate` | `prisma migrate dev` |
| `npm run db:seed` | ข้อมูลตัวอย่างสำหรับเครื่องพัฒนาเท่านั้น (ผู้ใช้ตัวอย่างรหัส `SEED_PASSWORD`) |
| `npm run db:export-production` | ส่งออกข้อมูลตั้งต้นสำหรับ production (ดู DEPLOYMENT.md) |
| `npm run db:seed-production` | นำเข้าข้อมูลตั้งต้นลงฐานข้อมูลว่าง |
| `npm run db:clear-data -- --yes` | ล้างข้อมูลการใช้งาน คงผู้ใช้ / ทะเบียน / การตั้งค่า |
| `npm test`, `npm run test:integration` | ดู [TESTING.md](TESTING.md) |
| `npm run build`, `npm run start:server` | build และรัน production (bind 127.0.0.1 พอร์ตตาม `PORT`) |
