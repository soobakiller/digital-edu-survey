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
/* 📱 예약 태블릿이 받는 시간. 바꾸면 새 버전으로 다시 배포해야 함 */
const KIOSK = { start: '13:30', end: '17:00', minutes: 30, step: 10, perDay: 3 };   // 받는 시간, 한 분에 몇 분, 직접 고를 때 몇 분 단위, 하루 최대 인원(선생님이 넣은 예약 포함)

const VISIT_HEADERS = ['기록ID', '방문일자', '요일', '방문시간', '거주동', '성별', '이름', '연령대', '진행교육', '예약', '특이사항 / 사례', '상태', '수정시각', '데이터(JSON) — 고치지 마세요'];

/* ---------- 앱 → 시트 ----------
 * 로그인 없이 되는 것: status(새 버전인지 확인) · login · setPassword(TOKEN을 아는 사람만)
 * 예약 태블릿 전용 열쇠(key)로 되는 것: kioskSlots(빈 시간 보기) · kioskBook(예약 넣기) 둘뿐
 * 나머지는 로그인하고 받은 출입증(pass)이 있어야 함 */
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const action = data.action;
    if (action === 'status') return json_({ ok: true, v: API_VERSION, ready: !!prop_('ADMIN_PASSWORD') });
    if (action === 'login') return json_(locked_(() => login_(data)));
    if (action === 'setPassword') return json_(locked_(() => setPassword_(data)));
    if (action === 'kioskPair') return json_(locked_(() => kioskPair_(data)));
    if (action === 'kioskSlots') return json_(kioskSlots_(data));
    if (action === 'kioskBook') return json_(locked_(() => kioskBook_(data)));
    if (!allowed_(data)) return json_(NEED_LOGIN);
    if (action === 'kioskAdmin') return json_(locked_(() => kioskAdmin_(data)));
    if (action === 'changePassword') return json_(locked_(() => changePassword_(data)));
    if (action === 'pull') return json_(pull_(data.rev));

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

/* ---------- 📱 예약 태블릿 (app/kiosk) ----------
 * 태블릿은 관리자 비밀번호로 로그인하지 않음. 관리자 페이지에서 만든 연결 번호를 한 번 넣고 전용 열쇠를 받음
 * 이름·기록은 태블릿으로 보내지 않고 '된다/안 된다'만 알려 줌
 * 스크립트 속성: KIOSK_CODE(10분짜리 연결 번호) · KIOSK_KEYS(열쇠 확인값) · KIOSK_PAUSED(잠시 멈춤) · KIOSK_IDLE(안 누르면 처음 화면으로 돌아가는 분) */
const KIOSK_IDLES = [1, 2, 3, 5];
const KIOSK_CODE_MS = 10 * 60 * 1000;
const KIOSK_CODE_TRIES = 5;
const KIOSK_NO_KEY = { ok: false, code: 'kiosk', error: '태블릿 연결이 끊겼어요' };

function kioskKeys_() { return JSON.parse(prop_('KIOSK_KEYS') || '[]'); }
function kioskIdle_() { return Number(prop_('KIOSK_IDLE')) || 2; }
function kioskHash_(key) { return sign_(String(key), 'kiosk'); }
function kioskAllowed_(data) {
  const h = kioskHash_(data.key || '');
  return !!data.key && kioskKeys_().some((k) => same_(k.hash, h));
}
/* 관리자 페이지 설정 → 예약 태블릿 */
function kioskAdmin_(data) {
  const out = {};
  if (data.op === 'code') {
    // 짐작하기 어려운 6자리 숫자 (Utilities.getUuid는 안전한 난수)
    const n = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 1000000;
    out.pair = String(n).padStart(6, '0');
    setProp_('KIOSK_CODE', JSON.stringify({ code: out.pair, until: Date.now() + KIOSK_CODE_MS, fails: 0 }));
  } else if (data.op === 'unlink') {
    setProp_('KIOSK_KEYS', '[]');
    PropertiesService.getScriptProperties().deleteProperty('KIOSK_CODE');
  } else if (data.op === 'pause') setProp_('KIOSK_PAUSED', '1');
  else if (data.op === 'resume') setProp_('KIOSK_PAUSED', '');
  else if (data.op === 'idle' && KIOSK_IDLES.indexOf(Number(data.value)) >= 0) setProp_('KIOSK_IDLE', String(Number(data.value)));
  return Object.assign(out, { ok: true, paused: !!prop_('KIOSK_PAUSED'), idle: kioskIdle_(), idles: KIOSK_IDLES, linked: kioskKeys_().map((k) => k.at), rule: KIOSK });
}
/* 연결 번호 → 전용 열쇠. 번호는 한 번만, 10분 동안, 5번 틀리면 없어짐 */
function kioskPair_(data) {
  const c = JSON.parse(prop_('KIOSK_CODE') || 'null');
  if (!c || c.until < Date.now()) return { ok: false, code: 'pair', error: '연결 번호가 없거나 시간이 지났어요. 관리자 페이지에서 새로 만들어 주세요' };
  if (!same_(String(data.pair || ''), c.code)) {
    c.fails++;
    if (c.fails >= KIOSK_CODE_TRIES) PropertiesService.getScriptProperties().deleteProperty('KIOSK_CODE');
    else setProp_('KIOSK_CODE', JSON.stringify(c));
    return { ok: false, code: 'pair', error: '연결 번호가 달라요' };
  }
  PropertiesService.getScriptProperties().deleteProperty('KIOSK_CODE');
  const key = Utilities.getUuid() + Utilities.getUuid();
  setProp_('KIOSK_KEYS', JSON.stringify(kioskKeys_().concat([{ hash: kioskHash_(key), at: new Date().toISOString() }])));
  return { ok: true, key: key };
}

