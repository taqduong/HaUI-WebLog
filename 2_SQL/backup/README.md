# Sao lưu & phục hồi hệ thống (Oracle XE 21c)

| File | Mục đích | Chạy bằng |
|---|---|---|
| `01_enable_archivelog.sql` | Bật ARCHIVELOG (bắt buộc để RMAN backup nóng + PITR). **Khởi động lại DB.** | `sqlplus / as sysdba @01_enable_archivelog.sql` |
| `02_rman_configure.rcv` | Cấu hình RMAN: giữ 14 ngày, nén, autobackup controlfile | `rman target / cmdfile=02_rman_configure.rcv` |
| `03_rman_level0.rcv` | Full backup (incremental level 0), Chủ nhật | `rman target / cmdfile=03_rman_level0.rcv` |
| `04_rman_level1.rcv` | Incremental level 1, Thứ 2 đến Thứ 7 | `rman target / cmdfile=04_rman_level1.rcv` |
| `05_rman_restore_complete.rcv` | Phục hồi toàn bộ về thời điểm mới nhất | `rman target / cmdfile=05_rman_restore_complete.rcv` |
| `06_rman_pitr.rcv` | Phục hồi về một thời điểm (sửa mốc thời gian trước khi chạy) | `rman target / cmdfile=06_rman_pitr.rcv` |
| `07_expdp_schema.ps1` | Sao lưu logic schema WEBLOG bằng Data Pump, ghi kết quả vào bảng `backup_jobs` | `powershell -File 07_expdp_schema.ps1` |
| `08_impdp_schema.ps1` | Khôi phục schema từ file dump vào schema WEBLOG_RESTORE để đối chiếu | `powershell -File 08_impdp_schema.ps1 -DumpFile <tên>.dmp` |
| `09_schedule_tasks.ps1` | Đăng ký Task Scheduler: level 0 CN 01:00, level 1 T2-T7 01:00, expdp hằng ngày 02:00 | chạy với quyền Administrator |

Thư mục đích: `C:\backup\haui_weblog` (RMAN: `\rman`, Data Pump: thư mục gốc).

Chiến lược: Full (L0) hằng tuần + Incremental (L1) hằng ngày + archivelog, giữ 14 ngày. Data Pump hằng ngày cho khôi phục chọn lọc từng bảng. Thủ tục `sp_purge_old_logs` chỉ cho xoá log cũ khi đã có bản FULL/EXPORT thành công mới hơn mốc xoá.
