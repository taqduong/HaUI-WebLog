# Sao luu logic schema WEBLOG bang Data Pump, roi ghi ket qua vao bang backup_jobs
$ErrorActionPreference = "Continue"
$env:NLS_LANG = "AMERICAN_AMERICA.AL32UTF8"
$dir = "C:\backup\haui_weblog"
New-Item -ItemType Directory -Force $dir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd_HHmm"
$dump  = "weblog_$stamp.dmp"
$start = Get-Date

expdp "weblog/Weblog#2025@localhost:1521/xepdb1" SCHEMAS=WEBLOG DIRECTORY=WEBLOG_BACKUP_DIR DUMPFILE=$dump LOGFILE="weblog_$stamp.log" REUSE_DUMPFILES=YES

$ok = (Test-Path "$dir\$dump") -and (Select-String -Path "$dir\weblog_$stamp.log" -Pattern "successfully completed" -Quiet)
$status = if ($ok) { "SUCCESS" } else { "FAILED" }
$mb = if ($ok) { [math]::Round((Get-Item "$dir\$dump").Length / 1MB, 2) } else { "NULL" }
$started = $start.ToString("yyyy-MM-dd HH:mm:ss")

$sql = @"
BEGIN
  sp_record_backup('EXPORT','SCHEMA','$status',$mb,'$dir\$dump','Data Pump expdp SCHEMAS=WEBLOG',
                   TO_TIMESTAMP('$started','YYYY-MM-DD HH24:MI:SS'));
END;
/
EXIT
"@
$sqlFile = Join-Path $env:TEMP "record_backup.sql"
[IO.File]::WriteAllText($sqlFile, $sql, (New-Object Text.ASCIIEncoding))
sqlplus -S "weblog/Weblog#2025@localhost:1521/xepdb1" "@$sqlFile"
Write-Host "Backup $status -> $dir\$dump ($mb MB)"
