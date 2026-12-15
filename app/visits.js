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
 * 화면: 이번 달 방문 기록
 * ========================================================= */
let visitMonth = null;
let visitQuery = "";
let visitSumOpen = false;     // 이번 달 요약 펼침 (기본은 한 줄로 접어 둠)

function renderVisits() {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  if (!visitMonth) visitMonth = todayStr().slice(0, 7);
  const [y, m] = visitMonth.split("-").map(Number);
  const all = visitsInMonth(visitMonth);

  // 이번 달 요약
  const people = all.reduce((n, v) => n + headCount(v), 0);
  const tally = (key) => { const c = {}; all.forEach((v) => { const k = v[key] || "미기록"; c[k] = (c[k] || 0) + 1; }); return c; };
  const gender = tally("gender"), age = tally("age"), dong = tally("dong"), what = tally("what");
  const top = (c, n = 4) => Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, n);
  const maxAge = Math.max(1, ...AGE_GROUPS.map((a) => age[a] || 0));


  const today = todayStr();
  // 오늘 예약 중 아직 방문 기록이 없는 분 수 (＋ 방문 기록 버튼에 표시)
  const waiting = visitMonth === today.slice(0, 7)
    ? bookingsOn(today).filter((b) => !b.canceled && !b.noShow && (b.people || []).length && !visitOfBooking(b)).length : 0;

  const row = (v) => `
    <button class="v-row ${v.test ? "test" : ""}" data-v="${v.id}">
      <span class="v-time">${ampm(v.time)}</span>
      <span class="v-name">${esc(visitName(v))}${v.reserved ? ` <i class="v-res">예약</i>` : ""}</span>
      <span class="v-g ${v.gender === "남" ? "m" : v.gender === "여" ? "f" : ""}">${esc(v.gender || "")}</span>
      <span class="v-age a${(v.age || "").replace("대", "")}">${esc(v.age || "")}</span>
      <span class="v-dong">${esc(v.dong || "")}</span>
      <span class="v-what">${esc(v.what || "")}</span>
      <span class="v-note">${esc(v.note || "")}</span>
    </button>`;

  $app.innerHTML = `
    <section class="staff v-page" data-view="visits">
      ${staffNav("visits")}
      <div class="s-head">
        <div class="c-month" style="margin-left:0">
          <button class="s-icon" id="prev" title="지난달">‹</button>
          <b>${y}년 ${m}월</b>
          <button class="s-icon" id="next" title="다음 달">›</button>
          ${visitMonth !== todayStr().slice(0, 7) ? `<button class="s-link" id="thism">이번 달</button>` : ""}
        </div>
        <button class="s-btn" id="csv" style="margin-left:auto">엑셀 받기</button>
        <button class="s-btn primary" id="add">＋ 방문 기록${waiting ? ` <i class="v-badge" title="오늘 예약 중 아직 기록 안 한 분">${waiting}</i>` : ""}</button>
      </div>
      <p class="s-sub v-tip">💡 어르신 화면에서 <b>오늘 수업 기록</b>을 저장하면 방문 기록은 자동으로 남아요. 수업 없이 오신 분만 여기서 적어 주세요.</p>

      <details class="v-sumbox" ${visitSumOpen ? "open" : ""}>
        <summary>📊 ${m}월 요약 <b>${all.length}건 · ${people}명</b> <span>여 ${gender["여"] || 0} · 남 ${gender["남"] || 0}${top(dong, 1).length ? ` · ${esc(top(dong, 1)[0][0])} 최다` : ""}</span> <small>${visitSumOpen ? "접기" : "자세히"}</small></summary>
      <div class="v-sum">
        <div class="v-card big"><small>방문</small><b>${all.length}</b>건 · <b>${people}</b>명</div>
        <div class="v-card"><small>성별</small>여 <b>${gender["여"] || 0}</b> · 남 <b>${gender["남"] || 0}</b></div>
        <div class="v-card wide"><small>연령대</small>
          <div class="v-bars">${AGE_GROUPS.map((a) => `<div title="${a} ${age[a] || 0}건"><i style="height:${((age[a] || 0) / maxAge) * 100}%"></i><span>${a.replace("대", "")}</span><em>${age[a] || ""}</em></div>`).join("")}</div>
        </div>
        <div class="v-card"><small>많이 온 동네</small>${top(dong, 3).map(([k, n]) => `<div>${esc(k)} <b>${n}</b></div>`).join("") || "—"}</div>
        <div class="v-card"><small>진행 내용</small>${top(what, 4).map(([k, n]) => `<div>${esc(k)} <b>${n}</b></div>`).join("") || "—"}</div>
      </div>
      </details>

      <input id="vq" type="search" autocomplete="off" placeholder="🔍 이름·동네·내용으로 찾기" value="${esc(visitQuery)}">
      <div id="v-body">${visitListHtml(all, row)}</div>
    </section>`;

  bindNav();
  const go = (d) => { const x = new Date(y, m - 1 + d, 1); visitMonth = ymd(x).slice(0, 7); renderVisits(); };
  document.getElementById("prev").onclick = () => go(-1);
  document.getElementById("next").onclick = () => go(1);
  const $t = document.getElementById("thism");
  if ($t) $t.onclick = () => { visitMonth = today.slice(0, 7); renderVisits(); };
  const dayForNew = visitMonth === today.slice(0, 7) ? today : `${visitMonth}-01`;
  document.getElementById("add").onclick = () => renderVisitForm(null, dayForNew);
  document.getElementById("csv").onclick = () => downloadVisitsCsv(visitMonth);
  const $sum = document.querySelector(".v-sumbox");
  $sum.ontoggle = () => { visitSumOpen = $sum.open; $sum.querySelector("summary small").textContent = $sum.open ? "접기" : "자세히"; };
  // 목록 부분 (찾기 때마다 이것만 다시 그림)
  const bindBody = () => {
    document.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => renderVisitForm(b.dataset.v)));
  };
  bindBody();
  const $q = document.getElementById("vq");
  $q.oninput = () => { visitQuery = $q.value; document.getElementById("v-body").innerHTML = visitListHtml(all, row); bindBody(); };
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
 * 방문 기록 넣기 / 고치기
 * ========================================================= */
/* who: { name, student? } 를 주면 그분으로 미리 채움 (찾기에서 '다시 오셨나요?'를 눌렀을 때) */
function renderVisitForm(id, date, who) {
  if (!staffUnlocked) return openStaff();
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
  if (who && !old) { const prev = pickName(who); if (prev && prev.what) f.what = prev.what.replace(/\(예약\)$/, ""); }

  const bind = (booked) => {
    bindNav();
    document.getElementById("back").onclick = () => renderVisits();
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
      } else { visitMonth = f.date.slice(0, 7); renderVisits(); }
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
      renderVisits();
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
