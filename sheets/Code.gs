/**
 * 스마트폰 교육 — 설문 결과·수업 기록을 구글 시트에 모으기 (여러 기기·선생님이 함께 쓰는 저장소)
 *
 * 사용법은 같은 폴더의 시트_연동_안내.md 를 보세요.
 * 1) 아래 TOKEN 값을 아무도 모를 긴 문자로 바꿉니다. (앱에서 비밀번호를 처음 정하거나 잊었을 때만 씀)
 * 2) 배포 → 새 배포 → 유형: 웹 앱 / 실행 계정: 나 / 액세스: 모든 사용자
 *
 * 탭 구성
 *  - 학생        : 한 분당 한 줄. 현재 주차·다음 수업에 할 것·마지막 방문 (인수인계용)
 *  - 수업기록    : 수업 한 번당 한 줄 (배운 내용 체크 + 메모). 메모는 시트에서 고쳐도 앱에 반영됨
 *  - 교육내용    : 기초·심화 교육 목록 (앱의 '📚 교육 내용'에서 고친 것). 보기용 — 고치는 건 앱에서
 *  - 예약 / 막은 날 : 앱의 '📅 예약표' (보기용 — 고치는 건 앱에서). 지운 예약은 상태 '삭제'로 남음
 *  - 방문기록    : 앱의 '📋 방문 기록' (디지털 e숲 방문자 리스트). 보기용 — 고치는 건 앱에서
 *  (기존 예약표 자동 가져오기를 켜면 예전 달력 모양 예약표도 읽음 — 아래 '기존 예약표 자동 가져오기')
 *  - 응답 원본   : 설문 답 전체 (한 분당 한 줄)
 *  - 한눈에 보기 / 주차별 수업 : 응답 원본을 자동으로 집계
 *  (관리자 비밀번호는 탭이 아니라 '프로젝트 설정 → 스크립트 속성'에 확인값으로만 저장)
 */

const TOKEN = '여기에-비밀값을-넣으세요';

const SHEET_STUDENTS = '학생';
const SHEET_SESSIONS = '수업기록';
const SHEET_RAW = '응답 원본';
const SHEET_SUMMARY = '한눈에 보기';
const SHEET_CURRICULUM = '교육내용';
const SHEET_CURRICULUM_DATA = '교육내용_데이터';   // 앱이 읽는 원본 (고치지 마세요)
const SHEET_WEEKS = '주차별 수업';
const SHEET_BOOKINGS = '예약';
const SHEET_BLOCKS = '막은 날';
const SHEET_VISITS = '방문기록';

const STUDENT_HEADERS = ['학생ID', '이름', '태어난 해', '개인정보 동의', '등록일', '현재 주차', '다음 수업에 할 것', '진도(체크/전체)', '마지막 방문', '수정시각', '데이터(JSON) — 고치지 마세요'];
const SESSION_HEADERS = ['기록ID', '학생ID', '이름', '수업일', '주차', '배운 내용', '체크코드', '메모', '기록시각'];
const S_DATA = STUDENT_HEADERS.length - 1;   // 데이터(JSON) 칸 위치 (0부터)
const BOOKING_HEADERS = ['예약ID', '날짜', '요일', '시간', '끝', '누구', '무슨 교육', '메모', '상태', '수정시각', '데이터(JSON) — 고치지 마세요'];
const BLOCK_HEADERS = ['ID', '날짜', '이유', '상태', '수정시각'];
const VISIT_HEADERS = ['기록ID', '방문일자', '요일', '방문시간', '거주동', '성별', '이름', '연령대', '진행교육', '예약', '특이사항 / 사례', '상태', '수정시각', '데이터(JSON) — 고치지 마세요'];

/* ---------- 앱 → 시트 ----------
 * 로그인 없이 되는 것: status(새 버전인지 확인) · login · setPassword(TOKEN을 아는 사람만)
 * 나머지는 로그인하고 받은 출입증(pass)이 있어야 함 */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    if (action === 'status') return json_({ ok: true, v: API_VERSION, ready: !!prop_('ADMIN_PASSWORD') });
    if (action === 'login') return json_(locked_(() => login_(data)));
    if (action === 'setPassword') return json_(locked_(() => setPassword_(data)));
    if (!allowed_(data)) return json_(NEED_LOGIN);
    if (action === 'changePassword') return json_(locked_(() => changePassword_(data)));
    if (action === 'oldSheet') return json_(oldSheet_(data));
    if (action === 'pull') { autoOld_(); return json_(pull_(data.rev)); }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const out = locked_(() => {
      if (action === 'upsertStudent') upsertStudent_(ss, data);
      else if (action === 'addSession') addSession_(ss, data);
      else if (action === 'saveCurriculum') saveCurriculum_(ss, data);
      else if (action === 'saveSchedule') saveSchedule_(ss, data);
      else if (action === 'saveVisits') saveVisits_(ss, data);
      else if (action === 'savePin') savePin_(data);                       // 예전 버전 앱 호환
      else if (data.headers && data.values) upsertRaw_(ss, data);          // 예전 버전 앱 호환
      else return { ok: false, error: '알 수 없는 요청: ' + action };
      SpreadsheetApp.flush();
      setProp_('REV', Utilities.getUuid());   // '바뀐 것이 있다'는 표시 → 다른 기기가 새로 받아 감
      return { ok: true };
    });
    return json_(out);
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

/* ---------- 예전 버전 앱이 쓰던 주소 방식 (비밀번호를 정하기 전까지만 동작) ---------- */
function doGet(e) {
  const p = e.parameter || {};
  if (!legacyToken_(p.token)) return json_({ ok: false, error: prop_('ADMIN_PASSWORD') ? '앱을 새로고침하고 비밀번호로 로그인해 주세요' : '비밀값이 맞지 않습니다' });
  if (p.action === 'pull') return json_(pull_());
  if (p.action === 'pin') return json_({ ok: true, pin: readPin_() });
  return json_({ ok: true, sheet: SpreadsheetApp.getActiveSpreadsheet().getName() });
}

