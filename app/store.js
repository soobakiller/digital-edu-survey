/* =========================================================
 * 데이터 저장소: 학생(어르신)과 수업 기록
 * - 기기 안(localStorage)에 먼저 저장하고, 구글 시트가 연결돼 있으면 시트와 주고받음
 * - 시트가 '공용 저장소' 역할: 다른 기기·다른 선생님도 같은 기록을 봄
 *
 * 학생  : { id, name, birthYear, consent, createdAt, updatedAt, survey: { date, answers, plan }, synced }
 *         done: { "w1:A1": "체크한 날", ... }  ← 주차별 배울 내용 체크
 * 수업  : { id, studentId, date(YYYY-MM-DD), week(0 = 심화), checked[], unchecked[], hard[]?(😓 어려워하신 항목), memo, createdAt, synced }
 * ========================================================= */

const DB_KEY = "digital_edu_db_v3";
const SHEET_SETTINGS_KEY = "digital_edu_sheet_settings_v1";

/* ---------- 공통 유틸 ---------- */
const uid = (prefix) => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const nowIso = () => new Date().toISOString();
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const fmtDate = (s) => {
  if (!s) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(s);
  return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`;
};

/* ---------- 기기 안 저장 ---------- */
function loadDb() {
  try {
    const db = JSON.parse(localStorage.getItem(DB_KEY));
    if (db && db.students) return db;
  } catch {}
  return { students: [], sessions: [] };
}
function saveDb(db) { localStorage.setItem(DB_KEY, JSON.stringify(db)); }

/* 이전 버전(v2)에서 저장한 설문 기록을 학생으로 옮김 (한 번만) */
(function migrateV2() {
  const OLD = "digital_edu_survey_records_v2";
  const old = localStorage.getItem(OLD);
  if (!old) return;
  try {
    const db = loadDb();
    for (const r of JSON.parse(old)) {
      db.students.push({
        id: "s_" + r.id, name: r.name, birthYear: "", consent: !!r.consent,
        createdAt: r.date, updatedAt: r.date, survey: { date: r.date, answers: r.answers, plan: r.plan }, synced: false,
      });
    }
    saveDb(db);
    localStorage.removeItem(OLD);
  } catch {}
})();

/* ---------- 학생 ---------- */
function getStudents() {
  return loadDb().students.slice().sort((a, b) => (lastVisitOf(b) || b.createdAt).localeCompare(lastVisitOf(a) || a.createdAt));
}
function getStudent(id) { return loadDb().students.find((s) => s.id === id) || null; }

function createStudent({ name, birthYear, consent, answers, plan }) {
  const db = loadDb();
  const t = nowIso();
  const s = { id: uid("s"), name, birthYear: birthYear || "", consent, createdAt: t, updatedAt: t, survey: { date: t, answers, plan }, synced: false };
  db.students.push(s);
  saveDb(db);
  return s;
}

/* touch=false: 내용은 그대로, 시트 요약 칸(현재 주차 등)만 다시 보내야 할 때 */
function markStudentDirty(id, touch) {
  const db = loadDb();
  const s = db.students.find((x) => x.id === id);
  if (!s) return;
  s.synced = false;
  if (touch) s.updatedAt = nowIso();
  saveDb(db);
}

/* 같은 이름 + 태어난 해가 이미 있는지 */
function findSameStudent(name, birthYear) {
  return loadDb().students.find((s) => s.name === name && String(s.birthYear || "") === String(birthYear || "")) || null;
}

function searchStudents(q) {
  const k = q.replace(/\s/g, "");
  if (!k) return getStudents();
  return getStudents().filter((s) => (s.name || "").replace(/\s/g, "").includes(k) || String(s.birthYear || "").includes(k));
}

/* ---------- 수업 기록 ----------
 * 진도는 학생의 done 에 '주차별 배울 내용' 하나하나를 체크해서 저장
 *   done = { "w1:A1": "2026-12-02", "w6:mission": "..." }   (값 = 체크한 날)
 * 수업 기록은 '그날 무엇을 체크했고 무엇을 메모했는지' 남기는 방문 기록
 */
function sessionsOf(studentId) {
  return loadDb().sessions.filter((c) => c.studentId === studentId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
function addSession(data) {
  const db = loadDb();
  const c = { id: uid("c"), createdAt: nowIso(), synced: false, ...data };
  const s = db.students.find((x) => x.id === c.studentId);
  // 예전 방식(✅🔸 결과)으로만 남은 진도는 지금 체크 목록으로 먼저 옮겨 둠 — 안 그러면 이전 체크가 사라짐
  if (s && !s.done) s.done = { ...doneOf(s) };
  db.sessions.push(c);
  if (s) {
    (c.checked || []).forEach((k) => { if (!s.done[k]) s.done[k] = c.date; });
    (c.unchecked || []).forEach((k) => { delete s.done[k]; });      // 잘못 체크한 것 바로잡기
    s.updatedAt = nowIso();
    s.synced = false;
    if (s.test) c.test = true;
  }
  saveDb(db);
  return c;
}
function lastVisitOf(student) {
  const list = loadDb().sessions.filter((c) => c.studentId === student.id);
  return list.length ? list.map((c) => c.date).sort().pop() : "";
}

/* ---------- 진행 상황 ---------- */
/* 한 주차에서 배울 내용 목록: [{ key, title, steps(그날 할 단계 글) }] */
function weekItems(w, no) {
  if (!w) return [];
  if (w.type === "final") return [{ key: `w${no}:review`, title: "총복습" }, { key: `w${no}:mission`, title: `미션: ${w.mission}` }];
  return w.modules.map((id) => {
    const part = (w.parts || {})[id];
    return { key: `w${no}:${id}`, title: MODULE_BY_ID[id].title + partMark(part) + (w.type === "practice" ? " (다시 연습)" : ""), steps: stepTexts(id, part) };
  });
}
function weekTitle(w, no) { return weekItems(w, no || 1).map((x) => x.title).join(" + "); }
/* 심화 교육 목록: [{ key, title, ...ADVANCED 항목 }] */
function advItems() { return ADVANCED.map((a) => ({ ...a, key: `adv:${a.id}` })); }

/* 주차별 체크 현황. 현재 주차 = 아직 다 체크하지 않은 첫 주차 (모두 끝났으면 null) */
function progressOf(student) {
  const done = doneOf(student);
  const weeks = student.survey.plan.weeks.map((w, i) => {
    const no = i + 1;
    const items = weekItems(w, no).map((x) => ({ ...x, done: !!done[x.key], date: done[x.key] || "" }));
    return { no, ...w, items, complete: items.length > 0 && items.every((x) => x.done) };
  });
  const cur = weeks.find((w) => !w.complete);
  const total = weeks.reduce((n, w) => n + w.items.length, 0);
  const checked = weeks.reduce((n, w) => n + w.items.filter((x) => x.done).length, 0);
  const adv = advItems().filter((x) => !x.hidden || done[x.key])    // 지운 심화 항목은 이미 배운 분에게만 보임
    .map((x) => ({ ...x, done: !!done[x.key], date: done[x.key] || "" }));
  return { weeks, current: cur ? cur.no : null, finished: !cur, adv, sessions: sessionsOf(student.id), total, checked };
}

/* 예전 방식(결과 ✅🔸❌)으로 남은 기록이 있으면 체크로 바꿔 읽음 */
function doneOf(student) {
  if (student.done) return student.done;
  const done = {};
  sessionsOf(student.id).slice().reverse().forEach((c) => {
    if (c.result === "ok" || c.result === "helped") {
      weekItems(student.survey.plan.weeks[c.week - 1], c.week).forEach((x) => { done[x.key] = done[x.key] || c.date; });
    }
  });
  return done;
}

/* 다음에 할 것: 현재 주차에서 아직 체크 안 한 내용 */
function nextTodoOf(student) {
  const p = progressOf(student);
  if (!p.current) return { text: "6주 과정 수료 — 심화 교육", week: null, items: [] };
  const items = p.weeks[p.current - 1].items.filter((x) => !x.done);
  return { text: `${p.current}주차: ${items.map((x) => x.title).join(", ")}`, week: p.current, items };
}

/* 표시용: 'w3:E5' → '카톡 영상통화' */
function itemTitle(student, key) {
  if (key.startsWith("adv:")) { const a = ADVANCED.find((x) => `adv:${x.id}` === key); return a ? `[심화] ${a.title}` : key; }
  const m = /^w(\d+):/.exec(key);
  const no = m ? +m[1] : 0;
  const hit = weekItems(student.survey.plan.weeks[no - 1], no).find((x) => x.key === key);
  return hit ? hit.title : key;
}

/* ---------- 설문 결과 → 표 한 줄 (CSV·시트 '응답 원본' 공통) ---------- */
function missionLabel(a) {
  if (!a.Q4) return "";
  if (Number.isInteger(a.Q4.pick)) return Q_BY_ID.Q2.options[a.Q4.pick].label;
  return (a.Q4.text || "").trim();
}

const ROW_PRACTICE_PREFIX = "반복 연습: ";
const ROW_WEEK_HEADERS = ["1주차", "2주차", "3주차", "4주차", "5주차"];
const ROW_HEADERS = ["기록ID", "이름", "설문일", "개인정보 동의", "Q1 바라는 것", "Q2 배우고 싶은 것", "Q3 곤란한 일", "Q4 6주 목표", "Q5 배우는 방식",
  ...ABILITY_QUESTIONS.map((q) => `${q.id} ${q.short}`), "선생님 실습 확인", ...ROW_WEEK_HEADERS, "6주차 미션", "다음 추천", "확인 필요"];

// 직접 입력한 글이 =, +, -, @ 로 시작하면 시트·엑셀이 수식으로 읽으므로 앞에 ' 를 붙임
const cellSafe = (v) => (typeof v === "string" && /^[=+\-@]/.test(v) ? "'" + v : v);

function surveyRow(student) {
  const a = student.survey.answers, p = student.survey.plan;
  const titles = (ids) => ids.map((id) => MODULE_BY_ID[id].title);
  const weekText = (w) => w.type === "practice" ? ROW_PRACTICE_PREFIX + titles(w.modules).join(", ") : titles(w.modules).join(" + ");
  const checks = PRACTICE_CHECKS.filter((c) => (a.checks || {})[c.id])
    .map((c) => `${c.text}: ${CHECK_RESULTS.find((x) => x.value === a.checks[c.id]).label}`).join(" / ");
  return [
    student.id, cellSafe(student.name), fmtDate(student.survey.date), student.consent ? "동의" : "미동의",
    (Q_BY_ID.Q1.options[a.Q1] || {}).label || "",
    (a.Q2 || []).map((i) => Q_BY_ID.Q2.options[i].label).join(" / "),
    (a.Q3 || []).map((i) => Q_BY_ID.Q3.options[i].label).join(" / "),
    cellSafe(missionLabel(a)),
    (Q_BY_ID.Q5.options[a.Q5] || {}).label || "",
    ...ABILITY_QUESTIONS.map((q) => (p.kinds[q.id] ? ABILITY_KINDS[p.kinds[q.id]].row : "")),
    checks,
    ...p.weeks.slice(0, 5).map(weekText),
    cellSafe(p.mission),
    titles(p.next).join(" / "),
    p.warnings.join(" / "),
  ];
}

/* 시트가 요약 탭을 만들 때 쓰는 정보 */
function sheetMeta() {
  return {
    abilityHeaders: ABILITY_QUESTIONS.map((q) => `${q.id} ${q.short}`),
    abilityLabels: ABILITY_KIND_ORDER.map((k) => ABILITY_KINDS[k].row),
    wantHeader: "Q2 배우고 싶은 것", wantLabels: Q_BY_ID.Q2.options.map((o) => o.label),
    troubleHeader: "Q3 곤란한 일", troubleLabels: Q_BY_ID.Q3.options.filter((o) => !o.exclusive).map((o) => o.label),
    weekHeaders: ROW_WEEK_HEADERS, practicePrefix: ROW_PRACTICE_PREFIX,
    moduleTitles: MODULES.map((m) => m.title),
  };
}

/* =========================================================
 * 구글 시트 연동 (공용 저장소)
 * 주소는 config.js, 출입증(로그인하면 받음)은 login.js 참고
 * ========================================================= */
const SESSION_KEY = "digital_edu_session_v1";   // { key, exp } — 보통 sessionStorage, '로그인 유지'면 localStorage
const REV_KEY = "digital_edu_rev";              // 마지막으로 받아 온 시트 상태 표시
function loadSheetSettings() {
  try { return { url: "", ...JSON.parse(localStorage.getItem(SHEET_SETTINGS_KEY)) }; } catch { return { url: "" }; }
}
function sheetUrl() { return SHEET_URL || loadSheetSettings().url; }
function loadSession() {
  for (const st of [sessionStorage, localStorage]) {
    try { const s = JSON.parse(st.getItem(SESSION_KEY)); if (s && s.key) return s; } catch {}
  }
  return null;
}
function clearSession() { sessionStorage.removeItem(SESSION_KEY); localStorage.removeItem(SESSION_KEY); }
function saveSession(s, keep) { clearSession(); (keep ? localStorage : sessionStorage).setItem(SESSION_KEY, JSON.stringify(s)); }
function sheetEnabled() { return !!(sheetUrl() && loadSession()); }

async function sheetCall(url, body) {
  let out;
  try {
    // Content-Type을 text/plain으로 보내야 브라우저가 사전 확인 요청(CORS preflight)을 하지 않음
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(body) });
    out = await res.json();
  } catch {
    throw new Error("시트가 답하지 않아요. 인터넷을 확인하고 잠시 뒤에 다시 해 주세요");
  }
  if (!out.ok) throw Object.assign(new Error(out.error || "시트 저장 실패"), { code: out.code, server: true });
  return out;
}
async function sheetPost(body) {
  const s = loadSession();
  if (!s) throw new Error("로그인이 필요해요");
  const out = await sheetCall(sheetUrl(), { ...body, pass: s.key });
  // 기다리는 사이에 로그아웃했으면 여기서 멈춤 (지운 기록이 다시 저장되지 않게)
  if ((loadSession() || {}).key !== s.key) throw new Error("로그아웃해서 멈췄어요");
  return out;
}

function studentPayload(s) {
  return {
    action: "upsertStudent",
    student: { id: s.id, name: s.name, birthYear: s.birthYear, consent: s.consent, createdAt: s.createdAt, updatedAt: s.updatedAt, survey: s.survey, done: doneOf(s) },
    summary: studentSummary(s),
    surveyRow: { headers: ROW_HEADERS, values: surveyRow(s), meta: sheetMeta() },
  };
}
/* 시트 '학생' 탭에 보여줄 요약 (수업 기록이 들어올 때마다 같이 갱신) */
function studentSummary(s) {
  const p = progressOf(s);
  return { currentWeek: p.current ? `${p.current}주차` : "완료", nextTodo: nextTodoOf(s).text, lastVisit: lastVisitOf(s) || "", progress: `${p.checked}/${p.total}` };
}
function sessionPayload(c) {
  const s = getStudent(c.studentId);
  const { synced, test, ...session } = c;
  return {
    action: "addSession",
    session,
    summary: s ? studentSummary(s) : null,
    display: { name: s ? s.name : "", checked: s ? [...(c.checked || []).map((k) => itemTitle(s, k)), ...(c.unchecked || []).map((k) => `(체크 취소) ${itemTitle(s, k)}`), ...(c.hard || []).map((k) => `(😓 어려워하심) ${itemTitle(s, k)}`)].join(", ") : "" },
  };
}

/* 시트에서 받아 온 내용을 기기 기록과 합치기
 * - 학생: 기기에 아직 안 보낸 변경이 있으면 기기 것을 유지, 아니면 더 최근 것으로
 * - 수업: 없는 것만 추가 (기록은 지우거나 덮어쓰지 않음)
 */
function mergeRemote(remote) {
  const db = loadDb();
  let added = 0;
  for (const r of remote.students || []) {
    const i = db.students.findIndex((x) => x.id === r.id);
    if (i < 0) { db.students.push({ ...r, synced: true }); added++; }
    else if (db.students[i].synced && (r.updatedAt || "") > (db.students[i].updatedAt || "")) { db.students[i] = { ...r, synced: true }; added++; }
  }
  for (const r of remote.sessions || []) {
    const i = db.sessions.findIndex((x) => x.id === r.id);
    if (i < 0) { db.sessions.push({ ...r, synced: true }); added++; }
    else if (db.sessions[i].synced) {   // 시트에서 고친 메모 반영
      if ((db.sessions[i].memo || "") !== (r.memo || "")) added++;
      db.sessions[i] = { ...r, synced: true };
    }
  }
  saveDb(db);
  return added;
}

function pendingCount() {
  const db = loadDb();
  return db.students.filter((s) => !s.synced && !s.test).length + db.sessions.filter((c) => !c.synced && !c.test).length
    + (loadCurriculum().synced ? 0 : 1) + schedPendingCount() + visitsPendingCount();
}

let syncing = null;
const isSyncing = () => !!syncing;

/* 보내는 중 표시: 많을 때(20건 이상)만 화면 아래에 "400 / 1675" */
let syncTotal = 0;
function showSyncProgress() {
  let el = document.getElementById("sync-bar");
  const left = syncTotal ? pendingCount() : 0;
  if (!left) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement("div"); el.id = "sync-bar"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  const done = Math.max(0, syncTotal - left);
  el.innerHTML = `<b>시트로 보내는 중 ${done} / ${syncTotal}건</b><span>이 화면을 닫지 마세요</span><i style="width:${Math.round(done / syncTotal * 100)}%"></i>`;
}

/* 보낼 것 보내고(학생 → 수업 순) 시트 내용 받아오기. 결과: { pushed, pulled, error, auth }
 * light: 시트에 바뀐 것이 없으면 내용은 받지 않음 (주기적으로 확인할 때) */
function syncNow({ light = false } = {}) {
  if (syncing) return syncing;
  syncing = (async () => {
    const out = { pushed: 0, pulled: 0, error: "" };
    if (!sheetEnabled()) return out;
    if (!navigator.onLine) { out.error = "인터넷에 연결되어 있지 않아요"; return out; }
    try {
      const n = pendingCount();
      syncTotal = n >= 20 ? n : 0;
      showSyncProgress();
      const db = loadDb();
      // 테스트 어르신(test: true)은 이 기기에만 두고 시트로 보내지 않음
      for (const s of db.students.filter((x) => !x.synced && !x.test)) {
        await sheetPost(studentPayload(s));
        setSynced("students", s); out.pushed++;
        if (syncTotal) showSyncProgress();
      }
      for (const c of db.sessions.filter((x) => !x.synced && !x.test)) {
        await sheetPost(sessionPayload(c));
        setSynced("sessions", c); out.pushed++;
        if (syncTotal) showSyncProgress();
      }
      const cur = loadCurriculum();
      if (!cur.synced) {
        const { synced, ...doc } = cur;
        await sheetPost({ action: "saveCurriculum", curriculum: doc, table: curriculumTable() });
        const now = loadCurriculum();
        if (now.updatedAt === cur.updatedAt) { now.synced = true; saveCurriculum(now); }
        out.pushed++;
      }
      out.pushed += await pushSchedule();
      out.pushed += await pushVisits();
      const remote = await sheetPost({ action: "pull", rev: light ? localStorage.getItem(REV_KEY) || "" : "" });
      if (!remote.same) {
        out.pulled = mergeRemote(remote) + mergeSchedule(remote.schedule) + mergeVisits(remote.visits);
        // 교육 내용: 이 기기에 안 보낸 수정이 없고 시트 것이 더 최근이면 시트 것으로
        const local = loadCurriculum();
        if (remote.curriculum && local.synced && (remote.curriculum.updatedAt || "") > (local.updatedAt || "")) {
          saveCurriculum({ ...remote.curriculum, synced: true });
          applyCurriculum();
          out.pulled++;
        }
        localStorage.setItem(REV_KEY, remote.rev || "");
      }
      localStorage.setItem("digital_edu_last_sync", nowIso());
    } catch (e) {
      out.error = String(e.message || e);
      if (e.code === "login") { out.auth = true; sessionEnded(); }
    }
    return out;
  })().finally(() => { syncing = null; syncTotal = 0; showSyncProgress(); });
  return syncing;
}
/* 보내는 사이에 또 고친 것은 표시하지 않고 다음에 다시 보냄 */
function setSynced(kind, sent) {
  const db = loadDb();
  const x = db[kind].find((y) => y.id === sent.id);
  if (x && (x.updatedAt || "") === (sent.updatedAt || "")) { x.synced = true; saveDb(db); }
}
function lastSyncTime() { return localStorage.getItem("digital_edu_last_sync") || ""; }
