/* =========================================================
 * 📋 방문 기록 (디지털 e숲 방문자 리스트)
 *  - 예약 여부와 상관없이, 공간에 오신 분을 한 줄씩 남김 (문의·기기 사용·교육·강의)
 *  - 월별로 날짜마다 묶어 보여 주고, 위에 이번 달 요약(인원·성별·연령대·동네·내용)
 *  - 엑셀(CSV)은 기존 '방문자 리스트' 양식 순서 그대로
 *
 * 방문: { id, date, time "14:30", name, extra(함께 온 인원 수), studentId?, gender "여"|"남"|"",
 *        age "70대", dong, what "휴대폰 문의", reserved, bookingId?, note, updatedAt, synced, deleted?, test? }
 * ========================================================= */

const VISITS_KEY = "digital_edu_visits_v1";
const AGE_GROUPS = ["10대", "20대", "30대", "40대", "50대", "60대", "70대", "80대", "90대"];
const VISIT_WHAT = ["휴대폰 교육", "휴대폰 문의", "컴퓨터 교육", "컴퓨터 문의", "태블릿 사용", "노트북 사용", "AI 강의"];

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
/* 인원: "노단임, 김경준"처럼 이름을 여럿 적었으면 그만큼 + 외 N명 */
const headCount = (v) => Math.max(1, (v.name || "").split(/[,，、]/).filter((x) => x.trim()).length) + (+v.extra || 0);
const visitName = (v) => (v.name || "이름 없음") + (+v.extra ? ` (외 ${v.extra}명)` : "");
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
  return loadVisits().filter((v) => !v.deleted && (v.name || "").replace(/\s/g, "") === n)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0] || null;
}
/* 이름 찾기: 등록된 어르신 + 예전에 방문 기록에 적은 이름 */
function visitorSuggestions(q) {
  const k = (q || "").replace(/\s/g, "");
  if (!k) return [];
  const st = loadDb().students.filter((s) => (s.name || "").replace(/\s/g, "").includes(k))
    .map((s) => ({ name: s.name, student: s, sub: s.birthYear || "" }));
  const seen = new Set(st.map((x) => x.name));
  const past = [];
  loadVisits().filter((v) => !v.deleted && v.name && !/[,，、]/.test(v.name) && v.name.replace(/\s/g, "").includes(k))
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .forEach((v) => { if (!seen.has(v.name)) { seen.add(v.name); past.push({ name: v.name, sub: `지난 방문 ${md(v.date)}` }); } });
  return [...st, ...past].slice(0, 8);
}
/* 예약의 교육 종류 → 방문 기록의 진행 내용 */
const whatOfBooking = (w) => (w === "기초교육" ? "휴대폰 교육(기초)" : w === "심화교육" ? "휴대폰 교육(심화)" : w || "");

