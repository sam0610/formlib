/**
 * 表格範本庫 — Google Drive 後端（Google Apps Script）
 *
 * 範本 PDF、縮圖同 index.json 放喺 Sam 自己 Google Drive 嘅私人資料夾；
 * 使用者名單放喺同一個資料夾入面嘅 Google Sheet。
 * 呢個 Script 以 Sam 身份執行，同事只係用 Google 登入攞電郵，唔會直接接觸 Drive。
 *
 * 安裝步驟見 gas/README.md。
 *
 * 指令碼屬性（專案設定 → 指令碼屬性）：
 *   CLIENT_ID    Google OAuth 用戶端 ID（xxxx.apps.googleusercontent.com）— 必填
 *   OWNER_EMAIL  永遠係主管嘅 Gmail（setup() 自動填你自己）
 *   FOLDER_ID    Drive 資料夾 ID（setup() 自動建立）
 *   SHEET_ID     使用者名單 Sheet ID（setup() 自動建立）
 *   SECRET       簽登入憑證用嘅隨機字串（setup() 自動產生，唔好外洩）
 */

var SESSION_DAYS = 30;          // 登入一次記住幾多日
var KEEP_VERSIONS = 3;          // 每個範本保留幾多個版本（同 GitHub 版一樣）
var ROLES = ['admin', 'user', 'pending'];

/* ---------------- 一次性設定 ---------------- */

function setup() {
  var P = PropertiesService.getScriptProperties();
  var folderId = P.getProperty('FOLDER_ID');
  if (!folderId) { folderId = DriveApp.createFolder('表格範本庫（資料，唔好分享）').getId(); P.setProperty('FOLDER_ID', folderId); }
  var folder = DriveApp.getFolderById(folderId);
  if (!P.getProperty('SHEET_ID')) {
    var ss = SpreadsheetApp.create('表格範本庫 使用者名單');
    var sh = ss.getSheets()[0]; sh.setName('users');
    sh.appendRow(['email', 'role', 'name', 'last_login', 'requested_at']);
    sh.setFrozenRows(1);
    DriveApp.getFileById(ss.getId()).moveTo(folder);
    P.setProperty('SHEET_ID', ss.getId());
  }
  if (!P.getProperty('SECRET')) P.setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  if (!P.getProperty('OWNER_EMAIL')) P.setProperty('OWNER_EMAIL', Session.getEffectiveUser().getEmail().toLowerCase());
  if (!indexFile_()) folder.createFile('index.json', '[]', 'application/json');
  Logger.log('完成。資料夾：https://drive.google.com/drive/folders/' + folderId);
  Logger.log('主管：' + P.getProperty('OWNER_EMAIL'));
  if (!P.getProperty('CLIENT_ID')) Logger.log('⚠️ 未設定 CLIENT_ID（Google OAuth 用戶端 ID），請喺指令碼屬性加入。');
}

/** 由 GitHub 公開 repo 搬現有範本過嚟（只需行一次；可重複行，已搬過嘅會略過）。 */
function importFromGitHub() {
  var repo = 'sam0610/formlib', branch = 'main';
  var raw = function (p) { return 'https://raw.githubusercontent.com/' + repo + '/' + branch + '/' + p; };
  var src = JSON.parse(UrlFetchApp.fetch(raw('data/index.json')).getContentText());
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var items = readIndex_(), have = {};
    items.forEach(function (x) { have[x.id] = true; });
    var folder = folder_(), n = 0;
    src.forEach(function (t) {
      if (have[t.id]) return;
      var pdf = UrlFetchApp.fetch(raw(t.file_path)).getBlob().setName(t.id + '.pdf').setContentType('application/pdf');
      var it = JSON.parse(JSON.stringify(t));
      it.file_path = folder.createFile(pdf).getId();
      it.thumb_path = '';
      if (t.thumb_path) {
        var r = UrlFetchApp.fetch(raw(t.thumb_path), { muteHttpExceptions: true });
        if (r.getResponseCode() === 200) it.thumb_path = folder.createFile(r.getBlob().setName(t.id + '.jpg').setContentType('image/jpeg')).getId();
      }
      items.push(it); n++;
      writeIndex_(items); // 逐個寫，中途超時都唔會白做
    });
    Logger.log('搬咗 ' + n + ' 個（共 ' + items.length + ' 個）');
  } finally { lock.releaseLock(); }
}

