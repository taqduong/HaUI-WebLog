-- =====================================================================
-- 05_sample_data.sql  --  Chay bang user WEBLOG
-- Du lieu mau mo phong mot truong dai hoc + 4000 dong nhat ky 30 ngay
-- theo lich hoc ky (qua sp_log_access)
-- =====================================================================
SET DEFINE OFF
SET SERVEROUTPUT ON
ALTER SESSION SET NLS_DATE_FORMAT = 'DD/MM/YYYY HH24:MI:SS';

-- 1. Don vi trong truong
INSERT INTO departments(dept_code, dept_name, dept_type) VALUES ('TTCNTT', 'Trung tâm Công nghệ thông tin', 'TRUNG_TAM');
INSERT INTO departments(dept_code, dept_name, dept_type) VALUES ('PDT',    'Phòng Đào tạo',                 'PHONG_BAN');
INSERT INTO departments(dept_code, dept_name, dept_type) VALUES ('TV',     'Thư viện',                      'TRUNG_TAM');
INSERT INTO departments(dept_code, dept_name, dept_type) VALUES ('KCNTT',  'Khoa Công nghệ thông tin',      'KHOA');
INSERT INTO departments(dept_code, dept_name, dept_type) VALUES ('KKT',    'Khoa Kinh tế',                  'KHOA');

-- 2. Ung dung duoc giam sat, moi ung dung thuoc mot don vi
INSERT INTO applications(app_code, app_name, base_url, owner_email, dept_id)
SELECT 'PORTAL', 'Cổng thông tin sinh viên HaUI', 'https://sv.haui.edu.vn', 'cntt@haui.edu.vn', dept_id FROM departments WHERE dept_code = 'TTCNTT';
INSERT INTO applications(app_code, app_name, base_url, owner_email, dept_id)
SELECT 'LMS', 'Hệ thống học tập trực tuyến', 'https://lms.haui.edu.vn', 'daotao@haui.edu.vn', dept_id FROM departments WHERE dept_code = 'PDT';
INSERT INTO applications(app_code, app_name, base_url, owner_email, dept_id)
SELECT 'LIBRARY', 'Thư viện số', 'https://thuvien.haui.edu.vn', 'thuvien@haui.edu.vn', dept_id FROM departments WHERE dept_code = 'TV';
INSERT INTO applications(app_code, app_name, base_url, owner_email, status, dept_id)
SELECT 'OLDWEB', 'Website cũ (đã ngừng)', 'https://old.haui.edu.vn', 'cntt@haui.edu.vn', 'INACTIVE', dept_id FROM departments WHERE dept_code = 'TTCNTT';

-- 3. Nguoi dung: sinh vien, giang vien, can bo (ho ten gia dinh)
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'admin', 'Quản trị hệ thống', 'admin@haui.edu.vn', 'ADMIN', 'CAN_BO', dept_id FROM departments WHERE dept_code = 'TTCNTT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'secops', 'Trần Quốc An', 'secops@haui.edu.vn', 'SECURITY', 'CAN_BO', dept_id FROM departments WHERE dept_code = 'TTCNTT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'giangdn', 'Phạm Thu Hà', 'giangdn@haui.edu.vn', 'USER', 'GIANG_VIEN', dept_id FROM departments WHERE dept_code = 'KCNTT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'hainv', 'Hoàng Văn Bình', 'hainv@haui.edu.vn', 'USER', 'GIANG_VIEN', dept_id FROM departments WHERE dept_code = 'KKT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'sv2025001', 'Trần Thị Lan', 'sv2025001@sv.haui.edu.vn', 'USER', 'SINH_VIEN', dept_id FROM departments WHERE dept_code = 'KCNTT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id)
SELECT 'sv2025002', 'Lê Minh Tuấn', 'sv2025002@sv.haui.edu.vn', 'USER', 'SINH_VIEN', dept_id FROM departments WHERE dept_code = 'KKT';
INSERT INTO app_users(username, fullname, email, role_name, user_type, status)
VALUES ('guest_old', 'Tài khoản cũ', 'old@haui.edu.vn', 'USER', 'SINH_VIEN', 'DISABLED');

