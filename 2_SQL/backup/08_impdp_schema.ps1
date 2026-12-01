# Khoi phuc schema WEBLOG tu file dump
#   Mac dinh: vao schema WEBLOG_RESTORE (de doi chieu / lay lai tung bang ma khong dong vao du lieu dang chay)
#   powershell -File 08_impdp_schema.ps1 -DumpFile weblog_20261031_0900.dmp
#   Them -Overwrite de ghi de truc tiep vao schema WEBLOG (TABLE_EXISTS_ACTION=REPLACE)
param([Parameter(Mandatory=$true)][string]$DumpFile, [switch]$Overwrite)
$env:NLS_LANG = "AMERICAN_AMERICA.AL32UTF8"
$logName = "impdp_" + (Get-Date).ToString("yyyyMMdd_HHmm") + ".log"

if ($Overwrite) {
  impdp "weblog/Weblog#2025@localhost:1521/xepdb1" SCHEMAS=WEBLOG DIRECTORY=WEBLOG_BACKUP_DIR DUMPFILE=$DumpFile TABLE_EXISTS_ACTION=REPLACE LOGFILE=$logName
  exit
}

$createUser = @"
ALTER SESSION SET CONTAINER = XEPDB1;
DECLARE n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM dba_users WHERE username = 'WEBLOG_RESTORE';
  IF n = 0 THEN
    EXECUTE IMMEDIATE 'CREATE USER weblog_restore IDENTIFIED BY "Restore#2025" QUOTA UNLIMITED ON weblog_data QUOTA UNLIMITED ON weblog_logs';
    EXECUTE IMMEDIATE 'GRANT CREATE SESSION, CREATE TABLE, CREATE VIEW, CREATE PROCEDURE, CREATE TRIGGER TO weblog_restore';
  END IF;
END;
/
EXIT
"@
$createUser | sqlplus -S "/ as sysdba"

impdp "weblog/Weblog#2025@localhost:1521/xepdb1" SCHEMAS=WEBLOG REMAP_SCHEMA=WEBLOG:WEBLOG_RESTORE DIRECTORY=WEBLOG_BACKUP_DIR DUMPFILE=$DumpFile TABLE_EXISTS_ACTION=REPLACE EXCLUDE=GRANT,SYNONYM,ROLE_GRANT LOGFILE=$logName
Write-Host "Da khoi phuc vao schema WEBLOG_RESTORE. Vi du: SELECT COUNT(*) FROM weblog_restore.access_logs;"