/* ---------------- 網址入口 ---------------- */

function doGet() { return ContentService.createTextOutput('表格範本庫 API 運作中'); }

function doPost(e) {
  var out;
  try { out = handle_(JSON.parse(e.postData.contents)); }
  catch (err) { out = { ok: false, error: String((err && err.message) || err), code: (err && err.code) || '' }; if (err && err.user) out.user = err.user; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function fail_(code, msg, extra) { var e = new Error(msg); e.code = code; if (extra) for (var k in extra) e[k] = extra[k]; return e; }

function handle_(q) {
  if (q.action === 'login') return login_(q.credential);
  var me = whoami_(q.session);
  var A = {
    me: function () { return { user: me }; },
    list: function () { return { items: listItems_(me), user: me }; },
    file: function () { return { b64: fileB64_(q.id, me) }; }
  };
  var ADMIN = {
    publish: function () { return publish_(q, me); },
    saveDraft: function () { return saveDraft_(q, me); },
    setActive: function () { return mutate_(function (items) { var t = find_(items, q.id); return items.map(function (x) { if (x.name === t.name && !x.draft) x.active = x.id === t.id; return x; }); }); },
    deactivate: function () { return mutate_(function (items) { find_(items, q.id).active = false; return items; }); },
    setNote: function () { return mutate_(function (items) { find_(items, q.id).note = String(q.note || ''); return items; }); },
    updateInfo: function () {
      var info = pick_(q.info || {}, ['name', 'code', 'category']);
      return mutate_(function (items) { return items.map(function (x) { if (x.name === q.name && !x.draft) for (var k in info) x[k] = info[k]; return x; }); });
    },
    remove: function () {
      var gone = null;
      mutate_(function (items) { gone = find_(items, q.id); return items.filter(function (x) { return x.id !== q.id; }); });
      trash_([gone.file_path, gone.thumb_path]); return {};
    },
    users: function () { return { users: users_().rows.map(function (r) { return pick_(r, ['email', 'role', 'name', 'last_login', 'requested_at']); }), owner: owner_() }; },
    setUser: function () { return setUser_(q.email, q.role); },
    delUser: function () { return delUser_(q.email, me); }
  };
  if (A[q.action]) return ok_(A[q.action]());
  if (ADMIN[q.action]) { if (me.role !== 'admin') throw fail_('forbidden', '只有主管可以做呢個動作'); return ok_(ADMIN[q.action]()); }
  throw fail_('bad', '未知動作：' + q.action);
}
function ok_(o) { o = o || {}; o.ok = true; return o; }
function pick_(o, keys) { var r = {}; keys.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }

/* ---------------- 登入 ---------------- */

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function owner_() { return prop_('OWNER_EMAIL').toLowerCase(); }

/** 驗證 Google 登入（ID token），返回 { email, name } */
function verifyGoogle_(credential) {
  var cid = prop_('CLIENT_ID'); if (!cid) throw fail_('config', '伺服器未設定 CLIENT_ID');
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential || ''), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw fail_('auth', 'Google 登入無效，請再試');
  var j = JSON.parse(r.getContentText());
  if (j.aud !== cid) throw fail_('auth', 'Google 登入唔係俾呢個程式用');
  if (j.iss !== 'accounts.google.com' && j.iss !== 'https://accounts.google.com') throw fail_('auth', 'Google 登入來源唔啱');
  if (String(j.email_verified) !== 'true') throw fail_('auth', '呢個 Google 帳戶嘅電郵未驗證');
  if (Number(j.exp) * 1000 < Date.now()) throw fail_('auth', 'Google 登入已過期，請再試');
  return { email: String(j.email).toLowerCase(), name: j.name || '' };
}

function login_(credential) {
  var g = verifyGoogle_(credential);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  var u;
  try {
    var U = users_(); u = U.find(g.email);
    var now = new Date().toISOString();
    if (!u) {
      var role = g.email === owner_() ? 'admin' : 'pending';
      U.sh.appendRow([g.email, role, g.name, role === 'admin' ? now : '', role === 'pending' ? now : '']);
      u = { email: g.email, role: role, name: g.name };
    } else {
      if (g.email === owner_() && u.role !== 'admin') { U.set(u, 'role', 'admin'); u.role = 'admin'; }
      if (u.role !== 'pending') { U.set(u, 'last_login', now); if (g.name && g.name !== u.name) U.set(u, 'name', g.name); }
    }
  } finally { lock.releaseLock(); }
  var user = { email: u.email, name: g.name || u.name, role: u.role };
  if (u.role === 'pending') return ok_({ status: 'pending', user: user });
  return ok_({ status: 'ok', session: sign_({ e: u.email, x: Date.now() + SESSION_DAYS * 864e5 }), user: user });
}

function sign_(payload) {
  var p = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  return p + '.' + Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(p, prop_('SECRET')));
}

