const http = require("http");
const { URL } = require("url");
const net = require("net");
const fs = require("fs");
const crypto = require("crypto");
const oracledb = require("oracledb");
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB];
try { for (const l of fs.readFileSync(__dirname + "/cms.env", "utf8").split(/\r?\n/)) { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2]; } } catch { }

const CONNECT = "localhost:1521/xepdb1";
const appFor = p => /^\/(download|books|search)/.test(p) ? "LIBRARY" : /^\/(exam|assignments)/.test(p) ? "LMS" : "PORTAL";
const DEMO_ACCOUNTS = { giangdn: "123456", hainv: "123456", sv2025001: "haui@2025", sv2025002: "123456" };
let poolApp, poolAuditor;

// IP that cua khach. Chi tin CF-Connecting-IP khi ket noi den tu loopback (cloudflared cung may);
function clientIp(req) {
  const sock = (req.socket.remoteAddress || "").replace("::ffff:", "").replace("::1", "127.0.0.1");
  const cf = req.headers["cf-connecting-ip"];
  return sock === "127.0.0.1" && net.isIP(cf || "") ? cf : sock;
}

async function logAccess(req, status, ms, username) {
  const conn = await poolApp.getConnection();
  try {
    const r = await conn.execute(
      `BEGIN sp_log_access(:app, :usr, :ip, :method, :path, :status, :ms, :ua, SYSTIMESTAMP, :log_id, :blocked); END;`,
      {
        app: appFor(req.url), usr: username || null,
        ip: clientIp(req),
        method: req.method, path: req.url.slice(0, 2000), status, ms,
        ua: (req.headers["user-agent"] || "").slice(0, 500),
        log_id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        blocked: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      }, { autoCommit: true });
    return r.outBinds;
  } finally { await conn.close(); }
}
async function isBlocked(ip) {
  const conn = await poolApp.getConnection();
  try {
    const r = await conn.execute(`SELECT fn_is_ip_blocked(:ip) AS b FROM dual`, { ip });
    return r.rows[0].B === 1;
  } finally { await conn.close(); }
}
async function readView(sql, binds = {}) {
  const conn = await poolAuditor.getConnection();
  try { return (await conn.execute(sql, binds)).rows; } finally { await conn.close(); }
}

