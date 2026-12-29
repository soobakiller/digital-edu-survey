/* =========================================================
 * 📋 방문 기록 (디지털 e숲 방문자 리스트)
 *  - 예약 여부와 상관없이, 공간에 오신 분을 한 줄씩 남김 (문의·기기 사용·교육·강의)
 *  - 월별로 날짜마다 묶어 보여 주고, 위에 이번 달 요약(인원·성별·연령대·동네·내용)
 *  - 엑셀(CSV)은 기존 '방문자 리스트' 양식 순서 그대로
 *
 * 방문: { id, date, time "14:30", name, extra(함께 온 인원 수), studentId?, gender "여"|"남"|"남녀"(여러 분이 섞여 오심)|"",
 *        age "70대", dong, what "휴대폰 문의", reserved, bookingId?, note, updatedAt, synced, deleted?, test? }
 * ========================================================= */

const VISITS_KEY = "digital_edu_visits_v1";
const AGE_GROUPS = ["10대", "20대", "30대", "40대", "50대", "60대", "70대", "80대", "90대"];
const VISIT_WHAT = ["휴대폰 교육", "휴대폰 문의", "컴퓨터 교육", "컴퓨터 문의", "태블릿 사용", "노트북 사용", "AI 강의"];
const MIXED = "남녀";

function loadVisits() {
  try { const v = JSON.parse(localStorage.getItem(VISITS_KEY)); if (Array.isArray(v)) return v; } catch {}
  return [];
}
function saveVisits(v) { localStorage.setItem(VISITS_KEY, JSON.stringify(v)); }

