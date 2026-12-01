-- =====================================================================
-- 01_tables.sql  --  Chay bang user WEBLOG
-- 10 bang: departments, academic_periods, business_actions (dac thu truong dai hoc),
--          applications, app_users, access_logs (partition theo thang),
--          security_events, ip_blacklist, backup_jobs, audit_trail
-- =====================================================================
SET DEFINE OFF
ALTER SESSION SET NLS_DATE_FORMAT = 'DD/MM/YYYY HH24:MI:SS';

-- 0a. Don vi trong truong: khoa, phong ban, trung tam -----------------
CREATE TABLE departments (
  dept_id    NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dept_code  VARCHAR2(20)       NOT NULL,
  dept_name  VARCHAR2(150 CHAR) NOT NULL,
  dept_type  VARCHAR2(12)       NOT NULL,
  CONSTRAINT uk_departments_code UNIQUE (dept_code),
  CONSTRAINT ck_departments_type CHECK (dept_type IN ('KHOA','PHONG_BAN','TRUNG_TAM'))
);

-- 0b. Dot hoc vu: giai doan cao diem va giai doan duoc phep nhap diem ---
CREATE TABLE academic_periods (
  period_id   NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  period_code VARCHAR2(30)       NOT NULL,
  period_name VARCHAR2(150 CHAR) NOT NULL,
  period_type VARCHAR2(20)       NOT NULL,
  semester    VARCHAR2(20)       NOT NULL,
  starts_at   TIMESTAMP          NOT NULL,
  ends_at     TIMESTAMP          NOT NULL,
  CONSTRAINT uk_periods_code  UNIQUE (period_code),
  CONSTRAINT ck_periods_type  CHECK (period_type IN ('DANG_KY_HOC_PHAN','THI','NHAP_DIEM','CONG_BO_DIEM')),
  CONSTRAINT ck_periods_range CHECK (ends_at > starts_at)
);

-- 0c. Loai nghiep vu: doi duong dan URL thanh thao tac hoc vu ------------
CREATE TABLE business_actions (
  action_id    NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action_code  VARCHAR2(30)       NOT NULL,
  action_name  VARCHAR2(100 CHAR) NOT NULL,
  path_prefix  VARCHAR2(200)      NOT NULL,
  http_method  VARCHAR2(10),                  -- NULL = moi phuong thuc
  is_sensitive CHAR(1) DEFAULT 'N' NOT NULL,  -- Y = thao tac tren diem, hoc phi, ho so ca nhan
  CONSTRAINT uk_actions_code      UNIQUE (action_code),
  CONSTRAINT ck_actions_sensitive CHECK (is_sensitive IN ('Y','N'))
);

-- 1. Ung dung web duoc giam sat -------------------------------------
CREATE TABLE applications (
  app_id       NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  app_code     VARCHAR2(30)       NOT NULL,
  app_name     VARCHAR2(150 CHAR) NOT NULL,
  base_url     VARCHAR2(255)      NOT NULL,
  owner_email  VARCHAR2(120)      NOT NULL,
  dept_id      NUMBER             NOT NULL,
  status       VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL,
  created_at   TIMESTAMP    DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_applications_code_upper CHECK (app_code = UPPER(app_code)),
  CONSTRAINT uk_applications_code UNIQUE (app_code),
  CONSTRAINT ck_applications_status CHECK (status IN ('ACTIVE','INACTIVE')),
  CONSTRAINT fk_applications_dept FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
);

-- 2. Nguoi dung cua cac ung dung web --------------------------------
CREATE TABLE app_users (
  user_id       NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      VARCHAR2(50)       NOT NULL,
  fullname      VARCHAR2(100 CHAR) NOT NULL,
  email         VARCHAR2(120)      NOT NULL,
  role_name     VARCHAR2(20) DEFAULT 'USER' NOT NULL,
  user_type     VARCHAR2(12) NOT NULL,
  dept_id       NUMBER,
  status        VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL,
  created_at    TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  last_login_at TIMESTAMP,
  CONSTRAINT uk_app_users_username UNIQUE (username),
  CONSTRAINT uk_app_users_email    UNIQUE (email),
  CONSTRAINT ck_app_users_role     CHECK (role_name IN ('ADMIN','SECURITY','USER')),
  CONSTRAINT ck_app_users_status   CHECK (status IN ('ACTIVE','LOCKED','DISABLED')),
  CONSTRAINT ck_app_users_type     CHECK (user_type IN ('SINH_VIEN','GIANG_VIEN','CAN_BO')),
  CONSTRAINT fk_app_users_dept     FOREIGN KEY (dept_id) REFERENCES departments(dept_id)
);

