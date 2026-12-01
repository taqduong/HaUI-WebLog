-- =====================================================================
-- 03_plsql.sql  --  Chay bang user WEBLOG
-- Function / Procedure / Trigger cua he thong nhat ky truy cap
-- =====================================================================
SET DEFINE OFF
SET SERVEROUTPUT ON

-- ---------------------------------------------------------------
-- FUNCTION fn_is_ip_blocked: IP co dang bi chan hay khong (1/0)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_is_ip_blocked(p_ip IN VARCHAR2) RETURN NUMBER
IS
  v_cnt NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_cnt
    FROM ip_blacklist
   WHERE ip_address = p_ip
     AND (blocked_until IS NULL OR blocked_until > SYSTIMESTAMP);
  RETURN CASE WHEN v_cnt > 0 THEN 1 ELSE 0 END;
END fn_is_ip_blocked;
/

-- ---------------------------------------------------------------
-- FUNCTION fn_detect_attack: nhan dien mau tan cong trong URL/UA
--   Tra ve loai su kien hoac NULL neu binh thuong
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_detect_attack(p_path IN VARCHAR2, p_ua IN VARCHAR2)
RETURN VARCHAR2 DETERMINISTIC
IS
  v_raw  VARCHAR2(4000) := LOWER(NVL(p_path, ''));
  v_path VARCHAR2(8000);
  v_ua   VARCHAR2(4000) := LOWER(NVL(p_ua, ''));
BEGIN
  -- So khop ca chuoi goc lan chuoi da giai ma URL: form tren trinh duyet gui ' thanh %27, / thanh %2F, dau cach thanh +
  BEGIN
    v_path := v_raw || ' ' || LOWER(UTL_URL.UNESCAPE(REPLACE(v_raw, '+', ' ')));
  EXCEPTION WHEN OTHERS THEN
    v_path := v_raw;
  END;
  IF REGEXP_LIKE(v_path, '(union(\s|%20|\+)+select|''(\s|%20)*or(\s|%20)*''?1''?(\s|%20)*=|;(\s|%20)*drop(\s|%20)+table|sleep\(|benchmark\(|xp_cmdshell|information_schema)') THEN
    RETURN 'SQL_INJECTION';
  ELSIF REGEXP_LIKE(v_path, '(<script|%3cscript|javascript:|onerror(\s|%20)*=|onload(\s|%20)*=|alert\()') THEN
    RETURN 'XSS';
  ELSIF REGEXP_LIKE(v_path, '(\.\./|\.\.\\|%2e%2e%2f|/etc/passwd|win\.ini|boot\.ini)') THEN
    RETURN 'PATH_TRAVERSAL';
  ELSIF REGEXP_LIKE(v_ua, '(sqlmap|nikto|nmap|masscan|acunetix|dirbuster|wpscan|hydra)') THEN
    RETURN 'SUSPICIOUS_UA';
  END IF;
  RETURN NULL;
END fn_detect_attack;
/

-- ---------------------------------------------------------------
-- FUNCTION fn_risk_score: diem rui ro cua ung dung trong N ngay
--   LOW=1, MEDIUM=3, HIGH=7, CRITICAL=15 (chi tinh su kien chua xu ly x2)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_risk_score(p_app_id IN NUMBER, p_days IN NUMBER DEFAULT 7)
RETURN NUMBER
IS
  v_score NUMBER := 0;
BEGIN
  SELECT NVL(SUM(
           CASE severity WHEN 'LOW' THEN 1 WHEN 'MEDIUM' THEN 3
                         WHEN 'HIGH' THEN 7 ELSE 15 END
           * CASE WHEN resolved_at IS NULL THEN 2 ELSE 1 END), 0)
    INTO v_score
    FROM security_events
   WHERE app_id = p_app_id
     AND detected_at >= SYSTIMESTAMP - NUMTODSINTERVAL(p_days, 'DAY');
  RETURN v_score;
END fn_risk_score;
/

