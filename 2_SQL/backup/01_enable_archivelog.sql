-- Bat ARCHIVELOG mode (yeu cau khoi dong lai instance) -- chay bang SYSDBA
-- Sau buoc nay RMAN moi backup duoc khi DB dang mo va moi phuc hoi duoc theo thoi diem (PITR)
ALTER SYSTEM SET db_recovery_file_dest_size = 10G SCOPE=BOTH;
ALTER SYSTEM SET db_recovery_file_dest = 'C:\backup\haui_weblog\fra' SCOPE=BOTH;
SHUTDOWN IMMEDIATE;
STARTUP MOUNT;
ALTER DATABASE ARCHIVELOG;
ALTER DATABASE OPEN;
ALTER PLUGGABLE DATABASE ALL OPEN;
SELECT log_mode FROM v$database;
ARCHIVE LOG LIST;
