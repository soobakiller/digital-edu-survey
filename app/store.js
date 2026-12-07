/* =========================================================
 * 데이터 저장소: 학생(어르신)과 수업 기록
 * - 기기 안(localStorage)에 먼저 저장하고, 구글 시트가 연결돼 있으면 시트와 주고받음
 * - 시트가 '공용 저장소' 역할: 다른 기기·다른 선생님도 같은 기록을 봄
 *
 * 학생  : { id, name, birthYear, consent, createdAt, updatedAt, survey: { date, answers, plan }, synced }
 * 수업  : { id, studentId, date(YYYY-MM-DD), week, modules[], result, memo, next, teacher, createdAt, synced }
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

/* ---------- 수업 기록 ---------- */
function sessionsOf(studentId) {
  return loadDb().sessions.filter((c) => c.studentId === studentId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}
function addSession(data) {
  const db = loadDb();
  const c = { id: uid("c"), createdAt: nowIso(), synced: false, ...data };
  db.sessions.push(c);
  const s = db.students.find((x) => x.id === c.studentId);
  if (s) s.synced = false;
  if (s && s.test) c.test = true;          // 시트의 학생 요약(현재 주차·다음 할 것)도 갱신
  saveDb(db);
  return c;
}
function lastVisitOf(student) {
  const list = loadDb().sessions.filter((c) => c.studentId === student.id);
  return list.length ? list.map((c) => c.date).sort().pop() : "";
}

/* ---------- 진행 상황 ----------
 * 주차별 상태: 그 주차의 가장 최근 수업 결과 (없으면 'todo')
 * 현재 주차  : 아직 '해냄(✅·🔸)'이 아닌 첫 주차. 모두 끝났으면 null
 */
function progressOf(student) {
  const sess = sessionsOf(student.id);
  const weeks = student.survey.plan.weeks.map((w, i) => {
    const no = i + 1;
    const last = sess.find((c) => c.week === no);
    return { no, ...w, status: last ? last.result : "todo", lastDate: last ? last.date : "" };
  });
  const cur = weeks.find((w) => w.status !== "ok" && w.status !== "helped");
  return { weeks, current: cur ? cur.no : null, sessions: sess };
}

function weekTitle(w) {
  if (!w) return "";
  if (w.type === "final") return `총복습 + 미션: ${w.mission}`;
  const t = w.modules.map((id) => MODULE_BY_ID[id].title).join(" + ");
  return w.type === "practice" ? `${t} 다시 연습` : t;
}

/* 다음 수업에 할 것: 마지막 수업에 적어 둔 내용 → 없으면 현재 주차 계획 */
function nextTodoOf(student) {
  const p = progressOf(student);
  const last = p.sessions[0];
  if (last && (last.next || "").trim()) return { text: last.next.trim(), from: "memo", by: last.teacher, date: last.date };
  if (!p.current) return { text: "6주 과정을 모두 마쳤어요. '다음에 배우면 좋은 것'을 이어서 진행하세요.", from: "plan" };
  return { text: `${p.current}주차: ${weekTitle(p.weeks[p.current - 1])}`, from: "plan" };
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
 * ========================================================= */
function loadSheetSettings() {
  try { return JSON.parse(localStorage.getItem(SHEET_SETTINGS_KEY)) || { url: "", token: "" }; } catch { return { url: "", token: "" }; }
}
function sheetEnabled() { const s = loadSheetSettings(); return !!(s.url && s.token); }

async function sheetPost(body) {
  const s = loadSheetSettings();
  // Content-Type을 text/plain으로 보내야 브라우저가 사전 확인 요청(CORS preflight)을 하지 않음
  const res = await fetch(s.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ token: s.token, ...body }),
  });
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || "시트 저장 실패");
  return out;
}
async function sheetGet(params) {
  const s = loadSheetSettings();
  const q = new URLSearchParams({ token: s.token, ...params });
  const res = await fetch(`${s.url}?${q}`);
  const out = await res.json();
  if (!out.ok) throw new Error(out.error || "시트 읽기 실패");
  return out;
}

function studentPayload(s) {
  return {
    action: "upsertStudent",
    student: { id: s.id, name: s.name, birthYear: s.birthYear, consent: s.consent, createdAt: s.createdAt, updatedAt: s.updatedAt, survey: s.survey },
    summary: studentSummary(s),
    surveyRow: { headers: ROW_HEADERS, values: surveyRow(s), meta: sheetMeta() },
  };
}
/* 시트 '학생' 탭에 보여줄 요약 (수업 기록이 들어올 때마다 같이 갱신) */
function studentSummary(s) {
  const p = progressOf(s);
  return { currentWeek: p.current ? `${p.current}주차` : "완료", nextTodo: nextTodoOf(s).text, lastVisit: lastVisitOf(s) || "" };
}
function sessionPayload(c) {
  const s = getStudent(c.studentId);
  const { synced, ...session } = c;
  return {
    action: "addSession",
    session,
    summary: s ? studentSummary(s) : null,
    display: {
      name: s ? s.name : "",
      modules: c.modules.map((id) => MODULE_BY_ID[id] ? MODULE_BY_ID[id].title : id).join(" + "),
      result: (SESSION_RESULTS.find((r) => r.value === c.result) || {}).label || "",
    },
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
    else if (db.students[i].synced && (r.updatedAt || "") > (db.students[i].updatedAt || "")) db.students[i] = { ...r, synced: true };
  }
  for (const r of remote.sessions || []) {
    const i = db.sessions.findIndex((x) => x.id === r.id);
    if (i < 0) { db.sessions.push({ ...r, synced: true }); added++; }
    else if (db.sessions[i].synced) db.sessions[i] = { ...r, synced: true };   // 시트에서 고친 메모 반영
  }
  saveDb(db);
  return added;
}

function pendingCount() {
  const db = loadDb();
  return db.students.filter((s) => !s.synced && !s.test).length + db.sessions.filter((c) => !c.synced && !c.test).length;
}

let syncing = null;
/* 보낼 것 보내고(학생 → 수업 순) 시트 내용 받아오기. 결과: { pushed, pulled, error } */
function syncNow() {
  if (syncing) return syncing;
  syncing = (async () => {
    const out = { pushed: 0, pulled: 0, error: "" };
    if (!sheetEnabled()) return out;
    if (!navigator.onLine) { out.error = "인터넷에 연결되어 있지 않아요"; return out; }
    try {
      const db = loadDb();
      // 테스트 어르신(test: true)은 이 기기에만 두고 시트로 보내지 않음
      for (const s of db.students.filter((x) => !x.synced && !x.test)) {
        await sheetPost(studentPayload(s));
        setSynced("students", s.id); out.pushed++;
      }
      for (const c of db.sessions.filter((x) => !x.synced && !x.test)) {
        await sheetPost(sessionPayload(c));
        setSynced("sessions", c.id); out.pushed++;
      }
      out.pulled = mergeRemote(await sheetGet({ action: "pull" }));
      localStorage.setItem("digital_edu_last_sync", nowIso());
    } catch (e) {
      out.error = String(e.message || e);
    }
    return out;
  })().finally(() => { syncing = null; });
  return syncing;
}
function setSynced(kind, id) {
  const db = loadDb();
  const x = db[kind].find((y) => y.id === id);
  if (x) { x.synced = true; saveDb(db); }
}
function lastSyncTime() { return localStorage.getItem("digital_edu_last_sync") || ""; }