-- ---------------------------------------------------------------
-- FUNCTION fn_resolve_action: doi duong dan thanh nghiep vu hoc vu
--   Tien to dai nhat thang; cung do dai thi uu tien dong co ghi phuong thuc
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_resolve_action(p_path IN VARCHAR2, p_method IN VARCHAR2) RETURN NUMBER
IS
  v_path   VARCHAR2(2000) := REGEXP_SUBSTR(p_path, '^[^?#]*');
  v_action NUMBER;
BEGIN
  SELECT action_id INTO v_action FROM (
    SELECT action_id FROM business_actions
     WHERE (http_method IS NULL OR http_method = UPPER(p_method))
       AND (v_path = path_prefix OR v_path LIKE path_prefix || '/%')
     ORDER BY LENGTH(path_prefix) DESC, CASE WHEN http_method IS NULL THEN 1 ELSE 0 END
  ) WHERE ROWNUM = 1;
  RETURN v_action;
EXCEPTION
  WHEN NO_DATA_FOUND THEN RETURN NULL;
END fn_resolve_action;
/

-- ---------------------------------------------------------------
-- FUNCTION fn_in_period: thoi diem co nam trong dot hoc vu loai p_type khong (1/0)
-- ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_in_period(p_type IN VARCHAR2, p_at IN TIMESTAMP) RETURN NUMBER
IS
  v_cnt NUMBER;
BEGIN
  SELECT COUNT(*) INTO v_cnt FROM academic_periods
   WHERE period_type = p_type AND p_at BETWEEN starts_at AND ends_at;
  RETURN CASE WHEN v_cnt > 0 THEN 1 ELSE 0 END;
END fn_in_period;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_raise_event: ghi su kien bao mat (dung noi bo + thu cong)
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_raise_event(
  p_app_id   IN NUMBER,
  p_type     IN VARCHAR2,
  p_severity IN VARCHAR2,
  p_ip       IN VARCHAR2,
  p_desc     IN VARCHAR2,
  p_user_id  IN NUMBER DEFAULT NULL,
  p_log_id   IN NUMBER DEFAULT NULL)
IS
BEGIN
  INSERT INTO security_events(app_id, user_id, log_id, event_type, severity, source_ip, description)
  VALUES (p_app_id, p_user_id, p_log_id, p_type, p_severity, p_ip, p_desc);
END sp_raise_event;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_block_ip: dua IP vao blacklist (p_minutes NULL = vinh vien)
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_block_ip(
  p_ip      IN VARCHAR2,
  p_reason  IN VARCHAR2,
  p_minutes IN NUMBER DEFAULT 30)
IS
BEGIN
  MERGE INTO ip_blacklist b
  USING (SELECT p_ip AS ip FROM dual) s ON (b.ip_address = s.ip)
  WHEN MATCHED THEN UPDATE SET
       reason = p_reason, blocked_at = SYSTIMESTAMP,
       blocked_until = CASE WHEN p_minutes IS NULL THEN NULL
                            ELSE SYSTIMESTAMP + NUMTODSINTERVAL(p_minutes,'MINUTE') END
  WHEN NOT MATCHED THEN INSERT (ip_address, reason, blocked_until)
       VALUES (p_ip, p_reason,
               CASE WHEN p_minutes IS NULL THEN NULL
                    ELSE SYSTIMESTAMP + NUMTODSINTERVAL(p_minutes,'MINUTE') END);
END sp_block_ip;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_log_access: DIEM VAO DUY NHAT cua ung dung web
--   1) ghi nhat ky  2) nhan dien tan cong  3) phat hien brute-force
--   4) tu dong chan IP  -> tra ve log_id va co bi chan hay khong
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_log_access(
  p_app_code   IN  VARCHAR2,
  p_username   IN  VARCHAR2,
  p_ip         IN  VARCHAR2,
  p_method     IN  VARCHAR2,
  p_path       IN  VARCHAR2,
  p_status     IN  NUMBER,
  p_ms         IN  NUMBER   DEFAULT NULL,
  p_user_agent IN  VARCHAR2 DEFAULT NULL,
  p_at         IN  TIMESTAMP DEFAULT SYSTIMESTAMP,
  o_log_id     OUT NUMBER,
  o_blocked    OUT NUMBER)