-- 3. Nhat ky truy cap (bang lon nhat, partition theo thang) ----------
CREATE TABLE access_logs (
  log_id           NUMBER GENERATED ALWAYS AS IDENTITY,
  app_id           NUMBER        NOT NULL,
  user_id          NUMBER,
  action_id        NUMBER,
  ip_address       VARCHAR2(45)  NOT NULL,
  http_method      VARCHAR2(10)  NOT NULL,
  request_path     VARCHAR2(2000) NOT NULL,
  status_code      NUMBER(3)     NOT NULL,
  response_time_ms NUMBER(8),
  user_agent       VARCHAR2(500),
  accessed_at      TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_access_logs PRIMARY KEY (log_id),
  CONSTRAINT fk_access_logs_app  FOREIGN KEY (app_id)  REFERENCES applications(app_id),
  CONSTRAINT fk_access_logs_user FOREIGN KEY (user_id) REFERENCES app_users(user_id),
  CONSTRAINT fk_access_logs_action FOREIGN KEY (action_id) REFERENCES business_actions(action_id),
  CONSTRAINT ck_access_logs_method CHECK (http_method IN ('GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS')),
  CONSTRAINT ck_access_logs_status CHECK (status_code BETWEEN 100 AND 599)
)
TABLESPACE weblog_logs
PARTITION BY RANGE (accessed_at)
INTERVAL (NUMTOYMINTERVAL(1, 'MONTH'))
( PARTITION p_before_2025 VALUES LESS THAN (TIMESTAMP '2025-01-01 00:00:00') );

-- 4. Su kien bao mat phat hien tu nhat ky ---------------------------
CREATE TABLE security_events (
  event_id     NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  app_id       NUMBER       NOT NULL,
  user_id      NUMBER,
  log_id       NUMBER,
  event_type   VARCHAR2(30) NOT NULL,
  severity     VARCHAR2(10) NOT NULL,
  source_ip    VARCHAR2(45),
  description  VARCHAR2(1000 CHAR),
  detected_at  TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  resolved_at  TIMESTAMP,
  resolved_by  VARCHAR2(50),
  CONSTRAINT fk_sec_events_app  FOREIGN KEY (app_id)  REFERENCES applications(app_id),
  CONSTRAINT fk_sec_events_user FOREIGN KEY (user_id) REFERENCES app_users(user_id),
  CONSTRAINT fk_sec_events_log  FOREIGN KEY (log_id)  REFERENCES access_logs(log_id),
  CONSTRAINT ck_sec_events_type CHECK (event_type IN
      ('LOGIN_FAIL','BRUTE_FORCE','SQL_INJECTION','XSS','PATH_TRAVERSAL',
       'FORBIDDEN','BLOCKED_IP','SERVER_ERROR','SUSPICIOUS_UA',
       'MASS_DOWNLOAD','GRADE_OUT_OF_PERIOD','OTHER')),
  CONSTRAINT ck_sec_events_sev  CHECK (severity IN ('LOW','MEDIUM','HIGH','CRITICAL'))
);

-- 5. Danh sach IP bi chan -------------------------------------------
CREATE TABLE ip_blacklist (
  ip_address    VARCHAR2(45) PRIMARY KEY,
  reason        VARCHAR2(500 CHAR) NOT NULL,
  blocked_at    TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  blocked_until TIMESTAMP,                 -- NULL = chan vinh vien
  created_by    VARCHAR2(50) DEFAULT USER NOT NULL
);

-- 6. Lich su cac lan sao luu ----------------------------------------
CREATE TABLE backup_jobs (
  backup_id    NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  backup_type  VARCHAR2(15) NOT NULL,
  backup_scope VARCHAR2(20) DEFAULT 'DATABASE' NOT NULL,
  started_at   TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  finished_at  TIMESTAMP,
  status       VARCHAR2(10) DEFAULT 'RUNNING' NOT NULL,
  size_mb      NUMBER(12,2),
  location     VARCHAR2(500),
  performed_by VARCHAR2(50) DEFAULT USER NOT NULL,
  note         VARCHAR2(500 CHAR),
  CONSTRAINT ck_backup_type   CHECK (backup_type  IN ('FULL','INCREMENTAL','ARCHIVELOG','EXPORT')),
  CONSTRAINT ck_backup_scope  CHECK (backup_scope IN ('DATABASE','TABLESPACE','SCHEMA','TABLE')),
  CONSTRAINT ck_backup_status CHECK (status IN ('RUNNING','SUCCESS','FAILED'))
);

-- 7. Vet kiem toan thay doi du lieu quan tri ------------------------
CREATE TABLE audit_trail (
  audit_id    NUMBER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  table_name  VARCHAR2(30)  NOT NULL,
  operation   VARCHAR2(10)  NOT NULL,
  record_id   VARCHAR2(100) NOT NULL,
  old_value   CLOB,
  new_value   CLOB,
  changed_by  VARCHAR2(50) DEFAULT USER NOT NULL,
  os_user     VARCHAR2(100),
  client_ip   VARCHAR2(45),
  changed_at  TIMESTAMP DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT ck_audit_operation CHECK (operation IN ('INSERT','UPDATE','DELETE'))
);

COMMENT ON TABLE access_logs     IS 'Nhat ky truy cap HTTP cua cac ung dung web, partition theo thang';
COMMENT ON TABLE security_events IS 'Su kien bao mat duoc phat hien tu dong hoac thu cong';
COMMENT ON TABLE backup_jobs     IS 'Lich su cac lan sao luu (RMAN / Data Pump)';
COMMENT ON TABLE audit_trail     IS 'Vet kiem toan cac thay doi tren bang quan tri';

PROMPT == Da tao 10 bang ==