/* 시트 → 앱. rev가 그대로면 바뀐 것이 없다는 답만 (읽기 전에 표시를 먼저 읽어야 빠지는 것이 없음) */
function pull_(rev) {
  const now = prop_('REV') || '';
  if (rev && rev === now) return { ok: true, rev: now, same: true };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return { ok: true, rev: now, students: readStudents_(ss), sessions: readSessions_(ss), curriculum: readCurriculum_(ss), schedule: readSchedule_(ss), visits: readVisits_(ss), pin: readPin_() };
}

function locked_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

/* ---------- 로그인 ----------
 * 비밀번호는 그대로 저장하지 않고 확인값만 '스크립트 속성'에 저장 (시트를 공유받은 사람에게도 안 보임)
 * 출입증 = 만료시각.세대.임의값.서명 — 비밀번호를 바꾸면 세대(EPOCH)가 올라가서 예전 출입증은 모두 못 씀 */
const API_VERSION = 2;
const NEED_LOGIN = { ok: false, code: 'login', error: '다시 로그인해 주세요' };
const MIN_PASSWORD = 4;                  // 비밀번호 최소 글자 수. 개발 중이라 PIN(숫자 4자리)도 허용 — 실제로 쓰기 전에 10으로 올리기
const MAX_FAILS = 10;                    // 이만큼 틀리면
const LOCK_MS = 5 * 60 * 1000;           // 이 시간 동안 로그인을 막음 (계속 찍어 보는 것 방지)
const DAY_MS = 24 * 60 * 60 * 1000;

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function setProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, v); }
function sign_(text, key) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8));
}
function same_(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}
function passwordHash_(password, salt) {
  let h = salt;
  for (let i = 0; i < 300; i++) h = sign_(h + password, salt);
  return h;
}
function tokenReady_() { return TOKEN.length >= 8 && TOKEN.indexOf('여기에') < 0; }   // 자리표시 그대로면 못 쓰게
function legacyToken_(token) { return !prop_('ADMIN_PASSWORD') && TOKEN.indexOf('여기에') < 0 && same_(token, TOKEN); }

function allowed_(data) {
  if (!data.pass) return legacyToken_(data.token);
  const p = String(data.pass).split('.');
  const secret = prop_('SESSION_SECRET');
  return p.length === 4 && !!secret && same_(p[3], sign_(p.slice(0, 3).join('.'), secret))
    && Number(p[0]) > Date.now() && p[1] === String(prop_('EPOCH') || 0);
}
function newSession_(remember) {
  if (!prop_('SESSION_SECRET')) setProp_('SESSION_SECRET', Utilities.getUuid() + Utilities.getUuid());
  const exp = Date.now() + (remember ? 30 * DAY_MS : DAY_MS / 2);
  const body = [exp, prop_('EPOCH') || 0, Utilities.getUuid()].join('.');
  return { ok: true, pass: body + '.' + sign_(body, prop_('SESSION_SECRET')), exp: exp };
}

/* 틀린 횟수 세기. check()가 참이면 통과(null), 아니면 앱에 보낼 오류 */
function guard_(check, wrong) {
  const f = JSON.parse(prop_('LOGIN_FAILS') || '{"n":0,"until":0}');
  if (f.until > Date.now()) return { ok: false, code: 'wait', error: '여러 번 틀려서 잠시 막혔어요. ' + Math.ceil((f.until - Date.now()) / 60000) + '분 뒤에 다시 해 주세요' };
  if (check()) { if (f.n) setProp_('LOGIN_FAILS', '{"n":0,"until":0}'); return null; }
  f.n++;
  setProp_('LOGIN_FAILS', JSON.stringify(f.n >= MAX_FAILS ? { n: 0, until: Date.now() + LOCK_MS } : { n: f.n, until: 0 }));
  return { ok: false, code: 'wrong', error: wrong };
}
function passwordOk_(password) {
  const saved = JSON.parse(prop_('ADMIN_PASSWORD') || 'null');
  return !!saved && same_(passwordHash_(String(password || ''), saved.salt), saved.hash);
}
function savePassword_(password) {
  password = String(password || '');
  if (password.length < MIN_PASSWORD || password.length > 100) return { ok: false, error: '비밀번호는 ' + MIN_PASSWORD + '자 이상이어야 해요' };
  if (MIN_PASSWORD >= 10 && /^\d+$/.test(password)) return { ok: false, error: '숫자로만 된 비밀번호는 쓸 수 없어요' };
  const salt = Utilities.getUuid();
  setProp_('ADMIN_PASSWORD', JSON.stringify({ salt: salt, hash: passwordHash_(password, salt) }));
  setProp_('EPOCH', String(Number(prop_('EPOCH') || 0) + 1));   // 다른 기기는 모두 다시 로그인
  PropertiesService.getScriptProperties().deleteProperty('ADMIN_PIN');
  return null;
}

function login_(data) {
  if (!prop_('ADMIN_PASSWORD')) return { ok: false, code: 'setup', error: '아직 비밀번호를 정하지 않았어요' };
  return guard_(() => passwordOk_(data.password), '비밀번호가 달라요') || newSession_(data.remember);
}
/* 처음 정하기 · 잊었을 때: 비밀값(TOKEN)을 아는 사람만 */
function setPassword_(data) {
  if (!tokenReady_()) return { ok: false, error: 'Code.gs의 TOKEN을 8자 이상의 나만 아는 값으로 바꾸고 새 버전으로 배포해 주세요' };
  return guard_(() => same_(data.token, TOKEN), '비밀값이 맞지 않아요') || savePassword_(data.next) || newSession_(data.remember);
}
function changePassword_(data) {
  return guard_(() => passwordOk_(data.password), '지금 비밀번호가 달라요') || savePassword_(data.next) || newSession_(data.remember);
}

