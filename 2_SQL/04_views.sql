-- =====================================================================
-- 04_views.sql  --  Chay bang user WEBLOG
-- View phuc vu dashboard va bo phan kiem toan (chi doc)
-- =====================================================================
SET DEFINE OFF

-- Thong ke theo ngay / ung dung
CREATE OR REPLACE VIEW v_daily_traffic AS
SELECT a.app_code,
       TRUNC(l.accessed_at)                                   AS log_date,
       COUNT(*)                                               AS total_requests,
       COUNT(DISTINCT l.ip_address)                           AS unique_ips,
       SUM(CASE WHEN l.status_code BETWEEN 400 AND 499 THEN 1 ELSE 0 END) AS client_errors,
       SUM(CASE WHEN l.status_code >= 500 THEN 1 ELSE 0 END)  AS server_errors,
       ROUND(AVG(l.response_time_ms), 1)                      AS avg_ms,
       MAX(l.response_time_ms)                                AS max_ms
  FROM access_logs l JOIN applications a ON a.app_id = l.app_id
 GROUP BY a.app_code, TRUNC(l.accessed_at);

-- Tung dong nhat ky 7 ngay gan day, cho tai khoan chi doc (khong gom user_agent)
CREATE OR REPLACE VIEW v_access_logs_7d AS
SELECT l.log_id, l.accessed_at, a.app_code, a.app_name, u.username, u.user_type,
       b.action_code, b.action_name, NVL(b.is_sensitive,'N') AS is_sensitive,
       l.ip_address, l.http_method, l.request_path, l.status_code, l.response_time_ms
  FROM access_logs l
  JOIN applications a ON a.app_id = l.app_id
  LEFT JOIN app_users u ON u.user_id = l.user_id
  LEFT JOIN business_actions b ON b.action_id = l.action_id
 WHERE l.accessed_at >= SYSTIMESTAMP - INTERVAL '7' DAY;

-- Top IP truy cap nhieu nhat 7 ngay gan day
CREATE OR REPLACE VIEW v_top_ips_7d AS
SELECT ip_address,
       COUNT(*)                                               AS requests,
       SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END)    AS errors,
       MIN(accessed_at)                                       AS first_seen,
       MAX(accessed_at)                                       AS last_seen,
       fn_is_ip_blocked(ip_address)                           AS is_blocked
  FROM access_logs
 WHERE accessed_at >= SYSTIMESTAMP - INTERVAL '7' DAY
 GROUP BY ip_address
 ORDER BY requests DESC;

-- Su kien bao mat chua xu ly, uu tien theo muc do
CREATE OR REPLACE VIEW v_open_security_events AS
SELECT e.event_id, a.app_code, e.event_type, e.severity, e.source_ip,
       u.username, e.description, e.detected_at,
       ROUND((CAST(SYSTIMESTAMP AS DATE) - CAST(e.detected_at AS DATE)) * 24, 1) AS hours_open
  FROM security_events e
  JOIN applications a ON a.app_id = e.app_id
  LEFT JOIN app_users u ON u.user_id = e.user_id
 WHERE e.resolved_at IS NULL
 ORDER BY DECODE(e.severity,'CRITICAL',1,'HIGH',2,'MEDIUM',3,4), e.detected_at;

-- Bang dieu khien tong hop theo ung dung
CREATE OR REPLACE VIEW v_app_dashboard AS
SELECT a.app_id, a.app_code, a.app_name, a.status,
       (SELECT d.dept_name FROM departments d WHERE d.dept_id = a.dept_id) AS dept_name,
       (SELECT COUNT(*) FROM access_logs l
         WHERE l.app_id = a.app_id AND l.accessed_at >= TRUNC(SYSDATE)) AS requests_today,
       (SELECT COUNT(*) FROM access_logs l
         WHERE l.app_id = a.app_id AND l.accessed_at >= SYSTIMESTAMP - INTERVAL '7' DAY) AS requests_7d,
       (SELECT COUNT(*) FROM security_events e
         WHERE e.app_id = a.app_id AND e.resolved_at IS NULL) AS open_events,
       (SELECT COUNT(*) FROM security_events e
         WHERE e.app_id = a.app_id AND e.resolved_at IS NULL AND e.severity IN ('HIGH','CRITICAL')) AS open_high,
       fn_risk_score(a.app_id, 7) AS risk_score_7d
  FROM applications a;