IS
  v_app_id   applications.app_id%TYPE;
  v_user_id  app_users.user_id%TYPE;
  v_attack   VARCHAR2(30);
  v_action   business_actions.action_id%TYPE;
  v_code     business_actions.action_code%TYPE;
  v_dl       NUMBER;
  v_fails    NUMBER;
  c_fail_limit  CONSTANT NUMBER := 5;   -- 5 lan that bai
  c_fail_window CONSTANT NUMBER := 5;   -- trong 5 phut
  c_dl_limit    CONSTANT NUMBER := 20;  -- 20 lan tai tai lieu
  c_dl_window   CONSTANT NUMBER := 5;   -- trong 5 phut
BEGIN
  SELECT app_id INTO v_app_id FROM applications
   WHERE app_code = UPPER(p_app_code) AND status = 'ACTIVE';

  IF p_username IS NOT NULL THEN
    BEGIN
      SELECT user_id INTO v_user_id FROM app_users WHERE username = p_username;
    EXCEPTION WHEN NO_DATA_FOUND THEN v_user_id := NULL;
    END;
  END IF;

  v_action := fn_resolve_action(p_path, p_method);

  INSERT INTO access_logs(app_id, user_id, action_id, ip_address, http_method, request_path,
                          status_code, response_time_ms, user_agent, accessed_at)
  VALUES (v_app_id, v_user_id, v_action, p_ip, UPPER(p_method), p_path,
          p_status, p_ms, p_user_agent, p_at)
  RETURNING log_id INTO o_log_id;

  o_blocked := fn_is_ip_blocked(p_ip);
  IF o_blocked = 1 THEN
    sp_raise_event(v_app_id, 'BLOCKED_IP', 'MEDIUM', p_ip,
                   'IP trong blacklist van co gang truy cap ' || p_path, v_user_id, o_log_id);
  END IF;

  -- 2) Nhan dien mau tan cong trong URL / User-Agent
  v_attack := fn_detect_attack(p_path, p_user_agent);
  IF v_attack IS NOT NULL THEN
    sp_raise_event(v_app_id, v_attack,
                   CASE v_attack WHEN 'SUSPICIOUS_UA' THEN 'MEDIUM' ELSE 'HIGH' END,
                   p_ip, 'Phat hien mau ' || v_attack || ' tai ' || SUBSTR(p_path,1,200),
                   v_user_id, o_log_id);
  END IF;

  -- 3) Dang nhap that bai & brute-force
  IF p_status IN (401, 403) AND LOWER(p_path) LIKE '%login%' THEN
    sp_raise_event(v_app_id, 'LOGIN_FAIL', 'LOW', p_ip,
                   'Dang nhap that bai cho tai khoan ' || NVL(p_username,'(an danh)'),
                   v_user_id, o_log_id);

    SELECT COUNT(*) INTO v_fails
      FROM access_logs
     WHERE ip_address = p_ip
       AND status_code IN (401, 403)
       AND LOWER(request_path) LIKE '%login%'
       AND accessed_at >= p_at - NUMTODSINTERVAL(c_fail_window, 'MINUTE');

    IF v_fails >= c_fail_limit AND fn_is_ip_blocked(p_ip) = 0 THEN
      sp_raise_event(v_app_id, 'BRUTE_FORCE', 'CRITICAL', p_ip,
                     v_fails || ' lan dang nhap that bai trong ' || c_fail_window || ' phut',
                     v_user_id, o_log_id);
      sp_block_ip(p_ip, 'Tu dong chan: brute-force', 30);
      o_blocked := 1;
      -- Khoa tai khoan bi tan cong neu xac dinh duoc
      IF v_user_id IS NOT NULL THEN
        UPDATE app_users SET status = 'LOCKED' WHERE user_id = v_user_id AND status = 'ACTIVE';
      END IF;
    END IF;
  ELSIF p_status = 200 AND LOWER(p_path) LIKE '%login%' AND v_user_id IS NOT NULL THEN
    UPDATE app_users SET last_login_at = p_at WHERE user_id = v_user_id;
  END IF;

  -- 4) Loi may chu
  IF p_status >= 500 THEN
    sp_raise_event(v_app_id, 'SERVER_ERROR', 'MEDIUM', p_ip,
                   'HTTP ' || p_status || ' tai ' || SUBSTR(p_path,1,200), v_user_id, o_log_id);
  END IF;

  -- 5) Luat rieng cua truong dai hoc
  IF v_action IS NOT NULL AND p_status < 400 THEN
    SELECT action_code INTO v_code FROM business_actions WHERE action_id = v_action;

    -- 5a) Sua diem ngoai dot nhap diem
    IF v_code = 'SUA_DIEM' AND fn_in_period('NHAP_DIEM', p_at) = 0 THEN
      sp_raise_event(v_app_id, 'GRADE_OUT_OF_PERIOD', 'HIGH', p_ip,
                     'Sua diem ngoai dot nhap diem, tai khoan ' || NVL(p_username,'(an danh)'),
                     v_user_id, o_log_id);
    END IF;

    -- 5b) Tai tai lieu hang loat: chi bao mot lan khi vua cham nguong
    IF v_code = 'TAI_TAI_LIEU' THEN
      SELECT COUNT(*) INTO v_dl FROM access_logs
       WHERE ip_address = p_ip AND action_id = v_action AND status_code < 400
         AND accessed_at BETWEEN p_at - NUMTODSINTERVAL(c_dl_window, 'MINUTE') AND p_at;
      IF v_dl = c_dl_limit THEN
        sp_raise_event(v_app_id, 'MASS_DOWNLOAD', 'HIGH', p_ip,
                       v_dl || ' lan tai tai lieu trong ' || c_dl_window || ' phut',
                       v_user_id, o_log_id);
      END IF;
    END IF;
  END IF;
