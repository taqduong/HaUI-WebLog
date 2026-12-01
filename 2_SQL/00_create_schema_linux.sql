-- =====================================================================
-- 00_create_schema_linux.sql  --  Ban cho Oracle XE 21c tren Linux (cai truc tiep hoac Docker)
--   Chay bang SYSDBA:  sqlplus / as sysdba @00_create_schema_linux.sql
-- Tao tablespace rieng + user so huu schema WEBLOG
-- =====================================================================
ALTER SESSION SET CONTAINER = XEPDB1;

-- Duong dan datafile mac dinh cua XE 21c tren Linux (ca ban cai truc tiep lan Docker image)
CREATE TABLESPACE weblog_data
  DATAFILE '/opt/oracle/oradata/XE/XEPDB1/weblog_data01.dbf' SIZE 200M AUTOEXTEND ON NEXT 50M MAXSIZE 4G;

CREATE TABLESPACE weblog_logs
  DATAFILE '/opt/oracle/oradata/XE/XEPDB1/weblog_logs01.dbf' SIZE 300M AUTOEXTEND ON NEXT 100M MAXSIZE 8G;

-- User so huu schema
CREATE USER weblog IDENTIFIED BY "Weblog#2025"
  DEFAULT TABLESPACE weblog_data
  TEMPORARY TABLESPACE temp
  QUOTA UNLIMITED ON weblog_data
  QUOTA UNLIMITED ON weblog_logs;

GRANT CREATE SESSION, CREATE TABLE, CREATE VIEW, CREATE SEQUENCE,
      CREATE PROCEDURE, CREATE TRIGGER, CREATE JOB TO weblog;
-- Can de tao role/user trong 06_security.sql khi chay bang weblog
GRANT CREATE ROLE, CREATE USER, ALTER USER, DROP USER, CREATE PROFILE,
      CREATE PUBLIC SYNONYM, DROP PUBLIC SYNONYM, AUDIT SYSTEM TO weblog;
GRANT CREATE SESSION TO weblog WITH ADMIN OPTION;
-- Thu muc cho Data Pump (sao luu logic) -- thu muc nay phai ton tai va user oracle ghi duoc
CREATE OR REPLACE DIRECTORY weblog_backup_dir AS '/backup/haui_weblog';
GRANT READ, WRITE ON DIRECTORY weblog_backup_dir TO weblog;

PROMPT == Da tao tablespace WEBLOG_DATA, WEBLOG_LOGS va user WEBLOG ==