/** 檢查登入憑證；角色每次都由名單讀，所以主管移除某人即時生效。 */
function whoami_(session) {
  var parts = String(session || '').split('.');
  if (parts.length !== 2) throw fail_('auth', '請先登入');
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], prop_('SECRET')));
  if (sig !== parts[1]) throw fail_('auth', '登入資料無效，請重新登入');
  var p = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!p.x || p.x < Date.now()) throw fail_('auth', '登入已過期，請重新登入');
  var u = users_().find(p.e);
  if (!u) throw fail_('auth', '你已被移出使用者名單');
  if (u.role === 'pending') throw fail_('pending', '等緊主管批准', { user: { email: u.email, name: u.name, role: u.role } });
  return { email: u.email, name: u.name, role: u.role };
}

/* ---------------- 使用者名單（Google Sheet） ---------------- */

function users_() {
  var sh = SpreadsheetApp.openById(prop_('SHEET_ID')).getSheetByName('users');
  var v = sh.getDataRange().getValues(), head = v[0], rows = [];
  for (var i = 1; i < v.length; i++) {
    var r = { _row: i + 1 }; head.forEach(function (h, c) { var x = v[i][c]; r[h] = x instanceof Date ? x.toISOString() : String(x == null ? '' : x); });
    r.email = r.email.trim().toLowerCase(); r.role = ROLES.indexOf(r.role) >= 0 ? r.role : 'user';
    if (r.email) rows.push(r);
  }
  return {
    sh: sh, rows: rows,
    find: function (email) { email = String(email || '').toLowerCase(); for (var i = 0; i < rows.length; i++) if (rows[i].email === email) return rows[i]; return null; },
    set: function (r, key, val) { sh.getRange(r._row, head.indexOf(key) + 1).setValue(val); r[key] = val; }
  };
}

function setUser_(email, role) {
  email = String(email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw fail_('bad', '電郵格式唔啱');
  if (role !== 'admin' && role !== 'user') throw fail_('bad', '角色只可以係主管或同事');
  if (email === owner_() && role !== 'admin') throw fail_('bad', '擁有人一定係主管');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var U = users_(), u = U.find(email);
    if (u) U.set(u, 'role', role); else U.sh.appendRow([email, role, '', '', '']);
  } finally { lock.releaseLock(); }
  return {};
}

function delUser_(email, me) {
  email = String(email || '').trim().toLowerCase();
  if (email === owner_()) throw fail_('bad', '唔可以移除擁有人');
  if (email === me.email) throw fail_('bad', '唔可以移除自己');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try { var U = users_(), u = U.find(email); if (u) U.sh.deleteRow(u._row); } finally { lock.releaseLock(); }
  return {};
}

/* ---------------- 範本（Drive） ---------------- */