EXCEPTION
  WHEN NO_DATA_FOUND THEN
    RAISE_APPLICATION_ERROR(-20001, 'Ung dung ' || p_app_code || ' khong ton tai hoac khong hoat dong');
END sp_log_access;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_resolve_event: danh dau su kien da xu ly
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_resolve_event(p_event_id IN NUMBER, p_by IN VARCHAR2 DEFAULT USER)
IS
BEGIN
  UPDATE security_events SET resolved_at = SYSTIMESTAMP, resolved_by = p_by
   WHERE event_id = p_event_id AND resolved_at IS NULL;
  IF SQL%ROWCOUNT = 0 THEN
    RAISE_APPLICATION_ERROR(-20002, 'Su kien khong ton tai hoac da duoc xu ly');
  END IF;
END sp_resolve_event;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_record_backup: ghi nhan ket qua mot lan sao luu
--   (duoc goi tu script RMAN / Data Pump sau khi chay)
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_record_backup(
  p_type     IN VARCHAR2,
  p_scope    IN VARCHAR2,
  p_status   IN VARCHAR2,
  p_size_mb  IN NUMBER,
  p_location IN VARCHAR2,
  p_note     IN VARCHAR2 DEFAULT NULL,
  p_started  IN TIMESTAMP DEFAULT SYSTIMESTAMP)
IS
BEGIN
  INSERT INTO backup_jobs(backup_type, backup_scope, started_at, finished_at, status, size_mb, location, note)
  VALUES (p_type, p_scope, p_started, SYSTIMESTAMP, p_status, p_size_mb, p_location, p_note);
  COMMIT;
END sp_record_backup;
/