-- Tinh trang sao luu: lan gan nhat moi loai + canh bao qua han
CREATE OR REPLACE VIEW v_backup_status AS
SELECT backup_type,
       MAX(CASE WHEN status = 'SUCCESS' THEN finished_at END)  AS last_success,
       MAX(CASE WHEN status = 'FAILED'  THEN finished_at END)  AS last_failure,
       COUNT(*)                                                AS total_runs,
       SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END)      AS failed_runs,
       ROUND(SUM(CASE WHEN status = 'SUCCESS' THEN size_mb END), 1) AS total_mb,
       CASE WHEN MAX(CASE WHEN status='SUCCESS' THEN finished_at END)
                 < SYSTIMESTAMP - INTERVAL '1' DAY THEN 'OVERDUE' ELSE 'OK' END AS health
  FROM backup_jobs
 GROUP BY backup_type;

-- Hoat dong 7 ngay theo doi tuong va don vi cua nguoi dung
CREATE OR REPLACE VIEW v_user_group_7d AS
SELECT NVL(u.user_type,'KHACH')      AS user_type,
       NVL(d.dept_name,'Chưa xác định') AS dept_name,
       COUNT(*)                                            AS requests,
       SUM(CASE WHEN b.is_sensitive = 'Y' THEN 1 ELSE 0 END) AS sensitive_requests,
       SUM(CASE WHEN l.status_code >= 400 THEN 1 ELSE 0 END) AS errors
  FROM access_logs l
  LEFT JOIN app_users u ON u.user_id = l.user_id
  LEFT JOIN departments d ON d.dept_id = u.dept_id
  LEFT JOIN business_actions b ON b.action_id = l.action_id
 WHERE l.accessed_at >= SYSTIMESTAMP - INTERVAL '7' DAY
 GROUP BY NVL(u.user_type,'KHACH'), NVL(d.dept_name,'Chưa xác định');

-- Luot truy cap 7 ngay theo nghiep vu
CREATE OR REPLACE VIEW v_action_7d AS
SELECT b.action_code, b.action_name, b.is_sensitive,
       COUNT(*)                                            AS requests,
       SUM(CASE WHEN l.status_code >= 400 THEN 1 ELSE 0 END) AS errors,
       COUNT(DISTINCT l.user_id)                           AS users
  FROM access_logs l
  JOIN business_actions b ON b.action_id = l.action_id
 WHERE l.accessed_at >= SYSTIMESTAMP - INTERVAL '7' DAY
 GROUP BY b.action_code, b.action_name, b.is_sensitive;

-- Luu luong theo tung dot hoc vu, so sanh duoc qua luot truy cap moi ngay
CREATE OR REPLACE VIEW v_period_traffic AS
SELECT p.period_code, p.period_name, p.period_type, p.semester, p.starts_at, p.ends_at,
       COUNT(l.log_id)                                     AS requests,
       SUM(CASE WHEN l.status_code >= 400 THEN 1 ELSE 0 END) AS errors,
       ROUND(AVG(l.response_time_ms), 1)                   AS avg_ms,
       ROUND(COUNT(l.log_id) / GREATEST(CAST(p.ends_at AS DATE) - CAST(p.starts_at AS DATE), 1), 1) AS requests_per_day
  FROM academic_periods p
  LEFT JOIN access_logs l ON l.accessed_at BETWEEN p.starts_at AND p.ends_at
 GROUP BY p.period_code, p.period_name, p.period_type, p.semester, p.starts_at, p.ends_at;

-- Dot cao diem sap toi hoac dang dien ra da co ban sao luu du moi chua
--   Yeu cau: ban FULL/EXPORT thanh cong trong vong 3 ngay truoc khi dot bat dau
CREATE OR REPLACE VIEW v_period_backup AS
SELECT p.period_code, p.period_name, p.starts_at, p.ends_at, b.last_backup,
       CASE WHEN b.last_backup >= p.starts_at - INTERVAL '3' DAY THEN 'READY' ELSE 'NEEDS_BACKUP' END AS readiness
  FROM academic_periods p
 CROSS JOIN (SELECT MAX(finished_at) AS last_backup FROM backup_jobs
              WHERE status = 'SUCCESS' AND backup_type IN ('FULL','EXPORT')) b
 WHERE p.ends_at >= SYSTIMESTAMP AND p.starts_at <= SYSTIMESTAMP + INTERVAL '14' DAY;

-- Phan bo ma trang thai HTTP 24h
CREATE OR REPLACE VIEW v_status_24h AS
SELECT a.app_code,
       FLOOR(l.status_code / 100) || 'xx' AS status_group,
       COUNT(*) AS requests,
       ROUND(RATIO_TO_REPORT(COUNT(*)) OVER (PARTITION BY a.app_code) * 100, 1) AS pct
  FROM access_logs l JOIN applications a ON a.app_id = l.app_id
 WHERE l.accessed_at >= SYSTIMESTAMP - INTERVAL '1' DAY
 GROUP BY a.app_code, FLOOR(l.status_code / 100);

PROMPT == Da tao view ==