const SESSIONS = new Map();
const cookies = req => Object.fromEntries((req.headers.cookie || "").split(";").map(c => c.trim().split("=")).filter(c => c[0]).map(([k, ...v]) => [k, v.join("=")]));
const session = {
  get(req, kind) { const sid = cookies(req)[kind + "_sid"], x = sid && SESSIONS.get(sid); if (!x || x.kind !== kind || x.exp < Date.now()) return null; x.exp = Date.now() + 2 * 3600e3; return x; },
  create(req, kind, data) {
    for (const [k, v] of SESSIONS) if (v.exp < Date.now()) SESSIONS.delete(k);
    const sid = crypto.randomBytes(24).toString("hex"); SESSIONS.set(sid, Object.assign(data, { kind, exp: Date.now() + 2 * 3600e3 }));
    return `${kind}_sid=${sid}; Path=/; HttpOnly; SameSite=Strict${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
  },
  end(req, kind) { SESSIONS.delete(cookies(req)[kind + "_sid"]); return `${kind}_sid=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`; },
  // Chong CSRF: form POST phai gui tu chinh trang nay
  sameOrigin(req) { try { return new URL(req.headers.origin || req.headers.referer || "").host === req.headers.host; } catch { return false; } },
};

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TZ = "Asia/Ho_Chi_Minh";
const fmtDay = d => d.toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "2-digit" });
const fmtClock = (d, sec) => d.toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", ...(sec ? { second: "2-digit" } : {}) });
const fmtTime = (d, sec) => d instanceof Date ? `${fmtDay(d)} ${fmtClock(d, sec)}` : "—";
const num = n => Number(n || 0).toLocaleString("vi-VN");
const WEEKDAY = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const todayIdx = () => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(new Date().toLocaleDateString("en-US", { timeZone: TZ, weekday: "short" }));
const safeDecode = s => { try { return decodeURIComponent(s); } catch { return s; } };
function relTime(d) {
  if (!(d instanceof Date)) return "chưa có";
  const m = Math.round((Date.now() - d.getTime()) / 60000), a = Math.abs(m);
  const t = a < 60 ? `${Math.max(a, 1)} phút` : a < 48 * 60 ? `${Math.round(a / 60)} giờ` : `${Math.round(a / 1440)} ngày`;
  return m >= 0 ? `${t} trước` : `sau ${t}`;
}

const SEVERITY = { CRITICAL: "Nghiêm trọng", HIGH: "Cao", MEDIUM: "Trung bình", LOW: "Thấp" };
const SEV_COLOR = { CRITICAL: "#b23a48", HIGH: "#d08a1e", MEDIUM: "#5b7fa6", LOW: "#a3adba" };
const EVENT = {
  BRUTE_FORCE: ["Dò mật khẩu", "Đăng nhập sai liên tục từ một IP. Hệ thống tự chặn IP 30 phút và khoá tài khoản.", "CRITICAL"],
  SQL_INJECTION: ["Chèn mã SQL", "Gửi câu lệnh SQL qua đường dẫn nhằm đọc trộm hoặc phá dữ liệu.", "HIGH"],
  XSS: ["Chèn mã script (XSS)", "Gửi mã JavaScript nhằm chạy trên trình duyệt của người khác.", "HIGH"],
  PATH_TRAVERSAL: ["Dò đường dẫn tệp", "Dùng ../ để cố đọc các tệp hệ thống như /etc/passwd.", "HIGH"],
  MASS_DOWNLOAD: ["Tải tài liệu hàng loạt", "Một IP tải 20 tài liệu trong 5 phút, dấu hiệu sao chép kho tài liệu của thư viện.", "HIGH"],
  GRADE_OUT_OF_PERIOD: ["Sửa điểm ngoài đợt", "Có thao tác sửa điểm khi không trong đợt nhập điểm theo lịch học vụ.", "HIGH"],
  SUSPICIOUS_UA: ["Công cụ quét tự động", "Yêu cầu đến từ công cụ dò lỗ hổng như sqlmap, nikto.", "MEDIUM"],
  BLOCKED_IP: ["IP bị chặn vẫn truy cập", "Một IP trong danh sách chặn tiếp tục gửi yêu cầu.", "MEDIUM"],
  SERVER_ERROR: ["Lỗi máy chủ", "Ứng dụng trả mã lỗi 5xx, cần kiểm tra.", "MEDIUM"],
  LOGIN_FAIL: ["Đăng nhập sai", "Sai tài khoản hoặc mật khẩu một lần.", "LOW"],
  FORBIDDEN: ["Truy cập trái phép", "Cố vào trang không có quyền.", "MEDIUM"],
  OTHER: ["Khác", "Sự kiện khác.", "LOW"],
};
const BACKUP = {
  FULL: ["Sao lưu toàn bộ", "Chép toàn bộ CSDL bằng RMAN."],
  INCREMENTAL: ["Sao lưu tăng dần", "Chỉ chép phần thay đổi từ lần trước."],
  ARCHIVELOG: ["Nhật ký giao dịch", "Cho phép phục hồi về một thời điểm."],
  EXPORT: ["Xuất dữ liệu", "Xuất riêng schema bằng Data Pump."],
};
const USER_TYPE = { SINH_VIEN: "Sinh viên", GIANG_VIEN: "Giảng viên", CAN_BO: "Cán bộ", KHACH: "Khách" };
const PERIOD_TYPE = { DANG_KY_HOC_PHAN: "Đăng ký học phần", THI: "Thi", NHAP_DIEM: "Nhập điểm", CONG_BO_DIEM: "Công bố điểm" };
const STATUS_GROUP = { "2xx": ["Thành công", "ok"], "3xx": ["Chuyển hướng", "info"], "4xx": ["Lỗi phía người dùng", "warn"], "5xx": ["Lỗi máy chủ", "bad"] };
const TONE_COLOR = { ok: "#2e7d32", info: "#5b7fa6", warn: "#d08a1e", bad: "#b23a48" };

const icon = (d, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  grid: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
  cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
  alert: '<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>',
  db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  flask: '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>',
  users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-7 7-7s7 3 7 7"/><path d="M17 11a3 3 0 1 0 0-6"/><path d="M22 21c0-3-2-5-4-6"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8"/><path d="M12 16v4"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9"/><path d="M10 13h4"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const TABS = [
  ["tong-quan", "/", "Tổng quan", I.grid], ["nhat-ky", "/nhat-ky", "Nhật ký", I.list], ["hoc-vu", "/hoc-vu", "Học vụ", I.cap],
  ["canh-bao", "/canh-bao", "Cảnh báo", I.alert], ["sao-luu", "/sao-luu", "Sao lưu", I.db], ["thu-nghiem", "/thu-nghiem", "Thử nghiệm", I.flask],
];
const APP_INFO = {
  PORTAL: ["Cổng thông tin sinh viên", "Đăng ký học phần, xem điểm, học phí"],
  LMS: ["Học tập trực tuyến", "Bài giảng, nộp bài, thi trực tuyến"],
  LIBRARY: ["Thư viện số", "Tra cứu và tải tài liệu"],
};
const appName = c => esc((APP_INFO[c] || [c])[0]);

const CSS = `:root{--navy:#1f3a5f;--ink:#1f2937;--muted:#566070;--line:#dde3ec;--bg:#f4f6fa;--card:#fff;--soft:#f7f9fc;--red:#8f1d2b;--red-bg:#fbe9eb;--amber:#7a4a00;--amber-bg:#fdf0dc;--green:#1f6b2a;--green-bg:#e5f2e6;--blue:#24507f;--blue-bg:#e4eaf2;--gray-bg:#eef1f5}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 "Segoe UI",Roboto,Arial,sans-serif}
a{color:var(--blue)}:focus-visible{outline:3px solid #5b8fd0;outline-offset:2px}
.top{background:var(--navy);color:#fff}.top-in{max-width:1160px;margin:auto;padding:16px 20px 0;position:relative}.toplinks{position:absolute;right:20px;top:16px;display:flex;gap:8px}.toplinks a{color:#fff;border:1px solid rgba(255,255,255,.45);border-radius:8px;padding:6px 12px;font-size:14px;font-weight:600;text-decoration:none}.toplinks a:hover{background:rgba(255,255,255,.12)}.brand{font-size:18px;font-weight:700;line-height:1.3}.sub{color:#c9d6e8;font-size:14px;margin-bottom:12px}.sub:last-child{margin:0;padding-bottom:16px}.nowrap{white-space:nowrap}
.tabs{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}.tabs a{display:flex;align-items:center;gap:8px;min-height:46px;padding:0 16px;color:#d8e3f1;text-decoration:none;font-weight:600;font-size:15px;white-space:nowrap;border-radius:8px 8px 0 0}
.tabs a:hover{background:rgba(255,255,255,.1);color:#fff}.tabs a[aria-current=page]{background:var(--bg);color:var(--navy)}
main{max-width:1160px;margin:auto;padding:24px 20px 32px}h1{font-size:26px;line-height:1.25;margin:0 0 4px;color:var(--navy)}h2{font-size:18px;margin:0 0 4px;color:var(--navy)}.lead{color:var(--muted);margin:0 0 20px;max-width:780px}.cap{color:var(--muted);font-size:14px;margin:0 0 14px}
.grid{display:grid;gap:16px;margin-bottom:20px}.g4{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.g3{grid-template-columns:repeat(auto-fit,minmax(280px,1fr))}.g2{grid-template-columns:repeat(auto-fit,minmax(360px,1fr))}.g32{grid-template-columns:3fr 2fr}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px;min-width:0}.section{margin-bottom:20px}
.notice{display:flex;gap:12px;align-items:center;flex-wrap:wrap;justify-content:space-between;border-radius:10px;padding:14px 18px;margin-bottom:16px;font-weight:600}.notice a{font-weight:600;color:inherit;white-space:nowrap}.notice.warn{background:var(--amber-bg);color:var(--amber)}.notice.ok{background:var(--green-bg);color:var(--green)}.notice.bad{background:var(--red-bg);color:var(--red)}.notice.info{background:var(--blue-bg);color:var(--blue);font-weight:400}
.kpi{display:flex;gap:14px;align-items:flex-start;text-decoration:none;color:inherit}.kpi:hover{box-shadow:0 2px 10px rgba(31,58,95,.14)}.kpi .ic{flex:none}.kpi .k{color:var(--muted);font-size:14px}.kpi .v{font-size:28px;font-weight:700;color:var(--navy);line-height:1.2;margin:2px 0}.kpi .n{color:var(--muted);font-size:13px}
.ic{display:inline-grid;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--blue-bg);color:var(--navy)}.ic.red{background:var(--red-bg);color:var(--red)}.ic.amber{background:var(--amber-bg);color:var(--amber)}.ic.green{background:var(--green-bg);color:var(--green)}
.flow{list-style:none;margin:6px 0 0;padding:0;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:28px}.flow li{position:relative;background:var(--soft);border:1px solid var(--line);border-radius:12px;padding:14px 12px;text-align:center}.flow li:not(:last-child):after{content:"";position:absolute;right:-21px;top:50%;width:12px;height:12px;border-top:3px solid #8aa0bd;border-right:3px solid #8aa0bd;transform:translateY(-50%) rotate(45deg)}.flow .ic{width:42px;height:42px;border-radius:50%;background:var(--navy);color:#fff;margin-bottom:6px}.flow b{display:block;color:var(--navy);line-height:1.3}.flow .fl-n{display:block;color:var(--muted);font-size:13px;line-height:1.4;margin-top:4px}.flow .fl-s{display:inline-block;margin-top:8px;padding:2px 10px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:13px;font-weight:700;color:var(--navy)}
.cols{display:flex;gap:10px;height:210px;align-items:stretch;padding-top:4px}.col{flex:1;display:flex;flex-direction:column;align-items:center;min-width:0}.col-v{font-size:13px;font-weight:600;color:var(--navy)}.col-area{flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center;border-bottom:2px solid var(--line)}.col-bar{width:100%;max-width:46px;display:flex;flex-direction:column-reverse;border-radius:6px 6px 0 0;overflow:hidden}.col-bar i{display:block;min-height:2px}.col-l{font-size:12px;color:var(--muted);margin-top:6px;white-space:nowrap}
.legend{list-style:none;padding:0;margin:12px 0 0;display:flex;flex-wrap:wrap;gap:6px 16px;font-size:13px;color:var(--muted)}.legend li{display:flex;align-items:center;gap:6px}.legend i{width:12px;height:12px;border-radius:3px;display:inline-block;flex:none}.legend b{color:var(--ink)}.legend.col1{flex-direction:column;gap:8px;font-size:14px;margin:0}
.c-ok{background:#2e7d32}.c-info{background:#5b7fa6}.c-warn{background:#d08a1e}.c-bad{background:#b23a48}.c-navy{background:var(--navy)}.c-mute{background:#a3adba}
.donut-wrap{display:flex;gap:24px;align-items:center;flex-wrap:wrap}.donut{width:170px;height:170px;border-radius:50%;display:grid;place-items:center;flex:none}.hole{width:104px;height:104px;border-radius:50%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}.hole b{font-size:26px;color:var(--navy);line-height:1.1}.hole span{font-size:12px;color:var(--muted)}
.hbars{display:grid;gap:10px}.hb{display:grid;grid-template-columns:minmax(130px,36%) 1fr 74px;gap:10px;align-items:center;font-size:14px}.hb-l{min-width:0;overflow-wrap:anywhere}.hb-v{text-align:right;font-size:13px;color:var(--muted)}.hb-v b{color:var(--ink);font-size:14px}
.track{background:var(--gray-bg);border-radius:6px;height:14px;overflow:hidden;display:flex}.track.big{height:18px}.fill{height:100%;background:var(--navy)}.fill.ok{background:#2e7d32}.fill.info{background:#5b7fa6}.fill.warn{background:#d08a1e}.fill.bad{background:#b23a48}.fill.mute{background:#a3adba}
.tl{display:grid;gap:12px}.tl-row{display:grid;grid-template-columns:230px 1fr 92px;gap:14px;align-items:center}.tl-l b{display:block;line-height:1.3}.tl-l span{color:var(--muted);font-size:13px}.tl-track{position:relative;height:30px;background:var(--soft);border:1px solid var(--line);border-radius:8px}.tl-bar{position:absolute;top:4px;bottom:4px;border-radius:5px;min-width:6px}.tl-now{position:absolute;top:-6px;bottom:-6px;width:0;border-left:2px dashed #b23a48;z-index:1}.tl-v{text-align:right;font-weight:700;color:var(--navy)}.tl-v span{display:block;font-size:12px;font-weight:400;color:var(--muted)}.tl-axis .tl-track{background:none;border:0;height:20px}.tl-tick{position:absolute;font-size:12px;color:var(--muted);white-space:nowrap}.tl-tick.now{color:#b23a48;font-weight:700;transform:translateX(-50%)}
.p-DANG_KY_HOC_PHAN{background:#5b7fa6}.p-THI{background:var(--navy)}.p-NHAP_DIEM{background:#d08a1e}.p-CONG_BO_DIEM{background:#2e7d32}
table{width:100%;border-collapse:collapse;font-size:15px}th{text-align:left;color:var(--muted);font-size:13px;font-weight:600;border-bottom:2px solid var(--line);padding:8px 10px;white-space:nowrap}th.r{text-align:right}td{padding:10px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border-bottom:0}.r{text-align:right}.mono{font-family:Consolas,monospace;font-size:13px}.detail{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
tr.t-ok td:first-child,tr.t-info td:first-child,tr.t-warn td:first-child,tr.t-bad td:first-child,tr.s-CRITICAL td:first-child,tr.s-HIGH td:first-child,tr.s-MEDIUM td:first-child,tr.s-LOW td:first-child{border-left:4px solid transparent}tr.t-ok td:first-child{border-left-color:#2e7d32}tr.t-info td:first-child{border-left-color:#5b7fa6}tr.t-warn td:first-child{border-left-color:#d08a1e}tr.t-bad td:first-child,tr.s-CRITICAL td:first-child{border-left-color:#b23a48}tr.s-HIGH td:first-child{border-left-color:#d08a1e}tr.s-MEDIUM td:first-child{border-left-color:#5b7fa6}tr.s-LOW td:first-child{border-left-color:#a3adba}
.badge{display:inline-block;padding:2px 10px;border-radius:999px;font-size:13px;font-weight:600;white-space:nowrap}.b-CRITICAL,.b-bad{background:var(--red-bg);color:var(--red)}.b-HIGH,.b-warn{background:var(--amber-bg);color:var(--amber)}.b-MEDIUM,.b-info{background:var(--blue-bg);color:var(--blue)}.b-LOW,.b-mute{background:var(--gray-bg);color:#44505f}.b-ok{background:var(--green-bg);color:var(--green)}
.sev-tiles{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;margin-bottom:20px}.sev-tiles a{display:block;background:#fff;border:1px solid var(--line);border-top:5px solid #a3adba;border-radius:12px;padding:12px 14px;text-decoration:none;color:var(--ink)}.sev-tiles a b{display:block;font-size:28px;line-height:1.2;color:var(--navy)}.sev-tiles a span{font-size:14px;color:var(--muted)}.sev-tiles a[aria-current=true]{box-shadow:0 0 0 3px #9db6d6}.sev-tiles .all{border-top-color:var(--navy)}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px}.day{border:1px solid var(--line);border-radius:10px;padding:10px 8px;background:var(--soft);min-width:0}.day.today{border:2px solid var(--navy);background:#fff}.day b{display:block;font-size:14px;color:var(--navy);margin-bottom:6px}.job{display:block;font-size:12px;line-height:1.35;padding:4px 6px;border-radius:6px;margin-top:4px}.job.full{background:var(--navy);color:#fff}.job.inc{background:var(--blue-bg);color:var(--blue)}.job.exp{background:var(--green-bg);color:var(--green)}
.status-dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:middle}.bk .big{font-size:22px;font-weight:700;color:var(--navy);margin:8px 0 2px}.kv{display:flex;justify-content:space-between;gap:12px;border-top:1px solid var(--line);padding:8px 0;font-size:14px}.kv span:first-child{color:var(--muted)}
.win{position:relative;height:34px;margin:18px 0 26px}.win .base{position:absolute;left:0;right:0;top:12px;height:10px;border-radius:5px;background:var(--gray-bg)}.win .zone{position:absolute;top:12px;height:10px;border-radius:5px;background:#9fd0a3}.win .mk{position:absolute;top:2px;width:3px;height:30px;transform:translateX(-50%)}.win .mk span{position:absolute;top:32px;left:50%;transform:translateX(-50%);font-size:12px;white-space:nowrap;color:var(--muted)}.win .mk.bk{background:var(--navy)}.win .mk.st{background:#b23a48}.win .mk.bk span{top:-18px;color:var(--navy);font-weight:600}.win .mk.st span{left:auto;right:0;transform:none}.win .mk.lft span{left:0;transform:none}.win .mk.rgt span{left:auto;right:0;transform:none}
.decide{display:grid;grid-template-columns:1fr 1.3fr 1fr;gap:28px;align-items:center}.decide>div{position:relative;border:1px solid var(--line);border-radius:10px;padding:12px;background:var(--soft);font-size:14px;text-align:center}.decide>div:not(:last-child):after{content:"";position:absolute;right:-20px;top:50%;width:10px;height:10px;border-top:3px solid #8aa0bd;border-right:3px solid #8aa0bd;transform:translateY(-50%) rotate(45deg)}.decide .yes{color:var(--green);font-weight:600}.decide .no{color:var(--red);font-weight:600}
.scn-group{margin:0 0 8px}.scn-group h2{display:flex;align-items:center;gap:10px;margin:18px 0 10px}.scns{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:14px}.scn{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}.scn-h{display:flex;gap:10px;align-items:flex-start}.scn-n{flex:none;width:30px;height:30px;border-radius:50%;background:var(--navy);color:#fff;font-weight:700;display:grid;place-items:center;font-size:14px}.scn-h b{display:block;line-height:1.3}.scn-h div>span{font-size:13px;color:var(--muted)}.scn .exp{font-size:13px;color:var(--muted);margin:0;flex:1}.scn .exp b{color:var(--ink)}.scn.att .scn-n{background:#b23a48}.scn.lib .scn-n{background:#d08a1e}.scn form{margin:0}
.result{border:2px solid var(--navy);scroll-margin-top:12px}.intro{font-size:16px;margin:0 0 12px}.chain{list-style:none;margin:0;padding:0;display:grid;gap:0}.chain>li{display:grid;grid-template-columns:30px 1fr;gap:12px;position:relative;padding-bottom:16px}.chain>li:not(:last-child):before{content:"";position:absolute;left:14px;top:30px;bottom:0;border-left:2px solid var(--line)}.chain .dot{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;color:#fff;font-weight:700;font-size:14px}.st-ok .dot{background:#2e7d32}.st-bad .dot{background:#b23a48}.st-info .dot{background:#5b7fa6}.chain b.t{display:block;margin-top:3px}.logline{margin-top:6px;padding:10px 12px;background:var(--soft);border:1px solid var(--line);border-radius:8px;font-size:14px;display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center}.evlist{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:8px}.evlist li{padding:8px 12px;border-radius:8px;background:var(--red-bg)}.evlist .sub-t{color:#5d2a31}.meter{margin-top:8px;max-width:460px}.meter-h{display:flex;justify-content:space-between;font-size:14px;margin-bottom:4px}
pre{background:#0f1b2d;color:#dbe6f5;border-radius:8px;padding:12px 14px;overflow-x:auto;font:13px/1.5 Consolas,monospace;margin:8px 0 0}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px}
label{display:block;font-weight:600;font-size:14px;margin-bottom:12px}input{display:block;width:100%;min-height:44px;margin-top:4px;padding:8px 12px;border:1px solid #aab4c2;border-radius:8px;font:inherit}.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 18px;border:0;border-radius:8px;background:var(--navy);color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}.btn:hover{background:#2b4c78}.btn:disabled{opacity:.7;cursor:wait}.btn.alt{background:#fff;color:var(--navy);border:1px solid var(--navy);width:100%}.btn.alt:hover{background:var(--blue-bg)}.btn.red{background:#fff;color:var(--red);border:1px solid #b23a48;width:100%}.btn.red:hover{background:var(--red-bg)}.hint{color:var(--muted);font-size:14px;margin:12px 0 0}
details{border-top:1px solid var(--line);padding:10px 0}details:first-of-type{border-top:0}summary{cursor:pointer;font-weight:600}details p{margin:6px 0 0;color:var(--muted);font-size:14px}.foot{max-width:1160px;margin:auto;padding:0 20px 28px;color:var(--muted);font-size:13px}
.app b{display:block;color:var(--navy)}.app .d{color:var(--muted);font-size:14px;margin-bottom:10px}.app .m{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;margin-bottom:10px}.app .m strong{font-size:16px}.sub-t{display:block;color:var(--muted);font-size:13px}
.filters{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;align-items:end;margin-bottom:16px}.filters label{margin:0}select{display:block;width:100%;min-height:44px;margin-top:4px;padding:8px 12px;border:1px solid #aab4c2;border-radius:8px;background:#fff;font:inherit}.path{font-family:Consolas,monospace;font-size:13px;overflow-wrap:anywhere}.anon{color:var(--muted)}
.blocked{max-width:720px}.blocked .ic{width:56px;height:56px;border-radius:50%;margin-bottom:10px}
@media(max-width:980px){.flow{grid-template-columns:1fr;gap:20px}.flow li{text-align:left;display:grid;grid-template-columns:44px 1fr;column-gap:12px;align-items:center}.flow li .ic{grid-row:span 3;margin:0}.flow .fl-s{justify-self:start}.flow li:not(:last-child):after{right:auto;left:30px;top:auto;bottom:-17px;transform:rotate(135deg)}.g32{grid-template-columns:1fr}.sev-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}.week{grid-template-columns:repeat(4,minmax(0,1fr))}.decide{grid-template-columns:1fr;gap:22px}.decide>div:not(:last-child):after{right:auto;left:50%;top:auto;bottom:-17px;transform:translateX(-50%) rotate(135deg)}}
@media(max-width:640px){h1{font-size:22px}.top-in{padding:14px 8px 0}.brand,.sub{padding:0 8px}.toplinks{position:static;margin:0 8px 10px}.tabs{gap:2px;overflow:visible}.tabs a{flex:1 1 0;min-width:0;flex-direction:column;justify-content:center;gap:2px;min-height:62px;padding:6px 1px;font-size:11px;line-height:1.2;white-space:normal;text-align:center}main{padding:18px 14px 28px}.g2,.g3{grid-template-columns:1fr}.g4{grid-template-columns:1fr 1fr;gap:10px}.card{padding:14px 14px}.kpi{flex-direction:column;gap:8px}.kpi .ic{width:36px;height:36px}.kpi .v{font-size:22px}.sev-tiles{grid-template-columns:1fr 1fr}.cols{height:170px;gap:5px}.col-l{font-size:11px}.col-v{font-size:11px}.hb{grid-template-columns:1fr 64px;gap:4px 10px}.hb-l{grid-column:1/-1}.tl-row{grid-template-columns:1fr 70px;gap:6px 10px}.tl-l{grid-column:1/-1}.tl-axis .tl-l{display:none}.week{grid-template-columns:1fr 1fr}.donut{width:140px;height:140px}.hole{width:86px;height:86px}.stack thead{display:none}.stack tr{display:block;border-bottom:1px solid var(--line);padding:8px 0}.stack tr:last-child{border-bottom:0}.stack td{display:flex;justify-content:space-between;gap:16px;border:0;padding:4px 0;text-align:right}.stack tr td:first-child{border-left:0!important}.stack tr.t-ok,.stack tr.t-info,.stack tr.t-warn,.stack tr.t-bad,.stack tr[class^=s-]{border-left:4px solid var(--line);padding-left:10px}.stack tr.t-ok{border-left-color:#2e7d32}.stack tr.t-warn,.stack tr.s-HIGH{border-left-color:#d08a1e}.stack tr.t-bad,.stack tr.s-CRITICAL{border-left-color:#b23a48}.stack tr.t-info,.stack tr.s-MEDIUM{border-left-color:#5b7fa6}.stack td:before{content:attr(data-l);color:var(--muted);font-size:13px;text-align:left;flex:none}.stack td>div{min-width:0}}`;

const page = (tab, title, body, script = "") => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Nhật ký truy cập và sao lưu bảo mật</title><link rel="icon" href="data:,"><style>${CSS}</style></head>
<body><header class="top"><div class="top-in"><div class="brand">Hệ thống nhật ký truy cập và sao lưu bảo mật</div><div class="sub">Ứng dụng web tại trường Đại học · Cơ sở dữ liệu Oracle</div>${tab === null ? "" : `<nav class="toplinks" aria-label="Ứng dụng khác"><a href="/crm">Cổng CRM</a><a href="/admin">Quản trị CMS</a></nav>`}${tab === null ? "" : `<nav class="tabs" aria-label="Các mục chính">${TABS.map(([id, href, label, d]) => `<a href="${href}"${id === tab ? ' aria-current="page"' : ""}>${icon(d)}${label}</a>`).join("")}</nav>`}</div></header>
<main>${body}</main><footer class="foot">Bản demo bài tập lớn, dữ liệu mô phỏng. Mọi lượt truy cập trang này, gồm cả địa chỉ IP, đều được ghi vào nhật ký.</footer>${script}</body></html>`;

const table = (cols, rows, empty = "Chưa có dữ liệu.", rowCls = () => "") => !rows.length ? `<p class="hint">${esc(empty)}</p>` :
  `<div style="overflow-x:auto"><table class="stack"><thead><tr>${cols.map(([h, , c]) => `<th${c ? ` class="${c}"` : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr class="${rowCls(r)}">${cols.map(([h, f, c]) => `<td data-l="${esc(h)}"${c ? ` class="${c}"` : ""}><div>${f(r)}</div></td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const sevBadge = s => `<span class="badge b-${esc(s)}">${esc(SEVERITY[s] || s)}</span>`;
const eventName = t => esc((EVENT[t] || [t])[0]);
const statusTone = c => (STATUS_GROUP[Math.floor(c / 100) + "xx"] || ["", "mute"])[1];
const statusBadge = c => { const [label, tone] = STATUS_GROUP[Math.floor(c / 100) + "xx"] || [String(c), "mute"]; return `<span class="badge b-${tone}">${esc(c)} · ${esc(label)}</span>`; };
const pctW = (v, max) => v > 0 ? Math.max(2, Math.round(v / max * 100)) : 0;

function columns(data, aria) {
  const tot = d => d.parts.reduce((s, p) => s + p[0], 0), max = Math.max(1, ...data.map(tot));
  return `<div class="cols" role="img" aria-label="${esc(aria)}">${data.map(d => { const t = tot(d); return `<div class="col"><span class="col-v">${num(t)}</span><div class="col-area"><div class="col-bar" style="height:${pctW(t, max)}%">${d.parts.filter(p => p[0] > 0).map(p => `<i class="${p[1]}" style="flex:${p[0]}" title="${esc(p[2])}: ${num(p[0])}"></i>`).join("")}</div></div><span class="col-l">${esc(d.label)}</span></div>`; }).join("")}</div>`;
}
const legend = items => `<ul class="legend">${items.map(([cls, label]) => `<li><i class="${cls}"></i>${esc(label)}</li>`).join("")}</ul>`;
function donut(parts, center, sub) {
  const total = parts.reduce((s, p) => s + p[0], 0); let acc = 0;
  const g = total ? parts.filter(p => p[0] > 0).map(([v, c]) => { const a = acc; acc += v; return `${c} ${(a / total * 100).toFixed(2)}% ${(acc / total * 100).toFixed(2)}%`; }).join(",") : "#e5e9f0 0 100%";
  return `<div class="donut-wrap"><div class="donut" role="img" aria-label="${esc(parts.map(p => `${p[2]}: ${p[0]}`).join(", "))}" style="background:conic-gradient(${g})"><div class="hole"><b>${esc(center)}</b><span>${esc(sub)}</span></div></div><ul class="legend col1">${parts.map(([v, c, l]) => `<li><i style="background:${c}"></i>${esc(l)}: <b>${num(v)}</b></li>`).join("")}</ul></div>`;
}
function hbars(rows, empty = "Chưa có dữ liệu.") {
  if (!rows.length) return `<p class="hint">${esc(empty)}</p>`;
  const max = Math.max(1, ...rows.map(r => r.parts.reduce((s, p) => s + p[0], 0)));
  return `<div class="hbars">${rows.map(r => `<div class="hb"><div class="hb-l">${r.label}</div><div class="track">${r.parts.map(([v, c]) => `<div class="fill ${c}" style="width:${v > 0 ? Math.max(1, v / max * 100).toFixed(1) : 0}%"></div>`).join("")}</div><div class="hb-v">${r.right}</div></div>`).join("")}</div>`;
}
const meter = (n, target, label) => `<div class="meter"><div class="meter-h"><span>${esc(label)}</span><b>${num(Math.min(n, target))}/${target}</b></div><div class="track big"><div class="fill ${n >= target ? "bad" : "warn"}" style="width:${Math.min(100, Math.round(n / target * 100))}%"></div></div></div>`;

const EVENTS_SQL = `SELECT event_type, severity, app_code, source_ip, description, detected_at FROM v_open_security_events`;
const EVENTS_ORDER = `ORDER BY DECODE(severity,'CRITICAL',1,'HIGH',2,'MEDIUM',3,4), detected_at DESC`;
const DAYS_SQL = `SELECT d.dt AS log_date, NVL(SUM(t.total_requests),0) AS r, NVL(SUM(t.client_errors + t.server_errors),0) AS e
  FROM (SELECT TRUNC(SYSDATE) - LEVEL + 1 AS dt FROM dual CONNECT BY LEVEL <= 7) d
  LEFT JOIN v_daily_traffic t ON t.log_date = d.dt GROUP BY d.dt ORDER BY d.dt`;
const eventCols = [
  ["Mức độ", r => sevBadge(r.SEVERITY)],
  ["Sự kiện", r => `<b>${eventName(r.EVENT_TYPE)}</b><div class="detail">${esc(r.DESCRIPTION)}</div>`],
  ["Ứng dụng", r => appName(r.APP_CODE)],
  ["IP nguồn", r => `<span class="mono nowrap">${esc(r.SOURCE_IP)}</span>`],
  ["Thời điểm", r => `<span class="nowrap">${esc(fmtTime(r.DETECTED_AT))}</span>`],
];
const trafficChart = days => columns(days.map(d => ({ label: fmtDay(d.LOG_DATE), parts: [[d.R - d.E, "c-navy", "Thành công"], [d.E, "c-bad", "Có lỗi"]] })), "Lượt truy cập 7 ngày: " + days.map(d => `${fmtDay(d.LOG_DATE)} ${d.R}`).join(", ")) + legend([["c-navy", "Thành công"], ["c-bad", "Có lỗi (4xx, 5xx)"]]);

async function overviewTab() {
  const [apps, top, backup, periods, readiness, days, sev] = await Promise.all([
    readView(`SELECT app_code, app_name, dept_name, requests_today, requests_7d, open_events, open_high, risk_score_7d FROM v_app_dashboard WHERE status = 'ACTIVE' ORDER BY risk_score_7d DESC`),
    readView(`${EVENTS_SQL} ${EVENTS_ORDER} FETCH FIRST 5 ROWS ONLY`),
    readView(`SELECT backup_type, last_success, health FROM v_backup_status`),
    readView(`SELECT period_name, starts_at, ends_at FROM v_period_traffic ORDER BY starts_at`),
    readView(`SELECT period_name, readiness FROM v_period_backup`),
    readView(DAYS_SQL),
    readView(`SELECT severity, COUNT(*) AS n FROM v_open_security_events GROUP BY severity`),
  ]);
  const sum = k => apps.reduce((s, r) => s + r[k], 0);
  const high = sum("OPEN_HIGH"), open = sum("OPEN_EVENTS"), overdue = backup.filter(b => b.HEALTH !== "OK").length;
  const last = backup.map(b => b.LAST_SUCCESS).filter(Boolean).sort((a, b) => b - a)[0];
  const now = new Date(), cur = periods.find(x => x.STARTS_AT <= now && x.ENDS_AT >= now), next = periods.find(x => x.STARTS_AT > now);
  const needBackup = readiness.some(x => x.READINESS !== "READY");
  const sevN = s => (sev.find(x => x.SEVERITY === s) || { N: 0 }).N;
  const maxRisk = Math.max(1, ...apps.map(a => a.RISK_SCORE_7D));
  const kpi = (href, ic, tone, k, v, n) => `<a class="card kpi" href="${href}"><span class="ic ${tone}">${icon(ic, 22)}</span><div><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div></a>`;
  const periodKpi = cur ? ["Đang diễn ra", esc(cur.PERIOD_NAME)] : next ? [esc(relTime(next.STARTS_AT).replace("sau ", "Còn ")), `đến ${esc(next.PERIOD_NAME)}`] : ["Không có", "đợt cao điểm sắp tới"];
  return page("tong-quan", "Tổng quan", `<h1>Toàn cảnh ứng dụng web của trường</h1>
    
    ${high ? `<div class="notice warn"><span>Có ${num(high)} cảnh báo mức cao hoặc nghiêm trọng chưa xử lý.</span><a href="/canh-bao">Xem cảnh báo →</a></div>` : `<div class="notice ok"><span>Không có cảnh báo mức cao nào đang chờ xử lý.</span></div>`}
    <div class="grid g4">
      ${kpi("/nhat-ky", I.list, "", "Lượt truy cập hôm nay", num(sum("REQUESTS_TODAY")), `${num(sum("REQUESTS_7D"))} lượt trong 7 ngày`)}
      ${kpi("/canh-bao", I.alert, high ? "red" : "green", "Cảnh báo chưa xử lý", num(open), `${num(high)} mức cao hoặc nghiêm trọng`)}
      ${kpi("/sao-luu", I.db, overdue || needBackup ? "amber" : "green", "Sao lưu gần nhất", esc(relTime(last)), overdue ? `${overdue} loại quá 24 giờ chưa chạy` : "Các loại sao lưu đều đúng hạn")}
      ${kpi("/hoc-vu", I.cap, needBackup ? "amber" : "", "Đợt cao điểm", periodKpi[0], `${periodKpi[1]}${needBackup ? ", cần sao lưu trước" : ""}`)}
    </div>
    <section class="card section"><h2>Một lượt truy cập đi qua hệ thống như thế nào?</h2><ol class="flow">
      <li><span class="ic">${icon(I.users, 20)}</span><b>Người dùng</b><span class="fl-n">Sinh viên, giảng viên, cán bộ mở trang web</span></li>
      <li><span class="ic">${icon(I.monitor, 20)}</span><b>Ứng dụng web</b><span class="fl-n">Cổng sinh viên, học trực tuyến, thư viện</span><span class="fl-s">${apps.length} ứng dụng</span></li>
      <li><span class="ic">${icon(I.db, 20)}</span><b>Ghi nhật ký</b><span class="fl-n">Thủ tục sp_log_access ghi vào Oracle</span><span class="fl-s">${num(sum("REQUESTS_7D"))} lượt / 7 ngày</span></li>
      <li><span class="ic">${icon(I.shield, 20)}</span><b>Kiểm tra luật</b><span class="fl-n">Chèn mã, dò mật khẩu, sửa điểm ngoài đợt…</span><span class="fl-s">${num(open)} cảnh báo mở</span></li>
      <li><span class="ic">${icon(I.ban, 20)}</span><b>Phản ứng</b><span class="fl-n">Chặn IP 30 phút, khoá tài khoản</span><span class="fl-s">${num(sevN("CRITICAL"))} nghiêm trọng</span></li>
      <li><span class="ic">${icon(I.archive, 20)}</span><b>Sao lưu</b><span class="fl-n">Nhật ký chỉ được xoá khi đã sao lưu</span><span class="fl-s">${esc(relTime(last))}</span></li>
    </ol></section>
    <div class="grid g32">
      <section class="card"><h2>Lượt truy cập 7 ngày qua</h2>${trafficChart(days)}</section>
      <section class="card"><h2>Cảnh báo chưa xử lý</h2>${donut(Object.keys(SEVERITY).map(s => [sevN(s), SEV_COLOR[s], SEVERITY[s]]), num(open), "cảnh báo")}</section>
    </div>
    <section class="section"><h2>Các ứng dụng web của trường</h2><div class="grid g3" style="margin-bottom:0">${apps.map(a => { const [name, note] = APP_INFO[a.APP_CODE] || [a.APP_NAME, ""]; return `<div class="card app"><b>${esc(name)}</b><div class="d">${esc(note)}<span class="sub-t">Đơn vị phụ trách: ${esc(a.DEPT_NAME)}</span></div><div class="m"><span><strong>${num(a.REQUESTS_TODAY)}</strong> lượt hôm nay</span><span><strong>${num(a.OPEN_EVENTS)}</strong> cảnh báo</span></div><div class="kv"><span>Điểm rủi ro 7 ngày</span><b>${num(a.RISK_SCORE_7D)}</b></div><div class="track"><div class="fill ${a.RISK_SCORE_7D >= maxRisk * 0.6 ? "bad" : "warn"}" style="width:${pctW(a.RISK_SCORE_7D, maxRisk)}%"></div></div></div>`; }).join("")}</div></section>
    <section class="card section"><h2>Cảnh báo cần chú ý nhất</h2>${table(eventCols, top, "Không có cảnh báo nào.", r => "s-" + r.SEVERITY)}<p class="hint"><a href="/canh-bao">Xem tất cả cảnh báo →</a></p></section>`);
}

async function resultPanel(ip, logId, intro, kind) {
  const COUNT_SQL = {
    login: `SELECT COUNT(*) AS n FROM v_access_logs_7d WHERE ip_address = :ip AND request_path LIKE '/login%' AND status_code IN (401, 403) AND accessed_at >= SYSTIMESTAMP - INTERVAL '5' MINUTE`,
    download: `SELECT COUNT(*) AS n FROM v_access_logs_7d WHERE ip_address = :ip AND action_code = 'TAI_TAI_LIEU' AND accessed_at >= SYSTIMESTAMP - INTERVAL '5' MINUTE`,
  };
  const [log, cnt, blocked] = await Promise.all([
    logId ? readView(`SELECT accessed_at, username, user_type, action_name, is_sensitive, http_method, request_path, status_code FROM v_access_logs_7d WHERE log_id = :id AND ip_address = :ip`, { id: logId, ip }) : [],
    COUNT_SQL[kind] ? readView(COUNT_SQL[kind], { ip }) : [],
    isBlocked(ip),
  ]);
  const L = log[0], n = cnt.length ? cnt[0].N : 0;
  const events = kind === "download" || !L
    ? await readView(`SELECT event_type, severity, description FROM v_open_security_events WHERE source_ip = :ip AND detected_at >= SYSTIMESTAMP - INTERVAL '1' MINUTE ORDER BY detected_at DESC`, { ip })
    : await readView(`SELECT event_type, severity, description FROM v_open_security_events WHERE source_ip = :ip AND detected_at >= :t ORDER BY detected_at DESC`, { ip, t: L.ACCESSED_AT });
  const step = (tone, mark, title, body) => `<li class="st-${tone}"><span class="dot">${mark}</span><div><b class="t">${title}</b>${body}</div></li>`;
  const s1 = L ? step("ok", "1", `Ghi nhật ký: Oracle ghi dòng số ${esc(num(logId))} vào bảng access_logs`,
      `<div class="logline"><span class="nowrap">${esc(fmtTime(L.ACCESSED_AT, true))}</span><span>${L.USERNAME ? `${esc(L.USERNAME)} (${esc(USER_TYPE[L.USER_TYPE] || "")})` : "Khách"}</span><span><b>${esc(L.ACTION_NAME || "Truy cập khác")}</b> ${L.IS_SENSITIVE === "Y" ? `<span class="badge b-HIGH">Nhạy cảm</span>` : ""}</span><span class="path">${esc(L.HTTP_METHOD)} ${esc(L.REQUEST_PATH)}</span>${statusBadge(L.STATUS_CODE)}</div>`)
    : step("bad", "1", "Không đọc được dòng nhật ký vừa ghi", `<p class="hint">Kiểm tra kết nối CSDL của ứng dụng.</p>`);
  const s2 = events.length ? step("bad", "2", kind === "download" ? `Kiểm tra luật: phát hiện ${events.length} cảnh báo từ IP của bạn trong 1 phút qua` : `Kiểm tra luật: lượt này sinh ra ${events.length} cảnh báo`,
      `<ul class="evlist">${events.map(e => `<li>${sevBadge(e.SEVERITY)} <b>${eventName(e.EVENT_TYPE)}</b><span class="sub-t">${esc((EVENT[e.EVENT_TYPE] || [])[1] || e.DESCRIPTION)}</span></li>`).join("")}</ul>`)
    : step("ok", "2", "Kiểm tra luật: không thấy dấu hiệu bất thường", "");
  const m = kind === "login" ? meter(n, 5, "Số lần đăng nhập sai từ IP của bạn trong 5 phút") : kind === "download" ? meter(n, 20, "Số tài liệu IP của bạn đã tải trong 5 phút") : "";
  const s3 = blocked ? step("bad", "3", "Phản ứng: IP của bạn vừa bị chặn", `<p class="hint">Mọi trang trả 403 trong 30 phút, tài khoản bị khoá.</p>${m}`)
    : step("info", "3", m ? "Phản ứng: hệ thống đang đếm theo ngưỡng" : "Phản ứng: không cần làm gì thêm", m);
  return `<section class="card section result" id="ket-qua"><h2>Điều gì vừa xảy ra trong CSDL?</h2><p class="intro">${intro}</p><ol class="chain">${s1}${s2}${s3}</ol>
    <details><summary>Kiểm tra lại bằng SQL (DBeaver, user weblog)</summary><pre>SELECT * FROM access_logs WHERE log_id = ${esc(logId ?? "")};
SELECT event_type, severity, detected_at FROM security_events
 WHERE source_ip = '${esc(ip)}' ORDER BY detected_at DESC;</pre></details>
    <p class="hint"><a href="/nhat-ky?ip=${encodeURIComponent(ip)}">Xem các dòng nhật ký của IP này →</a> · <a href="/canh-bao">Xem tab Cảnh báo →</a></p></section>`;
}

const SCENARIOS = [
  ["Người dùng bình thường", I.users, "", [
    ["Đăng nhập đúng", "Sinh viên sv2025002, mật khẩu đúng", "Ghi 1 dòng mã 200, nghiệp vụ Đăng nhập, không có cảnh báo.", { post: "/login?tn=1", fields: { username: "sv2025002", password: "123456" } }],
    ["Xem điểm", "Sinh viên sv2025002 mở bảng điểm", "Dòng nhật ký gắn nghiệp vụ Xem điểm, có nhãn Nhạy cảm.", { href: "/grades?tn=1" }],
    ["Xem học phí", "Sinh viên sv2025002 mở trang học phí", "Nghiệp vụ Xem học phí, có nhãn Nhạy cảm.", { href: "/tuition?tn=1" }],
    ["Tra cứu tài liệu", "Tìm “giáo trình Oracle”", "Nghiệp vụ Tra cứu tài liệu, không có cảnh báo.", { href: "/search?q=giao+trinh+oracle&tn=1" }],
  ]],
  ["Giảng viên và thư viện", I.cap, "lib", [
    ["Sửa điểm ngoài đợt", "Giảng viên giangdn sửa điểm", "Nếu hôm nay không thuộc đợt nhập điểm: cảnh báo Sửa điểm ngoài đợt, mức Cao.", { post: "/grades/update?tn=1", fields: {} }],
    ["Tải 20 tài liệu liên tiếp", "Một IP tải liền 20 tệp từ thư viện", "Khi đủ 20 lượt trong 5 phút: cảnh báo Tải tài liệu hàng loạt, mức Cao.", { batch: true }],
  ]],
  ["Kẻ tấn công", I.alert, "att", [
    ["Chèn mã SQL", "Gửi 1' UNION SELECT … vào ô tìm kiếm", "Cảnh báo Chèn mã SQL, mức Cao.", { href: "/search?q=1'%20UNION%20SELECT%20username,password%20FROM%20app_users--&tn=1" }],
    ["Chèn mã script (XSS)", "Gửi &lt;script&gt; vào ô tìm kiếm", "Cảnh báo Chèn mã script, mức Cao. Trang không chạy đoạn mã này.", { href: "/search?q=%3Cscript%3Ealert(1)%3C/script%3E&tn=1" }],
    ["Dò đường dẫn tệp", "Gửi ../../etc/passwd", "Cảnh báo Dò đường dẫn tệp, mức Cao.", { href: "/search?q=../../etc/passwd&tn=1" }],
    ["Dò mật khẩu", "Đăng nhập tài khoản hainv bằng mật khẩu sai. Bấm 5 lần.", "Mỗi lần: Đăng nhập sai. Lần thứ 5 trong 5 phút: Dò mật khẩu, IP bị chặn 30 phút, tài khoản bị khoá.", { post: "/login?tn=1", fields: { username: "hainv", password: "sai-mat-khau" }, red: true }],
  ]],
];
const BATCH_JS = `<script>(function(){var b=document.getElementById("dl20");if(!b)return;b.addEventListener("click",async function(){b.disabled=true;for(var i=1;i<20;i++){b.textContent="Đang tải "+i+"/20…";try{await fetch("/download/tai-lieu-"+i+".pdf?tn=1",{credentials:"same-origin"})}catch(e){}}location.href="/download/tai-lieu-20.pdf?tn=1";});})();</script>`;

function tryTab(ip, q = "", panel = "") {
  let k = 0;
  const btn = (a, label) => a.batch ? `<button class="btn alt" type="button" id="dl20">${label}</button>`
    : a.post ? `<form method="post" action="${a.post}">${Object.entries(a.fields).map(([n, v]) => `<input type="hidden" name="${n}" value="${esc(v)}">`).join("")}<button class="btn ${a.red ? "red" : "alt"}">${label}</button></form>`
    : `<a class="btn alt" rel="nofollow" href="${esc(a.href)}">${label}</a>`;
  return page("thu-nghiem", "Thử nghiệm", `<h1>Thử đóng vai người dùng của trường</h1>
    <p class="lead">Bấm một kịch bản để xem CSDL ghi gì và phản ứng ra sao.</p>
    ${panel}
    ${SCENARIOS.map(([group, ic, cls, items]) => `<section class="scn-group"><h2><span class="ic ${cls === "att" ? "red" : cls === "lib" ? "amber" : ""}">${icon(ic, 20)}</span>${esc(group)}</h2><div class="scns">${items.map(([title, who, expect, a]) => { k++; return `<article class="scn ${cls}"><div class="scn-h"><span class="scn-n">${k}</span><div><b>${esc(title)}</b><span>${who}</span></div></div><p class="exp"><b>Kết quả mong đợi:</b> ${esc(expect)}</p>${btn(a, a.batch ? "Tải 20 tài liệu" : a.red ? "Đăng nhập sai một lần" : "Chạy kịch bản")}</article>`; }).join("")}</div></section>`).join("")}
    <div class="notice warn" style="margin-top:16px"><span>Kịch bản 10 sẽ khiến IP của bạn (${esc(ip)}) bị chặn khỏi toàn bộ trang này trong 30 phút.</span></div>
    <section class="scn-group"><h2><span class="ic">${icon(I.flask, 20)}</span>Tự nhập</h2><div class="grid g2">
      <section class="card"><h2>Đăng nhập</h2><form method="post" action="/login?tn=1"><label>Tài khoản<input name="username" required autocomplete="username"></label><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label><button class="btn">Đăng nhập</button></form><p class="hint">Sinh viên: <b>sv2025002</b>, giảng viên: <b>giangdn</b>, mật khẩu <b>123456</b>.</p></section>
      <section class="card"><h2>Tra cứu tài liệu</h2><form method="get" action="/search"><input type="hidden" name="tn" value="1"><label>Từ khoá<input name="q" value="${esc(q)}" placeholder="Ví dụ: giáo trình Oracle"></label><button class="btn">Tìm kiếm</button></form></section>
    </div></section>`, BATCH_JS);
}

async function alertsTab(u) {
  const [counts, types] = await Promise.all([
    readView(`SELECT severity, COUNT(*) AS n FROM v_open_security_events GROUP BY severity`),
    readView(`SELECT event_type, COUNT(*) AS n FROM v_open_security_events GROUP BY event_type ORDER BY n DESC`),
  ]);
  const n = s => (counts.find(c => c.SEVERITY === s) || { N: 0 }).N;
  const m = u.searchParams.get("muc");
  const muc = Object.hasOwn(SEVERITY, m ?? "") ? m : "";
  const rows = await readView(`${EVENTS_SQL} ${muc ? "WHERE severity = :muc" : ""} ${EVENTS_ORDER} FETCH FIRST 30 ROWS ONLY`, muc ? { muc } : {});
  const total = counts.reduce((s, c) => s + c.N, 0);
  const tile = (val, label, c) => `<a href="/canh-bao${val ? `?muc=${val}` : ""}" class="${val ? "" : "all"}" style="${val ? `border-top-color:${SEV_COLOR[val]}` : ""}"${val === muc ? ' aria-current="true"' : ""}><b>${num(c)}</b><span>${label}</span></a>`;
  return page("canh-bao", "Cảnh báo", `<h1>Cảnh báo bảo mật</h1>
    
    <nav class="sev-tiles" aria-label="Lọc theo mức độ">${tile("", "Tất cả", total)}${Object.keys(SEVERITY).map(s => tile(s, SEVERITY[s], n(s))).join("")}</nav>
    <div class="grid g2">
      <section class="card"><h2>Loại tấn công hay gặp</h2>${hbars(types.map(t => { const s = (EVENT[t.EVENT_TYPE] || [])[2] || "LOW"; return { label: eventName(t.EVENT_TYPE), parts: [[t.N, { CRITICAL: "bad", HIGH: "warn", MEDIUM: "info", LOW: "mute" }[s]]], right: `<b>${num(t.N)}</b>` }; }), "Không có cảnh báo nào.")}</section>
      <section class="card"><h2>Các loại cảnh báo nghĩa là gì?</h2>${Object.keys(EVENT).filter(k => !["OTHER", "FORBIDDEN"].includes(k)).map(k => `<details><summary>${esc(EVENT[k][0])} ${sevBadge(EVENT[k][2])}</summary><p>${esc(EVENT[k][1])}</p></details>`).join("")}</section>
    </div>
    <section class="card section"><h2>${muc ? `Cảnh báo mức ${esc(SEVERITY[muc])}` : "Tất cả cảnh báo"}</h2>${table(eventCols, rows, "Không có cảnh báo nào ở mức này.", r => "s-" + r.SEVERITY)}${rows.length === 30 ? `<p class="hint">Đang hiển thị 30 cảnh báo đầu tiên.</p>` : ""}</section>`);
}

async function logTab(u) {
  const qApp = u.searchParams.get("app") || "", qKq = u.searchParams.get("kq") || "", ip = (u.searchParams.get("ip") || "").trim().slice(0, 45);
  const qType = u.searchParams.get("doituong") || "", action = (u.searchParams.get("nghiepvu") || "").slice(0, 30), sens = u.searchParams.get("nhaycam") === "Y" ? "Y" : "";
  const utype = Object.hasOwn(USER_TYPE, qType) ? qType : "";
  const app = Object.hasOwn(APP_INFO, qApp) ? qApp : "", kq = ["ok", "loi"].includes(qKq) ? qKq : "";
  const where = [], binds = {};
  if (app) { where.push("app_code = :app"); binds.app = app; }
  if (ip) { where.push("ip_address = :ip"); binds.ip = ip; }
  if (kq) where.push(kq === "loi" ? "status_code >= 400" : "status_code < 400");
  if (utype === "KHACH") where.push("username IS NULL");
  else if (utype) { where.push("user_type = :utype"); binds.utype = utype; }
  if (action) { where.push("action_code = :action"); binds.action = action; }
  if (sens) where.push("is_sensitive = 'Y'");
  const [rows, days, status, ips, actions] = await Promise.all([
    readView(`SELECT accessed_at, app_code, username, user_type, action_name, is_sensitive, ip_address, http_method, request_path, status_code FROM v_access_logs_7d ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY accessed_at DESC FETCH FIRST 50 ROWS ONLY`, binds),
    readView(DAYS_SQL),
    readView(`SELECT status_group AS g, SUM(requests) AS r FROM v_status_24h GROUP BY status_group ORDER BY 1`),
    readView(`SELECT ip_address, requests, errors, last_seen, is_blocked FROM v_top_ips_7d ORDER BY requests DESC FETCH FIRST 8 ROWS ONLY`),
    readView(`SELECT action_code, action_name FROM v_action_7d ORDER BY action_name`),
  ]);
  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  const st = g => (status.find(s => s.G === g) || { R: 0 }).R, st24 = status.reduce((s, x) => s + x.R, 0);
  return page("nhat-ky", "Nhật ký", `<h1>Nhật ký truy cập</h1>
    
    <div class="grid g32">
      <section class="card"><h2>Lượt truy cập 7 ngày qua</h2>${trafficChart(days)}</section>
      <section class="card"><h2>Kết quả trong 24 giờ qua</h2>${donut(Object.keys(STATUS_GROUP).map(g => [st(g), TONE_COLOR[STATUS_GROUP[g][1]], STATUS_GROUP[g][0]]), num(st24), "lượt / 24 giờ")}</section>
    </div>
    <section class="card section"><h2>Từng lượt truy cập</h2>
      <form class="filters" method="get" action="/nhat-ky">
        <label>Ứng dụng<select name="app">${opt("", "Tất cả ứng dụng", app)}${Object.keys(APP_INFO).map(k => opt(k, APP_INFO[k][0], app)).join("")}</select></label>
        <label>Kết quả<select name="kq">${opt("", "Tất cả kết quả", kq)}${opt("ok", "Thành công", kq)}${opt("loi", "Có lỗi", kq)}</select></label>
        <label>Đối tượng<select name="doituong">${opt("", "Tất cả đối tượng", utype)}${Object.keys(USER_TYPE).map(k => opt(k, USER_TYPE[k], utype)).join("")}</select></label>
        <label>Nghiệp vụ<select name="nghiepvu">${opt("", "Tất cả nghiệp vụ", action)}${actions.map(a => opt(a.ACTION_CODE, a.ACTION_NAME, action)).join("")}</select></label>
        <label>Thao tác nhạy cảm<select name="nhaycam">${opt("", "Tất cả", sens)}${opt("Y", "Chỉ nhạy cảm", sens)}</select></label>
        <label>Địa chỉ IP<input name="ip" value="${esc(ip)}" placeholder="Ví dụ: 10.0.1.15"></label>
        <button class="btn">Lọc nhật ký</button>
      </form>
      ${table([
        ["Thời điểm", r => `<span class="nowrap">${esc(fmtTime(r.ACCESSED_AT))}</span>`],
        ["Ứng dụng", r => appName(r.APP_CODE)],
        ["Người dùng", r => r.USERNAME ? `${esc(r.USERNAME)}<span class="sub-t">${esc(USER_TYPE[r.USER_TYPE] || "")}</span>` : `<span class="anon">Khách</span>`],
        ["IP", r => `<span class="mono nowrap">${esc(r.IP_ADDRESS)}</span>`],
        ["Thao tác", r => `<b>${esc(r.ACTION_NAME || "Truy cập khác")}</b> ${r.IS_SENSITIVE === "Y" ? `<span class="badge b-HIGH">Nhạy cảm</span>` : ""}<span class="sub-t path">${esc(r.HTTP_METHOD)} ${esc(r.REQUEST_PATH)}</span>`],
        ["Kết quả", r => statusBadge(r.STATUS_CODE)],
      ], rows, "Không có lượt truy cập nào khớp bộ lọc trong 7 ngày qua.", r => "t-" + statusTone(r.STATUS_CODE))}
      <p class="hint">Hiển thị tối đa 50 dòng mới nhất trong 7 ngày. ${where.length ? `<a href="/nhat-ky">Bỏ lọc</a>` : ""}</p>
    </section>
    <section class="card section"><h2>Địa chỉ IP truy cập nhiều nhất (7 ngày)</h2>${hbars(ips.map(r => ({
      label: `<a class="mono" href="/nhat-ky?ip=${encodeURIComponent(r.IP_ADDRESS)}">${esc(r.IP_ADDRESS)}</a> ${r.IS_BLOCKED ? `<span class="badge b-bad">Đang bị chặn</span>` : ""}`,
      parts: [[r.REQUESTS - r.ERRORS, "c-navy"], [r.ERRORS, "bad"]], right: `<b>${num(r.REQUESTS)}</b> lượt`,
    })))}</section>`);
}

function timeline(periods) {
  if (!periods.length) return `<p class="hint">Chưa có đợt học vụ nào.</p>`;
  const now = Date.now(), day = 864e5;
  const t0 = Math.min(now, ...periods.map(p => +p.STARTS_AT)) - day, t1 = Math.max(now, ...periods.map(p => +p.ENDS_AT)) + day;
  const x = t => (t - t0) / (t1 - t0) * 100;
  const state = p => +p.STARTS_AT > now ? "Sắp tới" : +p.ENDS_AT < now ? "Đã qua" : "Đang diễn ra";
  return `<div class="tl"><div class="tl-row tl-axis"><div class="tl-l"></div><div class="tl-track"><span class="tl-tick" style="left:0">${esc(fmtDay(new Date(t0)))}</span><span class="tl-tick now" style="left:${x(now).toFixed(2)}%">Hôm nay</span><span class="tl-tick" style="right:0">${esc(fmtDay(new Date(t1)))}</span></div><div></div></div>
    ${periods.map(p => `<div class="tl-row"><div class="tl-l"><b>${esc(p.PERIOD_NAME)}</b><span>${esc(fmtDay(p.STARTS_AT))} đến ${esc(fmtDay(p.ENDS_AT))} · ${state(p)}</span></div><div class="tl-track"><span class="tl-now" style="left:${x(now).toFixed(2)}%"></span><div class="tl-bar p-${esc(p.PERIOD_TYPE)}" style="left:${x(+p.STARTS_AT).toFixed(2)}%;width:${(x(+p.ENDS_AT) - x(+p.STARTS_AT)).toFixed(2)}%" title="${esc(PERIOD_TYPE[p.PERIOD_TYPE] || "")}"></div></div><div class="tl-v">${num(p.REQUESTS_PER_DAY)}<span>lượt/ngày</span></div></div>`).join("")}</div>
    ${legend(Object.keys(PERIOD_TYPE).map(k => ["p-" + k, PERIOD_TYPE[k]]).concat([["c-bad", "Hôm nay (đường đứt)"]]))}`;
}

async function academicTab() {
  const [periods, groups, actions] = await Promise.all([
    readView(`SELECT period_name, period_type, semester, starts_at, ends_at, requests, requests_per_day, errors FROM v_period_traffic ORDER BY starts_at`),
    readView(`SELECT user_type, dept_name, requests, sensitive_requests, errors FROM v_user_group_7d ORDER BY requests DESC`),
    readView(`SELECT action_name, is_sensitive, requests, errors, users FROM v_action_7d ORDER BY is_sensitive DESC, requests DESC`),
  ]);
  return page("hoc-vu", "Học vụ", `<h1>Hoạt động theo lịch học vụ</h1>
    
    <section class="card section"><h2>Lịch các đợt học vụ và lưu lượng</h2>${timeline(periods)}</section>
    <div class="grid g2">
      <section class="card"><h2>Theo đối tượng và đơn vị (7 ngày)</h2>${hbars(groups.map(r => ({
        label: `<b>${esc(USER_TYPE[r.USER_TYPE] || r.USER_TYPE)}</b><span class="sub-t">${esc(r.DEPT_NAME)}</span>`,
        parts: [[r.REQUESTS - r.SENSITIVE_REQUESTS, "c-navy"], [r.SENSITIVE_REQUESTS, "warn"]], right: `<b>${num(r.REQUESTS)}</b> lượt`,
      })))}${legend([["c-navy", "Thao tác thường"], ["c-warn", "Thao tác nhạy cảm"]])}</section>
      <section class="card"><h2>Theo nghiệp vụ (7 ngày)</h2>${hbars(actions.map(r => ({
        label: `${r.IS_SENSITIVE === "Y" ? `<span style="color:var(--amber)">${icon(I.lock, 14)}</span> ` : ""}${esc(r.ACTION_NAME)}`,
        parts: [[r.REQUESTS, r.IS_SENSITIVE === "Y" ? "warn" : "c-navy"]], right: `<b>${num(r.REQUESTS)}</b> · ${num(r.USERS)} người`,
      })))}<p class="hint"><a href="/nhat-ky?nhaycam=Y">Xem từng lượt thao tác nhạy cảm →</a></p></section>
    </div>`);
}

async function backupTab() {
  const rows = await readView(`SELECT backup_type, last_success, last_failure, total_runs, failed_runs, total_mb, health FROM v_backup_status`);
  rows.sort((a, b) => Object.keys(BACKUP).indexOf(a.BACKUP_TYPE) - Object.keys(BACKUP).indexOf(b.BACKUP_TYPE));
  const peaks = await readView(`SELECT period_name, starts_at, last_backup, readiness FROM v_period_backup ORDER BY starts_at`);
  const day = 864e5, today = todayIdx();
  const win = p => { const s = +p.STARTS_AT, a = s - 7 * day, x = t => Math.min(100, Math.max(0, (t - a) / (7 * day) * 100)); const b = p.LAST_BACKUP ? +p.LAST_BACKUP : null;
    return `<div class="win" role="img" aria-label="Bản sao lưu gần nhất ${esc(fmtTime(p.LAST_BACKUP))}, đợt bắt đầu ${esc(fmtTime(p.STARTS_AT))}"><div class="base"></div><div class="zone" style="left:${x(s - 3 * day)}%;right:0"></div>${b ? `<div class="mk bk${x(b) < 20 ? " lft" : x(b) > 80 ? " rgt" : ""}" style="left:${x(b).toFixed(1)}%"><span>${b < a ? "← " : ""}Sao lưu ${esc(fmtDay(p.LAST_BACKUP))}</span></div>` : ""}<div class="mk st" style="left:100%"><span>Bắt đầu ${esc(fmtDay(p.STARTS_AT))}</span></div></div>`; };
  const jobs = i => (i === 0 ? `<span class="job full">01:00 Toàn bộ (RMAN)</span>` : `<span class="job inc">01:00 Tăng dần (RMAN)</span>`) + `<span class="job exp">02:00 Xuất dữ liệu</span>`;
  return page("sao-luu", "Sao lưu bảo mật", `<h1>Sao lưu bảo mật</h1>
    
    <div class="notice info"><span>Chỉ “Xuất dữ liệu” là chạy thật; các dòng RMAN là dữ liệu mẫu.</span></div>
    <div class="grid g3">${rows.map(r => { const [name, note] = BACKUP[r.BACKUP_TYPE] || [r.BACKUP_TYPE, ""]; const ok = r.HEALTH === "OK"; return `<section class="card bk"><h2><span class="status-dot" style="background:${ok ? "#2e7d32" : "#d08a1e"}"></span>${esc(name)}</h2><p class="cap" style="margin:0">${esc(note)}</p><div class="big">${esc(relTime(r.LAST_SUCCESS))}</div><p class="cap">${ok ? `<span class="badge b-ok">Đúng hạn</span>` : `<span class="badge b-warn">Quá 24 giờ chưa chạy</span>`}</p>
      <div class="kv"><span>Thành công gần nhất</span><span>${esc(fmtTime(r.LAST_SUCCESS))}</span></div><div class="kv"><span>Số lần chạy</span><span>${num(r.TOTAL_RUNS)} (lỗi ${num(r.FAILED_RUNS)})</span></div><div class="kv"><span>Dung lượng</span><span>${r.TOTAL_MB == null ? "—" : num(r.TOTAL_MB) + " MB"}</span></div></section>`; }).join("") || `<p class="hint">Chưa có bản sao lưu nào.</p>`}</div>
    <section class="card section"><h2>Sẵn sàng trước đợt cao điểm</h2>${peaks.length ? peaks.map(p => `<div style="margin-bottom:8px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><b>${esc(p.PERIOD_NAME)}</b>${p.READINESS === "READY" ? `<span class="badge b-ok">Sẵn sàng</span>` : `<span class="badge b-warn">Cần sao lưu</span>`}</div><span class="cap">Bắt đầu ${esc(relTime(p.STARTS_AT))} (${esc(fmtTime(p.STARTS_AT))}). Bản gần nhất: ${esc(fmtTime(p.LAST_BACKUP))}.</span>${win(p)}</div>`).join("") : `<p class="hint">Không có đợt cao điểm nào trong 14 ngày tới.</p>`}</section>
    <section class="card section"><h2>Lịch sao lưu trong tuần</h2><div class="week">${WEEKDAY.map((d, i) => `<div class="day${i === today ? " today" : ""}"><b>${d}</b>${jobs(i)}</div>`).join("")}</div></section>
    <section class="card section"><h2>Quy tắc xoá nhật ký cũ</h2><div class="decide">
      <div>Yêu cầu xoá nhật ký cũ hơn N ngày</div>
      <div>Đã có bản FULL hoặc EXPORT thành công mới hơn mốc xoá chưa?</div>
      <div><span class="yes">Có: cho xoá</span><br><span class="no">Chưa: từ chối, báo lỗi ORA-20003</span></div>
    </div></section>`);
}

async function route(req, body, ip) {
  const u = new URL(req.url, "http://x");
  const path = u.pathname.replace(/\/+$/, "") || "/";
  const done = (status, intro, user, kind, q = "") => ({ status, user, render: async logId => tryTab(ip, q, await resultPanel(ip, logId, intro, kind)) });
  if (path === "/admin" || path.startsWith("/admin/")) return cms.handle(req, u, path, body, ip);
  if (!u.searchParams.has("tn")) { const c = await crm.handle(req, u, path, body, ip); if (c) return c; }
  if (path === "/" || path === "/dashboard") return { status: 200, html: await overviewTab() };
  if (path === "/thu-nghiem") return { status: 200, html: tryTab(ip) };
  if (path === "/canh-bao") return { status: 200, html: await alertsTab(u) };
  if (path === "/nhat-ky" || path === "/luu-luong") return { status: 200, html: await logTab(u) };
  if (path === "/hoc-vu") return { status: 200, html: await academicTab() };
  if (path === "/sao-luu") return { status: 200, html: await backupTab() };
  if (path === "/grades/update" && req.method === "POST") return done(200, "Bạn vừa đóng vai giảng viên <b>giangdn</b> sửa điểm.", "giangdn");
  if (path === "/grades" || path === "/grades/update") return done(200, "Bạn vừa đóng vai sinh viên <b>sv2025002</b> xem bảng điểm.", "sv2025002");
  if (path === "/tuition") return done(200, "Bạn vừa đóng vai sinh viên <b>sv2025002</b> xem học phí.", "sv2025002");
  if (path.startsWith("/download/")) return done(200, `Bạn vừa tải tệp <b>${esc(safeDecode(path.slice(10)).slice(0, 80))}</b> từ thư viện số.`, "sv2025002", "download");
  if (path === "/login") {
    if (req.method === "GET") return { status: 200, html: tryTab(ip) };
    const p = new URLSearchParams(body); const usr = (p.get("username") || "").slice(0, 50);
    if (Object.hasOwn(DEMO_ACCOUNTS, usr) && DEMO_ACCOUNTS[usr] === p.get("password"))
      return done(200, `Bạn vừa đăng nhập đúng bằng tài khoản <b>${esc(usr)}</b>.`, usr, "login");
    return done(401, `Bạn vừa đăng nhập sai với tài khoản <b>${esc(usr)}</b>. Trang trả mã 401.`, usr, "login");
  }
  if (path === "/search") {
    const q = (u.searchParams.get("q") || "").slice(0, 200);
    return done(200, `Bạn vừa tìm kiếm “<b>${esc(q)}</b>”. Trang demo không có dữ liệu để trả kết quả, nhưng chuỗi tìm kiếm đã nằm trong nhật ký.`, null, null, q);
  }
  return { status: 404, html: page("tong-quan", "Không tìm thấy", `<h1>Không tìm thấy trang</h1><p class="lead">Đường dẫn này không tồn tại. <a href="/">Về trang Tổng quan</a></p>`) };
}

async function blockedPage(ip) {
  let ev = [];
  try { ev = await readView(`SELECT event_type, severity, detected_at FROM v_open_security_events WHERE source_ip = :ip AND event_type IN ('BRUTE_FORCE','BLOCKED_IP') ORDER BY detected_at DESC FETCH FIRST 3 ROWS ONLY`, { ip }); } catch (e) { console.error(e.message); }
  return page(null, "IP bị chặn", `<section class="card blocked"><span class="ic red">${icon(I.ban, 28)}</span><h1>Địa chỉ IP của bạn đang bị chặn</h1>
    <p class="lead">IP <span class="mono">${esc(ip)}</span> bị chặn do hành vi bất thường, ví dụ đăng nhập sai 5 lần trong 5 phút. Chặn tự động hết hạn sau 30 phút. Lượt truy cập này vẫn được ghi vào nhật ký với sự kiện “IP bị chặn vẫn truy cập”.</p>
    ${ev.length ? `<h2>Sự kiện liên quan</h2>${table([["Mức độ", r => sevBadge(r.SEVERITY)], ["Sự kiện", r => `<b>${eventName(r.EVENT_TYPE)}</b>`], ["Thời điểm", r => esc(fmtTime(r.DETECTED_AT, true))]], ev, "", r => "s-" + r.SEVERITY)}` : ""}
    <details><summary>Gỡ chặn khi chạy demo (quản trị viên, user weblog)</summary><pre>DELETE FROM ip_blacklist WHERE ip_address = '${esc(ip)}';
UPDATE app_users SET status = 'ACTIVE' WHERE username = 'hainv';
COMMIT;</pre></details></section>`);
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  let body = ""; for await (const c of req) if (body.length < 10000) body += c;
  const errorPage = () => page("tong-quan", "Lỗi", `<h1>Hệ thống đang gặp lỗi</h1><p class="lead">Vui lòng thử lại sau ít phút.</p>`);
  let r = { status: 500, html: errorPage() };
  const ip = clientIp(req);
  try {
    // Khu /admin khong bi chan theo IP de quan tri vien con vao go chan; luot truy cap van duoc ghi
    const admin = /^\/admin(\/|$)/.test(req.url);
    r = !admin && await isBlocked(ip) ? { status: 403, html: await blockedPage(ip) } : await route(req, body, ip);
  } catch (e) { console.error(e.message); }
  let logId = null;
  try { logId = (await logAccess(req, r.status, Date.now() - t0, r.user)).log_id; res.setHeader("X-Log-Id", String(logId)); }
  catch (e) { console.error("log fail:", e.message); }
  // Phan hoi dang tep (vd. tai ban dump): r.pipe(res) tu ghi noi dung
  if (r.pipe) { res.writeHead(r.status, r.headers || {}); return r.pipe(res); }
  let html = r.html;
  if (r.render) { try { html = await r.render(logId); } catch (e) { console.error(e.message); html = errorPage(); } }
  res.writeHead(r.status, { "Content-Type": "text/html; charset=utf-8", ...(r.headers || {}) }); res.end(html);
});

const ctx = { esc, fmtTime, fmtDay, num, relTime, icon, I, table, sevBadge, eventName, statusBadge, statusTone, columns, legend, donut, hbars, meter, resultPanel, readView,
  SEVERITY, SEV_COLOR, EVENT, USER_TYPE, PERIOD_TYPE, BACKUP, CSS, DEMO_ACCOUNTS, oracledb, CONNECT, session, safeDecode, TZ };
const cms = require("./cms")(ctx), crm = require("./crm")(ctx);

(async () => {
  await cms.init();
  poolApp = await oracledb.createPool({ user: "u_webapp", password: "App#Weblog2025", connectString: CONNECT, poolMin: 1, poolMax: 4 });
  poolAuditor = await oracledb.createPool({ user: "u_auditor", password: "Audit#Weblog2025", connectString: CONNECT, poolMin: 1, poolMax: 3 });
  const HOST = process.env.HOST || "127.0.0.1", PORT = Number(process.env.PORT || 3000);
  server.listen(PORT, HOST, () => console.log(`Web demo: http://${HOST}:${PORT}`));
})().catch(e => { console.error(e); process.exit(1); });