-- 4. Loai nghiep vu: duong dan nao ung voi thao tac hoc vu nao, thao tac nao nhay cam
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('DANG_NHAP',        'Đăng nhập',             '/login',              'POST', 'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('XEM_HOC_PHAN',     'Xem học phần',          '/courses',            NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('DANG_KY_HOC_PHAN', 'Đăng ký học phần',      '/courses/register',   NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('XEM_DIEM',         'Xem điểm',              '/grades',             NULL,   'Y');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('SUA_DIEM',         'Sửa điểm',              '/grades/update',      'POST', 'Y');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('XEM_HOC_PHI',      'Xem học phí',           '/tuition',            NULL,   'Y');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('XEM_HO_SO',        'Xem hồ sơ cá nhân',     '/profile',            NULL,   'Y');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('NOP_BAI',          'Nộp bài',               '/assignments/submit', 'POST', 'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('THI_TRUC_TUYEN',   'Thi trực tuyến',        '/exam',               NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('TRA_CUU',          'Tra cứu tài liệu',      '/search',             NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('XEM_TAI_LIEU',     'Xem tài liệu',          '/books',              NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('TAI_TAI_LIEU',     'Tải tài liệu',          '/download',           NULL,   'N');
INSERT INTO business_actions(action_code, action_name, path_prefix, http_method, is_sensitive) VALUES ('QUAN_TRI',         'Trang quản trị',        '/admin',              NULL,   'Y');

-- 5. Dot hoc vu, tinh theo ngay hien tai de 30 ngay du lieu luon khop lich
INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at)
VALUES ('HK1-DKHP',  'Đăng ký học phần học kỳ 1',  'DANG_KY_HOC_PHAN', '2026-2027/HK1', SYSTIMESTAMP - 25, SYSTIMESTAMP - 21);
INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at)
VALUES ('HK1-THIGK', 'Thi giữa kỳ học kỳ 1',       'THI',              '2026-2027/HK1', SYSTIMESTAMP - 15, SYSTIMESTAMP - 11);
INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at)
VALUES ('HK1-NHAPDIEM', 'Nhập điểm giữa kỳ',       'NHAP_DIEM',        '2026-2027/HK1', SYSTIMESTAMP - 9,  SYSTIMESTAMP - 6);
INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at)
VALUES ('HK1-CBDIEM', 'Công bố điểm giữa kỳ',      'CONG_BO_DIEM',     '2026-2027/HK1', SYSTIMESTAMP - 4,  SYSTIMESTAMP - 2);
INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at)
VALUES ('HK1-THICK', 'Thi cuối kỳ học kỳ 1',       'THI',              '2026-2027/HK1', SYSTIMESTAMP + 3,  SYSTIMESTAMP + 10);
COMMIT;

-- 6. Lich su sao luu mau (de view v_backup_status co du lieu)
INSERT INTO backup_jobs(backup_type, backup_scope, started_at, finished_at, status, size_mb, location, note)
VALUES ('FULL','DATABASE', SYSTIMESTAMP - 7, SYSTIMESTAMP - 7 + INTERVAL '12' MINUTE, 'SUCCESS', 1840.5, 'C:\backup\haui_weblog\rman', 'RMAN level 0 hang tuan');
INSERT INTO backup_jobs(backup_type, backup_scope, started_at, finished_at, status, size_mb, location, note)
VALUES ('INCREMENTAL','DATABASE', SYSTIMESTAMP - 1, SYSTIMESTAMP - 1 + INTERVAL '3' MINUTE, 'SUCCESS', 96.2, 'C:\backup\haui_weblog\rman', 'RMAN level 1 hang ngay');
INSERT INTO backup_jobs(backup_type, backup_scope, started_at, finished_at, status, size_mb, location, note)
VALUES ('INCREMENTAL','DATABASE', SYSTIMESTAMP - 2, SYSTIMESTAMP - 2 + INTERVAL '1' MINUTE, 'FAILED', NULL, 'C:\backup\haui_weblog\rman', 'ORA-19502: het dung luong dia');
COMMIT;

-- 7. Sinh 4000 dong nhat ky: 2400 dong rai deu 30 ngay, 1600 dong tap trung vao cac dot hoc vu
DECLARE
  TYPE t_str IS TABLE OF VARCHAR2(200);
  v_portal  t_str := t_str('/','/login','/dashboard','/courses','/courses/15','/courses/register','/grades','/tuition','/profile','/logout','/admin','/api/v1/users');
  v_lms     t_str := t_str('/','/login','/courses/15','/courses/22','/assignments/submit','/api/notifications','/static/app.js','/logout','/admin');
  v_library t_str := t_str('/','/login','/search?q=oracle','/search?q=giao+trinh','/books/123','/books/456','/download/syllabus.pdf','/logout');
  v_users   t_str := t_str('giangdn','hainv','sv2025001','sv2025002','sv2025001','sv2025002', NULL, NULL, NULL);
  v_agents  t_str := t_str(
     'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0',
     'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/17.0',
     'Mozilla/5.0 (Linux; Android 14) Chrome/130.0 Mobile',
     'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/17.0',
     'Mozilla/5.0 (X11; Linux x86_64) Firefox/131.0');
  v_ips     t_str := t_str('10.0.1.15','10.0.1.22','10.0.2.8','192.168.10.5','192.168.10.9',
                           '113.190.22.11','14.231.55.70','171.224.8.3','27.72.100.45','42.113.9.200');
  v_log NUMBER; v_blk NUMBER; v_status NUMBER; v_r NUMBER;
  v_user VARCHAR2(50); v_path VARCHAR2(200); v_app VARCHAR2(20); v_method VARCHAR2(10);
  v_at TIMESTAMP; v_start TIMESTAMP; v_end TIMESTAMP; v_peak VARCHAR2(30);
  FUNCTION pick(p t_str) RETURN VARCHAR2 IS BEGIN RETURN p(TRUNC(DBMS_RANDOM.VALUE(1, p.COUNT + 1))); END;