/* 예약 한 건 → 방문 기록 (이름·시간·연령대·예약, 다시 오신 분이면 성별·동네까지) */
function visitFromBooking(b) {
  const names = b.people.map((p) => p.name).join(", ");
  const st = b.people.length === 1 && b.people[0].studentId && getStudent(b.people[0].studentId);
  const prev = lastVisitByName(names);
  const v = { date: b.date, time: b.time, name: names, extra: 0, gender: prev ? prev.gender || "" : "",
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
let visitQuick = null;        // 빠른 기록에서 고른 분 { name, student?, gender, age, dong, extra, booking? }
let visitJustSaved = null;    // 방금 빠른 기록으로 저장한 방문 id (취소·메모용)
const VISIT_SUBS = [
  ["visits", "📋 오늘 기록", () => openVisits()],
  ["people", "🔍 이용자 조회", () => renderPeople()],
];
/* 메뉴로 들어올 때는 늘 간단한 처음 모습으로 */
function openVisits() { nextAsks = []; visitPastOpen = false; visitQuick = null; visitJustSaved = null; visitQuery = ""; visitMonth = null; renderVisits(); }

/* 빠른 기록: 고른 분의 지난 정보를 채움. 오늘 예약이 있으면 그 예약과 이어 줌 */
function pickQuickVisitor(x) {
  const p = { name: x.name, studentId: x.student && x.student.id };
  const prev = lastVisitByName(x.name);
  const booking = bookingsOn(todayStr()).find((b) => !b.canceled && (b.people || []).length === 1 && samePerson(p, b.people[0]) && !visitOfBooking(b));
  visitQuick = {
    name: x.name, student: x.student, extra: 0, booking,
    gender: prev ? prev.gender || "" : "", dong: prev ? prev.dong || "" : "",
    age: (x.student && x.student.birthYear ? ageOfYear(x.student.birthYear) : "") || (prev ? prev.age || "" : ""),
    last: prev ? (prev.what || "").replace(/\(예약\)$/, "") : "",
  };
  visitQuick.known = !!(visitQuick.gender && visitQuick.age && visitQuick.dong);
  visitJustSaved = null;
}
function quickVisitData(what) {
  const k = visitQuick, b = k.booking;
  const v = { date: todayStr(), time: b ? b.time : nowTime10(), name: k.name, extra: k.extra, gender: k.gender, age: k.age, dong: k.dong, what, reserved: !!b, note: "" };
  if (b) v.bookingId = b.id;
  if (k.student) v.studentId = k.student.id;
  if ((k.student && k.student.test) || (b && b.test)) v.test = true;
  return v;
}

function quickHtml(todays) {
  if (visitQuick) {
    const k = visitQuick, chips = (list, key, cur) => `<div class="c-presets">${list.map((x) => `<button type="button" class="${cur === x ? "on" : ""}" data-q${key}="${esc(x)}">${esc(x)}</button>`).join("")}</div>`;
    const again = todays.find((v) => samePerson({ name: k.name, studentId: k.student && k.student.id }, { name: v.name, studentId: v.studentId }));
    const whats = [...new Set([k.booking ? whatOfBooking(k.booking.what) : "", k.last, ...VISIT_WHAT].filter(Boolean))];
    return `
      <div class="vq-who"><b>${esc(k.name)}</b>님 <span>${esc([k.gender, k.age, k.dong].filter(Boolean).join(" · ") || "처음 오신 분")}${k.booking ? ` · 오늘 ${fmtTime(k.booking.time)} 예약` : ""}</span>
        <button class="s-link" id="vq-cancel">다른 분</button></div>
      ${again ? `<p class="s-sub">오늘 ${ampm(again.time)}에 이미 기록이 있어요 (${esc(again.what || "내용 없음")}). 또 오셨으면 그대로 남기세요.</p>` : ""}
      ${k.known ? "" : `<div class="vq-new">${chips(["여", "남"], "g", k.gender)}${chips(AGE_GROUPS, "age", k.age)}${chips([...new Set([...recentDongs(), k.dong].filter(Boolean))], "dong", k.dong)}</div>`}
      <div class="vq-extra"><span>같이 오신 분</span><span class="v-extra"><button type="button" id="vq-minus">−</button><b>${k.extra}</b><button type="button" id="vq-plus">＋</button> 명</span></div>
      <div class="v-q">무엇을 하셨나요? <small>누르면 바로 저장돼요</small></div>
      <div class="c-presets vq-what">${whats.map((w) => `<button type="button" data-qwhat="${esc(w)}">${esc(w)}${w === k.last ? ` <small>지난번</small>` : ""}</button>`).join("")}
        <button type="button" class="more" id="vq-more">✏️ 직접 적기 · 메모</button></div>`;
  }
  const saved = visitJustSaved && todays.find((v) => v.id === visitJustSaved);
  return `
    ${saved ? `<div class="vq-saved" role="status">✓ <b>${esc(visitName(saved))}</b> · ${esc(saved.what)} 저장했어요
      <button class="s-link" id="vq-memo">메모 적기</button><button class="s-link del" id="vq-undo">취소</button></div>` : ""}
    <div class="v-q">누가 오셨나요?</div>
    <input id="vn" type="text" autocomplete="off" placeholder="이름을 치세요">
    <div class="c-sugg" id="vn-sugg"></div>
    <button class="s-link vq-noname" id="vq-noname">이름을 모르거나 여러 분이 같이 오셨어요</button>`;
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
/* 오늘 것은 꼭 필요한 것만: 시간 · 이름 · 한 일 */
const visitRowShort = (v) => `
    <button class="v-short ${v.test ? "test" : ""}" data-v="${v.id}"><span class="v-time">${ampm(v.time)}</span><b>${esc(visitName(v))}</b><span class="v-what">${esc(v.what || "")}</span>${v.note ? `<i title="메모 있음">📝</i>` : ""}</button>`;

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
  if (visitQuick) {
    const k = visitQuick;
    const set = (attr, key) => document.querySelectorAll(`[${attr}]`).forEach((b) => (b.onclick = () => { const v = b.getAttribute(attr); k[key] = k[key] === v ? "" : v; renderVisits(); }));
    set("data-qg", "gender"); set("data-qage", "age"); set("data-qdong", "dong");
    $("vq-cancel").onclick = () => { visitQuick = null; renderVisits(); $("vn").focus(); };
    $("vq-minus").onclick = () => { k.extra = Math.max(0, k.extra - 1); renderVisits(); };
    $("vq-plus").onclick = () => { k.extra++; renderVisits(); };
    $("vq-more").onclick = () => { const fill = quickVisitData(""); visitQuick = null; renderVisitForm(null, todayStr(), { name: k.name, student: k.student, fill }); };
    document.querySelectorAll("[data-qwhat]").forEach((b) => (b.onclick = () => {
      visitJustSaved = saveVisit(quickVisitData(b.dataset.qwhat)).id;
      if (k.booking) askNextWeek(k.booking.id);
      visitQuick = null;
      renderVisits(); sync();
    }));
    return;
  }
  if ($("vq-undo")) $("vq-undo").onclick = () => { const v = loadVisits().find((x) => x.id === visitJustSaved); if (v.bookingId) dropNextAsk(v.bookingId); deleteVisit(visitJustSaved); visitJustSaved = null; toast("취소했어요"); renderVisits(); sync(); };
  if ($("vq-memo")) $("vq-memo").onclick = () => renderVisitForm(visitJustSaved);
  $("vq-noname").onclick = () => renderVisitForm(null, todayStr());
  const $n = $("vn"), $s = $("vn-sugg");
  const choose = (x) => { pickQuickVisitor(x); renderVisits(); };
  let hits = [];
  $n.oninput = () => {
    const typed = $n.value.trim();
    hits = visitorSuggestions(typed);
    $s.innerHTML = hits.map((x, i) => `<button type="button" class="${x.student ? "linked" : ""}" data-hit="${i}">${esc(x.name)} <small>${esc(x.sub)}</small></button>`).join("")
      + (typed && !hits.some((x) => nameKey(x.name) === nameKey(typed)) ? `<button type="button" id="vn-new">＋ "${esc(typed)}" 처음 오신 분</button>` : "");
    $s.querySelectorAll("[data-hit]").forEach((b) => (b.onclick = () => choose(hits[+b.dataset.hit])));
    if ($("vn-new")) $("vn-new").onclick = () => choose({ name: typed });
  };
  // Enter: 찾은 분이 한 분뿐일 때만 바로 고름 (동명이인·비슷한 이름은 눌러서 고르게)
  $n.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) { const b = $s.querySelectorAll("button"); if (b.length === 1) b[0].click(); } };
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
  const of = (k) => (info.find((v) => v[k] && !/[,，、]/.test(v.name)) || {})[k] || "";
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
  document.getElementById("p-visit").onclick = () => { pickQuickVisitor({ name: p.name, student: st || undefined }); renderVisits(); };
  if (st) document.getElementById("p-stu").onclick = () => renderStudent(st.id);
  if (document.getElementById("p-more")) document.getElementById("p-more").onclick = () => { const at = window.scrollY; renderPerson(p, true); window.scrollTo(0, at); };
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => renderDay(b.dataset.day)));
  document.querySelectorAll("[data-log]").forEach((b) => (b.onclick = () => { const x = rows[+b.dataset.log]; x.visit ? renderVisitForm(x.visit, null, { back: p }) : renderDay(x.day); }));
  if (!showAll) window.scrollTo(0, 0);
}

