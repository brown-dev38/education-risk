# งานแจ้งเตือนตามเวลา (ใกล้ครบกำหนด / เกินกำหนด / ทบทวนทะเบียน + ส่งอีเมลที่ค้าง)
# ตั้งใน Task Scheduler ให้รันวันละครั้ง (เช่น 07:00) — รายละเอียด: docs/OPERATIONS.md
#   Program:   powershell.exe
#   Arguments: -NoProfile -ExecutionPolicy Bypass -File "C:\apps\education-risk\deploy\windows\run-reminders.ps1"
# อ่าน CRON_SECRET และ PORT จากไฟล์ .env ของแอป (ไม่ต้องเก็บรหัสไว้ใน Task Scheduler)
param(
  [string]$AppDir = (Resolve-Path "$PSScriptRoot\..\..").Path
)
$ErrorActionPreference = "Stop"

$envLines = Get-Content -Encoding UTF8 (Join-Path $AppDir ".env")
function Read-EnvValue([string]$Name) {
  $line = $envLines | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -First 1
  if (-not $line) { return $null }
  return ($line -replace "^\s*$Name\s*=\s*", "").Trim().Trim('"').Trim("'")
}

$secret = Read-EnvValue "CRON_SECRET"
if (-not $secret) { throw "ไม่พบ CRON_SECRET ใน .env" }
$port = Read-EnvValue "PORT"
if (-not $port) { $port = "3000" }
$url = "http://127.0.0.1:$port/api/cron/reminders"

$log = Join-Path $AppDir "logs\reminders.log"
New-Item -ItemType Directory -Force (Split-Path $log) | Out-Null
try {
  $res = Invoke-RestMethod -Method Post -Uri $url -Headers @{ Authorization = "Bearer $secret" } -TimeoutSec 300
  "$(Get-Date -Format s) OK $($res | ConvertTo-Json -Compress -Depth 4)" | Add-Content -Encoding utf8 $log
} catch {
  "$(Get-Date -Format s) ERROR $($_.Exception.Message)" | Add-Content -Encoding utf8 $log
  exit 1
}
