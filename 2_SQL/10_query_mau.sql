-- =====================================================================
-- 10_query_mau.sql  --  Cac cau truy van mau, chi doc, chay bang user WEBLOG
-- Mo trong DBeaver, dat con tro vao mot cau roi bam Ctrl+Enter
-- =====================================================================

-- 1. So dong cua tung bang
SELECT 'departments' AS bang, COUNT(*) AS so_dong FROM departments
UNION ALL SELECT 'academic_periods', COUNT(*) FROM academic_periods
UNION ALL SELECT 'business_actions', COUNT(*) FROM business_actions
UNION ALL SELECT 'applications', COUNT(*) FROM applications
UNION ALL SELECT 'app_users', COUNT(*) FROM app_users
UNION ALL SELECT 'access_logs', COUNT(*) FROM access_logs
UNION ALL SELECT 'security_events', COUNT(*) FROM security_events
UNION ALL SELECT 'ip_blacklist', COUNT(*) FROM ip_blacklist
UNION ALL SELECT 'backup_jobs', COUNT(*) FROM backup_jobs
UNION ALL SELECT 'audit_trail', COUNT(*) FROM audit_trail;

-- 2. Tong quan theo ung dung va don vi phu trach
SELECT app_code, app_name, dept_name, requests_today, requests_7d, open_events, open_high, risk_score_7d
  FROM v_app_dashboard
 ORDER BY risk_score_7d DESC;

-- 3. 20 luot truy cap gan nhat: ai, ung dung nao, nghiep vu gi, ket qua
SELECT l.accessed_at, a.app_code, NVL(u.username, 'khach') AS nguoi_dung, u.user_type,
       b.action_name, l.ip_address, l.http_method, l.request_path, l.status_code
  FROM access_logs l
  JOIN applications a ON a.app_id = l.app_id
  LEFT JOIN app_users u ON u.user_id = l.user_id
  LEFT JOIN business_actions b ON b.action_id = l.action_id
 ORDER BY l.accessed_at DESC
 FETCH FIRST 20 ROWS ONLY;

-- 4. Ai thao tac tren du lieu nhay cam (diem, hoc phi, ho so) trong 7 ngay
SELECT username, user_type, action_name, COUNT(*) AS so_lan, MAX(accessed_at) AS lan_cuoi
  FROM v_access_logs_7d
 WHERE is_sensitive = 'Y' AND username IS NOT NULL
 GROUP BY username, user_type, action_name
 ORDER BY so_lan DESC;

-- 5. Su kien bao mat chua xu ly, nghiem trong nhat truoc
SELECT event_id, app_code, event_type, severity, source_ip, username, description, detected_at
  FROM v_open_security_events
 ORDER BY CASE severity WHEN 'CRITICAL' THEN 1 WHEN 'HIGH' THEN 2 WHEN 'MEDIUM' THEN 3 ELSE 4 END,
          detected_at DESC;

-- 6. Chuoi tan cong cua mot IP: dong nhat ky nao sinh ra su kien nao
SELECT l.accessed_at, l.request_path, l.status_code, e.event_type, e.severity
  FROM access_logs l
  LEFT JOIN security_events e ON e.log_id = l.log_id
 WHERE l.ip_address = '45.33.12.77'
 ORDER BY l.accessed_at;

-- 7. Tu tim brute-force bang ham cua so: so lan dang nhap sai cung IP trong 5 phut
SELECT ip_address, accessed_at, so_lan_sai_5_phut
  FROM (SELECT ip_address, accessed_at,
               COUNT(*) OVER (PARTITION BY ip_address ORDER BY accessed_at
                              RANGE BETWEEN INTERVAL '5' MINUTE PRECEDING AND CURRENT ROW) AS so_lan_sai_5_phut
          FROM access_logs
         WHERE status_code IN (401, 403) AND request_path LIKE '/login%')
 WHERE so_lan_sai_5_phut >= 5
 ORDER BY accessed_at;

-- 8. Luu luong theo dot hoc vu
SELECT period_name, period_type, starts_at, ends_at, requests, requests_per_day, errors, avg_ms
  FROM v_period_traffic
 ORDER BY starts_at;

-- 9. Sua diem ngoai dot nhap diem (dung ham fn_in_period)
SELECT l.accessed_at, u.username, l.ip_address, l.request_path, l.status_code
  FROM access_logs l
  JOIN business_actions b ON b.action_id = l.action_id
  LEFT JOIN app_users u ON u.user_id = l.user_id
 WHERE b.action_code = 'SUA_DIEM'
   AND l.status_code < 400
   AND fn_in_period('NHAP_DIEM', l.accessed_at) = 0
 ORDER BY l.accessed_at DESC;

-- 10. Hoat dong 7 ngay theo doi tuong va don vi
SELECT user_type, dept_name, requests, sensitive_requests, errors
  FROM v_user_group_7d
 ORDER BY requests DESC;

-- 11. 10 IP truy cap nhieu nhat 7 ngay va co dang bi chan khong
SELECT ip_address, requests, errors, first_seen, last_seen, is_blocked
  FROM v_top_ips_7d
 ORDER BY requests DESC
 FETCH FIRST 10 ROWS ONLY;

-- 12. Ti le ma trang thai trong 24 gio (ham phan tich RATIO_TO_REPORT)
SELECT app_code, status_group, requests, pct
  FROM v_status_24h
 ORDER BY app_code, status_group;

-- 13. Partition Oracle tu tao cho bang nhat ky, va so dong theo thang
SELECT partition_name, high_value
  FROM user_tab_partitions
 WHERE table_name = 'ACCESS_LOGS'
 ORDER BY partition_position;
SELECT TRUNC(accessed_at, 'MM') AS thang, COUNT(*) AS so_dong
  FROM access_logs
 GROUP BY TRUNC(accessed_at, 'MM')
 ORDER BY thang;

-- 14. Tinh trang sao luu va san sang truoc dot cao diem
SELECT backup_type, last_success, last_failure, total_runs, failed_runs, total_mb, health FROM v_backup_status;
SELECT period_name, starts_at, last_backup, readiness FROM v_period_backup;

-- 15. IP dang bi chan va vet kiem toan gan nhat
SELECT ip_address, reason, blocked_at, blocked_until FROM ip_blacklist ORDER BY blocked_at DESC;
SELECT changed_at, table_name, operation, record_id, changed_by FROM audit_trail ORDER BY changed_at DESC FETCH FIRST 10 ROWS ONLY;
