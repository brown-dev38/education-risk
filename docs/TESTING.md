# การทดสอบ

ระบบมีการทดสอบ 2 ระดับ ใช้ test runner ในตัวของ Node (`node:test`) ผ่าน `tsx` ไม่ต้องติดตั้ง framework เพิ่ม

| คำสั่ง | ทดสอบอะไร | ต้องมีฐานข้อมูล | เวลา |
|---|---|---|---|
| `npm test` | unit test: ฟังก์ชันที่ไม่แตะฐานข้อมูลใน `lib/` | ✘ | ~3 วินาที |
| `npm run test:integration` | integration test: server action, query, route handler กับฐานข้อมูลจริง | ✔ (สร้างชั่วคราวเอง) | ~1–2 นาที |
| `npm run test:all` | ทั้งสองแบบ | ✔ | |

ควรรัน `npm run test:all`, `npx tsc --noEmit` และ `npx eslint .` ก่อน commit ทุกครั้ง

## Unit test (`tests/unit/`)

| ไฟล์ | ครอบคลุม |
|---|---|
| `risk.test.ts` | Risk Matrix, ระดับ, การนับเกิดซ้ำ, เสนอโอกาสเกิด, เกณฑ์เข้าคณะกรรมการ, คำอธิบายระดับ |
| `workflow.test.ts` | ตาราง transition, สิทธิ์ตามบทบาท, เส้นทางเต็มตาม flowchart |
| `access.test.ts` | ขอบเขตการเห็นเรื่อง (`reportScope`), สมาชิกหน่วยงาน, ผู้เคยมีส่วนร่วม, การปิดชื่อผู้รายงาน |
| `action-result.test.ts` | ตัวช่วยอ่านค่าจากฟอร์ม (`str`, `int`, `date`) |
| `assignees-workflow-server.test.ts` | อ่านรายชื่อผู้รับผิดชอบ, ข้อความ error ที่ส่งให้ผู้ใช้ |
| `export.test.ts` | ตัวกรอง export (ช่วงวันที่ตามเวลาไทย) และคำอธิบายตัวกรอง |
| `report-export.test.ts` | ข้อมูลทุกขั้นของเรื่องสำหรับ CSV/PDF, การกัน CSV injection |
| `format.test.ts` | วันที่ พ.ศ., เกินกำหนด, ขนาดไฟล์ |
| `lookups.test.ts`, `measures.test.ts` | ข้อมูลพื้นฐาน, มาตรการแก้ไข/ป้องกัน |
| `table-constants-codes.test.ts` | การแบ่งหน้า, ป้ายสถานะ/บทบาท, รหัส ER-/RR- |
| `rate-limit.test.ts` | การจำกัดการล็อกอินผิด |
| `audit.test.ts` | รหัสเหตุการณ์ audit log, `diffFields`, IP จาก header, ตัวกรองหน้า audit (วันที่ตามเวลาไทย) |
| `storage.test.ts` | ตรวจชนิด/ขนาดไฟล์, บันทึก/อ่าน/ลบไฟล์, กัน path traversal |
| `pdf-mail.test.ts` | origin ที่ใช้สร้าง PDF, header ดาวน์โหลด, สถานะอีเมล |
| `client/navigation.test.ts` | เมนูตามบทบาท, เมนูที่ไฮไลต์ในหน้ารายละเอียดเรื่อง |

ข้อตกลง:

- รันด้วย `--conditions=react-server` เพื่อให้ `import "server-only"` ใช้ได้นอก Next
- `tests/unit/setup.ts` ตั้ง `DATABASE_URL` ปลอมและ `STORAGE_DIR` ชั่วคราว unit test จึงไม่ต่อฐานข้อมูลจริงและไม่เขียนลง `storage/` ของโปรเจกต์
- ไฟล์ใน `tests/unit/client/` รัน**โดยไม่ใช้** react-server เพราะ import component ฝั่ง client (เช่น ไอคอนจาก lucide-react)

## Integration test (`tests/integration/`)

`npm run test:integration` (สคริปต์ [`tests/integration/run.mts`](../tests/integration/run.mts)) ทำตามลำดับนี้:

1. อ่าน `DATABASE_URL` จาก `.env` เพื่อรู้ว่าเซิร์ฟเวอร์ MySQL อยู่ที่ไหน
2. สร้างฐานข้อมูลชั่วคราวชื่อ `<ชื่อฐานข้อมูล>_it_<เวลา>` **ไม่แตะฐานข้อมูลใน `.env`**
   - ผู้ใช้ใน `DATABASE_URL` ต้องมีสิทธิ์ `CREATE` / `DROP DATABASE`
3. `prisma migrate deploy`
4. รันทุกไฟล์ทีละไฟล์ (`--test-concurrency=1`) โดยแต่ละ test เริ่มจากข้อมูลตั้งต้นชุดเดียวกัน (`seed()` ใน `helpers.ts`)
5. ลบฐานข้อมูลชั่วคราวและโฟลเดอร์ไฟล์ชั่วคราวเสมอ แม้ test ล้มเหลว
   - ฐานข้อมูลที่ค้างจากรอบที่ถูกหยุดกลางคันจะถูกลบในรอบถัดไป

รันบางไฟล์:

```bash
npm run test:integration -- tests/integration/reports.test.ts
```

### การจำลองสภาพแวดล้อมของ Next (`setup.ts`)

