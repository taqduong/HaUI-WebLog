-- =====================================================================
-- 06_security.sql  --  Chay bang user WEBLOG (da duoc cap quyen tao role/user)
-- Phan quyen theo nguyen tac dac quyen toi thieu + profile mat khau + audit
-- =====================================================================
SET DEFINE OFF

-- 1. Profile mat khau cho tai khoan he thong ------------------------
CREATE PROFILE weblog_secure_profile LIMIT
  FAILED_LOGIN_ATTEMPTS   5
  PASSWORD_LOCK_TIME      1/48        -- khoa 30 phut
  PASSWORD_LIFE_TIME      90
  PASSWORD_GRACE_TIME     7
  PASSWORD_REUSE_MAX      5
  PASSWORD_REUSE_TIME     365
  SESSIONS_PER_USER       10
  IDLE_TIME               30;

-- 2. Role ------------------------------------------------------------
-- quan tri he thong
CREATE ROLE r_weblog_admin;
-- chuyen vien an toan thong tin
CREATE ROLE r_weblog_security;
-- tai khoan ung dung web (chi ghi log qua procedure)
CREATE ROLE r_weblog_app;
-- kiem toan vien: chi doc view
CREATE ROLE r_weblog_auditor;

-- 2a. ADMIN: toan quyen du lieu + quan ly backup
GRANT SELECT, INSERT, UPDATE, DELETE ON applications    TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_users       TO r_weblog_admin;
GRANT SELECT                         ON access_logs     TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON security_events TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON ip_blacklist    TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE         ON backup_jobs     TO r_weblog_admin;
GRANT SELECT                         ON audit_trail     TO r_weblog_admin;
GRANT EXECUTE ON sp_log_access      TO r_weblog_admin;
GRANT EXECUTE ON sp_purge_old_logs  TO r_weblog_admin;
GRANT EXECUTE ON sp_record_backup   TO r_weblog_admin;
GRANT EXECUTE ON sp_block_ip        TO r_weblog_admin;
GRANT EXECUTE ON sp_resolve_event   TO r_weblog_admin;
GRANT EXECUTE ON sp_raise_event     TO r_weblog_admin;
GRANT EXECUTE ON fn_is_ip_blocked   TO r_weblog_admin;
GRANT EXECUTE ON fn_risk_score      TO r_weblog_admin;
GRANT EXECUTE ON fn_detect_attack   TO r_weblog_admin;
GRANT EXECUTE ON fn_resolve_action  TO r_weblog_admin;
GRANT EXECUTE ON fn_in_period       TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON departments      TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON academic_periods TO r_weblog_admin;
GRANT SELECT, INSERT, UPDATE, DELETE ON business_actions TO r_weblog_admin;
GRANT SELECT ON v_access_logs_7d       TO r_weblog_admin;
GRANT SELECT ON v_user_group_7d        TO r_weblog_admin;
GRANT SELECT ON v_action_7d            TO r_weblog_admin;
GRANT SELECT ON v_period_traffic       TO r_weblog_admin;
GRANT SELECT ON v_period_backup        TO r_weblog_admin;
GRANT SELECT ON v_daily_traffic        TO r_weblog_admin;
GRANT SELECT ON v_top_ips_7d           TO r_weblog_admin;
GRANT SELECT ON v_open_security_events TO r_weblog_admin;
GRANT SELECT ON v_app_dashboard        TO r_weblog_admin;
GRANT SELECT ON v_backup_status        TO r_weblog_admin;
GRANT SELECT ON v_status_24h           TO r_weblog_admin;

-- 2b. SECURITY: doc log, xu ly su kien, quan ly blacklist; KHONG sua user/app
GRANT SELECT ON applications    TO r_weblog_security;
GRANT SELECT ON app_users       TO r_weblog_security;
GRANT SELECT ON access_logs     TO r_weblog_security;
GRANT SELECT, UPDATE ON security_events TO r_weblog_security;
GRANT SELECT, INSERT, UPDATE, DELETE ON ip_blacklist TO r_weblog_security;
GRANT SELECT ON audit_trail     TO r_weblog_security;
GRANT SELECT ON backup_jobs     TO r_weblog_security;
GRANT SELECT ON departments      TO r_weblog_security;
GRANT SELECT ON academic_periods TO r_weblog_security;
GRANT SELECT ON business_actions TO r_weblog_security;
GRANT EXECUTE ON sp_block_ip      TO r_weblog_security;
GRANT EXECUTE ON sp_resolve_event TO r_weblog_security;
GRANT EXECUTE ON sp_raise_event   TO r_weblog_security;
GRANT EXECUTE ON fn_is_ip_blocked TO r_weblog_security;
GRANT EXECUTE ON fn_risk_score    TO r_weblog_security;
GRANT SELECT ON v_access_logs_7d       TO r_weblog_security;
GRANT SELECT ON v_user_group_7d        TO r_weblog_security;
GRANT SELECT ON v_action_7d            TO r_weblog_security;
GRANT SELECT ON v_period_traffic       TO r_weblog_security;
GRANT SELECT ON v_period_backup        TO r_weblog_security;
GRANT SELECT ON v_daily_traffic        TO r_weblog_security;
GRANT SELECT ON v_top_ips_7d           TO r_weblog_security;
GRANT SELECT ON v_open_security_events TO r_weblog_security;
GRANT SELECT ON v_app_dashboard        TO r_weblog_security;
GRANT SELECT ON v_status_24h           TO r_weblog_security;
GRANT SELECT ON v_backup_status        TO r_weblog_security;

