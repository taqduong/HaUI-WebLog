-- =====================================================================
-- 07_demo_queries.sql  --  Chay bang user WEBLOG (hoac U_ADMIN)
-- Cac truy van minh hoa cho bao cao (Chuong 3)
-- =====================================================================
SET DEFINE OFF
SET LINESIZE 160 PAGESIZE 60 SERVEROUTPUT ON
ALTER SESSION SET NLS_DATE_FORMAT = 'DD/MM/YYYY HH24:MI';
ALTER SESSION SET NLS_TIMESTAMP_FORMAT = 'DD/MM/YYYY HH24:MI:SS';
COLUMN app_code FORMAT A10
COLUMN app_name FORMAT A32
COLUMN ip_address FORMAT A15
COLUMN source_ip FORMAT A15
COLUMN username FORMAT A10
COLUMN request_path FORMAT A45
COLUMN description FORMAT A55
COLUMN event_type FORMAT A14
COLUMN severity FORMAT A8
COLUMN reason FORMAT A40
COLUMN partition_name FORMAT A14
COLUMN table_name FORMAT A12
COLUMN operation FORMAT A9
COLUMN record_id FORMAT A10
COLUMN old_value FORMAT A45
COLUMN new_value FORMAT A45
COLUMN changed_by FORMAT A10
COLUMN accessed_at FORMAT A19
COLUMN detected_at FORMAT A19
COLUMN blocked_at FORMAT A19
COLUMN blocked_until FORMAT A19
COLUMN changed_at FORMAT A19
COLUMN first_seen FORMAT A19
COLUMN last_seen FORMAT A19
COLUMN last_success FORMAT A19
COLUMN last_failure FORMAT A19
COLUMN log_date FORMAT A10
COLUMN high_value FORMAT A32
COLUMN http_method FORMAT A6
COLUMN hour_of_day FORMAT A4
COLUMN backup_type FORMAT A12
COLUMN health FORMAT A8
COLUMN sqli FORMAT A14
COLUMN xss FORMAT A14
COLUMN traversal FORMAT A14
COLUMN scanner FORMAT A14
COLUMN normal FORMAT A14

PROMPT
PROMPT ===== 3.1.1 Bang dieu khien tong hop theo ung dung =====
SELECT app_code, app_name, requests_today, requests_7d, open_events, open_high, risk_score_7d
  FROM v_app_dashboard ORDER BY risk_score_7d DESC;

PROMPT
PROMPT ===== 3.1.2 Luu luong 7 ngay gan nhat cua PORTAL =====
SELECT TO_CHAR(log_date,'DD/MM/YYYY') AS log_date, total_requests, unique_ips, client_errors, server_errors, avg_ms
  FROM v_daily_traffic WHERE app_code = 'PORTAL' AND log_date >= TRUNC(SYSDATE) - 7
 ORDER BY log_date;

PROMPT
PROMPT ===== 3.1.3 Top 5 IP truy cap nhieu nhat (7 ngay) =====
SELECT * FROM v_top_ips_7d FETCH FIRST 5 ROWS ONLY;

PROMPT
PROMPT ===== 3.1.4 Su kien bao mat chua xu ly =====
SELECT event_id, app_code, event_type, severity, source_ip, username, hours_open
  FROM v_open_security_events FETCH FIRST 10 ROWS ONLY;

PROMPT
PROMPT ===== 3.1.5 Chuoi tan cong cua IP 45.33.12.77 (join log - event) =====
SELECT l.accessed_at, l.http_method, l.request_path, l.status_code, e.event_type, e.severity
  FROM access_logs l LEFT JOIN security_events e ON e.log_id = l.log_id
 WHERE l.ip_address = '45.33.12.77' ORDER BY l.accessed_at;

PROMPT
PROMPT ===== 3.1.6 Brute-force: 6 lan 401 -> BRUTE_FORCE + IP bi chan + tai khoan bi khoa =====
SELECT accessed_at, ip_address, request_path, status_code
  FROM access_logs WHERE ip_address = '103.21.44.9' ORDER BY accessed_at;
SELECT event_type, severity, description FROM security_events WHERE source_ip = '103.21.44.9' ORDER BY detected_at;
SELECT ip_address, reason, blocked_at, blocked_until FROM ip_blacklist;
SELECT username, status FROM app_users WHERE username = 'sv2025001';

