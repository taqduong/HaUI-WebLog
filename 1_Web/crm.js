module.exports = function (x) {
  const { esc, icon, I, CSS, DEMO_ACCOUNTS, resultPanel, readView, fmtTime, relTime, session, safeDecode, num } = x;
  const PEOPLE = {
    sv2025001: ["Trần Thị Lan", "SINH_VIEN", "Khoa Công nghệ thông tin"], sv2025002: ["Lê Minh Tuấn", "SINH_VIEN", "Khoa Kinh tế"],
    giangdn: ["Phạm Thu Hà", "GIANG_VIEN", "Khoa Công nghệ thông tin"], hainv: ["Hoàng Văn Bình", "GIANG_VIEN", "Khoa Kinh tế"],
  };
  const GRADES = [["IT7322", "Quản trị cơ sở dữ liệu nâng cao", 3, 8.5, 9.0], ["IT6018", "An toàn thông tin", 3, 7.5, 8.0], ["IT6022", "Mạng máy tính", 3, 8.0, 7.5], ["BS6001", "Kinh tế học đại cương", 2, 9.0, 8.5], ["IT6035", "Phát triển ứng dụng web", 3, 8.0, 9.0]];
  const CLASS = [["sv2025001", "Trần Thị Lan", 8.5], ["sv2025002", "Lê Minh Tuấn", 9.0], ["sv2025003", "Nguyễn Văn Nam", 7.0], ["sv2025004", "Đỗ Thị Hoa", 8.0]];
  const FEES = [["Học kỳ 1, 2026-2027", 17, 9350000, "Đã nộp"], ["Học kỳ 2, 2025-2026", 18, 9900000, "Đã nộp"], ["Học kỳ phụ hè 2026", 3, 1650000, "Chưa nộp"]];
  const COURSES = [["IT7330", "Kho dữ liệu và khai phá dữ liệu", "Thứ 3, tiết 1-3", 42, 60], ["IT7341", "Điện toán đám mây", "Thứ 5, tiết 7-9", 58, 60], ["IT7352", "Học máy ứng dụng", "Thứ 6, tiết 4-6", 25, 50]];
  const DOCS = [["giao-trinh-oracle-21c", "Giáo trình Oracle Database 21c", "PDF · 12 MB"], ["bai-giang-plsql", "Bài giảng PL/SQL nâng cao", "PDF · 4 MB"], ["rman-backup-guide", "Hướng dẫn sao lưu bằng RMAN", "PDF · 6 MB"], ["an-toan-ung-dung-web", "An toàn ứng dụng web", "PDF · 8 MB"], ["de-thi-csdl-2025", "Đề thi CSDL năm 2025", "PDF · 1 MB"], ["luan-van-mau", "Luận văn thạc sĩ mẫu", "PDF · 20 MB"]];
  const vnd = n => n.toLocaleString("vi-VN") + " đ";

  const CRM_CSS = `.crm-top{background:#fff;border-bottom:1px solid var(--line)}.crm-in{max-width:1160px;margin:auto;padding:12px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.crm-brand{display:flex;gap:12px;align-items:center;text-decoration:none}.crm-brand .ic{background:#7a1f2a;color:#fff;border-radius:12px}.crm-brand b{display:block;color:#7a1f2a;font-size:18px;line-height:1.2}.crm-brand span{font-size:13px;color:var(--muted)}
.crm-nav{background:#7a1f2a}.crm-nav .in{max-width:1160px;margin:auto;padding:6px 12px 0;display:flex;gap:2px;overflow-x:auto}.crm-nav a{display:flex;gap:6px;align-items:center;color:#f6dfe2;text-decoration:none;padding:10px 14px;font-weight:600;font-size:14px;white-space:nowrap;border-radius:8px 8px 0 0}.crm-nav a:hover{background:rgba(255,255,255,.12);color:#fff}.crm-nav a[aria-current=page]{background:var(--bg);color:#7a1f2a}
.chip-user{display:flex;gap:10px;align-items:center;font-size:14px}.chip-user form{margin:0}.chip-user .av{width:36px;height:36px;border-radius:50%;background:#7a1f2a;color:#fff;display:grid;place-items:center;font-weight:700}.btn.wine{background:#7a1f2a}.btn.wine:hover{background:#5f1520}.btn.sm{min-height:34px;padding:0 12px;font-size:14px;width:auto;white-space:nowrap}.btn.ghost{background:#fff;color:var(--navy);border:1px solid var(--line)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin-bottom:20px}.tile{display:block;padding:16px;border:1px solid var(--line);border-radius:12px;background:#fff;text-decoration:none;color:inherit}.tile:hover{border-color:#7a1f2a;box-shadow:0 2px 10px rgba(122,31,42,.12)}.tile .ic{background:#fbe9eb;color:#7a1f2a}.tile b{display:block;margin:10px 0 2px}.tile span{font-size:13px;color:var(--muted)}
.score{font-weight:700;color:var(--navy)}.flow-list{margin:0;padding-left:20px}.flow-list li{margin-bottom:10px}.flow-list b{color:#7a1f2a}.doc{display:flex;justify-content:space-between;gap:12px;align-items:center;border-top:1px solid var(--line);padding:10px 0}.doc:first-child{border-top:0}.doc .acts{display:flex;gap:6px;flex-wrap:wrap}.score-in{width:90px;min-height:36px;margin:0;display:inline-block}
.test-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px}.test{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:8px}.test b{display:block}.test p{margin:0;font-size:13px;color:var(--muted);flex:1}.test form{margin:0}@media(max-width:640px){.chip-user{width:100%;flex-wrap:wrap}}`;

  const menuFor = s => {
    const t = s ? PEOPLE[s.user][1] : null;
    return [["/crm", "Trang chủ", I.grid],
      ...(t === "SINH_VIEN" ? [["/grades", "Bảng điểm", I.list], ["/tuition", "Học phí", I.archive], ["/courses", "Đăng ký học phần", I.cap], ["/exam", "Học trực tuyến", I.monitor]] : []),
      ...(t === "GIANG_VIEN" ? [["/grades", "Nhập điểm", I.list], ["/exam", "Học trực tuyến", I.monitor]] : []),
      ...(s ? [["/profile", "Hồ sơ", I.users]] : []),
      ["/books", "Thư viện số", I.db], ["/crm/kiem-thu", "Kiểm thử bảo mật", I.shield]];
  };
  function shell(s, active, title, body) {
    const who = s ? PEOPLE[s.user] : null;
    return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Cổng CRM</title><link rel="icon" href="data:,"><style>${CSS}${CRM_CSS}</style></head><body>
      <header class="crm-top"><div class="crm-in"><a class="crm-brand" href="/crm"><span class="ic">${icon(I.cap, 22)}</span><span><b>Cổng thông tin Đại học</b><span>Ứng dụng mô phỏng</span></span></a>
      <div class="chip-user">${s ? `<span class="av">${esc(who[0].split(" ").pop()[0])}</span><span><b>${esc(who[0])}</b><span class="sub-t">${esc(s.user)} · ${who[1] === "SINH_VIEN" ? "Sinh viên" : "Giảng viên"}</span></span><form method="post" action="/crm/logout"><button class="btn ghost sm">Đăng xuất</button></form>` : `<span class="sub-t">Chưa đăng nhập</span>`}</div></div>
      <nav class="crm-nav" aria-label="Chức năng"><div class="in">${menuFor(s).map(([h, l, ic]) => `<a href="${h}"${h === active ? ' aria-current="page"' : ""}>${icon(ic, 16)}${l}</a>`).join("")}</div></nav></header>
      <main>${body}</main><footer class="foot">Dữ liệu minh hoạ. Mọi lượt truy cập đều được ghi nhật ký.</footer>${BATCH_JS}</body></html>`;
  }
  const BATCH_JS = `<script>(function(){var b=document.getElementById("dl20");if(!b)return;b.addEventListener("click",async function(){b.disabled=true;for(var i=1;i<20;i++){b.textContent="Đang tải "+i+"/20…";try{await fetch("/download/tai-lieu-"+i+".pdf",{credentials:"same-origin"})}catch(e){}}location.href="/download/tai-lieu-20.pdf";});})();</script>`;
  const post = (action, label, fields = {}, cls = "btn wine sm") => `<form method="post" action="${esc(action)}">${Object.entries(fields).map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join("")}<button class="${cls}">${label}</button></form>`;
  const need = (s, type) => !s ? "login" : type && PEOPLE[s.user][1] !== type ? "role" : "";
  const denied = why => why === "login"
    ? `<section class="card"><h2>Cần đăng nhập</h2><p class="lead">Cần đăng nhập để dùng chức năng này.</p><a class="btn wine" href="/crm">Đăng nhập</a></section>`
    : `<section class="card"><h2>Không có quyền</h2><p class="lead">Chức năng này dành cho vai trò khác.</p></section>`;

  const loginCard = (msg = "") => `<section class="card"><h2>Đăng nhập</h2>${msg}
    <form method="post" action="/login"><label>Tài khoản<input name="username" required autocomplete="username"></label><label>Mật khẩu<input name="password" type="password" required autocomplete="current-password"></label><button class="btn wine">Đăng nhập</button></form>
    <table style="margin-top:14px"><thead><tr><th>Tài khoản</th><th>Mật khẩu</th><th>Vai trò</th></tr></thead><tbody>${Object.entries(PEOPLE).map(([u, p]) => `<tr><td class="mono">${u}</td><td class="mono">${esc(DEMO_ACCOUNTS[u])}</td><td>${p[1] === "SINH_VIEN" ? "Sinh viên" : "Giảng viên"}, ${esc(p[0])}</td></tr>`).join("")}</tbody></table>
    </section>`;

  function home(s, msg = "") {
    if (!s) return `<h1>Chào mừng đến cổng thông tin</h1>
      <div style="max-width:560px">${loginCard(msg)}</div>`;
    const [name, type] = PEOPLE[s.user];
    const tiles = type === "SINH_VIEN"
      ? [["/grades", "Bảng điểm", "Thao tác nhạy cảm, được gắn nhãn riêng", I.list], ["/tuition", "Học phí", "Thao tác nhạy cảm", I.archive], ["/courses", "Đăng ký học phần", "Tăng mạnh trong đợt đăng ký", I.cap], ["/exam", "Học trực tuyến", "Ứng dụng LMS: thi, nộp bài", I.monitor], ["/books", "Thư viện số", "Tra cứu và tải tài liệu", I.db], ["/profile", "Hồ sơ cá nhân", "Thao tác nhạy cảm", I.users]]
      : [["/grades", "Nhập điểm", "Ngoài đợt nhập điểm sẽ sinh cảnh báo", I.list], ["/exam", "Học trực tuyến", "Ứng dụng LMS", I.monitor], ["/books", "Thư viện số", "Tra cứu và tải tài liệu", I.db], ["/profile", "Hồ sơ cá nhân", "Thao tác nhạy cảm", I.users]];
    return `${msg}<h1>Xin chào, ${esc(name)}</h1>
      <div class="tiles">${tiles.map(([h, t, d, ic]) => `<a class="tile" href="${h}"><span class="ic">${icon(ic, 22)}</span><b>${t}</b><span>${d}</span></a>`).join("")}</div>`;
  }
  const gradesPage = s => PEOPLE[s.user][1] === "GIANG_VIEN"
    ? `<h1>Nhập điểm lớp IT7322</h1><p class="lead">Quản trị cơ sở dữ liệu nâng cao · Học kỳ 1, 2026-2027</p>
      <section class="card"><form method="post" action="/grades/update"><div style="overflow-x:auto"><table><thead><tr><th>Mã sinh viên</th><th>Họ tên</th><th>Điểm cuối kỳ</th></tr></thead><tbody>${CLASS.map(([id, n, sc]) => `<tr><td class="mono">${id}</td><td>${esc(n)}</td><td><input class="score-in" name="${id}" type="number" step="0.5" min="0" max="10" value="${sc}"></td></tr>`).join("")}</tbody></table></div><button class="btn wine" style="margin-top:12px">Lưu điểm</button></form>
      </section>`
    : `<h1>Bảng điểm</h1><p class="lead">Học kỳ 1, 2026-2027</p><section class="card"><div style="overflow-x:auto"><table class="stack"><thead><tr><th>Mã học phần</th><th>Tên học phần</th><th class="r">Tín chỉ</th><th class="r">Giữa kỳ</th><th class="r">Cuối kỳ</th></tr></thead><tbody>${GRADES.map(g => `<tr><td data-l="Mã"><div class="mono">${g[0]}</div></td><td data-l="Học phần"><div>${esc(g[1])}</div></td><td data-l="Tín chỉ" class="r"><div>${g[2]}</div></td><td data-l="Giữa kỳ" class="r"><div>${g[3]}</div></td><td data-l="Cuối kỳ" class="r"><div class="score">${g[4]}</div></td></tr>`).join("")}</tbody></table></div></section>`;
  const tuitionPage = () => `<h1>Học phí</h1><section class="card">${`<table class="stack"><thead><tr><th>Học kỳ</th><th class="r">Tín chỉ</th><th class="r">Số tiền</th><th>Trạng thái</th></tr></thead><tbody>${FEES.map(f => `<tr><td data-l="Học kỳ"><div>${f[0]}</div></td><td data-l="Tín chỉ" class="r"><div>${f[1]}</div></td><td data-l="Số tiền" class="r"><div>${vnd(f[2])}</div></td><td data-l="Trạng thái"><div><span class="badge b-${f[3] === "Đã nộp" ? "ok" : "warn"}">${f[3]}</span></div></td></tr>`).join("")}</tbody></table>`}</section>`;
  const profilePage = s => { const [n, t, d] = PEOPLE[s.user]; return `<h1>Hồ sơ cá nhân</h1><section class="card"><div class="kv"><span>Họ tên</span><b>${esc(n)}</b></div><div class="kv"><span>Tài khoản</span><span class="mono">${esc(s.user)}</span></div><div class="kv"><span>Đối tượng</span><span>${t === "SINH_VIEN" ? "Sinh viên" : "Giảng viên"}</span></div><div class="kv"><span>Đơn vị</span><span>${esc(d)}</span></div><div class="kv"><span>Email</span><span>${esc(s.user)}@${t === "SINH_VIEN" ? "sv." : ""}haui.edu.vn</span></div></section>`; };
  const coursesPage = () => `<h1>Đăng ký học phần</h1><p class="lead">Học kỳ 2, 2026-2027</p><section class="card">${`<table class="stack"><thead><tr><th>Học phần</th><th>Lịch học</th><th class="r">Đã đăng ký</th><th></th></tr></thead><tbody>${COURSES.map(c => `<tr><td data-l="Học phần"><div><b>${esc(c[1])}</b><span class="sub-t mono">${c[0]}</span></div></td><td data-l="Lịch"><div>${c[2]}</div></td><td data-l="Đã đăng ký" class="r"><div>${c[3]}/${c[4]}</div></td><td data-l=""><div>${post("/courses/register", "Đăng ký", { course: c[0] })}</div></td></tr>`).join("")}</tbody></table>`}</section>`;
  const examPage = () => `<h1>Học trực tuyến (LMS)</h1><div class="grid g2"><section class="card"><h2>Bài thi giữa kỳ: Quản trị CSDL nâng cao</h2><p class="cap">30 câu trắc nghiệm, 45 phút.</p><a class="btn wine" href="/exam/it7322-giua-ky">Vào phòng thi</a></section>
    <section class="card"><h2>Nộp bài tập lớn</h2>${post("/assignments/submit", "Nộp bài", { assignment: "BTL-IT7322" })}</section></div>`;
  const booksPage = (q = "") => {
    const list = q ? DOCS.filter(d => d[1].toLowerCase().includes(q.toLowerCase())) : DOCS;
    return `<h1>Thư viện số</h1>
    <div class="grid g32"><section class="card"><h2>${q ? `Kết quả cho “${esc(q)}”` : "Tài liệu"}</h2>${list.length ? list.map(d => `<div class="doc"><div><b>${esc(d[1])}</b><span class="sub-t">${d[2]}</span></div><div class="acts"><a class="btn ghost sm" href="/books/${d[0]}">Xem</a><a class="btn wine sm" href="/download/${d[0]}.pdf">Tải</a></div></div>`).join("") : `<p class="hint">Không tìm thấy tài liệu nào.</p>`}</section>
    <section class="card"><h2>Tìm tài liệu</h2><form method="get" action="/search"><label>Từ khoá<input name="q" value="${esc(q)}" placeholder="Ví dụ: Oracle"></label><button class="btn wine">Tìm kiếm</button></form><h2 style="margin-top:18px">Tải hàng loạt</h2><button class="btn ghost" type="button" id="dl20">Tải 20 tài liệu liên tiếp</button></section></div>`;
  };
  const TESTS = [
    ["Chèn mã SQL", "Tìm kiếm với chuỗi 1' UNION SELECT … ở Thư viện số.", "Cảnh báo Chèn mã SQL, mức Cao.", { href: "/search?q=1'%20UNION%20SELECT%20username,password%20FROM%20app_users--" }],
    ["Chèn mã script (XSS)", "Tìm kiếm với chuỗi &lt;script&gt;.", "Cảnh báo Chèn mã script, trang không chạy đoạn mã.", { href: "/search?q=%3Cscript%3Ealert(1)%3C/script%3E" }],
    ["Dò đường dẫn tệp", "Mở tài liệu với tham số ../../etc/passwd.", "Cảnh báo Dò đường dẫn tệp, mức Cao.", { href: "/books?file=../../etc/passwd" }],
    ["Dò mật khẩu", "Đăng nhập tài khoản hainv bằng mật khẩu sai, bấm 5 lần.", "Lần 5: cảnh báo Nghiêm trọng, IP bị chặn 30 phút, hainv bị khoá. Gỡ ở Quản trị CMS.", { post: "/login", fields: { username: "hainv", password: "sai-mat-khau" }, label: "Đăng nhập sai một lần" }],
    ["Vượt quyền", "Gửi yêu cầu nhập điểm khi không phải giảng viên.", "Ứng dụng trả 403, nhật ký ghi lượt sửa điểm bị từ chối.", { post: "/grades/update", fields: { sv2025002: "10" }, label: "Gửi yêu cầu nhập điểm" }],
    ["Lỗi máy chủ", "Gọi một chức năng làm ứng dụng trả mã 500.", "Cảnh báo Lỗi máy chủ, mức Trung bình.", { href: "/crm/loi-may-chu" }],
    ["Trang không tồn tại", "Mở một đường dẫn sai.", "Mã 404, không sinh cảnh báo.", { href: "/crm/trang-khong-co" }],
  ];
  const testPage = () => `<h1>Kiểm thử bảo mật</h1>
    <div class="test-grid">${TESTS.map(([t, d, e, a]) => `<article class="test"><b>${t}</b><p>${d}<br><b style="display:inline;color:var(--ink)">Mong đợi:</b> ${esc(e)}</p>${a.href ? `<a class="btn ghost" rel="nofollow" href="${esc(a.href)}">Chạy</a>` : post(a.post, a.label, a.fields, "btn ghost")}</article>`).join("")}</div>`;

  const withPanel = (s, ip, status, user, active, title, intro, kind, content, headers) =>
    ({ status, user, headers, render: async logId => shell(s, active, title, (await resultPanel(ip, logId, intro, kind)) + content) });

  async function handle(req, u, path, body, ip) {
    let s = session.get(req, "crm");
    const isPost = req.method === "POST", p = new URLSearchParams(body), me = s ? s.user : null;
    const owns = path === "/crm" || path.startsWith("/crm/") || /^\/(grades|tuition|profile|courses|exam|assignments|books|download|search|login)(\/|$)/.test(path);
    if (!owns) return null;
    if (isPost && !session.sameOrigin(req)) return { status: 403, html: "<p>Yêu cầu bị từ chối vì không gửi từ trang này.</p>", user: me };
    const who = me ? `<b>${esc(PEOPLE[me][0])}</b> (${esc(me)})` : "Khách";
    if (path === "/crm") return { status: 200, user: me, html: shell(s, "/crm", "Trang chủ", home(s)) };
    if (path === "/crm/logout" && isPost) return { status: 303, user: me, headers: { Location: "/crm", "Set-Cookie": session.end(req, "crm") }, html: "" };
    if (path === "/crm/kiem-thu") return { status: 200, user: me, html: shell(s, "/crm/kiem-thu", "Kiểm thử bảo mật", testPage()) };
    if (path === "/crm/loi-may-chu") return withPanel(s, ip, 500, me, "/crm/kiem-thu", "Lỗi máy chủ", `${who} vừa gọi một chức năng bị lỗi. Ứng dụng trả mã 500.`, null, testPage());
    if (path === "/login") {
      if (!isPost) return { status: 303, headers: { Location: "/crm" }, html: "", user: me };
      const usr = (p.get("username") || "").trim().slice(0, 50);
      if (Object.hasOwn(PEOPLE, usr) && DEMO_ACCOUNTS[usr] === p.get("password")) {
        const ns = { user: usr };
        return withPanel(ns, ip, 200, usr, "/crm", "Trang chủ", `Bạn vừa đăng nhập đúng bằng tài khoản <b>${esc(usr)}</b>.`, "login", home(ns), { "Set-Cookie": session.create(req, "crm", ns) });
      }
      return withPanel(s, ip, 401, usr, "/crm", "Đăng nhập", `Đăng nhập sai với tài khoản <b>${esc(usr)}</b>. Trang trả mã 401.`, "login", s ? testPage() : home(null, `<div class="notice bad"><span>Sai tài khoản hoặc mật khẩu.</span></div>`));
    }
    if (path === "/search") {
      const q = (u.searchParams.get("q") || "").slice(0, 200);
      return withPanel(s, ip, 200, me, "/books", "Tìm tài liệu", `${who} vừa tìm “<b>${esc(q)}</b>” trong Thư viện số.`, null, booksPage(q));
    }
    if (path === "/books" || path.startsWith("/books/")) {
      const id = path.slice(7), d = DOCS.find(x => x[0] === id);
      return withPanel(s, ip, id && !d ? 404 : 200, me, "/books", "Thư viện số", d ? `${who} vừa mở tài liệu <b>${esc(d[1])}</b>.` : `${who} vừa mở Thư viện số.`, null, booksPage());
    }
    if (path.startsWith("/download/")) return withPanel(s, ip, 200, me, "/books", "Thư viện số", `${who} vừa tải tệp <b>${esc(safeDecode(path.slice(10)).slice(0, 80))}</b>.`, "download", booksPage());
    if (path === "/grades/update") {
      if (!isPost) return { status: 303, headers: { Location: "/grades" }, html: "", user: me };
      const why = need(s, "GIANG_VIEN");
      if (why) return withPanel(s, ip, why === "login" ? 401 : 403, me, "/grades", "Nhập điểm", `${who} vừa gửi yêu cầu sửa điểm nhưng không có quyền. Trang trả mã ${why === "login" ? 401 : 403}.`, null, s ? testPage() : denied(why));
      return withPanel(s, ip, 200, me, "/grades", "Nhập điểm", `Giảng viên ${who} vừa lưu điểm lớp IT7322.`, null, gradesPage(s));
    }
    const pages = { "/grades": [null, "Bảng điểm", "xem bảng điểm", gradesPage], "/tuition": ["SINH_VIEN", "Học phí", "xem học phí", tuitionPage], "/profile": [null, "Hồ sơ", "xem hồ sơ cá nhân", profilePage],
      "/courses": ["SINH_VIEN", "Đăng ký học phần", "mở trang đăng ký học phần", coursesPage], "/exam": [null, "Học trực tuyến", "mở ứng dụng học trực tuyến", examPage] };
    if (path === "/courses/register" && isPost) {
      const why = need(s, "SINH_VIEN"); if (why) return withPanel(s, ip, why === "login" ? 401 : 403, me, "/courses", "Đăng ký học phần", `${who} vừa đăng ký học phần nhưng không có quyền.`, null, denied(why));
      return withPanel(s, ip, 200, me, "/courses", "Đăng ký học phần", `${who} vừa đăng ký học phần <b>${esc((p.get("course") || "").slice(0, 10))}</b>.`, null, coursesPage());
    }
    if (path === "/assignments/submit" && isPost) {
      const why = need(s); if (why) return withPanel(s, ip, 401, me, "/exam", "Học trực tuyến", `Khách vừa nộp bài nhưng chưa đăng nhập.`, null, denied(why));
      return withPanel(s, ip, 200, me, "/exam", "Học trực tuyến", `${who} vừa nộp bài tập lớn.`, null, examPage());
    }
    if (path.startsWith("/exam/")) { const why = need(s); return withPanel(s, ip, why ? 401 : 200, me, "/exam", "Phòng thi", `${who} vừa vào phòng thi.`, null, why ? denied(why) : examPage()); }
    const pg = pages[path];
    if (pg) {
      const why = need(s, pg[0]);
      if (why) return withPanel(s, ip, why === "login" ? 401 : 403, me, path, pg[1], `${who} vừa ${pg[2]} nhưng ${why === "login" ? "chưa đăng nhập" : "không đúng vai trò"}. Trang trả mã ${why === "login" ? 401 : 403}.`, null, denied(why));
      return withPanel(s, ip, 200, me, path, pg[1], `${who} vừa ${pg[2]}.`, null, pg[3](s));
    }
    return withPanel(s, ip, 404, me, null, "Không tìm thấy", `${who} vừa mở một đường dẫn không tồn tại. Trang trả mã 404.`, null, `<section class="card"><h2>Không tìm thấy trang</h2><p class="lead"><a href="/crm">Về trang chủ</a></p></section>`);
  }

  return { handle };
};