function saveVisit(v) {
  const list = loadVisits();
  const i = list.findIndex((x) => x.id === v.id);
  const next = { ...(i >= 0 ? list[i] : {}), id: v.id || uid("v"), ...v, updatedAt: nowIso(), synced: false };
  if (i >= 0) list[i] = next; else list.push(next);
  saveVisits(list);
  // 오셨으니 미참 표시가 있으면 풀기 (자동으로 빠진 예약도 되살림)
  if (next.bookingId && !next.deleted && loadSched().bookings.some((b) => b.id === next.bookingId && b.noShow)) clearNoShow(next.bookingId);
  return next;
}
function deleteVisit(id) { saveVisit({ id, deleted: true }); }
function visitsInMonth(ym) {
  return loadVisits().filter((v) => !v.deleted && v.date.startsWith(ym))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
/* 인원: "김영희, 박철수"처럼 이름을 여럿 적었으면 그만큼 + 외 N명 */
const headCount = (v) => nameCount(v.name) + (+v.extra || 0);
const visitName = (v) => (v.name ? v.name + (+v.extra ? ` (외 ${v.extra}명)` : "") : headCount(v) > 1 ? `이름 없음 (${headCount(v)}명)` : "이름 없음");
/* 14:30 → 오후 2:30 */
const ampm = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h < 12 ? "오전" : "오후"} ${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")}`; };
const ageOfYear = (y) => { const a = new Date().getFullYear() - +y; return y && a > 0 ? `${Math.min(90, Math.max(10, Math.floor(a / 10) * 10))}대` : ""; };
/* 자주 쓴 동네 (최근 것 먼저) */
function recentDongs() {
  const count = {};
  loadVisits().filter((v) => !v.deleted && v.dong).slice(-200).forEach((v) => (count[v.dong] = (count[v.dong] || 0) + 1));
  return Object.entries(count).sort((a, b) => b[1] - a[1]).map(([d]) => d).slice(0, 6);
}

/* 다시 오신 분: 같은 이름의 가장 최근 방문 (성별·연령대·동네를 그대로 채우려고) */
function lastVisitByName(name) {
  const n = (name || "").replace(/\s/g, "");
  if (!n || /[,，、]/.test(name)) return null;
  const last = loadVisits().filter((v) => !v.deleted && (v.name || "").replace(/\s/g, "") === n)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  return last ? { ...last, gender: last.gender === MIXED ? "" : last.gender } : null;
}
/* 이름 찾기: 등록된 어르신 + 오늘 예약하신 분 + 예전에 방문 기록에 적은 이름 */
function visitorSuggestions(q) {
  const k = (q || "").replace(/\s/g, "");
  if (!k) return [];
  const st = loadDb().students.filter((s) => (s.name || "").replace(/\s/g, "").includes(k))
    .map((s) => ({ name: s.name, student: s, sub: s.birthYear || "" }));
  const seen = new Set(st.map((x) => x.name));
  const past = [];
  bookingsOn(todayStr()).filter((b) => !b.canceled).forEach((b) => (b.people || []).forEach((p) => {
    if (nameKey(p.name).includes(k) && !seen.has(p.name)) { seen.add(p.name); past.push({ name: p.name, sub: `오늘 ${fmtTime(b.time)} 예약` }); }
  }));
  loadVisits().filter((v) => !v.deleted && v.name && !/[,，、]/.test(v.name) && v.name.replace(/\s/g, "").includes(k))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .forEach((v) => { if (!seen.has(v.name)) { seen.add(v.name); past.push({ name: v.name, sub: `지난 방문 ${md(v.date)}` }); } });
  return [...st, ...past].slice(0, 8);
}
/* 예약의 교육 종류 → 방문 기록의 진행 내용 */
const whatOfBooking = (w) => (w === "기초교육" ? "휴대폰 교육(기초)" : w === "심화교육" ? "휴대폰 교육(심화)" : w === KIOSK_WHAT ? "" : w || "");   // 태블릿 예약은 무슨 교육인지 아직 모름

/* 예약 한 건 → 방문 기록 (이름·시간·연령대·예약, 다시 오신 분이면 성별·동네까지) */
function visitFromBooking(b) {
  const names = b.people.map((p) => p.name).join(", ");
  const st = b.people.length === 1 && b.people[0].studentId && getStudent(b.people[0].studentId);
  const prev = lastVisitByName(names);
  const v = { date: b.date, time: b.time, name: names, extra: 0, gender: (b.people.length === 1 && b.gender) || (prev ? prev.gender || "" : ""),
    age: (st && st.birthYear ? ageOfYear(st.birthYear) : "") || (prev ? prev.age || "" : ""),
    dong: prev ? prev.dong || "" : "", what: whatOfBooking(b.what), reserved: true, bookingId: b.id, note: "" };
  if (st) v.studentId = st.id;
  if ((st && st.test) || b.test) v.test = true;
  return v;
}
/* 날짜별 방문 기록 (읽기만). 달력·통계에서 예약마다 찾으므로, 기록이 바뀌었을 때만 다시 읽음 */
let visitDayCache = { raw: null, days: {} };
function visitsOnDay(date) {
  const raw = localStorage.getItem(VISITS_KEY);
  if (raw !== visitDayCache.raw) {
    const days = {};
    loadVisits().forEach((v) => { if (!v.deleted) (days[v.date] = days[v.date] || []).push(v); });
    visitDayCache = { raw, days };
  }
  return visitDayCache.days[date] || [];
}
/* 이 예약으로 이미 남긴 방문 기록 (예약에서 만든 것, 또는 같은 날 같은 이름으로 '예약' 표시해 적은 것) */
function visitOfBooking(b) {
  const list = visitsOnDay(b.date);
  const names = b.people.map((p) => p.name).join(", ").replace(/\s/g, "");
  return list.find((v) => v.bookingId === b.id) || list.find((v) => !v.bookingId && v.reserved && (v.name || "").replace(/\s/g, "") === names) || null;
}

/* 지금 시각을 10분 단위로 ("14:37" → "14:30") */
function nowTime10() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(Math.floor(d.getMinutes() / 10) * 10).padStart(2, "0")}`;
}

/* 수업 기록을 저장하면 방문 기록도 자동으로 (같은 날 그분 방문 기록이 이미 있으면 그대로 둠)
 * 시간은 그날 예약 시간 → 오늘이면 지금 시각 → 지난 날이면 비워 둠 */
function autoVisitFromLesson(student, session) {
  if (!student || !session || !session.date) return null;
  const date = session.date;
  const sameDay = loadVisits().filter((v) => !v.deleted && v.date === date);
  const nm = (student.name || "").replace(/\s/g, "");
  // 그날 이분이 이미 적혀 있으면 (혼자, 또는 "박철수, 이순자"처럼 같이 적힌 줄) 새로 만들지 않음
  const names = (v) => (v.name || "").split(/[,，、]/).map((x) => x.replace(/\s/g, ""));
  if (sameDay.some((v) => v.studentId === student.id || (nm && names(v).includes(nm)))) return null;
  const bk = bookingsOn(date).find((b) => !b.canceled && (b.people || []).some((p) => p.studentId === student.id));
  const prev = lastVisitByName(student.name);
  const v = {
    date, time: bk ? bk.time : date === todayStr() ? nowTime10() : "",
    name: student.name, studentId: student.id, extra: 0,
    gender: prev ? prev.gender || "" : "",
    age: (student.birthYear ? ageOfYear(student.birthYear) : "") || (prev ? prev.age || "" : ""),
    dong: prev ? prev.dong || "" : "",
    what: session.week === 0 ? "휴대폰 교육(심화)" : "휴대폰 교육(기초)",
    reserved: !!bk, note: session.memo || "", lessonId: session.id,
  };
  if (bk) v.bookingId = bk.id;
  if (student.test) v.test = true;
  return saveVisit(v);
}

/* ---------- 시트 연동 ---------- */
function visitsPendingCount() { return loadVisits().filter((v) => !v.synced && !v.test).length; }
async function pushVisits() {
  const todo = loadVisits().filter((v) => !v.synced && !v.test);
  let n = 0;
  for (let i = 0; i < todo.length; i += SYNC_CHUNK) n += await pushVisitsChunk(todo.slice(i, i + SYNC_CHUNK));
  return n;
}
async function pushVisitsChunk(send) {
  await sheetPost({
    action: "saveVisits",
    visits: send.map(({ synced, ...v }) => ({ ...v, display: { weekday: WEEKDAY[dow(v.date)], time: ampm(v.time), name: visitName(v) } })),
  });
  const sent = new Map(send.map((v) => [v.id, v.updatedAt]));
  const now = loadVisits();
  now.forEach((v) => { if (sent.get(v.id) === v.updatedAt) v.synced = true; });
  saveVisits(now);
  showSyncProgress();
  return send.length;
}
function mergeVisits(remote) {
  if (!remote) return 0;
  const list = loadVisits();
  let n = 0;
  remote.forEach((r) => {
    const i = list.findIndex((x) => x.id === r.id);
    if (i < 0) { list.push({ ...r, synced: true }); n++; }
    else if (list[i].synced && (r.updatedAt || "") > (list[i].updatedAt || "")) { list[i] = { ...r, synced: true }; n++; }
  });
  saveVisits(list);
  return n;
}

/* =========================================================
 * 화면: 📋 방문 기록 — 들어가면 오늘 것만. 지난 기록은 '펼쳐보기'를 눌러야 나옴
 * ========================================================= */
let visitMonth = null;
let visitQuery = "";
let visitPastOpen = false;    // 지난 기록 펼침
let visitQuick = null;        // 빠른 기록에 적는 중인 값 (newQuick 모양)
let visitJustSaved = null;    // 방금 빠른 기록으로 저장한 방문 id (취소·메모용)
const VISIT_SUBS = [
  ["visits", "📋 오늘 기록", () => openVisits()],
  ["people", "🔍 이용자 조회", () => renderPeople()],
];
/* 메뉴로 들어올 때는 늘 간단한 처음 모습으로 */
function openVisits() { nextAsks = []; visitPastOpen = false; visitQuick = null; visitJustSaved = null; visitQuery = ""; visitMonth = null; renderVisits(); }

/* =========================================================
 * 방문 기록 칸 (빠른 기록과 고치기 양식이 같이 씀)
 *  - 꼭: 시간 · 성별 · 인원수 / 선택: 이름 · 한 일 / 접어 둠: 연령대 · 거주동 · 메모
 *  - k(적는 중인 값)에 바로바로 담아 두므로, 화면이 다시 그려져도 적던 것이 남음
 *  k: { time, gender, total(인원수), name, what, age, dong, note, reserved, studentId?, whats, picked, more, filled }
 * ========================================================= */
const nameCount = (name) => Math.max(1, (name || "").split(/[,，、]/).filter((x) => x.trim()).length);
const totalOf = (k) => Math.max(nameCount(k.name), k.total);          // 이름을 여럿 적으면 인원수도 따라 늘어남
const whatChips = (...first) => [...new Set([...first, ...VISIT_WHAT].filter(Boolean))];

/* 이름을 고르면 빈 칸만 지난 정보로 채움. 이름을 다시 고치면 그때 채운 것만 도로 비움 (다른 분 정보가 남지 않게) */
function unfillPerson(k) {
  Object.entries(k.filled || {}).forEach(([key, v]) => { if (k[key] === v) k[key] = ""; });
  k.filled = {}; k.picked = ""; k.last = "";
  delete k.studentId;
}
function fillPerson(k, x) {
  unfillPerson(k);
  const prev = lastVisitByName(x.name) || {};
  const info = { gender: prev.gender, age: (x.student && x.student.birthYear ? ageOfYear(x.student.birthYear) : "") || prev.age, dong: prev.dong };
  k.name = x.name;
  if (x.student) k.studentId = x.student.id;
  Object.entries(info).forEach(([key, v]) => { if (v && !k[key]) k[key] = k.filled[key] = v; });
  k.last = (prev.what || "").replace(/\(예약\)$/, "");
  k.picked = Object.values(k.filled).join(" · ");
}
/* 저장할 모양으로: 인원수는 '함께 온 인원(extra)'으로 바꿔 예전 기록과 같게 둠 */
const visitFieldData = (k) => ({ time: k.time, name: k.name.trim(), extra: totalOf(k) - nameCount(k.name), gender: k.gender, age: k.age, dong: k.dong.trim(), what: k.what.trim(), note: k.note.trim() });
const visitFieldError = (k) => (!k.time ? "시간을 넣어주세요" : !k.gender ? "성별을 골라주세요" : "");

function moreSummary(k) {
  const has = [k.age, k.dong, k.note.trim() && "📝 메모 있음", k.reserved && "예약"].filter(Boolean).join(" · ");
  return `더 적기 (선택) <small>${esc(has || "연령대 · 거주동 · 메모")}</small>`;
}
function visitFieldsHtml(k, { info = "", books = "", res = false } = {}) {
  const chips = (key, list) => `<div class="c-presets">${list.map((x) => `<button type="button" data-pick="${key}" data-val="${esc(x)}">${esc(x)}${key === "what" && x === k.last ? " <small>지난번</small>" : ""}</button>`).join("")}</div>`;
  return `
    <div class="vf-must">
      <label class="vf-cell"><b>시간</b><input id="vf-time" type="time" step="600" value="${k.time}"></label>
      <div class="vf-cell"><b>성별</b>${chips("gender", ["여", "남", MIXED])}</div>
      <div class="vf-cell"><b>인원수</b><span class="v-extra"><button type="button" id="vf-minus" aria-label="한 명 빼기">−</button><b id="vf-total"></b><button type="button" id="vf-plus" aria-label="한 명 더하기">＋</button> 명</span></div>
    </div>
    ${books}
    <div class="vf-cell"><b>이름 <small>모르면 비워 두세요</small></b>
      <input id="vf-name" type="text" autocomplete="off" placeholder="이름 (선택)" value="${esc(k.name)}">
      <div class="c-sugg" id="vf-sugg"></div>
      <p class="s-sub vf-info" id="vf-info">${info}</p></div>
    <div class="vf-cell"><b>한 일 <small>선택</small></b>${chips("what", k.whats)}</div>
    <details class="v-more" id="vf-more" ${k.more ? "open" : ""}>
      <summary id="vf-sum">${moreSummary(k)}</summary>
      <div class="vf-cell"><b>연령대</b>${chips("age", AGE_GROUPS)}</div>
      <div class="vf-cell"><b>거주동</b>${chips("dong", recentDongs())}
        <input id="vf-dong" type="text" autocomplete="off" placeholder="예: 백석동" value="${esc(k.dong)}"></div>
      <div class="vf-cell"><b>한 일 직접 적기</b>
        <input id="vf-what" type="text" autocomplete="off" placeholder="버튼에 없을 때 (예: 키오스크 연습)" value="${esc(k.whats.includes(k.what) ? "" : k.what)}"></div>
      <label class="vf-cell"><b>메모 <small>비밀번호·인증번호·계좌는 적지 마세요</small></b>
        <textarea id="vf-note" rows="2">${esc(k.note)}</textarea></label>
      ${res ? `<label class="v-check"><input id="vf-res" type="checkbox" ${k.reserved ? "checked" : ""}> 예약하고 오신 분</label>` : ""}
    </details>
    <p class="s-msg" id="vf-msg" role="alert"></p>`;
}
/* onPick(x): 이름을 골랐을 때 / onName(): 이름을 고쳐 쓸 때. 글자를 치는 동안에는 그 칸을 다시 그리지 않음 */
function bindVisitFields(k, { onPick, onName }) {
  const $ = (id) => document.getElementById(id);
  const paint = () => {
    if (totalOf(k) < 2 && k.gender === MIXED) k.gender = "";
    document.querySelectorAll("[data-pick]").forEach((b) => {
      b.classList.toggle("on", k[b.dataset.pick] === b.dataset.val);
      if (b.dataset.val === MIXED) b.style.display = totalOf(k) > 1 ? "" : "none";    // 여러 분일 때만
    });
    $("vf-total").textContent = totalOf(k);
    $("vf-sum").innerHTML = moreSummary(k);
  };
  document.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => {
    const key = b.dataset.pick;
    k[key] = k[key] === b.dataset.val ? "" : b.dataset.val;
    if (key === "dong") $("vf-dong").value = k.dong;
    if (key === "what") $("vf-what").value = "";
    $("vf-msg").textContent = "";
    paint();
  }));
  $("vf-time").oninput = () => { k.time = $("vf-time").value; k.timeSet = true; };
  $("vf-minus").onclick = () => { k.total = Math.max(1, totalOf(k) - 1); paint(); };
  $("vf-plus").onclick = () => { k.total = totalOf(k) + 1; paint(); };
  [["vf-dong", "dong"], ["vf-what", "what"], ["vf-note", "note"]].forEach(([id, key]) => ($(id).oninput = () => { k[key] = $(id).value; paint(); }));
  if ($("vf-res")) $("vf-res").onchange = () => { k.reserved = $("vf-res").checked; paint(); };
  $("vf-more").ontoggle = () => { k.more = $("vf-more").open; };

  const $n = $("vf-name"), $s = $("vf-sugg");
  $n.oninput = () => {
    unfillPerson(k);
    k.name = $n.value;
    if (onName) onName();
    $("vf-info").textContent = "";
    $("vf-dong").value = k.dong;
    $("vf-time").value = k.time;
    const hits = visitorSuggestions(k.name.trim());
    $s.innerHTML = hits.map((x, i) => `<button type="button" class="${x.student ? "linked" : ""}" data-hit="${i}">${esc(x.name)} <small>${esc(x.sub)}</small></button>`).join("");
    $s.querySelectorAll("[data-hit]").forEach((b) => (b.onclick = () => onPick(hits[+b.dataset.hit])));
    paint();
  };
  // Enter: 찾은 분이 한 분뿐일 때만 바로 고름 (동명이인·비슷한 이름은 눌러서 고르게)
  $n.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { const b = $s.querySelectorAll("button"); if (b.length === 1) b[0].click(); } };
  paint();
}

/* ---------- 빠른 기록 (오늘) ---------- */
const newQuick = () => ({ time: nowTime10(), timeSet: false, gender: "", total: 1, name: "", what: "", age: "", dong: "", note: "", whats: whatChips(), filled: {}, picked: "", last: "", more: false, booking: null });
/* 고른 분의 지난 정보를 채우고, 오늘 예약이 있으면 그 예약과 이어 줌 */
function pickQuickVisitor(x) {
  const k = visitQuick || (visitQuick = newQuick());
  unbookQuick(k);
  fillPerson(k, x);
  const p = { name: k.name, studentId: k.studentId };
  k.booking = bookingsOn(todayStr()).find((b) => !b.canceled && (b.people || []).length === 1 && samePerson(p, b.people[0]) && !visitOfBooking(b)) || null;
  if (k.booking && !k.timeSet) k.time = k.booking.time;
  if (k.booking && !k.what) k.what = k.filled.what = whatOfBooking(k.booking.what);   // 예약하신 교육을 미리 골라 둠
  k.whats = whatChips(k.booking ? whatOfBooking(k.booking.what) : "", k.last);
}
function unbookQuick(k) {
  if (k.booking && !k.timeSet) k.time = nowTime10();
  k.booking = null;
}
function quickHtml(todays) {
  const k = visitQuick || (visitQuick = newQuick());
  if (!k.timeSet && !k.booking) k.time = nowTime10();
  const saved = visitJustSaved && todays.find((v) => v.id === visitJustSaved);
  const again = k.name && (k.picked || k.studentId) && todays.find((v) => samePerson({ name: k.name, studentId: k.studentId }, { name: v.name, studentId: v.studentId }));
  const info = [
    k.booking ? `오늘 ${fmtTime(k.booking.time)} 예약하신 분이에요.` : "",
    k.picked ? `지난 정보로 채웠어요: ${esc(k.picked)}` : "",
    again ? `<br>오늘 ${ampm(again.time)}에 이미 기록이 있어요. 또 오셨으면 그대로 저장하세요.` : "",
  ].filter(Boolean).join(" ");
  return `
    ${saved ? `<div class="vq-saved" role="status">✓ ${ampm(saved.time)} <b>${esc(visitName(saved))}</b>${saved.what ? ` · ${esc(saved.what)}` : ""} 저장했어요
      <button class="s-link" id="vq-memo">메모 적기</button><button class="s-link del" id="vq-undo">취소</button></div>` : ""}
    <h2 class="v-q">오신 분 기록 <small>시간 · 성별 · 인원수만 넣으면 돼요</small></h2>
    ${visitFieldsHtml(k, { info })}
    <button class="s-btn primary vq-save" id="vq-save">저장</button>`;
}

const visitRow = (v) => `
    <button class="v-row ${v.test ? "test" : ""}" data-v="${v.id}">
      <span class="v-time">${ampm(v.time)}</span>
      <span class="v-name">${esc(visitName(v))}${v.reserved ? ` <i class="v-res">예약</i>` : ""}</span>
      <span class="v-g ${v.gender === "남" ? "m" : v.gender === "여" ? "f" : ""}">${esc(v.gender || "")}</span>
      <span class="v-age a${(v.age || "").replace("대", "")}">${esc(v.age || "")}</span>
      <span class="v-dong">${esc(v.dong || "")}</span>
      <span class="v-what">${esc(v.what || "")}</span>
      <span class="v-note">${esc(v.note || "")}</span>
    </button>`;
/* 오늘 것은 꼭 필요한 것만: 시간 · 이름(인원) · 성별 · 한 일 */
const visitRowShort = (v) => `
    <button class="v-short ${v.test ? "test" : ""}" data-v="${v.id}"><span class="v-time">${ampm(v.time)}</span><b>${esc(visitName(v))}</b><span class="v-g ${v.gender === "남" ? "m" : v.gender === "여" ? "f" : "x"}">${esc(v.gender || "성별?")}</span><span class="v-what">${esc(v.what || "")}</span>${v.note ? `<i title="메모 있음">📝</i>` : ""}</button>`;

function renderVisits() {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const today = todayStr();
  if (!visitMonth) visitMonth = today.slice(0, 7);
  const [y, m] = visitMonth.split("-").map(Number);
  const todays = visitsInMonth(today.slice(0, 7)).filter((v) => v.date === today).reverse();
  const waiting = bookingsOn(today).filter((b) => !b.canceled && (b.people || []).length && attendanceOf(b) === "");
  const past = visitPastOpen ? visitsInMonth(visitMonth).filter((v) => v.date !== today) : [];

  $app.innerHTML = `
    <section class="staff v-page" data-view="visits">
      ${staffNav("visits")}
      <div class="vq" id="vq-box">${quickHtml(todays)}</div>

      ${nextAsks.map((a) => nextAskHtml(a.id)).join("")}
      ${waiting.length ? `<h2 class="v-h">📅 오늘 예약 <small>오셨으면 참석을 누르세요</small></h2>
      <div class="c-list">${waiting.map((b) => `<div class="c-row"><span class="t">${fmtTime(b.time)}</span><span class="w"><b>${esc(b.people.map((p) => p.name).join(", "))}</b>님 ${esc(b.what || "")}</span>
        <span class="att"><button class="in" data-came="${b.id}">✓ 참석</button><button class="no" data-noshow="${b.id}">✗ 미참</button></span></div>`).join("")}</div>` : ""}

      <h2 class="v-h">오늘 오신 분 <small>${dayLabel(today)} · ${todays.length}건 · ${todays.reduce((n, v) => n + headCount(v), 0)}명</small></h2>
      ${todays.length ? `<div class="v-list">${todays.map(visitRowShort).join("")}</div>` : `<div class="s-empty v-none">아직 없어요</div>`}

      <button class="s-btn v-pastbtn" id="past" aria-expanded="${visitPastOpen}">${visitPastOpen ? "지난 기록 접기 ▴" : "지난 기록 펼쳐보기 ▾"}</button>
      ${visitPastOpen ? `
      <div class="s-head v-pasthead">
        <div class="c-month" style="margin-left:0">
          <button class="s-icon" id="prev" title="지난달">‹</button>
          <b>${y}년 ${m}월</b>
          <button class="s-icon" id="next" title="다음 달">›</button>
          ${visitMonth !== today.slice(0, 7) ? `<button class="s-link" id="thism">이번 달</button>` : ""}
        </div>
        <button class="s-btn" id="add" style="margin-left:auto">＋ 지난 날짜로 기록</button>
        <button class="s-btn" id="csv">엑셀 받기</button>
      </div>
      <input id="vq" type="search" autocomplete="off" placeholder="🔍 이 달에서 이름·동네·내용으로 찾기" value="${esc(visitQuery)}">
      <div id="v-body">${visitListHtml(past, visitRow)}</div>` : ""}
    </section>`;

  bindNav();
  const $ = (id) => document.getElementById(id);
  const sync = () => { if (sheetEnabled()) syncNow().then(afterSync); };
  const bindRows = () => document.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => renderVisitForm(b.dataset.v)));
  bindRows();
  bindQuick(todays, sync);
  bindNextAsks(renderVisits);

  document.querySelectorAll("[data-came]").forEach((b) => (b.onclick = () => {
    markAttended(loadSched().bookings.find((x) => x.id === b.dataset.came));
    toast("참석 — 방문 기록에 남겼어요"); askNextWeek(b.dataset.came); renderVisits(); sync();
  }));
  document.querySelectorAll("[data-noshow]").forEach((b) => (b.onclick = () => {
    const n = markNoShow(b.dataset.noshow);
    toast(n ? `연속 ${NO_SHOW_LIMIT}번 미참이라 이후 예약 ${n}건을 자동으로 뺐어요` : "미참으로 남겼어요 (예약표에서 풀 수 있어요)"); askNextWeek(b.dataset.noshow); renderVisits(); sync();
  }));

  $("past").onclick = () => { visitPastOpen = !visitPastOpen; renderVisits(); if (visitPastOpen) $("past").scrollIntoView({ block: "start" }); };
  if (!visitPastOpen) return;
  const go = (d) => { const x = new Date(y, m - 1 + d, 1); visitMonth = ymd(x).slice(0, 7); const at = window.scrollY; renderVisits(); window.scrollTo(0, at); };
  $("prev").onclick = () => go(-1);
  $("next").onclick = () => go(1);
  if ($("thism")) $("thism").onclick = () => { visitMonth = today.slice(0, 7); renderVisits(); };
  $("add").onclick = () => renderVisitForm(null, visitMonth === today.slice(0, 7) ? addDays(today, -1) : `${visitMonth}-01`);
  $("csv").onclick = () => downloadVisitsCsv(visitMonth);
  // 찾을 때는 목록 부분만 다시 그림
  $("vq").oninput = () => { visitQuery = $("vq").value; $("v-body").innerHTML = visitListHtml(past, visitRow); bindRows(); };
}

function bindQuick(todays, sync) {
  const $ = (id) => document.getElementById(id);
  const k = visitQuick;
  bindVisitFields(k, { onPick: (x) => { pickQuickVisitor(x); renderVisits(); }, onName: () => unbookQuick(k) });
  if ($("vq-undo")) $("vq-undo").onclick = () => { const v = loadVisits().find((x) => x.id === visitJustSaved); if (v.bookingId) dropNextAsk(v.bookingId); deleteVisit(visitJustSaved); visitJustSaved = null; toast("취소했어요"); renderVisits(); sync(); };
  if ($("vq-memo")) $("vq-memo").onclick = () => renderVisitForm(visitJustSaved, null, { memo: true });
  $("vq-save").onclick = () => {
    // 이름을 끝까지 쳤는데 고르지 않았으면 그분으로 봄 (같은 이름이 둘이면 이름만 남김)
    if (k.name.trim() && !k.studentId && !k.booking && nameCount(k.name) === 1) {
      const same = visitorSuggestions(k.name).filter((x) => nameKey(x.name) === nameKey(k.name));
      if (same.length < 2) pickQuickVisitor(same[0] || { name: k.name.trim() });
    }
    if (!k.timeSet && !k.booking) k.time = nowTime10();
    const err = visitFieldError(k);
    if (err) { $("vf-msg").textContent = err; toast(err); return; }
    const b = k.booking, st = k.studentId && getStudent(k.studentId);
    const v = { date: todayStr(), ...visitFieldData(k), reserved: !!b };
    if (b) v.bookingId = b.id;
    if (st) v.studentId = st.id;
    if ((st && st.test) || (b && b.test)) v.test = true;
    visitJustSaved = saveVisit(v).id;
    if (b) askNextWeek(b.id);
    visitQuick = null;
    toast("저장했어요");
    renderVisits(); sync();
    window.scrollTo(0, 0);
  };
}

/* 찾기 결과 + 날짜별 목록 (찾을 때는 이 부분만 다시 그림 — 입력칸을 다시 그리면 한글이 자모로 끊김) */
function visitListHtml(all, row) {
  const q = visitQuery.replace(/\s/g, "");
  const list = q ? all.filter((v) => [v.name, v.dong, v.what, v.note, v.age, v.gender].join("").replace(/\s/g, "").includes(q)) : all;
  const byDay = {};
  list.forEach((v) => (byDay[v.date] = byDay[v.date] || []).push(v));
  const days = Object.keys(byDay).sort().reverse();   // 최근 날짜가 위로
  return `${days.length ? `
        <div class="v-head"><span>시간</span><span>이름</span><span>성별</span><span>연령대</span><span>거주동</span><span>진행 내용</span><span>특이사항 · 사례</span></div>
        ${days.map((d) => `
          <div class="v-day"><b>${dayLabel(d)}</b> <span>${byDay[d].length}건 · ${byDay[d].reduce((n, v) => n + headCount(v), 0)}명</span></div>
          <div class="v-list">${byDay[d].map(row).join("")}</div>`).join("")}`
        : `<div class="s-empty">${q ? "이번 달에는 찾는 기록이 없어요" : "이번 달 방문 기록이 없어요 — ＋ 방문 기록으로 남겨 주세요"}</div>`}`;
}

/* =========================================================
 * 화면: 🔍 이용자 조회 — 한 분의 방문·예약·미참을 한곳에서
 * 어르신(설문한 분)과 방문·예약에만 적힌 분을 모두 찾음
 * ========================================================= */
const PERSON_ROWS = 5;        // 지난 일은 처음에 이만큼만
let peopleQuery = "";

/* 모든 이용자: [{ name, studentId?, birthYear?, visits, last }] 최근에 오신 순 */
function peopleList() {
  const byId = {}, byName = {};
  const add = (map, key, date) => { const x = (map[key] = map[key] || { n: 0, last: "" }); x.n++; if (date > x.last) x.last = date; };
  const names = {};           // nameKey → 보여 줄 이름
  loadVisits().filter((v) => !v.deleted).forEach((v) => {
    if (v.studentId && !/[,，、]/.test(v.name || "")) return add(byId, v.studentId, v.date);
    (v.name || "").split(/[,，、]/).map((x) => x.trim()).filter(Boolean).forEach((n) => { names[nameKey(n)] = n; add(byName, nameKey(n), v.date); });
  });
  loadSched().bookings.filter((b) => !b.deleted).forEach((b) => (b.people || []).forEach((p) => { if (!p.studentId && p.name) names[nameKey(p.name)] = names[nameKey(p.name)] || p.name; }));
  const students = loadDb().students, count = {};
  students.forEach((s) => (count[nameKey(s.name)] = (count[nameKey(s.name)] || 0) + 1));
  const out = students.map((s) => {
    const a = byId[s.id] || { n: 0, last: "" }, b = count[nameKey(s.name)] === 1 && byName[nameKey(s.name)] || { n: 0, last: "" };
    return { name: s.name, studentId: s.id, birthYear: s.birthYear || "", visits: a.n + b.n, last: a.last > b.last ? a.last : b.last };
  });
  Object.entries(names).forEach(([k, name]) => { if (count[k] !== 1) out.push({ name, visits: (byName[k] || { n: 0 }).n, last: (byName[k] || { last: "" }).last }); });
  return out.sort((a, b) => b.last.localeCompare(a.last) || a.name.localeCompare(b.name));
}
const personButton = (p, i) => `<button class="p-row" data-p="${i}"><b>${esc(p.name)}</b>${p.birthYear ? ` <small>${esc(p.birthYear)}</small>` : ""}<span>${p.visits ? `방문 ${p.visits}번 · 최근 ${ago(p.last)}` : "방문 전"}</span></button>`;

function renderPeople() {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const all = peopleList();
  $app.innerHTML = `
    <section class="staff v-page" data-view="people">
      ${staffNav("people")}
      <input id="pq" type="search" autocomplete="off" placeholder="🔍 이용자 이름을 치세요" value="${esc(peopleQuery)}">
      <div id="p-body"></div>
    </section>`;
  bindNav();
  const $q = document.getElementById("pq"), $b = document.getElementById("p-body");
  const draw = () => {
    peopleQuery = $q.value;
    const q = nameKey(peopleQuery), hit = q ? all.filter((p) => nameKey(p.name).includes(q)) : all.filter((p) => p.last).slice(0, 5);
    const list = hit.slice(0, 10);
    $b.innerHTML = `<h2 class="v-h">${q ? `찾은 분 <small>${hit.length}명${hit.length > 10 ? " · 이름을 더 치면 줄어들어요" : ""}</small>` : "최근 오신 분"}</h2>
      ${list.length ? `<div class="v-list">${list.map(personButton).join("")}</div>` : `<div class="s-empty">${q ? "찾는 분이 없어요" : "아직 방문 기록이 없어요"}</div>`}`;
    $b.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => renderPerson(list[+b.dataset.p])));
  };
  $q.oninput = draw;
  draw();
}

function renderPerson(p, showAll = false) {
  if (!staffUnlocked) return openStaff();
  const today = todayStr();
  const mine = loadVisits().filter((v) => !v.deleted && (v.name || "").split(/[,，、]/).some((n) => samePerson(p, { name: n, studentId: /[,，、]/.test(v.name) ? undefined : v.studentId })));
  const books = loadSched().bookings.filter((b) => !b.deleted && hasPerson(b, p));
  const next = books.filter((b) => !b.canceled && !b.noShow && b.date >= today && attendanceOf(b) !== "in").sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const missed = books.filter((b) => attendanceOf(b) === "no");
  const log = [
    ...mine.map((v) => ({ date: v.date, time: v.time, kind: "방문", cls: "came", text: v.what || "내용 없음", note: v.note, visit: v.id })),
    ...missed.map((b) => ({ date: b.date, time: b.time, kind: "미참", cls: "noshow", text: b.what, note: b.memo, day: b.date })),
    ...books.filter((b) => b.canceled).map((b) => ({ date: b.date, time: b.time, kind: "취소", cls: "canceled", text: b.what, note: b.memo, day: b.date })),
  ].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const info = mine.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
  const of = (k) => (info.find((v) => v[k] && v[k] !== MIXED && !/[,，、]/.test(v.name)) || {})[k] || "";
  const count = {}; mine.forEach((v) => { if (v.what) count[v.what] = (count[v.what] || 0) + 1; });
  const often = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k).join(", ");
  const st = p.studentId && getStudent(p.studentId);
  const rows = showAll ? log : log.slice(0, PERSON_ROWS);
  const when = (x) => `${x.date.slice(0, 4) === today.slice(0, 4) ? "" : x.date.slice(0, 4) + "년 "}${dayLabel(x.date)}`;

  $app.innerHTML = `
    <section class="staff v-page" data-view="person">
      ${staffNav("people")}
      <div class="s-head"><button class="s-icon" id="back" title="이용자 조회">←</button>
        <h1>${esc(p.name)} <small>${esc([p.birthYear && `${p.birthYear}년생`, of("gender"), of("age"), of("dong")].filter(Boolean).join(" · "))}</small></h1></div>
      <div class="p-sum">
        <div><small>방문</small><b>${mine.length}</b>번</div>
        <div><small>최근 방문</small><b>${info[0] ? ago(info[0].date) : "—"}</b></div>
        <div><small>미참</small><b class="${missed.length ? "red" : ""}">${missed.length}</b>번</div>
      </div>
      ${often ? `<p class="s-sub">주로: ${esc(often)}</p>` : ""}
      ${next.length ? `<div class="p-next">📅 다음 예약 ${next.slice(0, 2).map((b) => `<button class="s-link" data-day="${b.date}">${when(b)} ${fmtTime(b.time)} ${esc(b.what || "")}</button>`).join("")}${next.length > 2 ? ` 외 ${next.length - 2}건` : ""}</div>` : ""}
      <div class="s-row-btns">
        <button class="s-btn primary" id="p-visit">＋ 오늘 방문 기록</button>
        ${st ? `<button class="s-btn" id="p-stu">어르신 수업 기록 보기</button>` : ""}
      </div>
      <h2 class="v-h">지난 기록</h2>
      ${rows.length ? `<div class="v-list">${rows.map((x, i) => `<button class="p-log" data-log="${i}"><span class="v-time">${when(x)}</span><i class="p-tag ${x.cls}">${x.kind}</i><span>${esc(x.text || "")}${x.note ? `<small>${esc(x.note)}</small>` : ""}</span></button>`).join("")}</div>` : `<div class="s-empty">아직 기록이 없어요</div>`}
      ${log.length > rows.length ? `<button class="s-btn v-pastbtn" id="p-more">나머지 ${log.length - rows.length}건 펼쳐보기 ▾</button>` : ""}
    </section>`;
  bindNav();
  document.getElementById("back").onclick = () => renderPeople();
  document.getElementById("p-visit").onclick = () => { visitQuick = null; visitJustSaved = null; pickQuickVisitor({ name: p.name, student: st || undefined }); renderVisits(); };
  if (st) document.getElementById("p-stu").onclick = () => renderStudent(st.id);
  if (document.getElementById("p-more")) document.getElementById("p-more").onclick = () => { const at = window.scrollY; renderPerson(p, true); window.scrollTo(0, at); };
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => renderDay(b.dataset.day)));
  document.querySelectorAll("[data-log]").forEach((b) => (b.onclick = () => { const x = rows[+b.dataset.log]; x.visit ? renderVisitForm(x.visit, null, { back: p }) : renderDay(x.day); }));
  if (!showAll) window.scrollTo(0, 0);
}

/* =========================================================
 * 방문 기록 넣기 / 고치기
 * ========================================================= */
/* who: { back: 이용자 } 를 주면 끝난 뒤 그분 조회 화면으로 / { memo: true } 면 메모 칸을 바로 엶 */
function renderVisitForm(id, date, who) {
  if (!staffUnlocked) return openStaff();
  /* 저장·지우기·뒤로 → 보던 곳으로. 지난 날짜를 적었으면 그 달을 펼쳐서 보여 줌 */
  const done = () => {
    if (who && who.back) return renderPerson(who.back);
    if (f.date && f.date !== todayStr()) { visitMonth = f.date.slice(0, 7); visitPastOpen = true; }
    renderVisits();
  };
  const old = id ? loadVisits().find((v) => v.id === id) : null;
  const day = date || todayStr();
  // 지난 날짜는 시간을 비워 두고 직접 넣게 (지금 시각이 잘못 들어가지 않게)
  const f = { ...newQuick(), date: day, time: day === todayStr() ? nowTime10() : "", reserved: false };
  if (old) {
    ["date", "time", "gender", "name", "what", "age", "dong", "note"].forEach((key) => (f[key] = old[key] || ""));
    Object.assign(f, { total: +old.extra ? headCount(old) : 1, reserved: !!old.reserved, studentId: old.studentId, whats: whatChips(old.what), more: !!old.note || !!(who && who.memo) });
  }

  const draw = () => {
    const booked = old ? [] : bookingsOn(f.date).filter((b) => !b.canceled && (b.people || []).length);
    const books = booked.length ? `<div class="v-bkpick"><small>${f.date === todayStr() ? "오늘" : "이 날"} 예약 — 누르면 채워져요</small>
      <div class="c-presets">${booked.map((b, i) => { const v = visitOfBooking(b); return `<button type="button" class="${v ? "done" : ""}" data-bk="${i}" ${v ? `data-done="${v.id}"` : ""}>${fmtTime(b.time)} ${esc(b.people.map((p) => p.name).join(", "))}${v ? " ✓" : ""}</button>`; }).join("")}</div></div>` : "";
    $app.innerHTML = `
      <section class="staff" data-view="visitform">
        ${staffNav("visits")}
        <div class="s-head">
          <button class="s-icon" id="back" title="방문 기록">←</button>
          <h1>${old ? "방문 기록 고치기" : "방문 기록 넣기"}</h1>
        </div>
        <div class="vq">
          <label class="vf-cell"><b>날짜</b><input id="vf-date" type="date" value="${f.date}"></label>
          ${visitFieldsHtml(f, { books, res: true, info: f.picked ? `지난 정보로 채웠어요: ${esc(f.picked)}` : "" })}
          <div class="s-row-btns">
            <button class="s-btn primary vq-save" id="vf-save">저장</button>
            ${old ? `<button class="s-btn danger" id="vf-del">지우기</button>` : `<button class="s-btn" id="vf-next">저장하고 한 분 더</button>`}
          </div>
        </div>
      </section>`;
    bind(booked);
  };

  const bind = (booked) => {
    const $ = (x) => document.getElementById(x);
    bindNav();
    bindVisitFields(f, { onPick: (x) => { fillPerson(f, x); f.whats = whatChips(old && old.what, f.last); draw(); } });
    $("back").onclick = done;
    $("vf-date").onchange = () => { f.date = $("vf-date").value; if (!old && f.date) draw(); };
    document.querySelectorAll("[data-bk]").forEach((b) => (b.onclick = () => {
      if (b.dataset.done) return renderVisitForm(b.dataset.done);    // 이미 기록한 예약은 고치기로
      unfillPerson(f);
      const v = visitFromBooking(booked[+b.dataset.bk]);
      Object.assign(f, { time: v.time, name: v.name, total: 1, what: v.what, reserved: true, bookingId: v.bookingId, studentId: v.studentId, test: v.test, whats: whatChips(v.what) });
      ["gender", "age", "dong"].forEach((key) => { if (v[key] && !f[key]) f[key] = f.filled[key] = v[key]; });   // 적어 둔 것은 그대로
      draw();
    }));

    const save = (more) => {
      const err = !f.date ? "날짜를 넣어주세요" : visitFieldError(f);
      if (err) { $("vf-msg").textContent = err; toast(err); return; }
      // 이름을 그대로 뒀으면 어르신 연결도 그대로, 다른 이름으로 고쳤으면 연결을 끊음
      const sid = f.studentId || (old && nameKey(old.name) === nameKey(f.name) ? old.studentId : undefined);
      const st = sid && getStudent(sid);
      const data = { date: f.date, ...visitFieldData(f), reserved: f.reserved, studentId: sid };
      if (old) data.id = old.id;
      if (f.bookingId) data.bookingId = f.bookingId;
      if (f.test || (st && st.test)) data.test = true;
      saveVisit(data);
      if (sheetEnabled()) syncNow().then(afterSync);
      toast("저장했어요");
      if (more) renderVisitForm(null, f.date);      // 날짜는 그대로 두고 다음 분
      else done();
    };
    $("vf-save").onclick = () => save(false);
    if ($("vf-next")) $("vf-next").onclick = () => save(true);
    if ($("vf-del")) $("vf-del").onclick = () => {
      if (!confirm(`${dayLabel(old.date)} ${ampm(old.time)} ${visitName(old)} 기록을 지울까요?`)) return;
      deleteVisit(old.id);
      if (sheetEnabled()) syncNow().then(afterSync);
      toast("지웠어요");
      done();
    };
  };

  draw();
  window.scrollTo(0, 0);
  if (who && who.memo) document.getElementById("vf-note").focus();
}

/* ---------- 엑셀(CSV): 기존 '방문자 리스트' 양식 ---------- */
function downloadVisitsCsv(ym) {
  const list = visitsInMonth(ym).filter((v) => !v.test);
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  let prev = "";
  const rows = [
    [`디지털 e숲 방문자 리스트 (${y}.${String(m).padStart(2, "0")}.01 ~ ${String(m).padStart(2, "0")}.${last})`],
    ["구분", "방문일자", "방문시간", "거주동", "성별", "이름", "연령대", "진행교육", "특이사항 / 사례인터뷰 내용"],
    ...list.map((v, i) => {
      const d = `${+v.date.slice(5, 7)}/${+v.date.slice(8)} [${WEEKDAY[dow(v.date)]}]`;
      const show = d === prev ? "" : d; prev = d;     // 같은 날은 첫 줄에만 날짜 (양식과 같게)
      return [i + 1, show, ampm(v.time), v.dong || "", v.gender || "", cellSafe(visitName(v)), v.age || "", cellSafe((v.what || "") + (v.reserved ? "(예약)" : "")), cellSafe(v.note || "")];
    }),
  ];
  const csv = rows.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `디지털e숲_방문자리스트_${ym}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- 테스트 어르신용 방문 기록 ---------- */