-- ---------------------------------------------------------------
-- PROCEDURE sp_purge_old_logs: xoa nhat ky cu hon N ngay
--   CHI xoa khi da co ban sao luu FULL/EXPORT thanh cong sau moc du lieu
--   -> "sao luu bao mat": khong bao gio mat log chua duoc backup
-- ---------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_purge_old_logs(p_keep_days IN NUMBER DEFAULT 90)
IS
  v_cutoff      TIMESTAMP := TRUNC(SYSTIMESTAMP) - NUMTODSINTERVAL(p_keep_days, 'DAY');
  v_last_backup TIMESTAMP;
  v_deleted     NUMBER;
BEGIN
  SELECT MAX(finished_at) INTO v_last_backup
    FROM backup_jobs
   WHERE status = 'SUCCESS' AND backup_type IN ('FULL','EXPORT');

  IF v_last_backup IS NULL OR v_last_backup < v_cutoff THEN
    RAISE_APPLICATION_ERROR(-20003,
      'Tu choi xoa: chua co ban sao luu thanh cong sau ' || TO_CHAR(v_cutoff,'DD/MM/YYYY'));
  END IF;

  DELETE FROM security_events WHERE log_id IN
         (SELECT log_id FROM access_logs WHERE accessed_at < v_cutoff);
  DELETE FROM access_logs WHERE accessed_at < v_cutoff;
  v_deleted := SQL%ROWCOUNT;
  COMMIT;
  DBMS_OUTPUT.PUT_LINE('Da xoa ' || v_deleted || ' dong nhat ky truoc ' || TO_CHAR(v_cutoff,'DD/MM/YYYY'));
END sp_purge_old_logs;
/

-- ---------------------------------------------------------------
-- TRIGGER trg_access_logs_immutable: nhat ky KHONG duoc sua/xoa truc tiep
--   (chi sp_purge_old_logs duoc xoa thong qua co ngu canh)
-- ---------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_access_logs_immutable
BEFORE UPDATE OR DELETE ON access_logs
DECLARE
  v_caller VARCHAR2(4000);
BEGIN
  IF UPDATING THEN
    RAISE_APPLICATION_ERROR(-20010, 'Nhat ky truy cap la bat bien: khong duoc UPDATE');
  END IF;
  -- cho phep DELETE chi khi goi tu sp_purge_old_logs
  v_caller := DBMS_UTILITY.FORMAT_CALL_STACK;
  IF INSTR(UPPER(v_caller), 'SP_PURGE_OLD_LOGS') = 0 THEN
    RAISE_APPLICATION_ERROR(-20011, 'Chi duoc xoa nhat ky qua thu tuc SP_PURGE_OLD_LOGS');
  END IF;
END;
/

-- ---------------------------------------------------------------
-- TRIGGER trg_audit_app_users: ghi vet moi thay doi tren app_users
-- ---------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_audit_app_users
AFTER INSERT OR UPDATE OR DELETE ON app_users
FOR EACH ROW
DECLARE
  v_op  VARCHAR2(10);
  v_old CLOB; v_new CLOB;
BEGIN
  -- Bo qua cap nhat chi thay doi last_login_at (do sp_log_access ghi) de tranh nhieu
  IF UPDATING AND :OLD.username = :NEW.username AND :OLD.email = :NEW.email
     AND :OLD.role_name = :NEW.role_name AND :OLD.status = :NEW.status THEN
    RETURN;
  END IF;

  IF INSERTING THEN v_op := 'INSERT';
  ELSIF UPDATING THEN v_op := 'UPDATE';
  ELSE v_op := 'DELETE'; END IF;

  IF NOT INSERTING THEN
    v_old := JSON_OBJECT('username' VALUE :OLD.username, 'email' VALUE :OLD.email,
                         'role' VALUE :OLD.role_name, 'status' VALUE :OLD.status);
  END IF;
  IF NOT DELETING THEN
    v_new := JSON_OBJECT('username' VALUE :NEW.username, 'email' VALUE :NEW.email,
                         'role' VALUE :NEW.role_name, 'status' VALUE :NEW.status);
  END IF;

  INSERT INTO audit_trail(table_name, operation, record_id, old_value, new_value, os_user, client_ip)
  VALUES ('APP_USERS', v_op, NVL(:NEW.user_id, :OLD.user_id), v_old, v_new,
          SYS_CONTEXT('USERENV','OS_USER'), SYS_CONTEXT('USERENV','IP_ADDRESS'));
