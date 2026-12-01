#!/usr/bin/env bash
# =====================================================================
# run_all.sh -- Cai dat toan bo CSDL HaUI WebLog tren Oracle XE 21c (Linux)
#   Chay bang user he dieu hanh 'oracle' (hoac user thuoc nhom dba) de "/ as sysdba" hoat dong:
#       sudo -u oracle -i bash /home/quan/sql/run_all.sh
#   Trong Docker: docker cp ~/sql oracle-xe:/tmp/sql && docker exec -it oracle-xe bash /tmp/sql/run_all.sh
#   Them --reset de xoa sach roi cai lai.
# =====================================================================
set -u
cd "$(dirname "$0")"

# Moi truong Oracle (bo qua neu da co san)
export ORACLE_SID="${ORACLE_SID:-XE}"
if [ -z "${ORACLE_HOME:-}" ]; then
  for h in /opt/oracle/product/21c/dbhomeXE /opt/oracle/product/*/dbhome*; do
    [ -x "$h/bin/sqlplus" ] && export ORACLE_HOME="$h" && break
  done
fi
export PATH="$ORACLE_HOME/bin:$PATH"
export NLS_LANG=AMERICAN_AMERICA.AL32UTF8
command -v sqlplus >/dev/null || { echo "Khong tim thay sqlplus. Dat ORACLE_HOME roi chay lai."; exit 1; }

mkdir -p /backup/haui_weblog 2>/dev/null || true
LOG="/tmp/weblog_install.log"; : > "$LOG"
W="weblog/Weblog#2025@localhost:1521/xepdb1"

run_sql() {  # run_sql <connect> <file>
  echo ">> $2"
  sqlplus -S "$1" "@$2" </dev/null | tee -a "$LOG" | grep -E "^(ORA|PLS|SP2)-" | grep -v "ORA-20" && echo "!! Co loi trong $2" || true
}

[ "${1:-}" = "--reset" ] && run_sql "/ as sysdba" 99_drop_all.sql

run_sql "/ as sysdba" 00_create_schema_linux.sql
for f in 01_tables.sql 02_indexes.sql 03_plsql.sql 04_views.sql 05_sample_data.sql 06_security.sql; do
  run_sql "$W" "$f"
done
echo
echo "== Hoan tat. Chi tiet trong $LOG =="
echo "Demo:  sqlplus $W @07_demo_queries.sql"
echo "       sqlplus /nolog @08_test_roles.sql"