function loadSampleVisits() {
  clearSampleVisits();
  const list = loadVisits();
  const t = nowIso();
  const d = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return ymd(x); };
  const add = (date, time, name, extra, gender, age, dong, what, note, extraFields = {}) =>
    list.push({ id: uid("v"), date, time, name, extra, gender, age, dong, what, reserved: false, note, updatedAt: t, synced: false, test: true, ...extraFields });
  add(d(0), "10:00", "김영희", 0, "여", "70대", "테스트동", "휴대폰 교육", "카톡 사진 보내기 연습", { reserved: true, studentId: "s_test_1" });
  add(d(0), "14:30", "테스트손님", 1, "남", "10대", "테스트동", "태블릿 사용", "");
  add(d(1), "11:00", "박철수", 0, "남", "70대", "옆동네", "휴대폰 문의", "글자 크기 키워 달라고 하심", { studentId: "s_test_2" });
  add(d(1), "15:00", "", 0, "여", "60대", "테스트동", "컴퓨터 문의", "이름 안 밝히심 — 한글 파일 저장 위치");
  add(d(2), "14:00", "테스트강사", 3, "여", "40대", "테스트동", "AI 강의", "");
  saveVisits(list);
}
function clearSampleVisits() { saveVisits(loadVisits().filter((v) => !v.test)); }