END;
/

-- ---------------------------------------------------------------
-- TRIGGER trg_audit_blacklist: ghi vet thay doi blacklist
-- ---------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_audit_blacklist
AFTER INSERT OR UPDATE OR DELETE ON ip_blacklist
FOR EACH ROW
DECLARE
  v_op  VARCHAR2(10);
  v_old VARCHAR2(600); v_new VARCHAR2(600);
BEGIN
  IF INSERTING THEN v_op := 'INSERT';
  ELSIF UPDATING THEN v_op := 'UPDATE';
  ELSE v_op := 'DELETE'; END IF;
  IF NOT INSERTING THEN
    v_old := :OLD.reason || ' (den ' || NVL(TO_CHAR(:OLD.blocked_until,'DD/MM HH24:MI'),'vinh vien') || ')';
  END IF;
  IF NOT DELETING THEN
    v_new := :NEW.reason || ' (den ' || NVL(TO_CHAR(:NEW.blocked_until,'DD/MM HH24:MI'),'vinh vien') || ')';
  END IF;
  INSERT INTO audit_trail(table_name, operation, record_id, old_value, new_value, os_user, client_ip)
  VALUES ('IP_BLACKLIST', v_op, NVL(:NEW.ip_address, :OLD.ip_address), v_old, v_new,
          SYS_CONTEXT('USERENV','OS_USER'), SYS_CONTEXT('USERENV','IP_ADDRESS'));
END;
/

-- ---------------------------------------------------------------
-- TRIGGER trg_audit_periods: dot hoc vu quyet dinh luat sua diem nen phai co vet
-- ---------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_audit_periods
AFTER INSERT OR UPDATE OR DELETE ON academic_periods
FOR EACH ROW
DECLARE
  v_op  VARCHAR2(10);
  v_old VARCHAR2(200); v_new VARCHAR2(200);
BEGIN
  IF INSERTING THEN v_op := 'INSERT';
  ELSIF UPDATING THEN v_op := 'UPDATE';
  ELSE v_op := 'DELETE'; END IF;
  IF NOT INSERTING THEN
    v_old := TO_CHAR(:OLD.starts_at,'DD/MM/YYYY HH24:MI') || ' - ' || TO_CHAR(:OLD.ends_at,'DD/MM/YYYY HH24:MI');
  END IF;
  IF NOT DELETING THEN
    v_new := TO_CHAR(:NEW.starts_at,'DD/MM/YYYY HH24:MI') || ' - ' || TO_CHAR(:NEW.ends_at,'DD/MM/YYYY HH24:MI');
  END IF;
  INSERT INTO audit_trail(table_name, operation, record_id, old_value, new_value, os_user, client_ip)
  VALUES ('ACADEMIC_PERIODS', v_op, NVL(:NEW.period_code, :OLD.period_code), v_old, v_new,
          SYS_CONTEXT('USERENV','OS_USER'), SYS_CONTEXT('USERENV','IP_ADDRESS'));
END;
/

-- ---------------------------------------------------------------
-- TRIGGER trg_applications_biu: chuan hoa du lieu truoc khi ghi
-- ---------------------------------------------------------------
CREATE OR REPLACE TRIGGER trg_applications_biu
BEFORE INSERT OR UPDATE ON applications
FOR EACH ROW
BEGIN
  :NEW.app_code    := UPPER(TRIM(:NEW.app_code));
  :NEW.owner_email := LOWER(TRIM(:NEW.owner_email));
END;
/

SHOW ERRORS
PROMPT == Da tao function/procedure/trigger ==
