# HaUI WebLog – Mã nguồn nộp bài (Nhóm 04)

Đề tài: Thiết kế và xây dựng CSDL Oracle cho hệ thống nhật ký truy cập và sao lưu bảo mật ứng dụng web tại trường Đại học.

## 1_Web – Ứng dụng web (Node.js)
- `server.js`: trang giám sát 6 tab, ghi log qua `sp_log_access` (tài khoản U_WEBAPP), đọc view qua U_AUDITOR.
- `crm.js`: Cổng CRM (`/crm`) – sinh viên, giảng viên thao tác như người dùng thật.
- `cms.js`: Quản trị CMS (`/admin`) – chạy bằng tài khoản Oracle của vai trò (U_ADMIN, U_SECURITY).

Chạy (cần Node.js 18+ và CSDL đã cài ở phần 2):
```
cd 1_Web
npm install
node server.js        # mở http://localhost:3000
```

## 2_SQL – Cơ sở dữ liệu Oracle 21c XE
| File | Nội dung |
|---|---|
| `00_create_schema.sql` (`_linux` cho Linux) | Tablespace, user WEBLOG, DIRECTORY sao lưu |
| `01_tables.sql` | 10 bảng, ràng buộc, partition theo tháng |
| `02_indexes.sql` | Index (5 index LOCAL) |
| `03_plsql.sql` | 5 function, 6 procedure, 5 trigger |
| `04_views.sql` | 11 view chỉ đọc |
| `05_sample_data.sql` | Dữ liệu mẫu và kịch bản tấn công |
| `06_security.sql` | Profile, 4 role, 4 user, Unified Audit |
| `07_demo_queries.sql` | Truy vấn minh hoạ và kiểm thử ràng buộc |
| `08_test_roles.sql` | Kiểm thử phân quyền 12 tình huống |
| `10_query_mau.sql` | Truy vấn mẫu |
| `99_drop_all.sql` | Xoá sạch để cài lại |
| `run_all.ps1` / `run_all.sh` | Cài toàn bộ trên Windows / Linux |
| `*_output.txt` | Kết quả chạy thật (demo, phân quyền, Data Pump) |
| `backup/` | Script RMAN (level 0/1, phục hồi, PITR), Data Pump export/import, lịch Task Scheduler |

Cài đặt trên Windows:
```
cd 2_SQL
powershell -ExecutionPolicy Bypass -File run_all.ps1          # thêm -Reset để cài lại từ đầu
```
