-- =====================================================================
-- 00_create_schema.sql  --  Chay bang SYSDBA tren PDB XEPDB1
--   sqlplus "/ as sysdba" @00_create_schema.sql
-- Tao tablespace rieng + user so huu schema WEBLOG cho he thong
-- "Nhat ky truy cap va sao luu bao mat ung dung web" (HaUI WebLog)
-- =====================================================================
ALTER SESSION SET CONTAINER = XEPDB1;

-- Tablespace rieng cho du lieu va cho log (de quan ly dung luong, backup theo tablespace)
CREATE TABLESPACE weblog_data
  DATAFILE 'C:\app\AD\product\21c\oradata\XE\XEPDB1\weblog_data01.dbf' SIZE 200M AUTOEXTEND ON NEXT 50M MAXSIZE 4G;

CREATE TABLESPACE weblog_logs
  DATAFILE 'C:\app\AD\product\21c\oradata\XE\XEPDB1\weblog_logs01.dbf' SIZE 300M AUTOEXTEND ON NEXT 100M MAXSIZE 8G;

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
-- Thu muc cho Data Pump (sao luu logic)
CREATE OR REPLACE DIRECTORY weblog_backup_dir AS 'C:\backup\haui_weblog';
GRANT READ, WRITE ON DIRECTORY weblog_backup_dir TO weblog;

PROMPT == Da tao tablespace WEBLOG_DATA, WEBLOG_LOGS va user WEBLOG ==