function minutes_(t) { const p = String(t).split(':'); return Number(p[0]) * 60 + Number(p[1]); }
function hhmm_(n) { return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); }
/* 시작할 수 있는 시간 모두 (10분 단위). 태블릿은 30분 단위를 먼저 보여 주고, 나머지는 '시간 직접 고르기'에서 보여 줌 */
function kioskTimes_() {
  const out = [];
  for (let m = minutes_(KIOSK.start); m + KIOSK.minutes <= minutes_(KIOSK.end); m += KIOSK.step) out.push(hhmm_(m));
  return out;
}
function kioskNow_() {
  const p = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm').split(' ');
  return { date: p[0], time: p[1] };
}
/* "YYYY-MM-DD"가 진짜 있는 날이면 Date(UTC), 아니면 null */
function kioskDate_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return null;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s ? d : null;
}
function kioskActive_(schedule, date) {
  return schedule.bookings.filter((b) => b.date === date && !b.deleted && !b.canceled);
}
/* 그날 사정: { closed: true } 쉬는 날 · { full: true } 다 참 · { times: { '13:30': 'open' | 'busy' | 'past' } }
 * 고정 공휴일은 태블릿 화면(holidays.js)에서 막음 */
function kioskDay_(schedule, date, now) {
  const d = kioskDate_(date), wd = d ? d.getUTCDay() : 0;
  if (!d || wd === 0 || wd === 6 || date < now.date) return { closed: true };
  if (schedule.blocks.some((b) => b.date === date && !b.deleted)) return { closed: true };
  const list = kioskActive_(schedule, date);
  if (list.reduce((n, b) => n + Math.max(1, (b.people || []).length), 0) >= KIOSK.perDay) return { full: true };
  // 끝나는 시간이 없는 예약은 한 타임으로 보고, 조금이라도 겹치면 막음
  const busy = list.filter((b) => b.time).map((b) => {
    const from = minutes_(b.time), to = b.end ? minutes_(b.end) : 0;
    return [from, to > from ? to : from + KIOSK.minutes];
  });
  const times = {};
  kioskTimes_().forEach((t) => {
    const m = minutes_(t);
    times[t] = date === now.date && t <= now.time ? 'past' : busy.some((r) => r[0] < m + KIOSK.minutes && m < r[1]) ? 'busy' : 'open';
  });
  return { times: times };
}
function kioskSlots_(data) {
  if (!kioskAllowed_(data)) return KIOSK_NO_KEY;
  if (prop_('KIOSK_PAUSED')) return { ok: true, paused: true };
  const from = kioskDate_(data.from), n = Math.min(Math.max(Number(data.days) || 1, 1), 42);
  if (!from) return { ok: false, error: '날짜가 이상해요' };
  const schedule = readSchedule_(SpreadsheetApp.getActiveSpreadsheet()), now = kioskNow_(), days = {};
  for (let i = 0; i < n; i++) {
    const d = new Date(from.getTime() + i * DAY_MS).toISOString().slice(0, 10);
    days[d] = kioskDay_(schedule, d, now);
  }
  return { ok: true, today: now.date, minutes: KIOSK.minutes, idle: kioskIdle_(), days: days };
}
/* 예약 넣기 (locked_ 안에서 부름 → 두 대가 동시에 눌러도 한 건씩) */
function kioskBook_(data) {
  if (!kioskAllowed_(data)) return KIOSK_NO_KEY;
  if (prop_('KIOSK_PAUSED')) return { ok: false, code: 'paused', error: '지금은 태블릿 예약을 쉬고 있어요' };
  const name = String(data.name || '').normalize('NFC').replace(/\s+/g, ' ').trim();
  const gender = data.gender === '여' || data.gender === '남' ? data.gender : '';
  const id = String(data.id || ''), date = String(data.date || ''), time = String(data.time || '');
  if (!/^[가-힣a-zA-Z ]{2,20}$/.test(name)) return { ok: false, code: 'name', error: '성함을 다시 적어 주세요' };
  if (!/^k_[a-z0-9]{8,40}$/.test(id) || !gender || !kioskDate_(date)) return { ok: false, error: '예약 내용이 이상해요. 처음부터 다시 해 주세요' };
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const schedule = readSchedule_(ss);
  // 답을 못 받아서 다시 보낸 것이면 새로 만들지 않음
  const had = schedule.bookings.find((b) => b.id === id && !b.deleted);
  if (had) return { ok: true, date: had.date, time: had.time };
  const nameKey = (s) => String(s || '').replace(/\s/g, '');
  if (kioskActive_(schedule, date).some((b) => (b.people || []).some((p) => nameKey(p.name) === nameKey(name)))) {
    return { ok: false, code: 'dup', error: '그날은 같은 성함으로 된 예약이 이미 있어요' };
  }
  const day = kioskDay_(schedule, date, kioskNow_());
  if (!day.times || day.times[time] !== 'open') return { ok: false, code: 'taken', error: '방금 다른 분이 예약하셨어요' };
  const at = new Date().toISOString();
  saveSchedule_(ss, { bookings: [{
    id: id, date: date, time: time, end: hhmm_(minutes_(time) + KIOSK.minutes), people: [{ name: name }], what: '태블릿 예약', memo: '', canceled: false,
    source: 'kiosk', gender: gender, createdAt: at, updatedAt: at,
    display: { weekday: '일월화수목금토'[kioskDate_(date).getUTCDay()], people: name },
  }] });
  SpreadsheetApp.flush();
  setProp_('REV', Utilities.getUuid());
  return { ok: true, date: date, time: time };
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