/* ---------- 예전 버전 앱의 공용 PIN (비밀번호를 정하면 지워짐) ---------- */
function readPin_() {
  const raw = PropertiesService.getScriptProperties().getProperty('ADMIN_PIN');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (err) { return null; }
}
function savePin_(data) {
  const cur = readPin_();
  if (!data.hash || !data.updatedAt) throw new Error('PIN 정보가 없습니다');
  if (cur && String(cur.updatedAt) > String(data.updatedAt)) return;   // 다른 기기에서 더 최근에 바꿨으면 그대로
  PropertiesService.getScriptProperties().setProperty('ADMIN_PIN', JSON.stringify({ hash: String(data.hash), updatedAt: String(data.updatedAt) }));
}

/* ---------- 학생 ---------- */
function upsertStudent_(ss, data) {
  const s = data.student, sum = data.summary || {};
  const sh = table_(ss, SHEET_STUDENTS, STUDENT_HEADERS, 2);
  const row = [s.id, s.name, s.birthYear || '', s.consent ? '동의' : '미동의', day_(s.createdAt),
    sum.currentWeek || '', sum.nextTodo || '', sum.progress || '', day_(sum.lastVisit), s.updatedAt || '', JSON.stringify(s)];
  if (!newerInSheet_(sh, s.id, 9, s.updatedAt)) upsert_(sh, row);   // 다른 기기에서 더 최근에 고쳤으면 그대로 둠
  if (data.surveyRow) upsertRaw_(ss, data.surveyRow);
}

function readStudents_(ss) {
  const sh = ss.getSheetByName(SHEET_STUDENTS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, STUDENT_HEADERS.length).getDisplayValues()
    .filter((r) => r[0] && r[S_DATA])
    .map((r) => {
      try {
        const s = JSON.parse(r[S_DATA]);
        // 시트에서 이름·태어난 해를 고쳤으면 그걸 따름
        s.name = r[1] || s.name;
        s.birthYear = r[2] || '';
        return s;
      } catch (err) { return null; }
    })
    .filter(Boolean);
}

/* ---------- 수업기록 ---------- */
function addSession_(ss, data) {
  const c = data.session, d = data.display || {};
  const sh = table_(ss, SHEET_SESSIONS, SESSION_HEADERS, 3);
  // 체크코드: 체크한 것은 그대로, 체크 취소한 것은 앞에 '-', 어려워하신 것은 앞에 '!'
  const codes = (c.checked || []).concat((c.unchecked || []).map((k) => '-' + k), (c.hard || []).map((k) => '!' + k)).join(',');
  upsert_(sh, [c.id, c.studentId, d.name || '', day_(c.date), c.week === 0 ? '심화' : c.week + '주차', d.checked || '', codes,
    c.memo || '', c.createdAt || '']);

  // 학생 탭의 '현재 주차·다음 수업에 할 것·진도·마지막 방문'도 같이 갱신
  const st = ss.getSheetByName(SHEET_STUDENTS);
  const at = st ? findRow_(st, c.studentId) : -1;
  const m = data.summary;
  if (at > 0 && m) {
    st.getRange(at, 6, 1, 4).setValues([[text_(m.currentWeek), text_(m.nextTodo), text_(m.progress || ''), text_(day_(m.lastVisit))]]);
  }
}

function readSessions_(ss) {
  const sh = ss.getSheetByName(SHEET_SESSIONS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, SESSION_HEADERS.length).getDisplayValues()
    .filter((r) => r[0] && r[1])
    .map((r) => {
      const codes = r[6] ? r[6].split(',') : [];
      return {
        id: r[0], studentId: r[1], date: r[3], week: r[4] === '심화' ? 0 : (parseInt(r[4], 10) || 1),
        checked: codes.filter((k) => k[0] !== '-' && k[0] !== '!'), unchecked: codes.filter((k) => k[0] === '-').map((k) => k.slice(1)),
        hard: codes.filter((k) => k[0] === '!').map((k) => k.slice(1)),
        memo: r[7], createdAt: r[8],
      };
    });
}

/* ---------- 교육 내용 목록 ---------- */
function saveCurriculum_(ss, data) {
  const cur = data.curriculum || {};
  const old = readCurriculum_(ss);
  if (old && (old.updatedAt || '') > (cur.updatedAt || '')) return;   // 더 최근 것이 이미 있으면 덮어쓰지 않음
  const raw = getOrCreate_(ss, SHEET_CURRICULUM_DATA);
  raw.getRange(1, 1).setValue(JSON.stringify(cur));
  // 보기용 표
  const sh = getOrCreate_(ss, SHEET_CURRICULUM);
  sh.clearContents();
  const t = data.table || [];
  if (t.length) {
    sh.getRange(1, 1, t.length, t[0].length).setValues(t.map((r) => r.map(text_)));
    sh.getRange(1, 1, 1, t[0].length).setFontWeight('bold').setBackground('#e9edf3');
    sh.setFrozenRows(1);
  }
}
function readCurriculum_(ss) {
  const raw = ss.getSheetByName(SHEET_CURRICULUM_DATA);
  if (!raw || raw.getLastRow() < 1) return null;
  try { return JSON.parse(raw.getRange(1, 1).getDisplayValue()); } catch (err) { return null; }
}