-- 2c. APP: ung dung web chi duoc goi procedure ghi log + kiem tra IP
--     -> khong doc/sua truc tiep bat ky bang nao (chong lo lot du lieu neu app bi chiem)
GRANT EXECUTE ON sp_log_access    TO r_weblog_app;
GRANT EXECUTE ON fn_is_ip_blocked TO r_weblog_app;

-- 2d. AUDITOR: chi doc view tong hop + vet kiem toan
GRANT SELECT ON v_access_logs_7d       TO r_weblog_auditor;
GRANT SELECT ON v_user_group_7d        TO r_weblog_auditor;
GRANT SELECT ON v_action_7d            TO r_weblog_auditor;
GRANT SELECT ON v_period_traffic       TO r_weblog_auditor;
GRANT SELECT ON v_period_backup        TO r_weblog_auditor;
GRANT SELECT ON v_daily_traffic        TO r_weblog_auditor;
GRANT SELECT ON v_top_ips_7d           TO r_weblog_auditor;
GRANT SELECT ON v_open_security_events TO r_weblog_auditor;
GRANT SELECT ON v_app_dashboard        TO r_weblog_auditor;
GRANT SELECT ON v_backup_status        TO r_weblog_auditor;
GRANT SELECT ON v_status_24h           TO r_weblog_auditor;
GRANT SELECT ON audit_trail            TO r_weblog_auditor;

-- 3. Tai khoan CSDL va gan role ------------------------------------
CREATE USER u_admin    IDENTIFIED BY "Admin#Weblog2025"   PROFILE weblog_secure_profile DEFAULT TABLESPACE weblog_data;
CREATE USER u_security IDENTIFIED BY "Sec#Weblog2025"     PROFILE weblog_secure_profile DEFAULT TABLESPACE weblog_data;
CREATE USER u_webapp   IDENTIFIED BY "App#Weblog2025"     PROFILE weblog_secure_profile DEFAULT TABLESPACE weblog_data;
CREATE USER u_auditor  IDENTIFIED BY "Audit#Weblog2025"   PROFILE weblog_secure_profile DEFAULT TABLESPACE weblog_data;

GRANT CREATE SESSION TO u_admin, u_security, u_webapp, u_auditor;
GRANT r_weblog_admin    TO u_admin;
GRANT r_weblog_security TO u_security;
GRANT r_weblog_app      TO u_webapp;
GRANT r_weblog_auditor  TO u_auditor;

-- Synonym de cac user goi doi tuong khong can prefix WEBLOG.
BEGIN
  FOR o IN (SELECT object_name FROM user_objects
             WHERE object_type IN ('TABLE','VIEW','PROCEDURE','FUNCTION')) LOOP
    EXECUTE IMMEDIATE 'CREATE OR REPLACE PUBLIC SYNONYM ' || o.object_name || ' FOR weblog.' || o.object_name;
  END LOOP;
END;
/

-- 4. Unified Auditing: ghi nhan moi truy cap nhay cam vao schema WEBLOG
CREATE AUDIT POLICY weblog_audit_policy
  ACTIONS DELETE ON weblog.access_logs,
          UPDATE ON weblog.access_logs,
          DELETE ON weblog.audit_trail,
          UPDATE ON weblog.audit_trail,
          ALL    ON weblog.ip_blacklist,
          ALL    ON weblog.app_users,
          ALL    ON weblog.academic_periods,
          EXECUTE ON weblog.sp_purge_old_logs;
AUDIT POLICY weblog_audit_policy;

-- Audit dang nhap that bai cua moi tai khoan CSDL
CREATE AUDIT POLICY weblog_logon_policy ACTIONS LOGON;
AUDIT POLICY weblog_logon_policy WHENEVER NOT SUCCESSFUL;

PROMPT == Da tao profile, 4 role, 4 user, synonym va audit policy ==