function folder_() { return DriveApp.getFolderById(prop_('FOLDER_ID')); }
function indexFile_() {
  var id = prop_('FOLDER_ID'); if (!id) return null;
  var it = DriveApp.getFolderById(id).getFilesByName('index.json');
  return it.hasNext() ? it.next() : null;
}
function readIndex_() { var f = indexFile_(); return f ? JSON.parse(f.getBlob().getDataAsString() || '[]') : []; }
function writeIndex_(items) {
  var f = indexFile_(), txt = JSON.stringify(items, null, 1);
  if (f) f.setContent(txt); else folder_().createFile('index.json', txt, 'application/json');
}
function find_(items, id) { for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i]; throw fail_('bad', '搵唔到範本（可能已被刪除）'); }
function mutate_(fn) {
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try { writeIndex_(fn(readIndex_())); } finally { lock.releaseLock(); }
  return {};
}
function trash_(ids) { ids.forEach(function (id) { if (!id) return; try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } }); }

function listItems_(me) {
  var cache = CacheService.getScriptCache();
  return readIndex_().filter(function (t) { return me.role === 'admin' || !t.draft; }).map(function (t) {
    var th = '';
    if (t.thumb_path) {
      th = cache.get('th:' + t.thumb_path);
      if (!th) { try { th = 'data:image/jpeg;base64,' + Utilities.base64Encode(DriveApp.getFileById(t.thumb_path).getBlob().getBytes()); if (th.length < 95000) cache.put('th:' + t.thumb_path, th, 21600); } catch (e) { th = ''; } }
    }
    t.thumb = th; return t;
  });
}

/** 只准讀 index.json 入面登記咗嘅 PDF，唔會讀到 Drive 其他檔案 */
function fileB64_(id, me) {
  var t = readIndex_().filter(function (x) { return x.file_path === id; })[0];
  if (!t || (t.draft && me.role !== 'admin')) throw fail_('bad', '搵唔到範本檔案');
  return Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes());
}

function saveFiles_(q) {
  var folder = folder_(), fid = Utilities.getUuid();
  var m = pick_(q.meta || {}, ['name', 'by', 'code', 'category', 'note', 'field_count']);
  if (!m.name) throw fail_('bad', '未有範本名稱');
  m.file_path = folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.pdf), 'application/pdf', fid + '.pdf')).getId();
  m.thumb_path = q.thumb ? folder.createFile(Utilities.newBlob(Utilities.base64Decode(q.thumb), 'image/jpeg', fid + '.jpg')).getId() : '';
  return m;
}

function publish_(q) {
  var m = saveFiles_(q), gone = [];
  mutate_(function (items) {
    var same = items.filter(function (x) { return x.name === m.name && !x.draft; });
    var version = Math.max.apply(null, [0].concat(same.map(function (x) { return x.version; }))) + 1;
    var tid = (same.filter(function (x) { return x.tid; })[0] || {}).tid || Utilities.getUuid();
    var cur = m; cur.id = Utilities.getUuid(); cur.tid = tid; cur.version = version; cur.active = true; cur.draft = false; cur.created_at = new Date().toISOString();
    var next = items.map(function (x) { if (x.name === m.name && x.active) x.active = false; return x; }).concat([cur]);
    var drop = {};
    next.filter(function (x) { return x.name === m.name && !x.draft; }).sort(function (a, b) { return b.version - a.version; }).slice(KEEP_VERSIONS).forEach(function (x) { drop[x.id] = 1; });
    if (q.dropId) drop[q.dropId] = 1;
    gone = next.filter(function (x) { return drop[x.id]; });
    return next.filter(function (x) { return !drop[x.id]; });
  });
  trash_([].concat.apply([], gone.map(function (g) { return [g.file_path, g.thumb_path]; })));
  return {};
}

function saveDraft_(q) {
  var m = saveFiles_(q), old = null, rid = null;
  mutate_(function (items) {
    old = items.filter(function (x) { return x.draft && (x.id === q.id || x.name === m.name); })[0] || null;
    rid = old ? old.id : Utilities.getUuid();
    m.id = rid; m.version = 0; m.active = false; m.draft = true; m.created_at = new Date().toISOString();
    return old ? items.map(function (x) { return x.id === rid ? m : x; }) : items.concat([m]);
  });
  if (old) trash_([old.file_path, old.thumb_path]);
  return { id: rid };
}
