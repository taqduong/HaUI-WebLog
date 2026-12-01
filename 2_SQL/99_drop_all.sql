-- =====================================================================
-- 99_drop_all.sql  --  Chay bang SYSDBA: go bo toan bo de cai lai tu dau
-- =====================================================================
ALTER SESSION SET CONTAINER = XEPDB1;
SET SERVEROUTPUT ON
BEGIN
  FOR s IN (SELECT synonym_name FROM dba_synonyms WHERE owner='PUBLIC' AND table_owner='WEBLOG') LOOP
    EXECUTE IMMEDIATE 'DROP PUBLIC SYNONYM ' || s.synonym_name;
  END LOOP;
  FOR p IN (SELECT DISTINCT policy_name FROM audit_unified_enabled_policies
             WHERE policy_name IN ('WEBLOG_AUDIT_POLICY','WEBLOG_LOGON_POLICY')) LOOP
    EXECUTE IMMEDIATE 'NOAUDIT POLICY ' || p.policy_name;
  END LOOP;
  FOR p IN (SELECT DISTINCT policy_name FROM audit_unified_policies
             WHERE policy_name IN ('WEBLOG_AUDIT_POLICY','WEBLOG_LOGON_POLICY')) LOOP
    EXECUTE IMMEDIATE 'DROP AUDIT POLICY ' || p.policy_name;
  END LOOP;
  FOR u IN (SELECT username FROM dba_users WHERE username IN ('U_ADMIN','U_SECURITY','U_WEBAPP','U_AUDITOR','WEBLOG')) LOOP
    EXECUTE IMMEDIATE 'DROP USER ' || u.username || ' CASCADE';
  END LOOP;
  FOR r IN (SELECT role FROM dba_roles WHERE role LIKE 'R_WEBLOG%') LOOP
    EXECUTE IMMEDIATE 'DROP ROLE ' || r.role;
  END LOOP;
  FOR p IN (SELECT DISTINCT profile FROM dba_profiles WHERE profile='WEBLOG_SECURE_PROFILE') LOOP
    EXECUTE IMMEDIATE 'DROP PROFILE weblog_secure_profile CASCADE';
  END LOOP;
  FOR t IN (SELECT tablespace_name FROM dba_tablespaces WHERE tablespace_name IN ('WEBLOG_DATA','WEBLOG_LOGS')) LOOP
    EXECUTE IMMEDIATE 'DROP TABLESPACE ' || t.tablespace_name || ' INCLUDING CONTENTS AND DATAFILES';
  END LOOP;
  FOR d IN (SELECT directory_name FROM dba_directories WHERE directory_name='WEBLOG_BACKUP_DIR') LOOP
    EXECUTE IMMEDIATE 'DROP DIRECTORY weblog_backup_dir';
  END LOOP;
  DBMS_OUTPUT.PUT_LINE('Da go bo toan bo HaUI WebLog');
END;
/