/* ---------- 예약표 ---------- */
function saveSchedule_(ss, data) {
  const bookings = (data.bookings || []).map((b) => {
    const d = b.display || {};
    const { display, ...raw } = b;
    return [b.id, b.date, d.weekday || '', b.time || '', b.end || '', d.people || '', b.what || '', b.memo || '',
      b.deleted ? (b.autoRemovedBy ? '자동 삭제(미참)' : '삭제') : b.canceled ? '취소' : b.noShow ? '미참' : '', b.updatedAt || '', JSON.stringify(raw)];
  });
  bulkUpsert_(table_(ss, SHEET_BOOKINGS, BOOKING_HEADERS, 2), bookings, 9);
  const blocks = (data.blocks || []).map((b) => {
    return [b.id, b.date, b.reason || '', b.deleted ? '풀림' : b.holiday ? '공휴일' : '막음', b.updatedAt || ''];
  });
  bulkUpsert_(table_(ss, SHEET_BLOCKS, BLOCK_HEADERS, 2), blocks, 4);
}
function newerInSheet_(sh, id, col, updatedAt) {
  const at = findRow_(sh, id);
  return at > 0 && String(sh.getRange(at, col + 1).getDisplayValue()) > String(updatedAt || '');
}
function readSchedule_(ss) {
  const out = { bookings: [], blocks: [] };
  const bk = ss.getSheetByName(SHEET_BOOKINGS);
  if (bk && bk.getLastRow() > 1) {
    out.bookings = bk.getRange(2, 1, bk.getLastRow() - 1, BOOKING_HEADERS.length).getDisplayValues()
      .filter((r) => r[0] && r[10])
      .map((r) => { try { return JSON.parse(r[10]); } catch (err) { return null; } })
      .filter(Boolean);
  }
  const bl = ss.getSheetByName(SHEET_BLOCKS);
  if (bl && bl.getLastRow() > 1) {
    out.blocks = bl.getRange(2, 1, bl.getLastRow() - 1, BLOCK_HEADERS.length).getDisplayValues()
      .filter((r) => r[0] && r[1])
      .map((r) => ({ id: r[0], date: r[1], reason: r[2], deleted: r[3] === '풀림', holiday: r[3] === '공휴일', updatedAt: r[4] }));
  }
  return out;
}


/* ---------- 기존 예약표 자동 가져오기 (담당자가 바뀔 때까지 잠깐 쓰는 기능) ----------
 * 예전에 쓰던 달력 모양 예약표(링크가 있으면 볼 수 있는 구글 시트)를 읽어서 앱 예약으로 넣음
 *  - 기존 시트 주소는 코드가 아니라 '스크립트 속성'에만 저장 (저장소가 공개라 실명이 든 시트 주소를 넣지 않음)
 *  - 누군가 앱을 쓰는 동안 최대 OLD_EVERY_MS 마다, 또는 앱 ⚙️ 설정의 '지금 가져오기'
 *  - 오늘 이후 예약만. 한 번 가져온 예약은 앱에서 지우거나 고쳐도 다시 덮어쓰지 않음 (가져온 표시: OLD_SEEN)
 *  - 기존 시트에서 지워진 내일 이후 예약은 앱에서도 뺌 — 단, 앱에서 손대지 않은 것만
 *  - 시트를 못 읽거나 모양을 못 알아보면 아무것도 안 지움. 그 달 표가 없거나, 한 번에 OLD_MAX_REMOVE 건 넘게 또는 앞으로 예약의 절반 넘게 지워질 상황이면 안 빼고 알려 줌 */
const OLD_EVERY_MS = 10 * 60 * 1000;
const OLD_MAX_REMOVE = 20;
const OLD_KIND = '스마트폰|스마트|휴대폰|핸드폰|컴퓨터|디지털|이벤트|교육|예약';
const WEEKDAY_ = ['일', '월', '화', '수', '목', '금', '토'];

/* 처음 한 번: Apps Script 편집기 위쪽에서 이 함수를 고르고 ▶ 실행 → 권한 허용 (기존 시트를 읽으려면 필요) */
function 권한_허용하기() {
  UrlFetchApp.fetch('https://docs.google.com/', { muteHttpExceptions: true });
  Logger.log('허용됐어요. 이제 앱 ⚙️ 설정에서 기존 예약표 자동 가져오기를 켜세요');
}
function oldCfg_() { try { return JSON.parse(prop_('OLD_SHEET') || 'null'); } catch (err) { return null; } }
function saveOldCfg_(c) { setProp_('OLD_SHEET', JSON.stringify(c)); }
function kstToday_() { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); }
function hash_(s, n) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s, Utilities.Charset.UTF_8)).replace(/=+$/, '').slice(0, n);
}
/* 예약 하나를 알아보는 열쇠: 날짜|시간|이름들 (이름이 없으면 교육 이름) */
function oldKey_(b) {
  const names = (b.people || []).map((p) => String(p.name || '').replace(/\s/g, '')).filter(Boolean).sort().join(',');
  return b.date + '|' + (b.time || '') + '|' + (names || String(b.what || '').replace(/\s/g, ''));
}
function oldStatus_(c) {
  return c ? { on: !!c.on, url: 'https://docs.google.com/spreadsheets/d/' + c.id + '/edit#gid=' + c.gid, year: c.year, last: c.last || null } : { on: false };
}

