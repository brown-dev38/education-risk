# ER Diagram: โครงสร้างฐานข้อมูล

ฐานข้อมูล MySQL จัดการด้วย Prisma ที่มาของแผนภาพคือ [`prisma/schema.prisma`](../prisma/schema.prisma) ถ้าสองที่ไม่ตรงกัน ให้ยึดไฟล์ schema และแก้เอกสารนี้ตาม

แผนภาพเขียนด้วย [Mermaid](https://mermaid.js.org/syntax/entityRelationshipDiagram.html) ซึ่งแสดงผลได้ใน GitHub, GitLab และ VS Code (ติดตั้งส่วนขยาย Markdown Preview Mermaid Support)

**สัญลักษณ์**

| สัญลักษณ์ | ความหมาย |
|---|---|
| `\|\|--o{` | หนึ่งต่อศูนย์หรือหลาย |
| `\|o--o{` | ศูนย์หรือหนึ่ง ต่อศูนย์หรือหลาย (FK เป็นค่าว่างได้) |
| `\|\|--o\|` | หนึ่งต่อศูนย์หรือหนึ่ง |
| `}o--o{` | หลายต่อหลาย |
| PK, FK, UK | primary key, foreign key, unique |

---

## 1. ภาพรวม

แสดงทุกตาราง (22 ตาราง ไม่นับตารางเชื่อมชั้นปี) และความสัมพันธ์ โดยไม่แสดงคอลัมน์ รายละเอียดของแต่ละส่วนอยู่ในหัวข้อถัดไป

```mermaid
erDiagram
    User ||--o{ UserRole : "มีบทบาท"
    Department |o--o{ User : "สังกัด"
    Department |o--o{ RiskCategory : "รับผิดชอบหมวด (ตั้งต้น)"
    RiskCategory ||--o{ CategoryTopic : "มีประเด็นย่อย"

    User ||--o{ RiskReport : "รายงาน"
    RiskCategory ||--o{ RiskReport : "หมวด"
    CategoryTopic |o--o{ RiskReport : "ประเด็นย่อย"
    Department |o--o{ RiskReport : "มอบหมายให้"
    RiskRegister |o--o{ RiskReport : "ผูกกับทะเบียน"
    RiskReport |o--o{ RiskReport : "รวมเรื่องซ้ำ"
    RiskReport }o--o{ LookupOption : "ชั้นปี"

    RiskReport ||--o{ ReportAssignee : "ผู้รับผิดชอบ"
    RiskReport ||--o{ ActionReport : "ผลแก้ไข"
    RiskReport ||--o{ RiskAssessment : "ผลประเมิน"
    RiskReport ||--o| ExternalReferral : "ส่งต่อภายนอก"
    RiskReport ||--o{ Attachment : "ไฟล์แนบ"
    RiskReport ||--o{ StatusHistory : "ประวัติ"
    RiskReport ||--o{ Comment : "ความคิดเห็น"
    RiskReport |o--o{ Notification : "แจ้งเตือน"

    CommitteeMeeting ||--o{ AgendaItem : "วาระ"
    RiskReport ||--o{ AgendaItem : "เข้าวาระ"
    CommitteeMeeting ||--o{ CommitteeDecision : "มติ"
    RiskReport ||--o{ CommitteeDecision : "ได้รับมติ"

    RiskCategory ||--o{ RiskRegister : "หมวด"
    Department ||--o{ RiskRegister : "เจ้าของ"
    RiskRegister ||--o{ RiskRegisterHistory : "ประวัติระดับ/มาตรการ"
    RiskReport |o--o{ RiskRegisterHistory : "ที่มา"

    User ||--o{ Notification : "ได้รับ"
    User |o--o{ AuditLog : "กระทำ"
    Setting {
        string key PK
    }
```

ตาราง `Setting` ไม่มีความสัมพันธ์กับตารางอื่น ใช้เก็บค่าเกณฑ์และคำอธิบายระดับที่ ADMIN ตั้งได้

---

## 2. ผู้ใช้ หน่วยงาน และข้อมูลพื้นฐาน

```mermaid
erDiagram
    User {
        int id PK
        string email UK
        string passwordHash "bcrypt"
        string name
        int departmentId FK "null = ไม่สังกัด"
        boolean active "false = เข้าสู่ระบบไม่ได้"
        datetime createdAt
        datetime updatedAt
    }
    UserRole {
        int userId PK,FK
        enum role PK "USER | SECRETARY | COMMITTEE | ADMIN"
    }
    Department {
        int id PK
        string code UK "D001 สร้างอัตโนมัติ"
        string name UK
        int sortOrder
        boolean active
    }
    RiskCategory {
        int id PK
        string name UK "หมวดความเสี่ยงหลัก"
        int sortOrder
        boolean active
        int departmentId FK "หน่วยงานตั้งต้นตอนคัดกรอง"
    }
    CategoryTopic {
        int id PK
        int categoryId FK
        string name "UK ร่วมกับ categoryId"
        int sortOrder
        boolean active
    }
    LookupOption {
        int id PK
        enum kind "PROGRAM | SITE | YEAR_LEVEL | COURSE | WITNESS"
        string name "UK ร่วมกับ kind"
        int sortOrder
        boolean active
    }

    User ||--o{ UserRole : "roles"
    Department |o--o{ User : "users"
    Department |o--o{ RiskCategory : "categories"
    RiskCategory ||--o{ CategoryTopic : "topics"
```

- ผู้ใช้หนึ่งคนมี 1 บทบาทในทางปฏิบัติ แต่ตาราง `UserRole` รองรับหลายบทบาทได้
- `LookupOption` เป็นตัวเลือกในแบบฟอร์มรายงาน
  - ชนิด `YEAR_LEVEL` ผูกกับเรื่องแบบหลายต่อหลายผ่านตารางเชื่อม `_ReportYearLevels` ที่ Prisma สร้างให้
  - ชนิดอื่นเก็บในเรื่องเป็นข้อความ จึงลบตัวเลือกได้โดยไม่กระทบเรื่องเก่า

---

## 3. เรื่องที่รายงานและการดำเนินการ

```mermaid
erDiagram
    RiskReport {
        int id PK
        string code UK "ER-2569-0001"
        string title
        text description
        int categoryId FK
        int topicId FK "null ได้"
        datetime occurredAt
        string program "ข้อความ"
        string site "ข้อความ"
        string course "ข้อความ"
        string witness "ข้อความ"
        int reportedSeverity "1-5"
        boolean isUrgent
        datetime urgentAckAt
        boolean isAnonymous
        enum status "ReportStatus"
        int reporterId FK
        int riskId FK "ทะเบียนที่ผูก"
        boolean committeeWatch
        int departmentId FK "หน่วยงานที่มอบหมาย"
        datetime dueDate
        text screeningNote
        text closingSummary
        datetime closedAt
        int duplicateOfId FK "เรื่องหลักกรณีรวมซ้ำ"
    }
    ReportAssignee {
        int reportId PK,FK
        int userId PK,FK
        int assignedById FK
        datetime createdAt
    }
    ActionReport {
        int id PK
        int reportId FK
        int round "1 = แก้ไขครั้งแรก"
        text rootCause
        text actionTaken
        enum outcome "RESOLVED | UNRESOLVED"
        text unresolvedReason
        json measures "มาตรการแก้ไข/ป้องกัน"
        int createdById FK
    }
    RiskAssessment {
        int id PK
        int reportId FK
        int round
        enum stage "INITIAL | RESIDUAL"
        int likelihood "1-5"
        int impact "1-5"
        int score "likelihood x impact"
        enum level "LOW | MEDIUM | HIGH | EXTREME"
        int recurrenceCount
        json triggers "เกณฑ์เข้าคณะกรรมการที่เข้า"
        boolean needsCommittee
        boolean systemSuggested
        text decisionReason
        int assessedById FK
        int confirmedById FK
    }
    ExternalReferral {
        int id PK
        int reportId FK,UK
        string organization
        string letterNo
        datetime sentAt
        datetime respondedAt
        text outcome
    }
    Attachment {
        int id PK
        int reportId FK
        enum stage "ขั้นที่แนบ (ReportStatus)"
        string fileName
        string storageKey "ชื่อไฟล์ใน STORAGE_DIR"
        string mimeType
        int size
        int uploadedById FK
    }
    StatusHistory {
        int id PK
        int reportId FK
        enum from "null = สร้างเรื่อง"
        enum to
        int actorId FK
        text note
        datetime createdAt
    }
    Comment {
        int id PK
        int reportId FK
        int authorId FK
        text body
        boolean internal
    }

    RiskReport ||--o{ ReportAssignee : "assignees"
    RiskReport ||--o{ ActionReport : "actions"
    RiskReport ||--o{ RiskAssessment : "assessments"
    RiskReport ||--o| ExternalReferral : "referral"
    RiskReport ||--o{ Attachment : "attachments"
    RiskReport ||--o{ StatusHistory : "history"
    RiskReport ||--o{ Comment : "comments"
    RiskReport |o--o{ RiskReport : "duplicates"
```

- `status` ไล่ตามลำดับ `SUBMITTED → IN_PROGRESS → COMMITTEE_REVIEW / EXTERNAL_REFERRAL → CLOSED` และยกเลิกได้ด้วย `CANCELLED` (ดู [DESIGN.md](DESIGN.md))
- `StatusHistory` เป็นประวัติแบบเพิ่มอย่างเดียว ใช้บันทึกทั้งการเปลี่ยนสถานะ และการแก้ไขย้อนหลัง (from = to)
- ทุกตารางลูกของเรื่องตั้ง `onDelete: Cascade` แต่การลบเรื่อง (ADMIN) ลบตารางลูกเองใน transaction ก่อนลบเรื่อง แล้วจึงลบไฟล์แนบจริง

---

## 4. คณะกรรมการ

```mermaid
erDiagram
    CommitteeMeeting {
        int id PK
        string meetingNo "ครั้งที่ 3/2569"
        datetime meetingDate
        string minutesKey "ไฟล์รายงานการประชุม"
        string minutesFileName
        string minutesMimeType
        int minutesSize
        int createdById FK
    }
    AgendaItem {
        int id PK
        int meetingId FK "UK ร่วมกับ reportId"
        int reportId FK
        int order
    }
    CommitteeDecision {
        int id PK
        int reportId FK
        int meetingId FK
        text summary
        int recordedById FK
        datetime decidedAt "= วันที่ประชุม"
    }
    RiskReport {
        int id PK
        string code UK
    }

    CommitteeMeeting ||--o{ AgendaItem : "agenda"
    RiskReport ||--o{ AgendaItem : "agendaItems"
    CommitteeMeeting ||--o{ CommitteeDecision : "decisions"
    RiskReport ||--o{ CommitteeDecision : "decisions"
```

- เรื่องหนึ่งเข้าวาระของการประชุมเดียวกันได้ครั้งเดียว (unique `meetingId + reportId`)
- ลบการประชุมได้เฉพาะเมื่อยังไม่มีมติ ถ้าลบ วาระจะถูกลบตาม และเรื่องกลับไปรอเข้าที่ประชุม

---

## 5. ทะเบียนความเสี่ยง

```mermaid
erDiagram
    RiskRegister {
        int id PK
        string code UK "RR-2569-001"
        string title
        text description
        int categoryId FK
        int ownerDepartmentId FK
        int currentLikelihood "ก่อนมาตรการ"
        int currentImpact
        int currentScore
        enum currentLevel
        text controls "มาตรการที่มีอยู่"
        string program
        text riskNature
        text extraMeasures "มาตรการเพิ่มเติม"
        text indicators
        datetime reviewDueAt
        int residualLikelihood "คงเหลือ (ล่าสุด)"
        int residualImpact
        int residualScore
        enum residualLevel
        enum status "ACTIVE | MONITORING | RETIRED"
        datetime reviewedAt
    }
    RiskRegisterHistory {
        int id PK
        int riskId FK
        enum event "CREATE | ASSESSMENT | REVIEW | COMMITTEE | EDIT"
        int reportId FK "เรื่องที่เป็นที่มา (null ได้)"
        int fromScore "คะแนนคงเหลือก่อนเหตุการณ์"
        int likelihood "ระดับหลังเหตุการณ์"
        int impact
        int score
        text measures
        text note
        int actorId FK
        datetime createdAt
    }
    RiskReport {
        int id PK
        int riskId FK
    }

    RiskRegister ||--o{ RiskRegisterHistory : "history"
    RiskRegister |o--o{ RiskReport : "reports"
    RiskReport |o--o{ RiskRegisterHistory : "registerEvents"
```

- ระดับคงเหลือของทะเบียน (`residual*`) = ค่าจากเหตุการณ์ล่าสุดใน `RiskRegisterHistory`
- จำนวน "เกิดซ้ำ" ไม่ได้เก็บเป็นคอลัมน์ ระบบนับจากเรื่องที่ผูก (`riskId`) ภายในช่วงเวลาที่ตั้งไว้
- ลบรายการทะเบียน (ADMIN): ประวัติถูกลบตาม (Cascade) และเรื่องที่ผูกไว้ถูกปลดการผูก (`riskId = null`)

---

## 6. แจ้งเตือน ตั้งค่า และบันทึกการใช้งาน

```mermaid
erDiagram
    Notification {
        int id PK
        int userId FK
        int reportId FK "null ได้"
        string message
        string dedupeKey "UK ร่วมกับ userId"
        datetime readAt
        datetime emailedAt "null = ยังไม่ส่งอีเมล"
        datetime createdAt
    }
    Setting {
        string key PK "เช่น risk.committeeScore"
        text value "ตัวเลข หรือ JSON"
    }
    AuditLog {
        int id PK
        int actorId FK "null = ไม่ทราบตัว / บัญชีถูกลบ"
        string actorName "ชื่อตอนบันทึก หรืออีเมลที่ลองเข้าสู่ระบบ"
        string action "เช่น auth.login, user.update"
        string targetType
        int targetId
        string targetLabel
        text summary
        json detail "ค่าก่อน/หลังที่เปลี่ยน"
        string ip
        datetime createdAt
    }
    User {
        int id PK
    }
    RiskReport {
        int id PK
    }

    User ||--o{ Notification : "notifications"
    RiskReport |o--o{ Notification : "notifications"
    User |o--o{ AuditLog : "auditLogs"
```

- `dedupeKey` กันแจ้งเตือนซ้ำ เช่น งานเตือนรายวันส่งเรื่องเดิมได้วันละครั้ง
- `AuditLog` เป็นบันทึกแบบเพิ่มอย่างเดียว ADMIN ดูได้ที่เมนู **บันทึกการใช้งานระบบ** (`/admin/audit`)
  - เก็บเหตุการณ์ที่ไม่มีใน `StatusHistory` ได้แก่ เข้าสู่ระบบ ผู้ใช้งาน ตั้งค่า ข้อมูลพื้นฐาน ทะเบียน การลบ และการส่งออกข้อมูล
  - `targetId` ไม่ใช่ FK จึงยังอยู่ได้หลังสิ่งที่ถูกกระทำถูกลบ
  - รายการรหัส `action` ทั้งหมดอยู่ใน [`lib/audit-actions.ts`](../lib/audit-actions.ts)

---

## กฎการลบ (onDelete)

| ความสัมพันธ์ | เมื่อลบแม่ |
|---|---|
| `UserRole.userId`, `Notification.userId` | Cascade |
| `AuditLog.actorId` | SetNull (ชื่อยังอยู่ใน `actorName`) |
| ตารางลูกของ `RiskReport` (ผลแก้ไข, ผลประเมิน, มติ, ส่งต่อ, ไฟล์แนบ, ประวัติ, ความคิดเห็น, ผู้รับผิดชอบ, แจ้งเตือน) | Cascade |
| `RiskReport.duplicateOfId`, `RiskReport.topicId` | SetNull |
| `RiskRegisterHistory.riskId` | Cascade |
| `RiskRegisterHistory.reportId` | SetNull |
| `RiskCategory.departmentId` | SetNull |
| `CategoryTopic.categoryId`, `AgendaItem.meetingId` | Cascade |
| FK อื่นที่อ้างถึง `User`, `Department`, `RiskCategory`, `RiskRegister`, `CommitteeMeeting` | Restrict (ลบไม่ได้ถ้ายังถูกอ้างถึง) |

ในหน้าจอ ADMIN ลบผู้ใช้ หน่วยงาน หรือหมวดได้เฉพาะที่ยังไม่ถูกใช้ ถ้าถูกใช้แล้วให้ปิดใช้งานแทน
