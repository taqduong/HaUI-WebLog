-- =====================================================================
-- 08_test_roles.sql  --  Kiem thu phan quyen (chay bang bat ky user nao co CONNECT)
--   sqlplus /nolog @08_test_roles.sql
-- =====================================================================
SET DEFINE OFF LINESIZE 150 PAGESIZE 50 SERVEROUTPUT ON
WHENEVER SQLERROR CONTINUE
COLUMN app_code FORMAT A10
COLUMN app_name FORMAT A32

PROMPT ===== U_WEBAPP (role R_WEBLOG_APP): chi duoc goi sp_log_access =====
CONNECT u_webapp/"App#Weblog2025"@localhost:1521/xepdb1
PROMPT -- (1) Doc truc tiep bang nhat ky -> bi tu choi
SELECT COUNT(*) FROM access_logs;
PROMPT -- (2) Doc bang nguoi dung -> bi tu choi
SELECT username FROM app_users;
PROMPT -- (3) Ghi log qua procedure -> thanh cong
DECLARE v_l NUMBER; v_b NUMBER;
BEGIN
  sp_log_access('PORTAL', 'giangdn', '10.0.1.15', 'GET', '/dashboard', 200, 55,
                'Mozilla/5.0 Chrome/130.0', SYSTIMESTAMP, v_l, v_b);
  DBMS_OUTPUT.PUT_LINE('Da ghi log_id=' || v_l || ', blocked=' || v_b);
  COMMIT;
END;
/
PROMPT -- (4) Kiem tra IP bi chan -> thanh cong
SELECT fn_is_ip_blocked('103.21.44.9') AS blocked_103, fn_is_ip_blocked('10.0.1.15') AS blocked_10 FROM dual;

PROMPT
PROMPT ===== U_AUDITOR (role R_WEBLOG_AUDITOR): chi doc view tong hop =====
CONNECT u_auditor/"Audit#Weblog2025"@localhost:1521/xepdb1
PROMPT -- (5) Xem dashboard -> thanh cong
SELECT app_code, requests_7d, open_events, risk_score_7d FROM v_app_dashboard;
PROMPT -- (6) Doc bang goc -> bi tu choi
SELECT * FROM access_logs WHERE ROWNUM <= 1;
PROMPT -- (7) Chan IP -> bi tu choi (khong co EXECUTE)
BEGIN sp_block_ip('1.1.1.1', 'test', 10); END;
/

PROMPT
PROMPT ===== U_SECURITY (role R_WEBLOG_SECURITY): xu ly su kien, chan IP; khong sua user =====
CONNECT u_security/"Sec#Weblog2025"@localhost:1521/xepdb1
PROMPT -- (8) Xu ly su kien CRITICAL -> thanh cong
DECLARE v_id NUMBER;
BEGIN
  SELECT MIN(event_id) INTO v_id FROM security_events WHERE severity='CRITICAL' AND resolved_at IS NULL;
  sp_resolve_event(v_id, 'u_security');
  DBMS_OUTPUT.PUT_LINE('Da xu ly su kien ' || v_id);
  COMMIT;
END;
/
PROMPT -- (9) Mo khoa tai khoan nguoi dung -> bi tu choi (chi ADMIN)
UPDATE app_users SET status = 'ACTIVE' WHERE username = 'sv2025001';
PROMPT -- (10) Xoa nhat ky -> bi tu choi
DELETE FROM access_logs WHERE ROWNUM <= 1;

PROMPT
PROMPT ===== U_ADMIN (role R_WEBLOG_ADMIN) =====
CONNECT u_admin/"Admin#Weblog2025"@localhost:1521/xepdb1
PROMPT -- (11) Mo khoa tai khoan -> thanh cong, co vet kiem toan
UPDATE app_users SET status = 'ACTIVE' WHERE username = 'sv2025001';
COMMIT;
SELECT operation, record_id, SUBSTR(new_value,1,80) AS new_value, changed_by
  FROM audit_trail WHERE table_name='APP_USERS' ORDER BY changed_at DESC FETCH FIRST 1 ROWS ONLY;
PROMPT -- (12) Ngay ca ADMIN cung khong sua duoc nhat ky (trigger bat bien)
UPDATE access_logs SET status_code = 200 WHERE ROWNUM = 1;
EXIT
