const net = require("net");
const os = require("os");
const fs = require("fs");
const { execFile, spawn } = require("child_process");

// Tep dump Data Pump nam trong container Oracle (thu muc WEBLOG_BACKUP_DIR), doc qua `docker exec`
const ORA_CONTAINER = process.env.ORACLE_CONTAINER || "oracle-xe";
const BK_DIR = "/backup/haui_weblog";
const EXPDP_SCRIPT = process.env.EXPDP_SCRIPT || os.homedir() + "/sql/07_expdp_schema.sh";
const DUMP_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}\.(dmp|log)$/;
const run = (args, opts = {}) => new Promise((ok, no) => execFile("docker", args, { maxBuffer: 4 << 20, ...opts }, (e, out, err) => e ? no(Object.assign(e, { out, err })) : ok(out)));
async function listDumps() {
  try {
    const out = await run(["exec", ORA_CONTAINER, "find", BK_DIR, "-maxdepth", "1", "-type", "f", "-printf", "%f\t%s\t%T@\n"], { timeout: 15000 });
    return out.split("\n").filter(Boolean).map(l => { const [name, size, t] = l.split("\t"); return { name, size: Number(size), time: new Date(Number(t) * 1000) }; })
      .filter(f => DUMP_NAME.test(f.name)).sort((a, b) => b.time - a.time);
  } catch (e) { console.error("listDumps:", e.message); return null; }
}
// Chi mot lan xuat chay cung luc; ket qua lan gan nhat hien tren trang Sao luu
const exportJob = { running: false, by: null, startedAt: null, last: null };
function startExport(by) {
  exportJob.running = true; exportJob.by = by; exportJob.startedAt = new Date();
  let script;
  try { script = fs.readFileSync(EXPDP_SCRIPT); } catch (e) { exportJob.running = false; throw new Error(`Không đọc được script xuất ${EXPDP_SCRIPT}`); }
  const p = spawn("docker", ["exec", "-i", ORA_CONTAINER, "bash", "-s"], { stdio: ["pipe", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", d => { out = (out + d).slice(-20000); }); p.stderr.on("data", d => { out = (out + d).slice(-20000); });
  const timer = setTimeout(() => p.kill("SIGKILL"), 10 * 60 * 1000);
  p.on("close", code => {
    clearTimeout(timer);
    const line = (out.match(/Backup (SUCCESS|FAILED) -> \S+ \([^)]*\)/) || [])[0];
    exportJob.last = { ok: code === 0 && /SUCCESS/.test(line || ""), msg: line || `Script kết thúc với mã ${code}`, at: new Date(), by };
    exportJob.running = false;
  });
  p.on("error", e => { clearTimeout(timer); exportJob.last = { ok: false, msg: e.message, at: new Date(), by }; exportJob.running = false; });
  p.stdin.end(script);
}

module.exports = function (x) {
  const { esc, fmtTime, fmtDay, num, relTime, icon, I, table, sevBadge, eventName, statusBadge, statusTone, columns, legend, SEVERITY, SEV_COLOR, EVENT, USER_TYPE, PERIOD_TYPE, BACKUP, CSS, oracledb, CONNECT, session, TZ } = x;
  const ACCOUNTS = { admin: process.env.CMS_PASS_ADMIN || "admin@2026", secops: process.env.CMS_PASS_SECOPS || "secops@2026" };
  const SHOW_HINT = !process.env.CMS_PASS_ADMIN;
  const ROLE = { ADMIN: ["Quản trị hệ thống", "U_ADMIN"], SECURITY: ["Chuyên viên an toàn thông tin", "U_SECURITY"] };
  const STATUS = { ACTIVE: ["Hoạt động", "ok"], LOCKED: ["Bị khoá", "bad"], DISABLED: ["Vô hiệu", "mute"] };
  const pools = {};

  async function init() {
    pools.ADMIN = await oracledb.createPool({ user: "u_admin", password: "Admin#Weblog2025", connectString: CONNECT, poolMin: 0, poolMax: 3 });
    pools.SECURITY = await oracledb.createPool({ user: "u_security", password: "Sec#Weblog2025", connectString: CONNECT, poolMin: 0, poolMax: 3 });
  }
  async function q(role, sql, binds = {}) {
    const conn = await pools[role].getConnection();
    try { return await conn.execute(sql, binds, { autoCommit: true }); } finally { await conn.close(); }
  }
  const rows = async (s, sql, b) => (await q(s.role, sql, b)).rows;

  const ORA = {
    "ORA-01031": "Vai trò hiện tại không có quyền thao tác này, Oracle từ chối.", "PLS-00201": "Vai trò hiện tại không được gọi thủ tục này, Oracle từ chối.",
    "ORA-00942": "Vai trò hiện tại không được đọc bảng này.", "ORA-00001": "Giá trị bị trùng với bản ghi đã có (ràng buộc UNIQUE).",
    "ORA-02290": "Giá trị không hợp lệ (ràng buộc CHECK).", "ORA-02291": "Giá trị tham chiếu không tồn tại (khoá ngoại).",
    "ORA-02292": "Bản ghi đang được bản ghi khác tham chiếu.", "ORA-01400": "Thiếu giá trị bắt buộc.", "ORA-12899": "Giá trị quá dài so với cột.",
  };
  function oraMsg(e) {
    const m = e.message || String(e), codes = m.match(/(ORA|PLS)-\d{5}/g) || [];
    const code = codes.find(c => ORA[c]) || codes.find(c => /^ORA-20\d{3}$/.test(c)) || codes[0] || "";
    const line = m.split("\n").find(l => l.startsWith(code)) || m;
    return `${ORA[code] || (/^ORA-20/.test(code) ? "Thủ tục trong CSDL từ chối:" : "Oracle báo lỗi:")} <span class="mono">${esc(line.slice(0, 220))}</span>`;
  }
  async function act(s, back, okMsg, fn) {
    try { const m = await fn(); s.flash = ["ok", typeof m === "string" ? m : okMsg]; } catch (e) { s.flash = ["bad", oraMsg(e)]; }
    return { status: 303, headers: { Location: back }, html: "", user: s.user };
  }
  const redirect = (s, to) => ({ status: 303, headers: { Location: to }, html: "", user: s && s.user });

  const CMS_CSS = `.cms{display:grid;grid-template-columns:236px 1fr;min-height:100vh}.side{background:#14263f;color:#c9d6e8;padding:18px 12px}.side .logo{color:#fff;font-weight:700;font-size:17px;padding:0 10px}.side .role{font-size:12px;padding:2px 10px 14px;color:#9fb3cc}.side a{display:flex;align-items:center;gap:10px;color:#c9d6e8;text-decoration:none;padding:9px 10px;border-radius:8px;font-weight:600;font-size:15px}.side a:hover{background:rgba(255,255,255,.08);color:#fff}.side a[aria-current=page]{background:#fff;color:#14263f}.side .sep{border-top:1px solid rgba(255,255,255,.14);margin:12px 0}
.cms-main{min-width:0}.cms-top{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 24px;background:#fff;border-bottom:1px solid var(--line)}.cms-top>b{font-size:18px;color:var(--navy)}.cms-body{padding:22px 24px 32px;max-width:1260px}.who{display:flex;align-items:center;gap:10px;font-size:14px}.who form{margin:0}.avatar{width:36px;height:36px;border-radius:50%;background:var(--navy);color:#fff;display:grid;place-items:center;font-weight:700;flex:none}.avatar.big{width:64px;height:64px;font-size:26px}
.btn.sm{min-height:34px;padding:0 12px;font-size:14px;width:auto;white-space:nowrap}.btn.danger{background:#b23a48}.btn.danger:hover{background:#8f1d2b}.btn.ok{background:#2e7d32}.btn.ok:hover{background:#1f6b2a}.btn.ghost{background:#fff;color:var(--navy);border:1px solid var(--line)}.row-act{display:flex;gap:6px;flex-wrap:wrap}.row-act form{margin:0}
.form-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;align-items:end}.form-grid label{margin:0}.form-grid .btn{width:auto}
.profile{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.profile h2{font-size:22px;margin:0}.profile .meta{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;color:var(--muted);margin-top:4px}.profile .acts{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}.profile .acts form{margin:0}
.diff{font-size:13px;line-height:1.5}.diff .k{color:var(--muted)}.diff del{color:var(--red)}.diff ins{color:var(--green);text-decoration:none;font-weight:600}.todo li{margin-bottom:8px}.todo{padding-left:18px;margin:0}
@media(max-width:900px){.cms{grid-template-columns:1fr}.side{display:flex;flex-wrap:wrap;gap:4px;padding:10px}.side .logo,.side .role{width:100%}.side .role{padding-bottom:6px}.side a{padding:7px 9px;font-size:13px}.side .sep{display:none}.cms-top{padding:10px 14px}.cms-body{padding:16px 14px}}`;
  const MENU = [["", "Tổng quan", I.grid], ["users", "Người dùng", I.users], ["ips", "Lịch sử IP", I.monitor], ["events", "Cảnh báo", I.alert], ["backups", "Sao lưu", I.db], ["periods", "Đợt học vụ", I.cap], ["audit", "Vết kiểm toán", I.list], ["catalog", "Danh mục", I.archive]];
  const head = title => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Quản trị CMS</title><link rel="icon" href="data:,"><style>${CSS}${CMS_CSS}</style></head>`;
  function shell(s, active, title, body) {
    const f = s.flash; s.flash = null;
    return `${head(title)}<body><div class="cms"><nav class="side" aria-label="Quản trị"><div class="logo">Quản trị CMS</div><div class="role">&nbsp;</div>
      ${MENU.map(([k, l, ic]) => `<a href="/admin${k ? "/" + k : ""}"${k === active ? ' aria-current="page"' : ""}>${icon(ic)}${l}</a>`).join("")}
      <div class="sep"></div><a href="/">${icon(I.grid)}Trang giám sát</a><a href="/crm">${icon(I.users)}Cổng CRM</a></nav>
      <div class="cms-main"><header class="cms-top"><b>${esc(title)}</b><div class="who"><span class="avatar">${esc(s.user[0].toUpperCase())}</span><span><b>${esc(s.name)}</b><span class="sub-t">${esc(ROLE[s.role][0])} · Oracle: ${ROLE[s.role][1]}</span></span><form method="post" action="/admin/logout"><button class="btn ghost sm">Đăng xuất</button></form></div></header>
      <main class="cms-body">${f ? `<div class="notice ${f[0]}"><span>${f[1]}</span></div>` : ""}${body}</main></div></div></body></html>`;
  }
  const loginPage = (msg = "") => `${head("Đăng nhập")}<body><main style="max-width:460px;margin:48px auto;padding:0 16px"><section class="card"><span class="ic">${icon(I.lock, 22)}</span><h1 style="margin-top:10px">Đăng nhập quản trị</h1>
    ${msg}
    <form method="post" action="/admin/login"><label>Tài khoản<input name="username" required autocomplete="username"></label><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label><button class="btn">Đăng nhập</button></form>
    ${SHOW_HINT ? `<p class="hint">Trên máy cục bộ: <b>admin</b> / admin@2026 (quản trị), <b>secops</b> / secops@2026 (an toàn thông tin).</p>` : ""}
    <p class="hint"><a href="/">← Về trang giám sát</a></p></section></main></body></html>`;

  const stBadge = st => { const [l, t] = STATUS[st] || [st, "mute"]; return `<span class="badge b-${t}">${esc(l)}</span>`; };
  const kpi = (ic, tone, k, v, n, href) => `<${href ? `a href="${href}"` : "div"} class="card kpi"><span class="ic ${tone}">${icon(ic, 22)}</span><div><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div></${href ? "a" : "div"}>`;
  const post = (action, label, cls = "btn sm", extra = "") => `<form method="post" action="${esc(action)}">${extra}<button class="${cls}">${label}</button></form>`;
  const ipLink = ip => `<a class="mono" href="/admin/ips/${encodeURIComponent(ip)}">${esc(ip)}</a>`;
  const userLink = (id, name) => id ? `<a href="/admin/users/${id}">${esc(name)}</a>` : `<span class="anon">Khách</span>`;
  const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur ?? "") ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const dayChart = (days, aria, a, b) => columns(days.map((d, i) => ({ label: (days.length - 1 - i) % 2 ? "" : fmtDay(d.DT), parts: [[d.N - d.X, "c-navy", a], [d.X, b === "Nhạy cảm" ? "c-warn" : "c-bad", b]] })), aria) + legend([["c-navy", a], [b === "Nhạy cảm" ? "c-warn" : "c-bad", b]]);
  const vnLocal = d => d instanceof Date ? d.toLocaleString("sv-SE", { timeZone: TZ }).slice(0, 16).replace(" ", "T") : "";
  const fromLocal = v => { const d = new Date(`${v}:00+07:00`); if (isNaN(d)) throw new Error("ORA-01400: thời gian không hợp lệ"); return d; };
  function diff(op, oldV, newV) {
    const parse = v => { try { return v ? JSON.parse(v) : null; } catch { return v; } };
    const o = parse(oldV), n = parse(newV);
    if (typeof o === "object" && typeof n === "object" && o && n) {
      const keys = Object.keys(n).filter(k => JSON.stringify(o[k]) !== JSON.stringify(n[k]));
      return keys.length ? keys.map(k => `<div><span class="k">${esc(k)}:</span> <del>${esc(o[k] ?? "—")}</del> → <ins>${esc(n[k] ?? "—")}</ins></div>`).join("") : `<span class="k">không đổi trường nào</span>`;
    }
    const v = n ?? o; if (v == null) return "";
    return typeof v === "object" ? Object.entries(v).slice(0, 5).map(([k, val]) => `<div><span class="k">${esc(k)}:</span> ${esc(val)}</div>`).join("") : `<div>${op === "DELETE" ? `<del>${esc(v)}</del>` : `<ins>${esc(v)}</ins>`}</div>`;
  }
  const auditCols = [
    ["Thời điểm", r => `<span class="nowrap">${esc(fmtTime(r.CHANGED_AT, true))}</span>`],
    ["Bảng", r => `<span class="mono">${esc(r.TABLE_NAME)}</span>`],
    ["Thao tác", r => `<span class="badge b-${{ INSERT: "ok", UPDATE: "info", DELETE: "bad" }[r.OPERATION] || "mute"}">${esc(r.OPERATION)}</span>`],
    ["Bản ghi", r => r.TABLE_NAME === "APP_USERS" ? `<a href="/admin/users/${encodeURIComponent(r.RECORD_ID)}">#${esc(r.RECORD_ID)}</a>` : r.TABLE_NAME === "IP_BLACKLIST" ? ipLink(r.RECORD_ID) : esc(r.RECORD_ID)],
    ["Thay đổi", r => `<div class="diff">${diff(r.OPERATION, r.OLD_VALUE, r.NEW_VALUE)}</div>`],
    ["Người sửa (Oracle)", r => `<span class="mono">${esc(r.CHANGED_BY)}</span>`],
  ];
  const AUDIT_SQL = `SELECT audit_id, table_name, operation, record_id, old_value, new_value, changed_by, changed_at FROM audit_trail`;
  const evCols = (s, back) => [
    ["Mức độ", r => sevBadge(r.SEVERITY)],
    ["Sự kiện", r => `<b>${eventName(r.EVENT_TYPE)}</b><div class="detail">${esc(r.DESCRIPTION)}</div>`],
    ["IP / người dùng", r => `${r.SOURCE_IP ? ipLink(r.SOURCE_IP) : "—"}<span class="sub-t">${userLink(r.USER_ID, r.USERNAME || "")}</span>`],
    ["Phát hiện", r => `<span class="nowrap">${esc(fmtTime(r.DETECTED_AT))}</span>`],
    ["", r => r.RESOLVED_AT ? `<span class="badge b-ok">Đã xử lý</span><span class="sub-t">${esc(r.RESOLVED_BY)}</span>` : post(`/admin/events/${r.EVENT_ID}/resolve`, "Đánh dấu đã xử lý", "btn ok sm", `<input type="hidden" name="back" value="${esc(back)}">`)],
  ];
  const EV_SQL = `SELECT e.event_id, e.event_type, e.severity, e.source_ip, e.description, e.detected_at, e.resolved_at, e.resolved_by, u.user_id, u.username
    FROM security_events e LEFT JOIN app_users u ON u.user_id = e.user_id`;
  const daysSql = (where, flag) => `SELECT d.dt, COUNT(x.t) AS n, NVL(SUM(x.f), 0) AS x
    FROM (SELECT TRUNC(SYSDATE) - LEVEL + 1 AS dt FROM dual CONNECT BY LEVEL <= 14) d
    LEFT JOIN (SELECT l.accessed_at AS t, ${flag} AS f FROM access_logs l LEFT JOIN business_actions b ON b.action_id = l.action_id
               WHERE ${where} AND l.accessed_at >= TRUNC(SYSDATE) - 13) x ON TRUNC(x.t) = d.dt
    GROUP BY d.dt ORDER BY d.dt`;
  const LOG_SQL = `SELECT l.log_id, l.accessed_at, a.app_code, b.action_name, b.is_sensitive, l.ip_address, l.http_method, l.request_path, l.status_code, u.user_id, u.username
    FROM access_logs l JOIN applications a ON a.app_id = l.app_id LEFT JOIN business_actions b ON b.action_id = l.action_id LEFT JOIN app_users u ON u.user_id = l.user_id`;
  const logCols = showUser => [
    ["Thời điểm", r => `<span class="nowrap">${esc(fmtTime(r.ACCESSED_AT, true))}</span>`],
    showUser ? ["Người dùng", r => userLink(r.USER_ID, r.USERNAME)] : ["IP", r => ipLink(r.IP_ADDRESS)],
    ["Thao tác", r => `<b>${esc(r.ACTION_NAME || "Truy cập khác")}</b> ${r.IS_SENSITIVE === "Y" ? `<span class="badge b-HIGH">Nhạy cảm</span>` : ""}<span class="sub-t path">${esc(r.APP_CODE)} · ${esc(r.HTTP_METHOD)} ${esc(r.REQUEST_PATH)}</span>`],
    ["Kết quả", r => statusBadge(r.STATUS_CODE)],
  ];

  async function dashboard(s) {
    const [[k], todo, bl, aud, ready] = await Promise.all([
      rows(s, `SELECT (SELECT COUNT(*) FROM app_users) AS users, (SELECT COUNT(*) FROM app_users WHERE status = 'LOCKED') AS locked,
        (SELECT COUNT(*) FROM ip_blacklist WHERE blocked_until IS NULL OR blocked_until > SYSTIMESTAMP) AS blocked,
        (SELECT COUNT(*) FROM security_events WHERE resolved_at IS NULL) AS open_ev,
        (SELECT COUNT(*) FROM security_events WHERE resolved_at IS NULL AND severity IN ('HIGH','CRITICAL')) AS open_high,
        (SELECT MAX(finished_at) FROM backup_jobs WHERE status = 'SUCCESS') AS last_bk,
        (SELECT COUNT(*) FROM access_logs WHERE accessed_at >= SYSTIMESTAMP - INTERVAL '1' DAY) AS logs24 FROM dual`),
      rows(s, `SELECT user_id, username, fullname, status FROM app_users WHERE status = 'LOCKED' ORDER BY user_id`),
      rows(s, `SELECT ip_address, reason, blocked_until FROM ip_blacklist WHERE blocked_until IS NULL OR blocked_until > SYSTIMESTAMP ORDER BY blocked_at DESC`),
      rows(s, `${AUDIT_SQL} ORDER BY audit_id DESC FETCH FIRST 6 ROWS ONLY`),
      rows(s, `SELECT period_name, starts_at, readiness FROM v_period_backup WHERE readiness <> 'READY'`),
    ]);
    const items = [
      ...todo.map(u => `<li>Tài khoản ${userLink(u.USER_ID, u.USERNAME)} (${esc(u.FULLNAME)}) đang bị khoá. ${post(`/admin/users/${u.USER_ID}/status`, "Mở khoá", "btn ok sm", '<input type="hidden" name="status" value="ACTIVE"><input type="hidden" name="back" value="/admin">').replace("<form", '<form class="inline" style="display:inline-block"')}</li>`),
      ...bl.map(b => `<li>IP ${ipLink(b.IP_ADDRESS)} đang bị chặn${b.BLOCKED_UNTIL ? ` đến ${esc(fmtTime(b.BLOCKED_UNTIL))}` : " vĩnh viễn"}: ${esc(b.REASON)}</li>`),
      ...ready.map(p => `<li>Đợt <b>${esc(p.PERIOD_NAME)}</b> bắt đầu ${esc(relTime(p.STARTS_AT))} nhưng chưa có bản sao lưu đủ mới. <a href="/admin/backups">Đến Sao lưu →</a></li>`),
      ...(k.OPEN_HIGH ? [`<li>${num(k.OPEN_HIGH)} cảnh báo mức cao hoặc nghiêm trọng chưa xử lý. <a href="/admin/events?muc=HIGH">Xem cảnh báo →</a></li>`] : []),
    ];
    return shell(s, "", "Tổng quan quản trị", `<div class="grid g4">
      ${kpi(I.users, k.LOCKED ? "red" : "green", "Người dùng", num(k.USERS), `${num(k.LOCKED)} tài khoản bị khoá`, "/admin/users")}
      ${kpi(I.ban, k.BLOCKED ? "red" : "green", "IP đang bị chặn", num(k.BLOCKED), `${num(k.LOGS24)} lượt truy cập trong 24 giờ`, "/admin/ips")}
      ${kpi(I.alert, k.OPEN_HIGH ? "red" : "green", "Cảnh báo chưa xử lý", num(k.OPEN_EV), `${num(k.OPEN_HIGH)} mức cao hoặc nghiêm trọng`, "/admin/events")}
      ${kpi(I.db, ready.length ? "amber" : "green", "Sao lưu thành công gần nhất", esc(relTime(k.LAST_BK)), ready.length ? "Có đợt cao điểm cần sao lưu" : "Đủ cho các đợt sắp tới", "/admin/backups")}
    </div>
    <div class="grid"><section class="card"><h2>Việc cần làm</h2>${items.length ? `<ul class="todo">${items.join("")}</ul>` : `<p class="hint">Không có việc nào đang chờ.</p>`}</section></div>
    <section class="card section"><h2>Thay đổi gần đây</h2><p class="cap"><a href="/admin/audit">Xem tất cả →</a></p>${table(auditCols, aud, "Chưa có thay đổi nào.")}</section>`);
  }

  async function usersPage(s, u) {
    const qs = (u.searchParams.get("q") || "").trim().slice(0, 50), st = Object.hasOwn(STATUS, u.searchParams.get("status") || "") ? u.searchParams.get("status") : "";
    const [list, depts] = await Promise.all([
      rows(s, `SELECT u.user_id, u.username, u.fullname, u.email, u.role_name, u.user_type, u.status, u.last_login_at, d.dept_name,
          (SELECT COUNT(*) FROM access_logs l WHERE l.user_id = u.user_id AND l.accessed_at >= SYSTIMESTAMP - INTERVAL '30' DAY) AS req30,
          (SELECT COUNT(*) FROM security_events e WHERE e.user_id = u.user_id AND e.resolved_at IS NULL) AS open_ev
        FROM app_users u LEFT JOIN departments d ON d.dept_id = u.dept_id
        WHERE (:q IS NULL OR LOWER(u.username || ' ' || u.fullname || ' ' || u.email) LIKE '%' || LOWER(:q) || '%') AND (:st IS NULL OR u.status = :st)
        ORDER BY u.user_id`, { q: qs || null, st: st || null }),
      rows(s, `SELECT dept_id, dept_name FROM departments ORDER BY dept_name`),
    ]);
    return shell(s, "users", "Người dùng", `<section class="card section"><h2>Danh sách người dùng</h2>
      <form class="form-grid" method="get" action="/admin/users" style="margin-bottom:14px"><label>Tìm theo tên, tài khoản, email<input name="q" value="${esc(qs)}"></label><label>Trạng thái${sel("status", [["", "Tất cả"], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])], st)}</label><button class="btn">Lọc</button></form>
      ${table([
        ["Người dùng", r => `<a href="/admin/users/${r.USER_ID}"><b>${esc(r.FULLNAME)}</b></a><span class="sub-t">${esc(r.USERNAME)} · ${esc(r.EMAIL)}</span>`],
        ["Đối tượng / vai trò", r => `${esc(USER_TYPE[r.USER_TYPE] || r.USER_TYPE)}<span class="sub-t">${esc(r.ROLE_NAME)}</span>`],
        ["Đơn vị", r => esc(r.DEPT_NAME || "—")],
        ["Trạng thái", r => stBadge(r.STATUS)],
        ["Lượt 30 ngày", r => num(r.REQ30), "r"],
        ["Cảnh báo mở", r => r.OPEN_EV ? `<span class="badge b-warn">${num(r.OPEN_EV)}</span>` : "0", "r"],
        ["Đăng nhập gần nhất", r => `<span class="nowrap">${esc(fmtTime(r.LAST_LOGIN_AT))}</span>`],
        ["", r => post(`/admin/users/${r.USER_ID}/status`, r.STATUS === "LOCKED" ? "Mở khoá" : "Khoá", r.STATUS === "LOCKED" ? "btn ok sm" : "btn danger sm", `<input type="hidden" name="status" value="${r.STATUS === "LOCKED" ? "ACTIVE" : "LOCKED"}"><input type="hidden" name="back" value="/admin/users">`)],
      ], list, "Không có người dùng nào khớp bộ lọc.")}</section>
      <section class="card section"><details><summary>Thêm người dùng mới</summary><form class="form-grid" method="post" action="/admin/users" style="margin-top:12px">
        <label>Tài khoản<input name="username" required maxlength="50"></label><label>Họ tên<input name="fullname" required maxlength="100"></label><label>Email<input name="email" type="email" required maxlength="120"></label>
        <label>Đối tượng${sel("user_type", Object.entries(USER_TYPE).filter(([k]) => k !== "KHACH"), "SINH_VIEN")}</label><label>Vai trò${sel("role_name", [["USER", "USER"], ["SECURITY", "SECURITY"], ["ADMIN", "ADMIN"]], "USER")}</label>
        <label>Đơn vị${sel("dept_id", [["", "(chưa gán)"], ...depts.map(d => [d.DEPT_ID, d.DEPT_NAME])], "")}</label><button class="btn">Thêm</button></form></details></section>`);
  }

  async function userPage(s, id) {
    const [[usr], [k], days, logs, ev, aud, ips, depts] = await Promise.all([
      rows(s, `SELECT u.*, d.dept_name FROM app_users u LEFT JOIN departments d ON d.dept_id = u.dept_id WHERE u.user_id = :id`, { id }),
      rows(s, `SELECT a.*, (SELECT COUNT(*) FROM security_events e WHERE e.user_id = :id AND e.resolved_at IS NULL) AS open_ev
        FROM (SELECT COUNT(*) AS n, NVL(SUM(CASE WHEN b.is_sensitive = 'Y' THEN 1 ELSE 0 END), 0) AS sens, NVL(SUM(CASE WHEN l.status_code >= 400 THEN 1 ELSE 0 END), 0) AS err
                FROM access_logs l LEFT JOIN business_actions b ON b.action_id = l.action_id WHERE l.user_id = :id AND l.accessed_at >= SYSTIMESTAMP - INTERVAL '30' DAY) a`, { id }),
      rows(s, daysSql("l.user_id = :id", "CASE WHEN b.is_sensitive = 'Y' THEN 1 ELSE 0 END"), { id }),
      rows(s, `${LOG_SQL} WHERE l.user_id = :id ORDER BY l.accessed_at DESC FETCH FIRST 25 ROWS ONLY`, { id }),
      rows(s, `${EV_SQL} WHERE e.user_id = :id ORDER BY e.detected_at DESC FETCH FIRST 15 ROWS ONLY`, { id }),
      rows(s, `${AUDIT_SQL} WHERE table_name = 'APP_USERS' AND record_id = TO_CHAR(:id) ORDER BY audit_id DESC FETCH FIRST 10 ROWS ONLY`, { id }),
      rows(s, `SELECT ip_address, COUNT(*) AS n, MAX(accessed_at) AS last_seen FROM access_logs WHERE user_id = :id GROUP BY ip_address ORDER BY n DESC FETCH FIRST 6 ROWS ONLY`, { id }),
      rows(s, `SELECT dept_id, dept_name FROM departments ORDER BY dept_name`),
    ]);
    if (!usr) return null;
    const back = `/admin/users/${id}`, hid = `<input type="hidden" name="back" value="${back}">`;
    return shell(s, "users", "Hồ sơ người dùng", `<section class="card section"><div class="profile"><span class="avatar big">${esc(usr.FULLNAME[0])}</span><div><h2>${esc(usr.FULLNAME)} ${stBadge(usr.STATUS)}</h2>
      <div class="meta"><span>${esc(usr.USERNAME)}</span><span>${esc(usr.EMAIL)}</span><span>${esc(USER_TYPE[usr.USER_TYPE] || usr.USER_TYPE)} · ${esc(usr.ROLE_NAME)}</span><span>${esc(usr.DEPT_NAME || "Chưa gán đơn vị")}</span><span>Đăng nhập gần nhất: ${esc(fmtTime(usr.LAST_LOGIN_AT))}</span></div></div>
      <div class="acts">${usr.STATUS === "LOCKED" ? post(`/admin/users/${id}/status`, "Mở khoá tài khoản", "btn ok sm", `<input type="hidden" name="status" value="ACTIVE">${hid}`) : post(`/admin/users/${id}/status`, "Khoá tài khoản", "btn danger sm", `<input type="hidden" name="status" value="LOCKED">${hid}`)}</div></div></section>
      <div class="grid g4">${kpi(I.list, "", "Lượt truy cập 30 ngày", num(k.N), "tính từ access_logs")}${kpi(I.lock, k.SENS ? "amber" : "", "Thao tác nhạy cảm", num(k.SENS), "điểm, học phí, hồ sơ, quản trị")}${kpi(I.alert, k.ERR ? "amber" : "", "Lượt có lỗi", num(k.ERR), "mã 4xx và 5xx")}${kpi(I.shield, k.OPEN_EV ? "red" : "green", "Cảnh báo chưa xử lý", num(k.OPEN_EV), "gắn với người dùng này")}</div>
      <div class="grid g32"><section class="card"><h2>Hoạt động 14 ngày</h2>${dayChart(days, "Hoạt động 14 ngày của " + usr.USERNAME, "Thao tác thường", "Nhạy cảm")}</section>
        <section class="card"><h2>Địa chỉ IP đã dùng</h2>${table([["IP", r => ipLink(r.IP_ADDRESS)], ["Lượt", r => num(r.N), "r"], ["Lần cuối", r => `<span class="nowrap">${esc(fmtTime(r.LAST_SEEN))}</span>`]], ips, "Chưa có lượt truy cập nào.")}</section></div>
      <section class="card section"><h2>Hoạt động gần đây</h2>${table(logCols(false), logs, "Chưa có lượt truy cập nào.", r => "t-" + statusTone(r.STATUS_CODE))}</section>
      <section class="card section"><h2>Cảnh báo liên quan</h2>${table(evCols(s, back), ev, "Không có cảnh báo nào.", r => "s-" + r.SEVERITY)}</section>
      <div class="grid g2"><section class="card"><h2>Lịch sử thay đổi</h2>${table(auditCols.filter(c => !["Bảng", "Bản ghi"].includes(c[0])), aud, "Chưa có thay đổi nào.")}</section>
      <section class="card"><h2>Sửa thông tin</h2><form method="post" action="${back}"><label>Họ tên<input name="fullname" value="${esc(usr.FULLNAME)}" required maxlength="100"></label><label>Email<input name="email" type="email" value="${esc(usr.EMAIL)}" required maxlength="120"></label>
        <div class="form-grid"><label>Đối tượng${sel("user_type", Object.entries(USER_TYPE).filter(([k]) => k !== "KHACH"), usr.USER_TYPE)}</label><label>Vai trò${sel("role_name", [["USER", "USER"], ["SECURITY", "SECURITY"], ["ADMIN", "ADMIN"]], usr.ROLE_NAME)}</label>
        <label>Đơn vị${sel("dept_id", [["", "(chưa gán)"], ...depts.map(d => [d.DEPT_ID, d.DEPT_NAME])], usr.DEPT_ID)}</label><label>Trạng thái${sel("status", Object.entries(STATUS).map(([k, v]) => [k, v[0]]), usr.STATUS)}</label></div>
        <button class="btn">Lưu thay đổi</button></form></section></div>`);
  }

  async function ipsPage(s, u) {
    const qs = (u.searchParams.get("q") || "").trim().slice(0, 45);
    const [bl, list] = await Promise.all([
      rows(s, `SELECT ip_address, reason, blocked_at, blocked_until, created_by FROM ip_blacklist ORDER BY blocked_at DESC`),
      rows(s, `SELECT x.ip_address, x.n, x.err, x.users, x.last_seen, b.blocked_until,
          (SELECT COUNT(*) FROM security_events e WHERE e.source_ip = x.ip_address AND e.resolved_at IS NULL) AS open_ev,
          CASE WHEN b.ip_address IS NOT NULL AND (b.blocked_until IS NULL OR b.blocked_until > SYSTIMESTAMP) THEN 1 ELSE 0 END AS blocked
        FROM (SELECT ip_address, COUNT(*) AS n, SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) AS err, COUNT(DISTINCT user_id) AS users, MAX(accessed_at) AS last_seen
                FROM access_logs WHERE accessed_at >= SYSTIMESTAMP - INTERVAL '30' DAY AND (:q IS NULL OR ip_address LIKE :q || '%') GROUP BY ip_address) x
        LEFT JOIN ip_blacklist b ON b.ip_address = x.ip_address
        ORDER BY blocked DESC, open_ev DESC, x.n DESC FETCH FIRST 40 ROWS ONLY`, { q: qs || null }),
    ]);
    const active = b => !b.BLOCKED_UNTIL || b.BLOCKED_UNTIL > new Date();
    return shell(s, "ips", "Lịch sử IP", `<section class="card section"><h2>Danh sách chặn (ip_blacklist)</h2>
      ${table([
        ["IP", r => ipLink(r.IP_ADDRESS)], ["Lý do", r => esc(r.REASON)], ["Chặn lúc", r => `<span class="nowrap">${esc(fmtTime(r.BLOCKED_AT))}</span>`],
        ["Đến", r => active(r) ? `<span class="badge b-bad">${r.BLOCKED_UNTIL ? esc(fmtTime(r.BLOCKED_UNTIL)) : "Vĩnh viễn"}</span>` : `<span class="badge b-mute">Đã hết hạn</span>`],
        ["Người chặn", r => `<span class="mono">${esc(r.CREATED_BY)}</span>`],
        ["", r => post(`/admin/ips/${encodeURIComponent(r.IP_ADDRESS)}/unblock`, "Gỡ chặn", "btn ok sm", '<input type="hidden" name="back" value="/admin/ips">')],
      ], bl, "Không có IP nào trong danh sách chặn.")}
      <details style="margin-top:10px"><summary>Chặn một IP bằng tay (gọi sp_block_ip)</summary><form class="form-grid" method="post" action="/admin/ips/block" style="margin-top:12px"><label>Địa chỉ IP<input name="ip" required maxlength="45" placeholder="Ví dụ: 45.33.12.77"></label><label>Lý do<input name="reason" required maxlength="200" value="Chặn thủ công từ CMS"></label><label>Thời gian${sel("minutes", [["30", "30 phút"], ["60", "1 giờ"], ["1440", "1 ngày"], ["", "Vĩnh viễn"]], "60")}</label><button class="btn danger">Chặn IP</button></form></details></section>
      <section class="card section"><h2>Địa chỉ IP truy cập trong 30 ngày</h2>
      <form class="form-grid" method="get" action="/admin/ips" style="margin-bottom:14px"><label>Tìm IP (theo phần đầu)<input name="q" value="${esc(qs)}" placeholder="Ví dụ: 10.0."></label><button class="btn">Tìm</button></form>
      ${table([
        ["IP", r => ipLink(r.IP_ADDRESS)], ["Lượt", r => num(r.N), "r"], ["Lỗi", r => num(r.ERR), "r"], ["Người dùng", r => num(r.USERS), "r"],
        ["Cảnh báo mở", r => r.OPEN_EV ? `<span class="badge b-warn">${num(r.OPEN_EV)}</span>` : "0", "r"], ["Lần cuối", r => `<span class="nowrap">${esc(fmtTime(r.LAST_SEEN))}</span>`],
        ["Trạng thái", r => r.BLOCKED ? `<span class="badge b-bad">Đang bị chặn</span>` : `<span class="badge b-ok">Bình thường</span>`],
      ], list, "Không có IP nào khớp.")}</section>`);
  }

  async function ipPage(s, ip) {
    const [[k], days, logs, ev, bl, users] = await Promise.all([
      rows(s, `SELECT a.*, (SELECT COUNT(*) FROM security_events e WHERE e.source_ip = :ip AND e.resolved_at IS NULL) AS open_ev
        FROM (SELECT COUNT(*) AS n, NVL(SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END), 0) AS err, COUNT(DISTINCT user_id) AS users, MIN(accessed_at) AS first_seen
                FROM access_logs WHERE ip_address = :ip AND accessed_at >= SYSTIMESTAMP - INTERVAL '30' DAY) a`, { ip }),
      rows(s, daysSql("l.ip_address = :ip", "CASE WHEN l.status_code >= 400 THEN 1 ELSE 0 END"), { ip }),
      rows(s, `${LOG_SQL} WHERE l.ip_address = :ip ORDER BY l.accessed_at DESC FETCH FIRST 30 ROWS ONLY`, { ip }),
      rows(s, `${EV_SQL} WHERE e.source_ip = :ip ORDER BY e.detected_at DESC FETCH FIRST 15 ROWS ONLY`, { ip }),
      rows(s, `SELECT reason, blocked_at, blocked_until, created_by FROM ip_blacklist WHERE ip_address = :ip`, { ip }),
      rows(s, `SELECT u.user_id, u.username, u.fullname, COUNT(*) AS n FROM access_logs l JOIN app_users u ON u.user_id = l.user_id WHERE l.ip_address = :ip GROUP BY u.user_id, u.username, u.fullname ORDER BY n DESC FETCH FIRST 6 ROWS ONLY`, { ip }),
    ]);
    const b = bl[0], blocked = b && (!b.BLOCKED_UNTIL || b.BLOCKED_UNTIL > new Date()), back = `/admin/ips/${encodeURIComponent(ip)}`, hid = `<input type="hidden" name="back" value="${esc(back)}">`;
    return shell(s, "ips", "Lịch sử IP", `<section class="card section"><div class="profile"><span class="avatar big" style="background:${blocked ? "#b23a48" : "var(--navy)"}">${icon(I.monitor, 28)}</span><div><h2><span class="mono" style="font-size:20px">${esc(ip)}</span> ${blocked ? `<span class="badge b-bad">Đang bị chặn</span>` : `<span class="badge b-ok">Bình thường</span>`}</h2>
      <div class="meta">${b ? `<span>Lý do: ${esc(b.REASON)}</span><span>${b.BLOCKED_UNTIL ? `Đến ${esc(fmtTime(b.BLOCKED_UNTIL))}` : "Chặn vĩnh viễn"}</span><span>Người chặn: ${esc(b.CREATED_BY)}</span>` : "<span>Chưa từng bị chặn hoặc đã được gỡ</span>"}<span>Lần đầu thấy trong 30 ngày: ${esc(fmtTime(k.FIRST_SEEN))}</span></div></div>
      <div class="acts">${b ? post(`${back}/unblock`, "Gỡ chặn", "btn ok sm", hid) : post(`/admin/ips/block`, "Chặn 1 giờ", "btn danger sm", `<input type="hidden" name="ip" value="${esc(ip)}"><input type="hidden" name="minutes" value="60"><input type="hidden" name="reason" value="Chặn thủ công từ CMS">${hid}`)}</div></div></section>
      <div class="grid g4">${kpi(I.list, "", "Lượt truy cập 30 ngày", num(k.N), "từ IP này")}${kpi(I.alert, k.ERR ? "amber" : "", "Lượt có lỗi", num(k.ERR), "mã 4xx và 5xx")}${kpi(I.users, "", "Tài khoản đã dùng", num(k.USERS), "đăng nhập từ IP này")}${kpi(I.shield, k.OPEN_EV ? "red" : "green", "Cảnh báo chưa xử lý", num(k.OPEN_EV), "có IP nguồn này")}</div>
      <div class="grid g32"><section class="card"><h2>Lưu lượng 14 ngày</h2>${dayChart(days, "Lưu lượng 14 ngày của IP " + ip, "Thành công", "Có lỗi")}</section>
        <section class="card"><h2>Tài khoản dùng IP này</h2>${table([["Người dùng", r => `${userLink(r.USER_ID, r.FULLNAME)}<span class="sub-t">${esc(r.USERNAME)}</span>`], ["Lượt", r => num(r.N), "r"]], users, "Chỉ có lượt truy cập của khách.")}</section></div>
      <section class="card section"><h2>Cảnh báo từ IP này</h2>${table(evCols(s, back), ev, "Không có cảnh báo nào.", r => "s-" + r.SEVERITY)}</section>
      <section class="card section"><h2>Lịch sử truy cập</h2>${table(logCols(true), logs, "Chưa có lượt truy cập nào.", r => "t-" + statusTone(r.STATUS_CODE))}</section>`);
  }

  async function eventsPage(s, u) {
    const m = u.searchParams.get("muc"), muc = Object.hasOwn(SEVERITY, m || "") ? m : "";
    const [counts, open, done] = await Promise.all([
      rows(s, `SELECT severity, COUNT(*) AS n FROM security_events WHERE resolved_at IS NULL GROUP BY severity`),
      rows(s, `${EV_SQL} WHERE e.resolved_at IS NULL ${muc ? "AND e.severity = :muc" : ""} ORDER BY DECODE(e.severity,'CRITICAL',1,'HIGH',2,'MEDIUM',3,4), e.detected_at DESC FETCH FIRST 40 ROWS ONLY`, muc ? { muc } : {}),
      rows(s, `${EV_SQL} WHERE e.resolved_at IS NOT NULL ORDER BY e.resolved_at DESC FETCH FIRST 8 ROWS ONLY`),
    ]);
    const n = sv => (counts.find(c => c.SEVERITY === sv) || { N: 0 }).N, total = counts.reduce((a, c) => a + c.N, 0);
    const tile = (val, label, c) => `<a href="/admin/events${val ? `?muc=${val}` : ""}" class="${val ? "" : "all"}" style="${val ? `border-top-color:${SEV_COLOR[val]}` : ""}"${val === muc ? ' aria-current="true"' : ""}><b>${num(c)}</b><span>${label}</span></a>`;
    const back = `/admin/events${muc ? `?muc=${muc}` : ""}`;
    return shell(s, "events", "Cảnh báo", `<nav class="sev-tiles" aria-label="Lọc theo mức độ">${tile("", "Chưa xử lý", total)}${Object.keys(SEVERITY).map(k => tile(k, SEVERITY[k], n(k))).join("")}</nav>
      <section class="card section"><h2>Cảnh báo chưa xử lý${muc ? `: mức ${esc(SEVERITY[muc])}` : ""}</h2>${table(evCols(s, back), open, "Không có cảnh báo nào.", r => "s-" + r.SEVERITY)}</section>
      <section class="card section"><h2>Đã xử lý gần đây</h2>${table(evCols(s, back), done, "Chưa có cảnh báo nào được xử lý.", r => "s-" + r.SEVERITY)}</section>`);
  }

  async function backupsPage(s) {
    const [status, hist, peaks, [c], dumps] = await Promise.all([
      rows(s, `SELECT backup_type, last_success, total_runs, failed_runs, total_mb, health FROM v_backup_status`),
      rows(s, `SELECT backup_id, backup_type, backup_scope, started_at, finished_at, status, size_mb, location, performed_by, note FROM backup_jobs ORDER BY started_at DESC FETCH FIRST 30 ROWS ONLY`),
      rows(s, `SELECT period_name, starts_at, last_backup, readiness FROM v_period_backup ORDER BY starts_at`),
      rows(s, `SELECT COUNT(*) AS n, MIN(accessed_at) AS oldest FROM access_logs`),
      listDumps(),
    ]);
    status.sort((a, b) => Object.keys(BACKUP).indexOf(a.BACKUP_TYPE) - Object.keys(BACKUP).indexOf(b.BACKUP_TYPE));
    const isAdmin = s.role === "ADMIN", have = new Set((dumps || []).map(f => f.name));
    const dl = (name, label = "Tải") => isAdmin && have.has(name) ? `<a class="btn ghost sm" href="/admin/backups/files/${encodeURIComponent(name)}" download>${label}</a>` : "";
    const fileOf = loc => loc && loc.startsWith(BK_DIR + "/") ? loc.slice(BK_DIR.length + 1) : null;
    const logOf = name => name.replace(/\.dmp$/, ".log");
    const fmtSize = b => b >= 1048576 ? (b / 1048576).toFixed(2).replace(".", ",") + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
    const job = exportJob, jobNote = job.running
      ? `<div class="notice info"><span>Đang xuất bằng Data Pump (bắt đầu ${esc(relTime(job.startedAt))}, bởi <b>${esc(job.by)}</b>). Tải lại trang sau khoảng 1 phút để thấy tệp mới.</span></div>`
      : job.last ? `<div class="notice ${job.last.ok ? "ok" : "bad"}"><span>Lần xuất gần nhất (${esc(relTime(job.last.at))}, bởi <b>${esc(job.last.by)}</b>): <span class="mono">${esc(job.last.msg)}</span></span></div>` : "";
    const dumpSection = `<section class="card section"><h2>Tệp dump trên máy chủ</h2>
      <p class="hint">Thư mục <span class="mono">${BK_DIR}</span> (WEBLOG_BACKUP_DIR) trong container <span class="mono">${esc(ORA_CONTAINER)}</span>.${isAdmin ? "" : " Chỉ vai trò Quản trị hệ thống được tải tệp dump."}</p>
      ${jobNote}
      ${isAdmin ? `<form method="post" action="/admin/backups/export" style="margin:0 0 12px"><button class="btn sm"${job.running ? " disabled" : ""}>${job.running ? "Đang sao lưu…" : "Sao lưu ngay (expdp SCHEMAS=WEBLOG)"}</button></form>` : ""}
      ${dumps == null ? `<div class="notice bad"><span>Không đọc được thư mục sao lưu trong container.</span></div>` : table([
        ["Tệp", r => `<span class="mono">${esc(r.name)}</span>`], ["Thời gian", r => `<span class="nowrap">${esc(fmtTime(r.time))}</span><span class="sub-t">${esc(relTime(r.time))}</span>`],
        ["Dung lượng", r => fmtSize(r.size), "r"], ["Tải về", r => `<div class="row-act">${dl(r.name, "Tải .dmp")}${dl(logOf(r.name), "Log")}</div>`],
      ], dumps.filter(f => f.name.endsWith(".dmp")), "Chưa có tệp dump nào.")}</section>`;
    return shell(s, "backups", "Sao lưu", `<div class="grid g4">${status.map(r => kpi(I.db, r.HEALTH === "OK" ? "green" : "amber", esc((BACKUP[r.BACKUP_TYPE] || [r.BACKUP_TYPE])[0]), esc(relTime(r.LAST_SUCCESS)), `${num(r.TOTAL_RUNS)} lần chạy, lỗi ${num(r.FAILED_RUNS)} · ${r.HEALTH === "OK" ? "đúng hạn" : "quá 24 giờ"}`)).join("")}
      ${kpi(I.list, "", "Nhật ký đang lưu", num(c.N), `dòng, cũ nhất ${esc(fmtTime(c.OLDEST))}`)}</div>
      <section class="card section"><h2>Sẵn sàng trước đợt cao điểm</h2>${table([
        ["Đợt", r => `<b>${esc(r.PERIOD_NAME)}</b>`], ["Bắt đầu", r => `${esc(fmtTime(r.STARTS_AT))}<span class="sub-t">${esc(relTime(r.STARTS_AT))}</span>`],
        ["Bản FULL/EXPORT gần nhất", r => esc(fmtTime(r.LAST_BACKUP))], ["Kết luận", r => r.READINESS === "READY" ? `<span class="badge b-ok">Sẵn sàng</span>` : `<span class="badge b-warn">Cần sao lưu</span>`],
      ], peaks, "Không có đợt cao điểm nào trong 14 ngày tới.")}</section>
      <section class="card section"><h2>Lịch sử sao lưu (backup_jobs)</h2>${table([
        ["Bắt đầu", r => `<span class="nowrap">${esc(fmtTime(r.STARTED_AT))}</span>`], ["Loại", r => `<b>${esc((BACKUP[r.BACKUP_TYPE] || [r.BACKUP_TYPE])[0])}</b><span class="sub-t">${esc(r.BACKUP_TYPE)} · ${esc(r.BACKUP_SCOPE)}</span>`],
        ["Kết quả", r => `<span class="badge b-${{ SUCCESS: "ok", FAILED: "bad", RUNNING: "info" }[r.STATUS]}">${esc(r.STATUS)}</span>`], ["Dung lượng", r => r.SIZE_MB == null ? "—" : num(r.SIZE_MB) + " MB", "r"],
        ["Vị trí, ghi chú", r => `<span class="path">${esc(r.LOCATION || "—")}</span><span class="sub-t">${esc(r.NOTE || "")}</span>`], ["Người chạy", r => `<span class="mono">${esc(r.PERFORMED_BY)}</span>`],
        ["Tải về", r => { const f = fileOf(r.LOCATION); return f ? `<div class="row-act">${dl(f) || `<span class="sub-t">${have.has(f) ? "" : "Tệp không còn"}</span>`}</div>` : "—"; }],
      ], hist, "Chưa có lần sao lưu nào.", r => "t-" + (r.STATUS === "SUCCESS" ? "ok" : r.STATUS === "FAILED" ? "bad" : "info"))}</section>
      ${dumpSection}
      <div class="grid g2"><section class="card"><h2>Ghi nhận một lần sao lưu</h2>
        <form method="post" action="/admin/backups/record"><div class="form-grid"><label>Loại${sel("type", Object.keys(BACKUP).map(k => [k, BACKUP[k][0]]), "EXPORT")}</label><label>Phạm vi${sel("scope", [["SCHEMA", "SCHEMA"], ["DATABASE", "DATABASE"], ["TABLESPACE", "TABLESPACE"], ["TABLE", "TABLE"]], "SCHEMA")}</label>
        <label>Kết quả${sel("status", [["SUCCESS", "SUCCESS"], ["FAILED", "FAILED"]], "SUCCESS")}</label><label>Dung lượng (MB)<input name="size" type="number" step="0.01" min="0" value="1.5"></label></div>
        <label>Vị trí tệp<input name="location" maxlength="400" value="C:\\backup\\haui_weblog\\ghi_nhan_tu_cms.dmp"></label><label>Ghi chú<input name="note" maxlength="300" value="Ghi nhận thủ công từ CMS"></label><button class="btn">Ghi nhận</button></form></section>
      <section class="card"><h2>Xoá nhật ký cũ</h2>
        <div class="notice warn"><span>Xoá thật, chỉ chạy được khi đã có bản sao lưu mới hơn mốc xoá.</span></div>
        <form method="post" action="/admin/backups/purge"><label>Giữ lại nhật ký trong (ngày)<input name="days" type="number" min="1" max="365" value="30" required></label><button class="btn danger">Xoá nhật ký cũ hơn số ngày này</button></form></section></div>`);
  }

  async function periodsPage(s) {
    const list = await rows(s, `SELECT period_id, period_code, period_name, period_type, semester, starts_at, ends_at FROM academic_periods ORDER BY starts_at`);
    const now = new Date(), state = p => p.STARTS_AT > now ? `<span class="badge b-info">Sắp tới</span>` : p.ENDS_AT < now ? `<span class="badge b-mute">Đã qua</span>` : `<span class="badge b-ok">Đang diễn ra</span>`;
    return shell(s, "periods", "Đợt học vụ", `
      <section class="card section"><h2>Các đợt học vụ</h2>${table([
        ["Đợt", r => `<b>${esc(r.PERIOD_NAME)}</b><span class="sub-t">${esc(r.PERIOD_CODE)} · ${esc(PERIOD_TYPE[r.PERIOD_TYPE] || r.PERIOD_TYPE)} · ${esc(r.SEMESTER)}</span>`],
        ["Thời gian", r => `<span class="nowrap">${esc(fmtTime(r.STARTS_AT))}</span><span class="sub-t">đến ${esc(fmtTime(r.ENDS_AT))}</span>`], ["Trạng thái", state],
        ["Sửa", r => `<details><summary>Sửa</summary><form method="post" action="/admin/periods/${r.PERIOD_ID}" style="margin-top:8px"><label>Tên đợt<input name="name" value="${esc(r.PERIOD_NAME)}" required maxlength="150"></label><label>Bắt đầu<input name="starts" type="datetime-local" value="${vnLocal(r.STARTS_AT)}" required></label><label>Kết thúc<input name="ends" type="datetime-local" value="${vnLocal(r.ENDS_AT)}" required></label><button class="btn sm">Lưu</button></form>
          ${r.PERIOD_TYPE === "NHAP_DIEM" ? post(`/admin/periods/${r.PERIOD_ID}/open-now`, "Mở đợt này từ bây giờ, kéo dài 2 ngày", "btn ghost sm") : ""}</details>`],
      ], list)}</section>
      <section class="card section"><details><summary>Thêm đợt học vụ</summary><form class="form-grid" method="post" action="/admin/periods" style="margin-top:12px"><label>Mã đợt<input name="code" required maxlength="30" placeholder="HK2-DKHP"></label><label>Tên đợt<input name="name" required maxlength="150"></label>
        <label>Loại${sel("type", Object.entries(PERIOD_TYPE), "DANG_KY_HOC_PHAN")}</label><label>Học kỳ<input name="semester" required maxlength="20" value="2026-2027/HK2"></label><label>Bắt đầu<input name="starts" type="datetime-local" required></label><label>Kết thúc<input name="ends" type="datetime-local" required></label><button class="btn">Thêm</button></form></details></section>`);
  }

  async function auditPage(s, u) {
    const t = ["APP_USERS", "IP_BLACKLIST", "ACADEMIC_PERIODS"].includes(u.searchParams.get("bang")) ? u.searchParams.get("bang") : "";
    const list = await rows(s, `${AUDIT_SQL} ${t ? "WHERE table_name = :t" : ""} ORDER BY audit_id DESC FETCH FIRST 50 ROWS ONLY`, t ? { t } : {});
    return shell(s, "audit", "Vết kiểm toán", `<section class="card section"><h2>audit_trail</h2>
      <nav class="chips">${[["", "Tất cả"], ["APP_USERS", "Người dùng"], ["IP_BLACKLIST", "Chặn IP"], ["ACADEMIC_PERIODS", "Đợt học vụ"]].map(([v, l]) => `<a class="btn ${v === t ? "" : "ghost"} sm" href="/admin/audit${v ? `?bang=${v}` : ""}">${l}</a>`).join("")}</nav>
      ${table(auditCols, list, "Chưa có thay đổi nào.")}</section>`);
  }

  async function catalogPage(s) {
    const [depts, apps, acts] = await Promise.all([
      rows(s, `SELECT d.dept_code, d.dept_name, d.dept_type, (SELECT COUNT(*) FROM applications a WHERE a.dept_id = d.dept_id) AS apps, (SELECT COUNT(*) FROM app_users u WHERE u.dept_id = d.dept_id) AS users FROM departments d ORDER BY d.dept_name`),
      rows(s, `SELECT a.app_code, a.app_name, a.base_url, a.status, d.dept_name FROM applications a JOIN departments d ON d.dept_id = a.dept_id ORDER BY a.app_code`),
      rows(s, `SELECT action_code, action_name, path_prefix, http_method, is_sensitive FROM business_actions ORDER BY is_sensitive DESC, action_code`),
    ]);
    return shell(s, "catalog", "Danh mục", `<div class="grid g2"><section class="card"><h2>Đơn vị</h2>${table([["Đơn vị", r => `<b>${esc(r.DEPT_NAME)}</b><span class="sub-t">${esc(r.DEPT_CODE)} · ${esc(r.DEPT_TYPE)}</span>`], ["Ứng dụng", r => num(r.APPS), "r"], ["Người dùng", r => num(r.USERS), "r"]], depts)}</section>
      <section class="card"><h2>Ứng dụng web được giám sát</h2>${table([["Ứng dụng", r => `<b>${esc(r.APP_NAME)}</b><span class="sub-t">${esc(r.APP_CODE)} · ${esc(r.BASE_URL)}</span>`], ["Đơn vị", r => esc(r.DEPT_NAME)], ["Trạng thái", r => r.STATUS === "ACTIVE" ? `<span class="badge b-ok">Hoạt động</span>` : `<span class="badge b-mute">Ngừng</span>`]], apps)}</section></div>
      <section class="card section"><h2>Loại nghiệp vụ</h2>${table([["Nghiệp vụ", r => `<b>${esc(r.ACTION_NAME)}</b><span class="sub-t">${esc(r.ACTION_CODE)}</span>`], ["Tiền tố đường dẫn", r => `<span class="mono">${esc(r.HTTP_METHOD || "*")} ${esc(r.PATH_PREFIX)}</span>`], ["Nhạy cảm", r => r.IS_SENSITIVE === "Y" ? `<span class="badge b-HIGH">Nhạy cảm</span>` : "—"]], acts)}</section>`);
  }

  async function handle(req, u, path, body, ip) {
    const s = session.get(req, "cms"), isPost = req.method === "POST", p = new URLSearchParams(body);
    if (isPost && !session.sameOrigin(req)) return { status: 403, html: "<p>Yêu cầu bị từ chối vì không gửi từ trang quản trị.</p>", user: s && s.user };
    if (path === "/admin/login" && isPost) {
      const usr = (p.get("username") || "").trim().slice(0, 50), pw = p.get("password") || "";
      const row = Object.hasOwn(ACCOUNTS, usr) && ACCOUNTS[usr] === pw ? (await q("ADMIN", `SELECT role_name, status, fullname FROM app_users WHERE username = :u`, { u: usr })).rows[0] : null;
      if (!row || !ROLE[row.ROLE_NAME]) return { status: 401, user: usr, html: loginPage(`<div class="notice bad"><span>Sai tài khoản hoặc mật khẩu.</span></div>`) };
      if (row.STATUS !== "ACTIVE") return { status: 403, user: usr, html: loginPage(`<div class="notice bad"><span>Tài khoản ${esc(usr)} đang ở trạng thái ${esc(row.STATUS)} nên không đăng nhập được.</span></div>`) };
      return { status: 303, user: usr, headers: { Location: "/admin", "Set-Cookie": session.create(req, "cms", { user: usr, role: row.ROLE_NAME, name: row.FULLNAME }) }, html: "" };
    }
    if (path === "/admin/logout" && isPost) return { status: 303, headers: { Location: "/admin", "Set-Cookie": session.end(req, "cms") }, html: "", user: s && s.user };
    if (!s) return isPost ? redirect(null, "/admin") : { status: 200, html: loginPage() };
    const back = (p.get("back") || "").startsWith("/admin") ? p.get("back") : null;
    let m;
    if (!isPost) {
      if (path === "/admin") return { status: 200, user: s.user, html: await dashboard(s) };
      if (path === "/admin/users") return { status: 200, user: s.user, html: await usersPage(s, u) };
      if ((m = path.match(/^\/admin\/users\/(\d+)$/))) { const h = await userPage(s, Number(m[1])); if (h) return { status: 200, user: s.user, html: h }; }
      if (path === "/admin/ips") return { status: 200, user: s.user, html: await ipsPage(s, u) };
      if ((m = path.match(/^\/admin\/ips\/([^/]+)$/)) && net.isIP(decodeURIComponent(m[1]))) return { status: 200, user: s.user, html: await ipPage(s, decodeURIComponent(m[1])) };
      if (path === "/admin/events") return { status: 200, user: s.user, html: await eventsPage(s, u) };
      if (path === "/admin/backups") return { status: 200, user: s.user, html: await backupsPage(s) };
      if ((m = path.match(/^\/admin\/backups\/files\/([^/]+)$/))) {
        const name = decodeURIComponent(m[1]);
        if (s.role !== "ADMIN") return { status: 403, user: s.user, html: shell(s, "backups", "Không có quyền", `<p class="lead">Chỉ vai trò Quản trị hệ thống được tải tệp dump. <a href="/admin/backups">Về Sao lưu</a></p>`) };
        const f = DUMP_NAME.test(name) && (await listDumps() || []).find(d => d.name === name);
        if (!f) return { status: 404, user: s.user, html: shell(s, "backups", "Không tìm thấy", `<p class="lead">Tệp này không có trong thư mục sao lưu. <a href="/admin/backups">Về Sao lưu</a></p>`) };
        return {
          status: 200, user: s.user,
          headers: { "Content-Type": name.endsWith(".log") ? "text/plain; charset=utf-8" : "application/octet-stream", "Content-Length": String(f.size), "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
          pipe: res => { const p = spawn("docker", ["exec", ORA_CONTAINER, "cat", "--", `${BK_DIR}/${name}`], { stdio: ["ignore", "pipe", "ignore"] }); p.stdout.pipe(res); p.on("error", () => res.destroy()); res.on("close", () => p.kill()); },
        };
      }
      if (path === "/admin/periods") return { status: 200, user: s.user, html: await periodsPage(s) };
      if (path === "/admin/audit") return { status: 200, user: s.user, html: await auditPage(s, u) };
      if (path === "/admin/catalog") return { status: 200, user: s.user, html: await catalogPage(s) };
      return { status: 404, user: s.user, html: shell(s, null, "Không tìm thấy", `<p class="lead">Trang quản trị này không tồn tại. <a href="/admin">Về tổng quan</a></p>`) };
    }
    if (path === "/admin/users") return act(s, "/admin/users", "Đã thêm người dùng mới.", () => q(s.role,
      `INSERT INTO app_users(username, fullname, email, role_name, user_type, dept_id) VALUES (:un, :fn, :em, :ro, :ty, :de)`,
      { un: (p.get("username") || "").trim(), fn: (p.get("fullname") || "").trim(), em: (p.get("email") || "").trim(), ro: p.get("role_name"), ty: p.get("user_type"), de: p.get("dept_id") ? Number(p.get("dept_id")) : null }));
    if ((m = path.match(/^\/admin\/users\/(\d+)\/status$/))) {
      const st = Object.hasOwn(STATUS, p.get("status") || "") ? p.get("status") : "ACTIVE";
      return act(s, back || `/admin/users/${m[1]}`, st === "LOCKED" ? "Đã khoá tài khoản. Xem dòng mới trong Vết kiểm toán." : "Đã mở khoá tài khoản. Xem dòng mới trong Vết kiểm toán.",
        async () => { const r = await q(s.role, `UPDATE app_users SET status = :st WHERE user_id = :id`, { st, id: Number(m[1]) }); if (!r.rowsAffected) throw new Error("Không tìm thấy người dùng"); });
    }
    if ((m = path.match(/^\/admin\/users\/(\d+)$/))) return act(s, `/admin/users/${m[1]}`, "Đã lưu thông tin người dùng.", () => q(s.role,
      `UPDATE app_users SET fullname = :fn, email = :em, role_name = :ro, user_type = :ty, dept_id = :de, status = :st WHERE user_id = :id`,
      { fn: (p.get("fullname") || "").trim(), em: (p.get("email") || "").trim(), ro: p.get("role_name"), ty: p.get("user_type"), de: p.get("dept_id") ? Number(p.get("dept_id")) : null, st: p.get("status"), id: Number(m[1]) }));
    if (path === "/admin/ips/block") {
      const ipv = (p.get("ip") || "").trim();
      if (!net.isIP(ipv)) { s.flash = ["bad", "Địa chỉ IP không hợp lệ."]; return redirect(s, back || "/admin/ips"); }
      const min = p.get("minutes") ? Number(p.get("minutes")) : null;
      return act(s, back || `/admin/ips/${encodeURIComponent(ipv)}`, `Đã chặn ${esc(ipv)}${min ? ` trong ${min} phút` : " vĩnh viễn"}.`, () => q(s.role, `BEGIN sp_block_ip(:ip, :r, :m); END;`, { ip: ipv, r: (p.get("reason") || "Chặn thủ công từ CMS").slice(0, 200), m: min }));
    }
    if ((m = path.match(/^\/admin\/ips\/([^/]+)\/unblock$/)) && net.isIP(decodeURIComponent(m[1]))) {
      const ipv = decodeURIComponent(m[1]);
      return act(s, back || `/admin/ips/${encodeURIComponent(ipv)}`, `Đã gỡ chặn ${esc(ipv)}. Lưu ý: luật dò mật khẩu đếm 5 phút gần nhất, nên đợi 5 phút trước khi thử lại.`,
        async () => { const r = await q(s.role, `DELETE FROM ip_blacklist WHERE ip_address = :ip`, { ip: ipv }); if (!r.rowsAffected) throw new Error("IP này không có trong danh sách chặn"); });
    }
    if ((m = path.match(/^\/admin\/events\/(\d+)\/resolve$/))) return act(s, back || "/admin/events", `Đã đánh dấu cảnh báo #${m[1]} là đã xử lý.`, () => q(s.role, `BEGIN sp_resolve_event(:id, :by); END;`, { id: Number(m[1]), by: s.user }));
    if (path === "/admin/backups/record") return act(s, "/admin/backups", "Đã ghi nhận lần sao lưu vào backup_jobs.", () => q(s.role,
      `BEGIN sp_record_backup(:t, :sc, :st, :mb, :loc, :note, SYSTIMESTAMP - INTERVAL '2' MINUTE); END;`,
      { t: p.get("type"), sc: p.get("scope"), st: p.get("status"), mb: p.get("size") === "" ? null : Number(p.get("size")), loc: (p.get("location") || "").slice(0, 400), note: (p.get("note") || "").slice(0, 300) }));
    if (path === "/admin/backups/export") {
      if (s.role !== "ADMIN") { s.flash = ["bad", "Chỉ vai trò Quản trị hệ thống được chạy sao lưu Data Pump."]; return redirect(s, "/admin/backups"); }
      if (exportJob.running) { s.flash = ["bad", "Đang có một lần sao lưu chạy, đợi xong rồi thử lại."]; return redirect(s, "/admin/backups"); }
      return act(s, "/admin/backups", "Đã bắt đầu sao lưu bằng Data Pump (khoảng 1 phút). Tải lại trang để thấy tệp dump mới và nút tải về.", async () => startExport(s.user));
    }
    if (path === "/admin/backups/purge") {
      const days = Math.max(1, Math.min(365, Number(p.get("days")) || 30));
      return act(s, "/admin/backups", "", async () => {
        const before = (await q(s.role, `SELECT COUNT(*) AS n FROM access_logs`)).rows[0].N;
        await q(s.role, `BEGIN sp_purge_old_logs(:d); END;`, { d: days });
        const after = (await q(s.role, `SELECT COUNT(*) AS n FROM access_logs`)).rows[0].N;
        return `sp_purge_old_logs(${days}) đã chạy: xoá ${num(before - after)} dòng nhật ký, còn ${num(after)} dòng.`;
      });
    }
    if (path === "/admin/periods") return act(s, "/admin/periods", "Đã thêm đợt học vụ.", () => q(s.role,
      `INSERT INTO academic_periods(period_code, period_name, period_type, semester, starts_at, ends_at) VALUES (:c, :n, :t, :se, :a, :b)`,
      { c: (p.get("code") || "").trim(), n: (p.get("name") || "").trim(), t: p.get("type"), se: (p.get("semester") || "").trim(), a: fromLocal(p.get("starts")), b: fromLocal(p.get("ends")) }));
    if ((m = path.match(/^\/admin\/periods\/(\d+)\/open-now$/))) return act(s, "/admin/periods", "Đã mở đợt nhập điểm từ bây giờ, kéo dài 2 ngày. Giảng viên sửa điểm lúc này sẽ không sinh cảnh báo.", () => q(s.role,
      `UPDATE academic_periods SET starts_at = SYSTIMESTAMP - INTERVAL '1' MINUTE, ends_at = SYSTIMESTAMP + INTERVAL '2' DAY WHERE period_id = :id`, { id: Number(m[1]) }));
    if ((m = path.match(/^\/admin\/periods\/(\d+)$/))) return act(s, "/admin/periods", "Đã lưu đợt học vụ.", () => q(s.role,
      `UPDATE academic_periods SET period_name = :n, starts_at = :a, ends_at = :b WHERE period_id = :id`, { n: (p.get("name") || "").trim(), a: fromLocal(p.get("starts")), b: fromLocal(p.get("ends")), id: Number(m[1]) }));
    return redirect(s, "/admin");
  }

  return { init, handle };
};
