/* =========================================================
 * 교육 내용 목록 편집 (기초 MODULES / 심화 ADVANCED)
 * data.js 의 기본 목록 위에 '고친 것'만 덮어씌우는 방식
 *
 * 꼬이지 않게 하는 규칙
 *  - ID는 절대 바뀌지 않고, 새 항목은 새 ID를 받음 (이미 쓴 ID를 다시 쓰지 않음)
 *  - 삭제 = 숨기기. 목록·새 시간표에서만 빠지고, 이미 기록된 수업·체크·시간표에는 그대로 남음
 *  - 설문 문항·선수 관계·필수 교육과 연결된 기초 항목은 숨길 수 없음 (이름·설명만 고침)
 *
 * 저장: { patch: { id: {바뀐 칸…, hidden} }, added: { basic: [...], adv: [...] }, updatedAt, synced }
 * ========================================================= */

const CURRICULUM_KEY = "digital_edu_curriculum_v1";

const AREA_NAMES = {
  A: "기기 기초 조작", B: "기기 설정", C: "전화", D: "문자", E: "카카오톡", F: "사진·동영상",
  G: "검색·미디어", H: "앱 관리", I: "생활 서비스", J: "금융·행정", K: "안전·보안", L: "문제 해결",
};

/* 손대기 전 기본 목록 (코드에 들어 있는 것) */
const DEFAULT_MODULES = JSON.parse(JSON.stringify(MODULES));
const DEFAULT_ADVANCED = JSON.parse(JSON.stringify(ADVANCED));

function loadCurriculum() {
  try {
    const c = JSON.parse(localStorage.getItem(CURRICULUM_KEY));
    if (c && c.patch) return c;
  } catch {}
  return { patch: {}, added: { basic: [], adv: [] }, updatedAt: "", synced: true };
}
function saveCurriculum(c) { localStorage.setItem(CURRICULUM_KEY, JSON.stringify(c)); }

/* 기본 목록 + 고친 것 → MODULES / ADVANCED 를 다시 만듦 (배열은 같은 것을 그대로 고쳐 씀) */
function applyCurriculum() {
  const c = loadCurriculum();
  const build = (defaults, added) => [...defaults, ...added].map((x) => ({ ...x, ...(c.patch[x.id] || {}) }));
  MODULES.splice(0, MODULES.length, ...build(DEFAULT_MODULES, c.added.basic));
  ADVANCED.splice(0, ADVANCED.length, ...build(DEFAULT_ADVANCED, c.added.adv));
  if (typeof MODULE_BY_ID !== "undefined") {
    Object.keys(MODULE_BY_ID).forEach((k) => delete MODULE_BY_ID[k]);
    MODULES.forEach((m, i) => (MODULE_BY_ID[m.id] = { ...m, order: i }));
  }
}

/* 기초 항목을 숨길 수 없는 이유 (없으면 "") */
function lockedReason(id) {
  if (ABILITY_QUESTIONS.some((q) => q.modules.includes(id))) return "설문 문항과 연결돼 있어요";
  if (GOAL_QUESTIONS.some((q) => (q.options || []).some((o) => (o.modules || []).includes(id)))) return "설문 보기와 연결돼 있어요";
  if (id === "K2") return "모든 분께 꼭 들어가는 안전 교육이에요";
  const child = MODULES.find((m) => !m.hidden && m.prereq.includes(id));
  if (child) return `'${child.title}'을 배우기 전에 필요해요`;
  return "";
}

function touchCurriculum(fn) {
  const c = loadCurriculum();
  fn(c);
  c.updatedAt = new Date().toISOString();
  c.synced = false;
  saveCurriculum(c);
  applyCurriculum();
}

/* 고치기: 바뀐 칸만 patch 에 저장 */
function updateCurriculumItem(id, fields) {
  touchCurriculum((c) => { c.patch[id] = { ...(c.patch[id] || {}), ...fields }; });
}
function setCurriculumHidden(id, hidden) {
  touchCurriculum((c) => { c.patch[id] = { ...(c.patch[id] || {}), hidden }; });
}
/* 추가: 새 ID (기초 U…, 심화 Y…) — 지운 것까지 포함해 겹치지 않게 */
function addCurriculumItem(kind, fields) {
  const prefix = kind === "basic" ? "U" : "Y";
  let id;
  touchCurriculum((c) => {
    const used = new Set([...DEFAULT_MODULES, ...DEFAULT_ADVANCED, ...c.added.basic, ...c.added.adv].map((x) => x.id));
    let n = 1;
    while (used.has(prefix + n)) n++;
    id = prefix + n;
    c.added[kind].push({ id, ...fields });
  });
  return id;
}

/* 시트 '교육내용' 탭에 보여줄 표 */
function curriculumTable() {
  const rows = [["구분", "ID", "영역·묶음", "제목", "배우는 것", "선생님 판단", "상태"]];
  MODULES.forEach((m) => rows.push(["기초", m.id, AREA_NAMES[m.area] || m.area, m.title, m.goal || "", "", m.hidden ? "지움" : ""]));
  ADVANCED.forEach((a) => rows.push(["심화", a.id, a.group, a.title, a.goal || "", a.caution || "", a.hidden ? "지움" : ""]));
  return rows;
}

applyCurriculum();
