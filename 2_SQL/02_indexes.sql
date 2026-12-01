-- =====================================================================
-- 02_indexes.sql  --  Chay bang user WEBLOG
-- Index theo mau truy van thuc te cua he thong giam sat
-- =====================================================================
SET DEFINE OFF

-- access_logs: bang lon, index LOCAL (theo partition) de prune theo thang
CREATE INDEX ix_access_logs_app_time
  ON access_logs (app_id, accessed_at) LOCAL TABLESPACE weblog_logs;

CREATE INDEX ix_access_logs_ip_time
  ON access_logs (ip_address, accessed_at) LOCAL TABLESPACE weblog_logs;

CREATE INDEX ix_access_logs_user
  ON access_logs (user_id) LOCAL TABLESPACE weblog_logs;

-- Thong ke theo nghiep vu va dem tai tai lieu hang loat
CREATE INDEX ix_access_logs_action
  ON access_logs (action_id, accessed_at) LOCAL TABLESPACE weblog_logs;

-- Loc luot loi 4xx/5xx theo thoi gian. Do accessed_at luon khac NULL nen index van chua moi dong;
-- muon index chi chua dong loi thi phai bo accessed_at khoi khoa.
CREATE INDEX ix_access_logs_errors
  ON access_logs (CASE WHEN status_code >= 400 THEN status_code END, accessed_at)
  LOCAL TABLESPACE weblog_logs;

-- security_events: truy van theo ung dung, theo trang thai chua xu ly, theo IP
CREATE INDEX ix_sec_events_app_time  ON security_events (app_id, detected_at);
CREATE INDEX ix_sec_events_open      ON security_events (CASE WHEN resolved_at IS NULL THEN severity END);
CREATE INDEX ix_sec_events_ip        ON security_events (source_ip);

-- audit_trail: tra cuu theo bang + ban ghi, theo nguoi thay doi
CREATE INDEX ix_audit_table_record   ON audit_trail (table_name, record_id);
CREATE INDEX ix_audit_changed_by     ON audit_trail (changed_by, changed_at);

-- backup_jobs: tim ban sao luu thanh cong gan nhat
CREATE INDEX ix_backup_status_time   ON backup_jobs (status, finished_at);

PROMPT == Da tao index ==
