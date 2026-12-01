# =====================================================================
# run_all.ps1 -- Cai dat toan bo CSDL HaUI WebLog tren Oracle XE 21c
#   Chay trong PowerShell (may da cai Oracle, user Windows thuoc nhom ORA_DBA):
#   powershell -ExecutionPolicy Bypass -File run_all.ps1
#   Them -Reset de xoa sach roi cai lai.
# =====================================================================
param([switch]$Reset)
$ErrorActionPreference = "Stop"
$env:NLS_LANG = "AMERICAN_AMERICA.AL32UTF8"
Set-Location $PSScriptRoot
New-Item -ItemType Directory -Force "C:\backup\haui_weblog" | Out-Null
$log = Join-Path $PSScriptRoot "install.log"
if (Test-Path $log) { Remove-Item $log }

function Run-Sql($conn, $file) {
    Write-Host ">> $file" -ForegroundColor Cyan
    $out = sqlplus -S $conn "@$file"
    $out | Tee-Object -FilePath $log -Append
    $errs = $out | Select-String -Pattern "^(ORA|PLS|SP2)-" | Where-Object { $_ -notmatch "ORA-20" }
    if ($errs) { Write-Host "!! Co loi trong $file" -ForegroundColor Red }
}

if ($Reset) { Run-Sql "/ as sysdba" "99_drop_all.sql" }

Run-Sql "/ as sysdba" "00_create_schema.sql"
$w = "weblog/Weblog#2025@localhost:1521/xepdb1"
Run-Sql $w "01_tables.sql"
Run-Sql $w "02_indexes.sql"
Run-Sql $w "03_plsql.sql"
Run-Sql $w "04_views.sql"
Run-Sql $w "05_sample_data.sql"
Run-Sql $w "06_security.sql"
Write-Host "`n== Hoan tat. Xem chi tiet trong install.log ==" -ForegroundColor Green
Write-Host "Chay demo:  sqlplus $w @07_demo_queries.sql"