PROMPT
PROMPT ===== 3.1.7 Phan tich theo gio trong ngay (nhan dien gio cao diem) =====
SELECT TO_CHAR(accessed_at,'HH24') AS hour_of_day, COUNT(*) AS requests,
       ROUND(AVG(response_time_ms)) AS avg_ms
  FROM access_logs GROUP BY TO_CHAR(accessed_at,'HH24') ORDER BY 1;

PROMPT
PROMPT ===== 3.1.8 Partition pruning: chi quet partition thang hien tai =====
SELECT partition_name, high_value, num_rows
  FROM user_tab_partitions WHERE table_name = 'ACCESS_LOGS' ORDER BY partition_position;
EXPLAIN PLAN FOR
SELECT COUNT(*) FROM access_logs
 WHERE accessed_at >= TRUNC(SYSDATE,'MM') AND app_id = 1;
SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY(NULL, NULL, 'BASIC +PARTITION'));

PROMPT
PROMPT ===== 3.1.9 Vet kiem toan: ai da khoa tai khoan / sua blacklist =====
SELECT changed_at, table_name, operation, record_id, old_value, new_value, changed_by
  FROM audit_trail ORDER BY changed_at DESC FETCH FIRST 8 ROWS ONLY;

PROMPT
PROMPT ===== 3.1.10 Tinh trang sao luu =====
SELECT * FROM v_backup_status;

COLUMN period_name FORMAT A34
COLUMN action_name FORMAT A26
COLUMN dept_name FORMAT A30
COLUMN user_type FORMAT A10
COLUMN is_sensitive FORMAT A9
COLUMN readiness FORMAT A13
COLUMN starts_at FORMAT A19
COLUMN last_backup FORMAT A19

PROMPT
PROMPT ===== 3.1.11 Luu luong theo dot hoc vu =====
SELECT period_name, requests, requests_per_day, errors, avg_ms FROM v_period_traffic ORDER BY starts_at;

PROMPT
PROMPT ===== 3.1.12 Hoat dong 7 ngay theo doi tuong va don vi =====
SELECT user_type, dept_name, requests, sensitive_requests, errors FROM v_user_group_7d ORDER BY requests DESC;

PROMPT
PROMPT ===== 3.1.13 Nghiep vu 7 ngay, thao tac nhay cam dat truoc =====
SELECT action_name, is_sensitive, requests, errors, users FROM v_action_7d ORDER BY is_sensitive DESC, requests DESC;

PROMPT
PROMPT ===== 3.1.14 Hai luat rieng cua truong dai hoc =====
SELECT event_type, severity, source_ip, description FROM security_events
 WHERE event_type IN ('MASS_DOWNLOAD','GRADE_OUT_OF_PERIOD') ORDER BY detected_at;

PROMPT
PROMPT ===== 3.1.15 Dot cao diem sap toi va san sang sao luu =====
SELECT period_name, starts_at, last_backup, readiness FROM v_period_backup ORDER BY starts_at;

PROMPT
PROMPT ===== 3.2 Kiem thu rang buoc & trigger bao ve =====
PROMPT -- (a) Khong duoc UPDATE nhat ky (ORA-20010)
UPDATE access_logs SET status_code = 200 WHERE ROWNUM = 1;
PROMPT -- (b) Khong duoc DELETE truc tiep (ORA-20011)
DELETE FROM access_logs WHERE ROWNUM = 1;
PROMPT -- (c) Tam an cac ban sao luu trong giao dich: purge bi tu choi (ORA-20003), ROLLBACK khoi phuc
-- Khong goi purge khi con ban sao luu moi: thu tuc se xoa that va COMMIT.
UPDATE backup_jobs SET status = 'FAILED' WHERE status = 'SUCCESS';
BEGIN sp_purge_old_logs(1); END;
/
ROLLBACK;
PROMPT -- (d) Ghi log cho ung dung khong ton tai (ORA-20001)
DECLARE v_l NUMBER; v_b NUMBER;
BEGIN sp_log_access('NOAPP', NULL, '1.2.3.4', 'GET', '/', 200, 10, NULL, SYSTIMESTAMP, v_l, v_b); END;
/
PROMPT -- (e) Ham phat hien tan cong
SELECT fn_detect_attack('/p?id=1 UNION SELECT 1,2', NULL)  AS sqli,
       fn_detect_attack('/x?q=<script>', NULL)             AS xss,
       fn_detect_attack('/dl?f=../../etc/passwd', NULL)     AS traversal,
       fn_detect_attack('/', 'sqlmap/1.7')                 AS scanner,
       fn_detect_attack('/home', 'Chrome')                 AS normal
  FROM dual;
ROLLBACK;