/* action 'oldSheet' — op: status / set(url, year) / run / off */
function oldSheet_(data) {
  const op = data.op || 'status';
  if (op === 'status') return { ok: true, old: oldStatus_(oldCfg_()) };
  return locked_(() => {
    let c = oldCfg_();
    if (op === 'set') {
      const m = /\/spreadsheets\/d\/([\w-]{20,})/.exec(String(data.url || '')), g = /[#?&]gid=(\d+)/.exec(String(data.url || ''));
      if (!m) return { ok: false, error: '구글 시트 주소가 아니에요. 기존 예약표를 연 상태에서 주소창의 주소를 복사해 주세요' };
      if (!g) return { ok: false, error: '주소에 탭 번호(gid=…)가 없어요. 기존 시트에서 예약표 탭을 누른 다음 주소를 복사해 주세요' };
      const year = Number(data.year) || Number(kstToday_().slice(0, 4));
      const test = readOldSheet_(m[1], g[1], year);         // 켜기 전에 한 번 읽어 봄 (틀린 주소면 여기서 알려 줌)
      c = { id: m[1], gid: g[1], year: year, on: true, onAt: c && c.on && c.id === m[1] && c.gid === g[1] ? c.onAt : new Date().toISOString(), last: null };
      saveOldCfg_(c);
      const r = mirrorOld_(c, test);
      return { ok: true, old: oldStatus_(oldCfg_()), result: r };
    }
    if (!c) return { ok: false, error: '아직 기존 예약표를 연결하지 않았어요' };
    if (op === 'off') { c.on = false; saveOldCfg_(c); return { ok: true, old: oldStatus_(c) }; }
    if (op === 'run') {
      if (!c.on) return { ok: false, error: '꺼져 있어요. 먼저 켜 주세요' };
      return { ok: true, result: runOld_(c), old: oldStatus_(oldCfg_()) };
    }
    return { ok: false, error: '알 수 없는 요청: ' + op };
  });
}
/* 앱이 받아 갈 때(pull) 부름: 켜져 있고 OLD_EVERY_MS가 지났으면 한 번 가져옴. 실패해도 앱 동기화는 그대로 */
function autoOld_() {
  const c = oldCfg_();
  if (!c || !c.on || (c.last && Date.now() - c.last.ms < OLD_EVERY_MS)) return;
  try {
    locked_(() => {
      const now = oldCfg_();                                // 기다리는 동안 다른 기기가 이미 했으면 건너뜀
      if (now && now.on && !(now.last && Date.now() - now.last.ms < OLD_EVERY_MS)) runOld_(now);
    });
  } catch (err) { /* 잠금을 못 잡으면 다음에 */ }
}
function runOld_(c) {
  let parsed;
  try { parsed = readOldSheet_(c.id, c.gid, c.year); }
  catch (err) { c.last = { ms: Date.now(), at: new Date().toISOString(), error: String(err.message || err) }; saveOldCfg_(c); return c.last; }
  return mirrorOld_(c, parsed);
}
function readOldSheet_(id, gid, year) {
  let res;
  try { res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + id + '/export?format=csv&gid=' + gid, { muteHttpExceptions: true, followRedirects: true }); }
  catch (err) {
    if (/external_request|권한|permission/i.test(String(err))) throw new Error('Apps Script에 다른 시트를 읽을 권한이 아직 없어요. Apps Script 편집기에서 권한_허용하기 를 한 번 실행하고 허용을 눌러 주세요');
    throw err;
  }
  const text = res.getContentText('UTF-8');
  if (res.getResponseCode() !== 200 || /^\s*</.test(text)) throw new Error('기존 시트를 못 읽었어요. 기존 시트의 공유가 "링크가 있는 모든 사용자"인지 확인해 주세요');
  const out = parseOldSheet_(Utilities.parseCsv(text), year);
  if (!out.months) throw new Error('예약표 모양을 못 알아봤어요. "상시 교육 예약자 관리표 (○월)" 탭인지 확인해 주세요');
  return out;
}

/* 달력 모양 예약표 → 예약 목록. 칸 한 줄 = "- 2:00 김영희님 스마트폰 교육 (메모)" (1~8시는 오후로 봄) */
function parseOldSheet_(rows, year) {
  const pad = (n) => ('0' + n).slice(-2);
  const toTime = (h, m) => { h = Number(h); if (h <= 8) h += 12; return pad(h) + ':' + m; };
  const trim = (s, chars) => { let a = 0, b = s.length; while (a < b && chars.indexOf(s[a]) >= 0) a++; while (b > a && chars.indexOf(s[b - 1]) >= 0) b--; return s.slice(a, b); };
  const NAMES = '[가-힣]{2,4}(?:\\s*[,/]\\s*[가-힣]{2,4})*';
  const out = { bookings: [], months: 0, monthSet: {} };
  let month = 0, days = null;
  rows.forEach((r) => {
    const head = /관리표 \((\d+)월\)/.exec(r.join('|'));
    if (head) { month = Number(head[1]); days = null; out.months++; out.monthSet[year + '-' + pad(month)] = true; return; }
    if (!month) return;
    const cells = [1, 2, 3, 4, 5].map((i) => String(r[i] == null ? '' : r[i]));
    const filled = cells.filter((x) => x.trim());
    if (filled.length && filled.every((x) => /^\d{1,2}$/.test(x.trim()))) { days = cells; return; }
    if (!days) return;
    cells.forEach((cell, c) => {
      if (!cell.trim() || !days[c].trim()) return;            // 날짜 없는 칸(다음 달로 넘어간 날)은 건너뜀
      const date = year + '-' + pad(month) + '-' + pad(Number(days[c]));
      let last = null;
      cell.split(/\r?\n/).forEach((line) => {
        const t = line.replace(/"/g, '').trim();
        if (!t) return;
        const tm = /^-?\s*(\d{1,2}):(\d{2})(?:\s*[-~]\s*(\d{1,2}):(\d{2}))?\s*(.*)$/.exec(t);
        if (!tm) {
          const more = /^\((.*?)\)?$/.exec(t);
          if (more && last && !/^\*|쌤/.test(t)) last.memo.push(more[1].trim());
          return;                                              // 담당자 일정·공휴일 같은 줄은 예약이 아님
        }
        const raw = tm[5].trim();
        let x = raw.replace(/^-\s*/, '').replace(/휴태폰/g, '휴대폰'), m;
        const memo = [];
        if ((m = /^또는\s*(\d{1,2}:\d{2})\s*(.*)$/.exec(x))) { memo.push('또는 ' + m[1]); x = m[2]; }
        if ((m = /^\[(.+?)\]\s*(.*)$/.exec(x))) { memo.push(m[1]); x = m[2]; }
        const paren = /\(([^)]*)\)?/g;
        while ((m = paren.exec(x))) { if (m[1].trim()) memo.push(m[1].trim()); if (!m[0]) paren.lastIndex++; }
        x = trim(x.replace(/\([^)]*\)?/g, ' ').replace(/\s+/g, ' '), ' -');
        let names = [], what = x;
        if ((m = new RegExp('^(' + NAMES + ')님\\s*(?:외\\s*(\\d+)\\s*명?)?\\s*(.*)$').exec(x)) && x.indexOf('어머님') < 0) {
          names = m[1].split(/\s*[,/]\s*/); what = m[3]; if (m[2]) memo.push('외 ' + m[2] + '명');
        } else if ((m = new RegExp('^(' + NAMES.replace(/\*$/, '+') + ')$').exec(x))) {
          names = m[1].split(/\s*[,/]\s*/); what = '';
        } else if ((m = new RegExp('^(' + NAMES + ')\\s+((?:' + OLD_KIND + ').*)$').exec(x)) && !/^(스마트폰|노인|민재쌤)/.test(x)) {
          names = m[1].split(/\s*[,/]\s*/); what = m[2];
        }
        what = trim(what, ' -.');
        if (names.length) { what = what.replace(/\s*예약$/, '').trim(); if (!what || what === '교육') what = '교육 예약'; }
        last = { date: date, time: toTime(tm[1], tm[2]), end: tm[3] ? toTime(tm[3], tm[4]) : '', people: names.map((n) => ({ name: n })), what: what, memo: memo };
        out.bookings.push(last);
      });
    });
  });
  out.bookings.forEach((b) => { b.memo = b.memo.join(' / '); b.canceled = /불참|부도|미방문|취소|예약 변경/.test(b.memo); });
  return out;
}