BEGIN
  DBMS_RANDOM.SEED(2026);
  FOR i IN 1 .. 4000 LOOP
    v_method := 'GET'; v_user := pick(v_users);
    IF i <= 2400 THEN
      -- Ngay thuong: ngau nhien deu tren 30 ngay
      v_at := SYSTIMESTAMP - NUMTODSINTERVAL(DBMS_RANDOM.VALUE(0, 30), 'DAY');
      v_r  := DBMS_RANDOM.VALUE;
      IF v_r < 0.5 THEN v_app := 'PORTAL'; v_path := pick(v_portal);
      ELSIF v_r < 0.8 THEN v_app := 'LMS'; v_path := pick(v_lms);
      ELSE v_app := 'LIBRARY'; v_path := pick(v_library); END IF;
    ELSE
      -- Cao diem: dang ky hoc phan 40%, thi 30%, cong bo diem 25%, nhap diem 5%
      v_r := DBMS_RANDOM.VALUE;
      v_peak := CASE WHEN v_r < 0.40 THEN 'HK1-DKHP' WHEN v_r < 0.70 THEN 'HK1-THIGK' WHEN v_r < 0.95 THEN 'HK1-CBDIEM' ELSE 'HK1-NHAPDIEM' END;
      SELECT starts_at, ends_at INTO v_start, v_end FROM academic_periods WHERE period_code = v_peak;
      v_at := v_start + NUMTODSINTERVAL(DBMS_RANDOM.VALUE(0, 1) * (CAST(v_end AS DATE) - CAST(v_start AS DATE)), 'DAY');
      IF v_peak = 'HK1-DKHP' THEN v_app := 'PORTAL'; v_path := '/courses/register'; v_method := 'POST'; v_user := pick(t_str('sv2025001','sv2025002'));
      ELSIF v_peak = 'HK1-THIGK' THEN v_app := 'LMS'; v_path := '/exam/' || TRUNC(DBMS_RANDOM.VALUE(1, 6)); v_user := pick(t_str('sv2025001','sv2025002'));
      ELSIF v_peak = 'HK1-CBDIEM' THEN v_app := 'PORTAL'; v_path := '/grades'; v_user := pick(t_str('sv2025001','sv2025002'));
      ELSE v_app := 'PORTAL'; v_path := '/grades/update'; v_method := 'POST'; v_user := pick(t_str('giangdn','hainv')); END IF;
    END IF;
    IF v_path IN ('/login','/logout','/assignments/submit') THEN v_method := 'POST'; END IF;
    -- Trang ca nhan phai dang nhap
    IF v_user IS NULL AND (v_path LIKE '/grades%' OR v_path IN ('/tuition','/profile','/courses/register','/assignments/submit')) THEN v_user := 'sv2025002'; END IF;
    v_r := DBMS_RANDOM.VALUE;
    v_status := CASE WHEN v_path = '/grades/update' THEN 200
                     WHEN v_path = '/admin' AND v_user IS NULL THEN 403
                     WHEN v_r < 0.90 THEN 200
                     WHEN v_r < 0.94 THEN 302
                     WHEN v_r < 0.97 THEN 404
                     WHEN v_r < 0.99 THEN 401
                     ELSE 500 END;
    sp_log_access(
      p_app_code   => v_app, p_username => v_user, p_ip => pick(v_ips), p_method => v_method,
      p_path       => v_path, p_status => v_status, p_ms => ROUND(DBMS_RANDOM.VALUE(20, 900)),
      p_user_agent => pick(v_agents), p_at => v_at, o_log_id => v_log, o_blocked => v_blk);
  END LOOP;
  COMMIT;
  DBMS_OUTPUT.PUT_LINE('Da sinh 4000 dong nhat ky theo lich hoc ky');
