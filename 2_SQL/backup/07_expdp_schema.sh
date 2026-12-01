#!/usr/bin/env bash
# Sao luu logic schema WEBLOG bang Data Pump, roi ghi ket qua vao bang backup_jobs (Linux)
#   Chay bang user oracle:  bash 07_expdp_schema.sh
set -u
export ORACLE_SID="${ORACLE_SID:-XE}"
[ -z "${ORACLE_HOME:-}" ] && export ORACLE_HOME=/opt/oracle/product/21c/dbhomeXE
export PATH="$ORACLE_HOME/bin:$PATH" NLS_LANG=AMERICAN_AMERICA.AL32UTF8
DIR=/backup/haui_weblog
CONN="weblog/Weblog#2025@localhost:1521/xepdb1"
mkdir -p "$DIR"
STAMP=$(date +%Y%m%d_%H%M); DUMP="weblog_$STAMP.dmp"; STARTED=$(date '+%Y-%m-%d %H:%M:%S')

expdp "$CONN" SCHEMAS=WEBLOG DIRECTORY=WEBLOG_BACKUP_DIR DUMPFILE="$DUMP" LOGFILE="weblog_$STAMP.log" REUSE_DUMPFILES=YES

if [ -f "$DIR/$DUMP" ] && grep -q "successfully completed" "$DIR/weblog_$STAMP.log"; then
  STATUS=SUCCESS; MB=$(awk "BEGIN{printf \"%.2f\", $(stat -c %s "$DIR/$DUMP")/1048576}")
else
  STATUS=FAILED; MB=NULL
fi

sqlplus -S "$CONN" <<EOF
BEGIN
  sp_record_backup('EXPORT','SCHEMA','$STATUS',$MB,'$DIR/$DUMP','Data Pump expdp SCHEMAS=WEBLOG',
                   TO_TIMESTAMP('$STARTED','YYYY-MM-DD HH24:MI:SS'));
END;
/
EXIT
EOF
echo "Backup $STATUS -> $DIR/$DUMP ($MB MB)"