/* 가져온 목록을 앱 예약('예약' 탭)에 맞춤. 결과를 c.last 에 남김 */
function mirrorOld_(c, parsed) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const today = kstToday_(), now = new Date().toISOString();
  const keep = addDaysStr_(today, -7);
  let seen = [];
  try { seen = JSON.parse(prop_('OLD_SEEN') || '[]'); } catch (err) { seen = []; }
  const seenSet = {};
  seen.forEach((s) => { seenSet[s] = true; });
  const mark = (k) => k.slice(0, 10) + ':' + hash_(k, 10);
  const have = readSchedule_(ss).bookings;
  const byKey = {};
  have.forEach((b) => { (byKey[oldKey_(b)] = byKey[oldKey_(b)] || []).push(b); });
  const inOld = {};
  parsed.bookings.forEach((p) => { inOld[oldKey_(p)] = p; });
  // 앱에서 손대지 않은 것: 이 기능이 넣은 그대로 / 예전 파일로 불러온 뒤 켜기 전까지 그대로
  const untouched = (b) => (b.mirrorAt ? b.updatedAt === b.mirrorAt : /^imp_/.test(b.id) && !b.noShow && String(b.updatedAt || '') <= c.onAt);
  const fromOld = (b) => /^(old|imp)_/.test(b.id);
  const changed = [], r = { added: 0, removed: 0, updated: 0, total: parsed.bookings.length };

  parsed.bookings.forEach((p) => {
    if (p.date < today) return;
    const k = oldKey_(p), s = mark(k), same = byKey[k] || [];
    if (!seenSet[s]) {
      seenSet[s] = true;
      if (same.some((b) => !b.deleted)) return;                  // 이미 앱에 있음 → 건드리지 않음
      const ours = same.find((b) => b.deleted && b.mirrorAt && b.updatedAt === b.mirrorAt);
      if (ours) { changed.push(Object.assign({}, ours, { deleted: false, memo: p.memo, canceled: p.canceled, updatedAt: now, mirrorAt: now })); r.added++; return; }   // 이 기능이 뺐다가 다시 적힘
      if (same.length) return;                                   // 앱에서 지운 것 → 다시 넣지 않음
      changed.push({ id: 'old_' + hash_(k, 16), date: p.date, time: p.time, end: p.end, people: p.people, what: p.what, memo: p.memo, canceled: p.canceled, from: 'old', updatedAt: now, mirrorAt: now });
      r.added++;
      return;
    }
    same.filter((b) => !b.deleted && fromOld(b) && untouched(b)).forEach((b) => {   // 기존 시트에서 메모·취소가 바뀜
      if (b.memo === p.memo && !!b.canceled === p.canceled && (b.end || '') === p.end && b.what === p.what) return;
      changed.push(Object.assign({}, b, { memo: p.memo, canceled: p.canceled, end: p.end, what: p.what, updatedAt: now, mirrorAt: now }));
      r.updated++;
    });
  });
  // 그 달 표가 아예 없으면(탭을 지웠거나 잘못 붙였을 때) 그 달 예약은 빼지 않음
  const gone = have.filter((b) => !b.deleted && b.date > today && parsed.monthSet[b.date.slice(0, 7)] && fromOld(b) && untouched(b) && !inOld[oldKey_(b)]);
  const ahead = have.filter((b) => !b.deleted && b.date > today && fromOld(b)).length;
  if (gone.length > OLD_MAX_REMOVE || (gone.length >= 5 && gone.length * 2 > ahead)) r.error = '기존 시트에서 지워진 예약이 ' + gone.length + '건이나 돼서 빼지 않았어요. 기존 시트를 확인해 주세요';
  else gone.forEach((b) => {
    changed.push(Object.assign({}, b, { deleted: true, updatedAt: now, mirrorAt: now }));
    delete seenSet[mark(oldKey_(b))];                           // 다시 적으면 또 가져오도록
    r.removed++;
  });

  if (changed.length) {
    saveSchedule_(ss, { bookings: changed.map((b) => Object.assign({}, b, { display: { weekday: WEEKDAY_[dayOfWeek_(b.date)], people: (b.people || []).map((x) => x.name).join(', ') } })) });
    SpreadsheetApp.flush();
    setProp_('REV', Utilities.getUuid());
  }
  setProp_('OLD_SEEN', JSON.stringify(Object.keys(seenSet).filter((s) => s.slice(0, 10) >= keep)));
  c.last = Object.assign({ ms: Date.now(), at: now }, r);
  saveOldCfg_(c);
  return c.last;
}
function dayOfWeek_(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).getDay(); }
function addDaysStr_(s, n) {
  const p = s.split('-').map(Number), d = new Date(p[0], p[1] - 1, p[2] + n);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
/* ---------- 방문 기록 ---------- */
function saveVisits_(ss, data) {
  const rows = (data.visits || []).map((v) => {
    const d = v.display || {};
    const { display, ...raw } = v;
    return [v.id, v.date, d.weekday || '', d.time || v.time || '', v.dong || '', v.gender || '', d.name || v.name || '', v.age || '',
      v.what || '', v.reserved ? '예약' : '', v.note || '', v.deleted ? '삭제' : '', v.updatedAt || '', JSON.stringify(raw)];
  });
  bulkUpsert_(table_(ss, SHEET_VISITS, VISIT_HEADERS, 2), rows, 12);
}
function readVisits_(ss) {
  const sh = ss.getSheetByName(SHEET_VISITS);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, VISIT_HEADERS.length).getDisplayValues()
    .filter((r) => r[0] && r[13])
    .map((r) => { try { return JSON.parse(r[13]); } catch (err) { return null; } })
    .filter(Boolean);
}