/* =========================================================
 * 방문 기록 넣기 / 고치기
 * ========================================================= */
/* who: { name, student?, fill? } 를 주면 그분으로 미리 채움 / { back: 이용자 } 를 주면 끝난 뒤 그분 조회 화면으로 */
function renderVisitForm(id, date, who) {
  if (!staffUnlocked) return openStaff();
  /* 저장·지우기·뒤로 → 보던 곳으로. 지난 날짜를 적었으면 그 달을 펼쳐서 보여 줌 */
  const done = () => {
    if (who && who.back) return renderPerson(who.back);
    if (f.date && f.date !== todayStr()) { visitMonth = f.date.slice(0, 7); visitPastOpen = true; }
    renderVisits();
  };
  const old = id ? loadVisits().find((v) => v.id === id) : null;
  const now = new Date();
  const nowTime = `${String(now.getHours()).padStart(2, "0")}:${String(Math.floor(now.getMinutes() / 10) * 10).padStart(2, "0")}`;
  const dongs = recentDongs();
  const f = old ? { ...old } : { date: date || todayStr(), time: nowTime, name: "", extra: 0, gender: "", age: "", dong: dongs[0] || "", what: "", reserved: false, note: "" };
  // 성별·연령대·동네 칸: 다 채워져 있으면 한 줄로 접고, 빈 칸이 있으면 펼침 (선생님이 직접 열고 닫으면 그대로)
  let moreOpen = null;
  const moreIsOpen = () => (moreOpen === null ? !(f.gender && f.age && f.dong) : moreOpen);
  const personLine = () => {
    const parts = [f.gender, f.age, f.dong].filter(Boolean);
    const line = parts.length ? parts.join(" · ") : "성별 · 연령대 · 동네를 골라 주세요";
    return line + (f.reserved ? " · 예약" : "");
  };

  const draw = () => {
    const booked = bookingsOn(f.date).filter((b) => !b.canceled && (b.people || []).length);
    $app.innerHTML = `
      <section class="staff" data-view="visitform">
        ${staffNav("visits")}
        <div class="s-head">
          <button class="s-icon" id="back" title="방문 기록">←</button>
          <h1>${old ? "방문 기록 고치기" : "방문 기록 넣기"}</h1>
        </div>
        <div class="c-form v-form">
          <div class="v-when">
            <label>📅 <input id="vf-date" type="date" value="${f.date}"></label>
            <label>🕐 <input id="vf-time" type="time" step="600" value="${f.time}"></label>
          </div>

          <div class="c-f"><b class="v-q">누가 오셨나요?</b>
            ${!old && booked.length ? `<div class="v-bkpick"><small>${f.date === todayStr() ? "오늘" : "이 날"} 예약 — 누르면 다 채워져요</small>
              <div class="c-presets">${booked.map((b, i) => { const done = visitOfBooking(b); return `<button type="button" class="${done ? "done" : ""}" data-bk="${i}" ${done ? `data-done="${done.id}"` : ""}>${fmtTime(b.time)} ${esc(b.people.map((p) => p.name).join(", "))}${done ? " ✓" : ""}</button>`; }).join("")}</div></div>` : ""}
            <div class="v-namebox">
              <input id="vf-name" type="text" autocomplete="off" placeholder="이름 (치면 등록된 어르신·지난 방문자가 떠요 · 모르면 비워도 돼요)" value="${esc(f.name)}">
              <span class="v-extra">외 <button type="button" id="ex-minus">−</button><b>${+f.extra || 0}</b><button type="button" id="ex-plus">＋</button> 명</span>
            </div>
            <div class="c-sugg" id="vf-sugg"></div>
          </div>

          <div class="c-f"><b class="v-q">무엇을 하셨나요?</b>
            <div class="c-presets">${VISIT_WHAT.map((w) => `<button type="button" class="${f.what === w ? "on" : ""}" data-what="${esc(w)}">${esc(w)}</button>`).join("")}</div>
            <input id="vf-what" type="text" placeholder="버튼에 없으면 직접 (예: 키오스크 연습)" value="${esc(f.what)}"></div>

          <details class="v-more" id="vf-more-box" ${moreIsOpen() ? "open" : ""}>
            <summary>👤 ${esc(personLine())} <small>${moreIsOpen() ? "접기" : "고치기"}</small></summary>
            <div class="c-f">성별
              <div class="c-presets">${["여", "남"].map((g) => `<button type="button" class="${f.gender === g ? "on" : ""}" data-g="${g}">${g}</button>`).join("")}</div></div>
            <div class="c-f">연령대
              <div class="c-presets">${AGE_GROUPS.map((a) => `<button type="button" class="${f.age === a ? "on" : ""}" data-age="${a}">${a}</button>`).join("")}</div></div>
            <div class="c-f">거주동
              ${dongs.length ? `<div class="c-presets">${dongs.map((d) => `<button type="button" class="${f.dong === d ? "on" : ""}" data-dong="${esc(d)}">${esc(d)}</button>`).join("")}</div>` : ""}
              <input id="vf-dong" type="text" placeholder="예: 백석동" value="${esc(f.dong)}"></div>
            <label class="v-check"><input id="vf-res" type="checkbox" ${f.reserved ? "checked" : ""}> 예약하고 오신 분</label>
          </details>

          <label class="c-f">특이사항 · 사례 <small>(선택) 배운 것, 하신 말씀 등 — 비밀번호·계좌는 적지 마세요</small>
            <textarea id="vf-note" rows="2">${esc(f.note)}</textarea></label>
          <p class="s-msg" id="vf-msg"></p>
          <div class="s-row-btns">
            <button class="s-btn primary" id="vf-save">저장</button>
            ${old ? `<button class="s-btn danger" id="vf-del">지우기</button>` : `<button class="s-btn" id="vf-more">저장하고 한 분 더</button>`}
          </div>
        </div>
      </section>`;
    bind(booked);
  };

  const keep = () => {
    const v = (k) => document.getElementById("vf-" + k).value.trim();
    Object.assign(f, { date: v("date"), time: v("time"), name: v("name"), dong: v("dong"), what: v("what"), note: v("note"), reserved: document.getElementById("vf-res").checked });
  };
  // 이름을 고르면: 어르신 연결 + 연령대, 다시 오신 분이면 지난 방문의 성별·연령대·동네
  const pickName = (x) => {
    f.name = x.name;
    if (x.student) f.studentId = x.student.id; else delete f.studentId;
    if (x.student && x.student.birthYear) f.age = ageOfYear(x.student.birthYear);
    const prev = lastVisitByName(x.name);
    if (prev) { f.gender = f.gender || prev.gender || ""; f.age = f.age || prev.age || ""; f.dong = prev.dong || f.dong; }
    return prev;
  };
  if (who && who.name && !old) { pickName(who); if (who.fill) Object.assign(f, who.fill); }   // 빠른 기록에서 고른 것 그대로

  const bind = (booked) => {
    bindNav();
    document.getElementById("back").onclick = done;
    document.getElementById("vf-date").onchange = () => { keep(); draw(); };
    document.getElementById("ex-minus").onclick = () => { keep(); f.extra = Math.max(0, (+f.extra || 0) - 1); draw(); };
    document.getElementById("ex-plus").onclick = () => { keep(); f.extra = (+f.extra || 0) + 1; draw(); };
    // 펼친 칸에서 고르는 중에는 접히지 않게
    const one = (sel, key) => document.querySelectorAll(sel).forEach((b) => (b.onclick = () => { keep(); if (key !== "what" && moreOpen === null) moreOpen = true; f[key] = f[key] === b.dataset[Object.keys(b.dataset)[0]] ? "" : b.dataset[Object.keys(b.dataset)[0]]; draw(); }));
    one("[data-g]", "gender"); one("[data-age]", "age"); one("[data-dong]", "dong"); one("[data-what]", "what");
    const $box = document.getElementById("vf-more-box");
    $box.ontoggle = () => { moreOpen = $box.open; $box.querySelector("summary small").textContent = $box.open ? "접기" : "고치기"; };
    document.querySelectorAll("[data-bk]").forEach((b) => (b.onclick = () => {
      if (b.dataset.done) return renderVisitForm(b.dataset.done);    // 이미 기록한 예약은 고치기로
      keep();
      moreOpen = null;
      const v = visitFromBooking(booked[+b.dataset.bk]);
      const was = { gender: f.gender, dong: f.dong, age: f.age };
      delete f.studentId; delete f.test;
      Object.assign(f, v, { note: f.note, date: f.date });
      ["gender", "dong", "age"].forEach((k) => { if (!f[k]) f[k] = was[k]; });   // 모르는 칸은 적어 둔 것 유지
      draw();
    }));

    const $n = document.getElementById("vf-name"), $s = document.getElementById("vf-sugg");
    $n.oninput = () => {
      delete f.studentId;
      const hits = visitorSuggestions($n.value);
      $s.innerHTML = hits.map((x, i) => `<button type="button" class="${x.student ? "linked" : ""}" data-st="${i}">${esc(x.name)} <small>${esc(x.sub)}</small></button>`).join("");
      $s.querySelectorAll("[data-st]").forEach((b) => (b.onclick = () => {
        keep(); moreOpen = null;
        const prev = pickName(hits[+b.dataset.st]);
        if (prev && prev.what && !f.what) f.what = prev.what.replace(/\(예약\)$/, "");   // 다시 오신 분: 지난번 진행 내용
        draw();
      }));
    };

    const save = (more) => {
      keep();
      const msg = (t) => (document.getElementById("vf-msg").textContent = t);
      if (!f.date) return msg("방문일을 넣어주세요");
      if (!f.time) return msg("방문 시간을 넣어주세요");
      if (!f.name && !f.what && !f.note) return msg("이름이나 진행 내용 중 하나는 넣어주세요");
      const st = f.studentId && getStudent(f.studentId);
      if (st && st.name !== f.name) delete f.studentId;           // 이름을 고쳤으면 연결 끊기
      const data = { ...f, extra: +f.extra || 0 };
      if (st && st.test) data.test = true;
      saveVisit(data);
      if (sheetEnabled()) syncNow().then(afterSync);
      toast("저장했어요");
      if (more) {
        // 날짜·시간·동네는 그대로 두고 다음 분
        renderVisitForm(null, f.date);
      } else done();
    };
    document.getElementById("vf-save").onclick = () => save(false);
    const $more = document.getElementById("vf-more");
    if ($more) $more.onclick = () => save(true);
    const $del = document.getElementById("vf-del");
    if ($del) $del.onclick = () => {
      if (!confirm(`${dayLabel(old.date)} ${ampm(old.time)} ${visitName(old)} 기록을 지울까요?`)) return;
      deleteVisit(old.id);
      if (sheetEnabled()) syncNow().then(afterSync);
      toast("지웠어요");
      done();
    };
  };

  draw();
  window.scrollTo(0, 0);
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