server action เรียกได้ตรง ๆ เป็นฟังก์ชัน แต่บางส่วนต้องมี request ของ Next จึงแทนด้วย mock (`--experimental-test-module-mocks`)

| โมดูล | แทนด้วย |
|---|---|
| `@/lib/auth` | [`auth-mock.ts`](../tests/integration/auth-mock.ts): ผู้ใช้ปัจจุบันมาจาก `asUser(id)` แต่ยังโหลดบทบาทและหน่วยงานจากฐานข้อมูล และ `requireRole` ตรวจสิทธิ์เหมือนของจริง |
| `next/cache` | `revalidatePath` และอื่น ๆ เป็น no-op |
| `next/server` | `after()` เป็น no-op จึงไม่ส่งอีเมลใน test · `connection()` เป็น no-op |
| `next/navigation` | `redirect()` / `notFound()` โยน error ที่ตรวจได้ |

### ไฟล์และสิ่งที่ครอบคลุม

| ไฟล์ | ครอบคลุม |
|---|---|
| `reports.test.ts` | รายงานเหตุการณ์, คัดกรอง/มอบหมาย, ทะเบียนใหม่/เดิม + นับเกิดซ้ำ, ส่งต่อภายนอก/ปิด, เพิ่มเข้าทะเบียน, เร่งด่วน, โอนหน่วยงาน, ยกเลิก/รวมซ้ำ, ลบถาวร |
| `handling.test.ts` | หน่วยงานบันทึกผลแก้ไข (สิทธิ์ตามหน่วยงาน), ประเมินหลังแก้ไข + เหตุผลเมื่อต่างจากที่ระบบเสนอ, ปรับระดับคงเหลือของทะเบียน |
| `committee.test.ts` | การประชุม วาระ เลื่อนลำดับ รายงานการประชุม บันทึกมติ + อัปเดตทะเบียน ลบการประชุม |
| `edit.test.ts` | แก้ไขย้อนหลังทุกขั้น รวมการล็อกหน่วยงาน/ผู้รับผิดชอบตามสถานะ และสลับปิดเรื่อง ↔ เข้าคณะกรรมการ |
| `admin.test.ts` | ทะเบียน (สร้าง/แก้/ทบทวน), ข้อมูลพื้นฐาน, เกณฑ์/คำอธิบายระดับ, ผู้ใช้ (รวมย้ายหน่วยงาน → ถอดจากงานค้าง), โปรไฟล์, อ่านแจ้งเตือน |
| `queries.test.ts` | ข้อมูลที่แต่ละบทบาทเห็นในหน้าเรื่อง (รวมการปิดชื่อผู้รายงาน), รายการเรื่อง/งานหน่วยงาน/ประวัติ, แดชบอร์ด, export, การนับเกิดซ้ำ, แจ้งเตือน, งานตามเวลา |
| `api.test.ts` | สิทธิ์ดาวน์โหลดไฟล์แนบ, กระดิ่งแจ้งเตือน, cron (secret / ADMIN), export CSV และ Excel |
| `audit.test.ts` | audit log ของผู้ใช้ / ตั้งค่า / ทะเบียน / ลบเรื่อง / การประชุม, ไม่บันทึกเมื่อทำไม่สำเร็จ, ไม่เก็บรหัสผ่าน, ตัวกรองและแบ่งหน้า, ประวัติของทุกเรื่อง |

### เขียน test ใหม่

```ts
import { beforeEach, it } from "node:test";
import assert from "node:assert/strict";
import { someAction } from "@/actions/xxx";
import { asUser, failed, ok, prisma, seed, submit, screen, type Fixture } from "./helpers";

let f: Fixture;
beforeEach(async () => {
  f = await seed();             // ล้างฐานข้อมูล + ผู้ใช้ 7 คน (admin, secretary, committee, memberA1/A2, memberB, reporter)
});

it("…", async () => {
  const id = await submit(f);   // ผู้รายงานส่งเรื่อง
  await screen(f, id);          // เลขานุการมอบหมายหน่วยงาน A
  asUser(f.users.memberA1);     // สลับผู้ใช้
  ok(await someAction(...));    // ต้องสำเร็จ
  failed(await someAction(...), /ข้อความ/);  // ต้องล้มเหลวด้วยข้อความนี้
});
```

## สิ่งที่ยังต้องทดสอบด้วยมือ

test อัตโนมัติไม่ได้เปิดเบราว์เซอร์ ก่อนขึ้น production หรือหลังแก้ UI ให้ตรวจสิ่งต่อไปนี้ด้วยบัญชีจริงแต่ละบทบาท

- ล็อกอิน / ออกจากระบบ / ล็อกอินผิดเกินจำนวน (next-auth ใช้จริง ไม่ได้ mock)
- ไล่ flow เต็มทั้ง 4 เส้นทางในหน้าเว็บ ได้แก่ ปิดเรื่อง เข้ากรรมการ ส่งต่อภายนอก และยกเลิก
- ดาวน์โหลด PDF ทั้งเรื่องเดียว ทั้งหมด และทะเบียน (ต้องมี Edge / Chrome)
- กระดิ่งแจ้งเตือน: กดแล้วไปหน้าเรื่อง และจำนวนที่ยังไม่อ่านลดลง
- เมนูไฮไลต์ถูกต้องเมื่อเปิดเรื่องจากเมนูต่าง ๆ
- การแสดงผลบนมือถือ (หน้ารายงานเหตุการณ์)