/* ---------- 응답 원본 + 요약 탭 ---------- */
function upsertRaw_(ss, data) {
  const raw = getOrCreate_(ss, SHEET_RAW);
  if (raw.getLastRow() === 0) {
    raw.appendRow(data.headers);
    raw.getRange(1, 1, 1, data.headers.length).setFontWeight('bold').setBackground('#e9edf3');
    raw.setFrozenRows(1);
    raw.setFrozenColumns(2);
  }
  upsert_(raw, data.values);

  // 요약 탭은 처음 한 번만 만들고, 이후에는 수식이 알아서 갱신됨
  if (data.meta) {
    PropertiesService.getScriptProperties().setProperty('meta', JSON.stringify(data.meta));
    if (!ss.getSheetByName(SHEET_SUMMARY)) buildSummary_(ss, data.headers, data.meta);
    if (!ss.getSheetByName(SHEET_WEEKS)) buildWeeks_(ss, data.headers, data.meta);
  }
}

/* 요약 탭이 망가졌을 때 Apps Script 편집기에서 직접 실행 */
function 요약탭_다시만들기() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const raw = ss.getSheetByName(SHEET_RAW);
  const meta = JSON.parse(PropertiesService.getScriptProperties().getProperty('meta') || 'null');
  if (!raw || !meta) throw new Error('먼저 설문을 한 번 이상 받아야 합니다.');
  const headers = raw.getRange(1, 1, 1, raw.getLastColumn()).getValues()[0];
  [SHEET_SUMMARY, SHEET_WEEKS].forEach((n) => { const s = ss.getSheetByName(n); if (s) ss.deleteSheet(s); });
  buildSummary_(ss, headers, meta);
  buildWeeks_(ss, headers, meta);
}

/* ---------- 한눈에 보기 ---------- */
function buildSummary_(ss, headers, meta) {
  const sh = ss.insertSheet(SHEET_SUMMARY);
  const col = (name) => colRange_(headers, name);
  const total = `COUNTA('${SHEET_RAW}'!A2:A)`;
  const labels = meta.abilityLabels;            // 🟢 🟡 🔴 ⚪ ➖ 순서
  const W = labels.length + 2;                  // 항목 이름 + 보기별 인원 + 배울 필요 비율
  const pad = (arr) => arr.concat(Array(W - arr.length).fill(''));
  const rows = [];

  rows.push(pad(['스마트폰 교육 설문 요약']));
  rows.push(pad(['총 응답 인원', `=${total}`]));
  rows.push(pad([]));

  rows.push(['지금 할 수 있는 것', ...labels, '배울 필요 비율 (🔴+⚪)']);
  const redCol = columnLetter_(2 + labels.indexOf('🔴 못 함'));
  const grayCol = columnLetter_(2 + labels.indexOf('⚪ 뭔지 모름'));
  meta.abilityHeaders.forEach((h) => {
    const r = col(h);
    const n = rows.length + 1;
    rows.push([h.replace(/^Q\d+\s*/, ''),
      ...labels.map((l) => `=COUNTIF(${r},"${l}")`),
      `=IFERROR((${redCol}${n}+${grayCol}${n})/${total},0)`]);
  });
  const abilityEnd = rows.length;
  rows.push(pad([]));

  rows.push(pad(['꼭 배우고 싶은 것 (Q2)', '고른 사람']));
  const wantRange = col(meta.wantHeader);
  meta.wantLabels.forEach((l) => rows.push(pad([l, `=COUNTIF(${wantRange},"*${l}*")`])));
  rows.push(pad([]));

  rows.push(pad(['요즘 곤란한 일 (Q3)', '고른 사람']));
  const troubleRange = col(meta.troubleHeader);
  meta.troubleLabels.forEach((l) => rows.push(pad([l, `=COUNTIF(${troubleRange},"*${l}*")`])));

  sh.getRange(1, 1, rows.length, W).setValues(rows);
  sh.getRange('A1').setFontSize(16).setFontWeight('bold');
  sh.getRange('A2:B2').setFontWeight('bold');
  sh.getRange(5, W, abilityEnd - 4, 1).setNumberFormat('0%');
  rows.forEach((r, i) => {
    if (/^(지금 할 수 있는 것|꼭 배우고 싶은 것|요즘 곤란한 일)/.test(r[0])) {
      sh.getRange(i + 1, 1, 1, W).setFontWeight('bold').setBackground('#e9edf3');
    }
  });
  const rule = SpreadsheetApp.newConditionalFormatRule()
    .setGradientMaxpoint('#f4a99f').setGradientMinpoint('#ffffff')
    .setRanges([sh.getRange(5, W, abilityEnd - 4, 1)]).build();
  sh.setConditionalFormatRules([rule]);
  sh.setColumnWidth(1, 300);
  sh.setFrozenRows(2);
}