END;
/

-- 8. Kich ban de minh hoa phat hien tu dong --------------------------
DECLARE
  v_log NUMBER; v_blk NUMBER;
BEGIN
  -- 8a. SQL Injection & XSS & Path traversal tu 1 IP ben ngoai
  sp_log_access('PORTAL', NULL, '45.33.12.77', 'GET',
     '/search?q=1'' UNION SELECT username,password FROM users--', 200, 120,
     'sqlmap/1.7.2#stable', SYSTIMESTAMP - INTERVAL '2' HOUR, v_log, v_blk);
  sp_log_access('LMS', NULL, '45.33.12.77', 'GET',
     '/courses?title=<script>alert(1)</script>', 200, 80,
     'Mozilla/5.0', SYSTIMESTAMP - INTERVAL '110' MINUTE, v_log, v_blk);
  sp_log_access('LIBRARY', NULL, '45.33.12.77', 'GET',
     '/download?file=../../../../etc/passwd', 404, 15,
     'Mozilla/5.0', SYSTIMESTAMP - INTERVAL '100' MINUTE, v_log, v_blk);

  -- 8b. Do mat khau tai khoan sinh vien sv2025001 tu 1 IP: 6 lan sai trong 3 phut
  FOR i IN 1 .. 6 LOOP
    sp_log_access('PORTAL', 'sv2025001', '103.21.44.9', 'POST', '/login', 401, 60,
       'python-requests/2.31', SYSTIMESTAMP - INTERVAL '30' MINUTE + NUMTODSINTERVAL(i*25,'SECOND'),
       v_log, v_blk);
  END LOOP;
  DBMS_OUTPUT.PUT_LINE('Sau 6 lan sai, IP 103.21.44.9 bi chan: ' || v_blk);

  -- 8c. IP da bi chan van tiep tuc truy cap
  sp_log_access('PORTAL', NULL, '103.21.44.9', 'GET', '/dashboard', 403, 5,
     'python-requests/2.31', SYSTIMESTAMP - INTERVAL '20' MINUTE, v_log, v_blk);

  -- 8d. Admin chan thu cong mot IP quet cong
  sp_block_ip('185.220.101.4', 'Quet cong lien tuc (phat hien tu firewall)', NULL);

  -- 8e. Dang nhap thanh cong binh thuong
  sp_log_access('PORTAL', 'giangdn', '10.0.1.15', 'POST', '/login', 200, 140,
     'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', SYSTIMESTAMP - INTERVAL '5' MINUTE, v_log, v_blk);

  -- 8f. Sinh vien tai tai lieu thu vien hang loat: 25 lan trong khoang 4 phut
  FOR i IN 1 .. 25 LOOP
    sp_log_access('LIBRARY', 'sv2025002', '14.177.33.21', 'GET', '/download/tai-lieu-' || i || '.pdf', 200, 90,
       'python-requests/2.31', SYSTIMESTAMP - INTERVAL '3' HOUR + NUMTODSINTERVAL(i*10,'SECOND'), v_log, v_blk);
  END LOOP;

  -- 8g. Sua diem ngoai dot nhap diem
  sp_log_access('PORTAL', 'hainv', '171.224.8.3', 'POST', '/grades/update', 200, 150,
     'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0', SYSTIMESTAMP - INTERVAL '1' HOUR, v_log, v_blk);
  COMMIT;
END;
/

-- 9. Xu ly mot vai su kien de co du lieu da/chua xu ly
BEGIN
  FOR r IN (SELECT event_id FROM security_events WHERE event_type = 'LOGIN_FAIL' AND ROWNUM <= 5) LOOP
    sp_resolve_event(r.event_id, 'secops');
  END LOOP;
  COMMIT;
END;
/

SELECT 'departments'      AS tbl, COUNT(*) AS rows_ FROM departments      UNION ALL
SELECT 'academic_periods',  COUNT(*) FROM academic_periods  UNION ALL
SELECT 'business_actions',  COUNT(*) FROM business_actions  UNION ALL
SELECT 'applications',      COUNT(*) FROM applications      UNION ALL
SELECT 'app_users',         COUNT(*) FROM app_users         UNION ALL
SELECT 'access_logs',       COUNT(*) FROM access_logs       UNION ALL
SELECT 'security_events',   COUNT(*) FROM security_events   UNION ALL
SELECT 'ip_blacklist',      COUNT(*) FROM ip_blacklist      UNION ALL
SELECT 'backup_jobs',       COUNT(*) FROM backup_jobs       UNION ALL
SELECT 'audit_trail',       COUNT(*) FROM audit_trail;

PROMPT == Da nap du lieu mau ==