/* ---------- 주차별 수업 (그룹 편성용) ---------- */
function buildWeeks_(ss, headers, meta) {
  const sh = ss.insertSheet(SHEET_WEEKS);
  const weekHeaders = meta.weekHeaders;              // 1주차 ~ 5주차
  const rows = [['교육 내용 \\ 주차', ...weekHeaders, '합계']];
  meta.moduleTitles.forEach((t, i) => {
    const n = i + 2;
    const cells = weekHeaders.map((w) => {
      const r = colRange_(headers, w);
      // 반복 연습 주는 빼고 '새로 배우는' 경우만 셈
      return `=COUNTIF(${r},"*${t}*")-COUNTIF(${r},"${meta.practicePrefix}*${t}*")`;
    });
    const last = columnLetter_(weekHeaders.length + 1);
    rows.push([t, ...cells, `=SUM(B${n}:${last}${n})`]);
  });
  sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
  sh.getRange(1, 1, 1, rows[0].length).setFontWeight('bold').setBackground('#e9edf3');
  sh.setColumnWidth(1, 260);
  sh.setFrozenRows(1);
  const rule = SpreadsheetApp.newConditionalFormatRule()
    .setGradientMaxpoint('#7fa8e6').setGradientMinpoint('#ffffff')
    .setRanges([sh.getRange(2, 2, rows.length - 1, weekHeaders.length)]).build();
  sh.setConditionalFormatRules([rule]);
  sh.getRange(rows.length + 2, 1).setValue('※ 숫자 = 그 주에 그 내용을 새로 배우는 사람 수. 같은 주 같은 내용끼리 묶어 그룹 수업을 짤 때 참고하세요.');
}

/* ---------- 도우미 ---------- */
function getOrCreate_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}
/* 제목 줄이 있는 탭 준비 */
function table_(ss, name, headers, freezeCols) {
  const sh = getOrCreate_(ss, name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#e9edf3');
    sh.setFrozenRows(1);
    sh.setFrozenColumns(freezeCols);
  }
  return sh;
}
/* 첫 칸(ID)이 같은 줄이 있으면 덮어쓰고, 없으면 아래에 추가 (재전송해도 중복 안 생김) */
function upsert_(sh, values) {
  const row = values.map(text_);
  const at = findRow_(sh, values[0]);
  if (at > 0) sh.getRange(at, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}
/* 여러 줄을 한꺼번에 저장 (한 줄씩 쓰면 수천 건에 수십 분이 걸림)
 * - 같은 ID가 있으면 더 최근 것일 때만 덮어쓰고, 없으면 아래에 한 번에 추가
 * - updatedCol: 수정시각 칸 위치 (0부터) */
function bulkUpsert_(sh, rows, updatedCol) {
  if (!rows.length) return;
  const n = sh.getLastRow() - 1;
  const col = (c) => (n > 0 ? sh.getRange(2, c, n, 1).getDisplayValues().map((r) => r[0]) : []);
  const ids = col(1), times = col(updatedCol + 1);
  const at = {};
  ids.forEach((id, i) => { at[id] = i; });
  const adds = [];
  rows.forEach((values) => {
    const id = String(values[0]), time = String(values[updatedCol] || ''), row = values.map(text_);
    if (at[id] === undefined) { at[id] = n + adds.length; adds.push(row); times.push(time); return; }
    const i = at[id];
    if (time && String(times[i]) >= time) return;      // 시트에 같은 것이나 더 최근 것이 있음
    times[i] = time;
    if (i >= n) adds[i - n] = row;
    else sh.getRange(i + 2, 1, 1, row.length).setValues([row]);
  });
  if (!adds.length) return;
  const start = Math.max(n, 0) + 2;
  const lack = start + adds.length - 1 - sh.getMaxRows();
  if (lack > 0) sh.insertRowsAfter(sh.getMaxRows(), lack + 200);
  sh.getRange(start, 1, adds.length, adds[0].length).setValues(adds);
}
function findRow_(sh, id) {
  if (sh.getLastRow() < 2) return -1;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getDisplayValues().map((r) => r[0]);
  const i = ids.indexOf(String(id));
  return i < 0 ? -1 : i + 2;
}
/* 날짜·숫자처럼 보이는 글자가 시트에서 자동 변환되지 않도록 글자로 저장 */
function text_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string' && v && !v.startsWith('=') && !v.startsWith("'") && /^[\d\-+.:\/T\sZ]+$/.test(v)) return "'" + v;
  return v;
}
function day_(s) {
  return s ? String(s).slice(0, 10) : '';
}
function colRange_(headers, name) {
  const i = headers.indexOf(name);
  if (i < 0) throw new Error('열을 찾을 수 없습니다: ' + name);
  const c = columnLetter_(i + 1);
  return `'${SHEET_RAW}'!${c}2:${c}`;
}
function columnLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
