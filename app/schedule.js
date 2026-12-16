/* =========================================================
 * 📅 예약표 (선생님 화면)
 *  - 달력(월~금)에 '몇 시 · 누구 · 무슨 교육'을 적어 두는 표
 *  - 이름을 치면 등록된 어르신이 바로 검색돼서 고를 수 있음 (등록 안 된 분도 이름만 적으면 됨)
 *  - 행사·휴무가 있는 날은 '막은 날'로 빨갛게 칠하고 예약을 받지 않음 (공휴일은 자동)
 *
 * 저장: { bookings: [...], blocks: [...] }
 *  예약   : { id, date, time "14:30", end "", people: [{ name, studentId? }], what, memo, canceled, seriesId?,
 *            noShow?, noShowCut?, autoRemovedBy?, removedPeople?, updatedAt, synced, deleted?, test? }
 *  막은 날: { id "blk_YYYY-MM-DD", date, reason, updatedAt, synced, deleted?, test? }
 *  지우기는 deleted 표시로 남겨 둠 → 다른 기기에도 '지워졌다'가 전달됨
 * ========================================================= */

const SCHED_KEY = "digital_edu_schedule_v1";
const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
/* 무슨 교육: 기초교육 / 심화교육 / 기타(직접 적기) */
const WHAT_PRESETS = ["기초교육", "심화교육", "기타"];

/* 날짜가 바뀌지 않는 공휴일 (노동절·제헌절은 2026년부터 관공서 공휴일) */
const FIXED_HOLIDAYS = { "01-01": "신정", "03-01": "삼일절", "05-01": "노동절", "05-05": "어린이날", "06-06": "현충일", "07-17": "제헌절", "08-15": "광복절", "10-03": "개천절", "10-09": "한글날", "12-25": "크리스마스" };
/* 해마다 날짜가 바뀌는 공휴일·대체공휴일·선거일
 * 2027년: 우주항공청 2027년 월력요항 (2026.6 발표) 기준
 * 2028년: 월력요항 발표 전 예상 날짜 — 2027년 6월쯤 발표되면 한 번 맞춰 보세요
 * 다른 해는 앱의 ⚙️ 설정 → '공휴일 넣기'로 넣으면 돼요 (코드를 고칠 필요 없음, 시트로 모든 기기에 공유) */
const DATED_HOLIDAYS = {
  "2027-02-06": "설 연휴", "2027-02-07": "설날", "2027-02-08": "설 연휴", "2027-02-09": "대체공휴일 (설날)",
  "2027-05-03": "대체공휴일 (노동절)", "2027-05-13": "부처님오신날", "2027-07-19": "대체공휴일 (제헌절)",
  "2027-08-16": "대체공휴일 (광복절)", "2027-09-14": "추석 연휴", "2027-09-15": "추석", "2027-09-16": "추석 연휴",
  "2027-10-04": "대체공휴일 (개천절)", "2027-10-11": "대체공휴일 (한글날)", "2027-12-27": "대체공휴일 (크리스마스)",
  "2028-01-26": "설 연휴", "2028-01-27": "설날", "2028-01-28": "설 연휴", "2028-04-12": "국회의원 선거",
  "2028-05-02": "부처님오신날", "2028-10-02": "추석 연휴", "2028-10-03": "추석 · 개천절", "2028-10-04": "추석 연휴",
  "2028-10-05": "대체공휴일 (개천절)",
};

/* ---------- 저장 ---------- */
function loadSched() {
  try {
    const s = JSON.parse(localStorage.getItem(SCHED_KEY));
    if (s && s.bookings) return { bookings: s.bookings, blocks: s.blocks || [] };
  } catch {}
  return { bookings: [], blocks: [] };
}
function saveSched(s) { localStorage.setItem(SCHED_KEY, JSON.stringify(s)); }

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const dow = (s) => parseDay(s).getDay();
/* 14:30 → 2:30 (표에서 보던 모양) */
const fmtTime = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); return `${h > 12 ? h - 12 : h}:${String(m).padStart(2, "0")}`; };
const dayLabel = (s) => { const d = parseDay(s); return `${d.getMonth() + 1}/${d.getDate()}(${WEEKDAY[d.getDay()]})`; };

function bookingsOn(date) {
  return loadSched().bookings.filter((b) => b.date === date && !b.deleted)
    .sort((a, b) => a.time.localeCompare(b.time) || (a.updatedAt || "").localeCompare(b.updatedAt || ""));
}
/* 그날 막혀 있으면 { reason, holiday } / 아니면 null */
function blockOf(date) {
  const b = loadSched().blocks.find((x) => x.date === date && !x.deleted);
  if (b) return { reason: b.reason || "예약 불가", holiday: !!b.holiday, stored: true };
  const h = DATED_HOLIDAYS[date] || FIXED_HOLIDAYS[date.slice(5)];
  return h ? { reason: h, holiday: true } : null;
}

function touchItem(list, item) {
  const i = list.findIndex((x) => x.id === item.id);
  const next = { ...(i >= 0 ? list[i] : {}), ...item, updatedAt: nowIso(), synced: false };
  if (i >= 0) list[i] = next; else list.push(next);
  return next;
}
function saveBooking(b) {
  const s = loadSched();
  const out = touchItem(s.bookings, { id: b.id || uid("r"), ...b });
  saveSched(s);
  return out;
}
function deleteBookings(ids) {
  const s = loadSched();
  ids.forEach((id) => { const b = s.bookings.find((x) => x.id === id); if (b) touchItem(s.bookings, { id, deleted: true }); });
  saveSched(s);
}
function setBlock(date, reason, holiday = false) {
  const s = loadSched();
  touchItem(s.blocks, { id: `blk_${date}`, date, reason, holiday, deleted: false });
  saveSched(s);
}
/* 앱에 공휴일이 들어 있는 해 (코드에 넣어 둔 해 + 설정에서 넣은 해) */
function holidayYears() {
  const ys = new Set(Object.keys(DATED_HOLIDAYS).map((d) => d.slice(0, 4)));
  loadSched().blocks.filter((b) => b.holiday && !b.deleted).forEach((b) => ys.add(b.date.slice(0, 4)));
  return [...ys].sort();
}
/* "2029-02-12 설날" / "2029.2.12 설날" / "2029년 2월 12일 설날" 한 줄씩 → ok: [{ date, reason }], 못 읽은 줄은 bad */
function parseHolidayLines(text) {
  const ok = [], bad = [];
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line) => {
    const m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?\s*(.*)$/.exec(line);
    if (!m) return bad.push(line);
    const date = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
    const d = parseDay(date);
    if (isNaN(d) || ymd(d) !== date) return bad.push(line);
    ok.push({ date, reason: m[4].trim() || "공휴일" });
  });
  return { ok, bad };
}
function clearBlock(date) {
  const s = loadSched();
  if (s.blocks.some((x) => x.id === `blk_${date}`)) { touchItem(s.blocks, { id: `blk_${date}`, deleted: true }); saveSched(s); }
}

/* ---------- 참석 / 미참 ----------
 * 참석: 방문 기록이 생김 (그 방문 기록이 있으면 '참석'으로 봄 — 따로 저장하지 않음)
 * 미참: 예약에 noShow 표시를 남김
 * 연속으로 NO_SHOW_LIMIT번 미참이면 내일 이후 그분 예약을 자동으로 뺌
 *  - 한 번이라도 오시면 횟수는 처음부터. 자동으로 뺀 뒤에도 처음부터 → 다시 등록한 예약은 그대로 남음
 *  - 기준이 된 예약에 noShowCut(그분 이름 목록), 뺀 예약에 autoRemovedBy / removedPeople 을 남겨서 되돌릴 수 있음 */
const NO_SHOW_LIMIT = 3;
const ATT_MARK = { in: "✓", no: "✗" }, ATT_CLASS = { in: "came", no: "noshow" };

const nameKey = (s) => (s || "").replace(/\s/g, "");
function samePerson(p, q) {
  if (p.studentId && q.studentId) return p.studentId === q.studentId;
  if (nameKey(p.name) !== nameKey(q.name)) return false;
  if (!p.studentId && !q.studentId) return true;
  return loadDb().students.filter((s) => nameKey(s.name) === nameKey(p.name)).length <= 1;   // 동명이인이 있으면 다른 분으로 봄
}
const hasPerson = (b, p) => (b.people || []).some((q) => samePerson(p, q));
/* "in" 참석 / "no" 미참 / "" 아직 */
const attendanceOf = (b) => (!(b.people || []).length || b.canceled ? "" : visitOfBooking(b) ? "in" : b.noShow ? "no" : "");

/* 이분이 b까지 연속으로 몇 번 미참인지 */
function noShowStreak(p, b) {
  const key = (x) => x.date + (x.time || "");
  const came = loadVisits().filter((v) => !v.deleted && (v.name || "").split(/[,，、]/).some((n) => samePerson(p, { name: n, studentId: v.studentId })))
    .map((v) => v.date).filter((d) => d <= b.date).sort().pop() || "";
  const mine = loadSched().bookings.filter((x) => x.noShow && !x.deleted && !x.canceled && hasPerson(x, p) && key(x) <= key(b));
  const cut = mine.filter((x) => x.id !== b.id && (x.noShowCut || []).includes(nameKey(p.name))).map(key).sort().pop() || "";
  return mine.filter((x) => x.date > came && key(x) > cut).length;
}
/* 미참 표시. 자동으로 뺀 예약 수를 돌려줌 */
function markNoShow(id) {
  saveBooking({ id, noShow: true });
  const b = loadSched().bookings.find((x) => x.id === id);
  const today = todayStr();
  let removed = 0;
  b.people.filter((p) => noShowStreak(p, b) >= NO_SHOW_LIMIT).forEach((p) => {
    const s = loadSched();
    touchItem(s.bookings, { id, noShowCut: [...(s.bookings.find((x) => x.id === id).noShowCut || []), nameKey(p.name)] });
    s.bookings.filter((x) => !x.deleted && !x.canceled && x.date > today && x.date > b.date && hasPerson(x, p)).forEach((x) => {
      const others = x.people.filter((q) => !samePerson(p, q));
      // 다른 분과 같이 한 예약이면 그분만 빼고 예약은 남김
      touchItem(s.bookings, others.length
        ? { id: x.id, people: others, removedPeople: [...(x.removedPeople || []), ...x.people.filter((q) => samePerson(p, q)).map((q) => ({ ...q, by: id }))] }
        : { id: x.id, deleted: true, autoRemovedBy: id });
      removed++;
    });
    saveSched(s);
  });
  return removed;
}
/* 이 미참 때문에 자동으로 빠진 예약 */
const autoRemovedOf = (id) => loadSched().bookings.filter((x) => (x.deleted && x.autoRemovedBy === id) || (x.removedPeople || []).some((p) => p.by === id));
function restoreAutoRemoved(id) {
  const list = autoRemovedOf(id), s = loadSched();
  list.forEach((x) => {
    const back = (x.removedPeople || []).filter((p) => p.by === id);
    touchItem(s.bookings, {
      id: x.id, removedPeople: (x.removedPeople || []).filter((p) => p.by !== id),
      people: [...x.people, ...back.filter((p) => !hasPerson(x, p)).map(({ by, ...p }) => p)],
      ...(x.autoRemovedBy === id ? { deleted: false, autoRemovedBy: "" } : {}),
    });
  });
  saveSched(s);
  return list.length;
}
/* 미참 풀기: 자동으로 빠졌던 예약도 되살림 */
function clearNoShow(id) {
  const n = restoreAutoRemoved(id);
  saveBooking({ id, noShow: false, noShowCut: [] });
  return n;
}
/* 참석 → 방문 기록. 그날 이분 방문 기록이 이미 있으면 새로 만들지 않고 이어 줌 */
function markAttended(b) {
  const had = visitOfBooking(b);
  if (had) return had;
  const p = b.people.length === 1 ? b.people[0] : null;
  const same = p && loadVisits().find((v) => !v.deleted && !v.bookingId && v.date === b.date && !/[,，、]/.test(v.name || "") && samePerson(p, { name: v.name, studentId: v.studentId }));
  return same ? saveVisit({ id: same.id, bookingId: b.id, reserved: true, madeBy: "link" }) : saveVisit({ ...visitFromBooking(b), madeBy: "booking" });
}
/* 참석 풀기: 참석 버튼으로 만든 방문 기록만 지움. 직접 적은 기록이면 건드리지 않고 false */
function undoAttended(b) {
  const v = visitOfBooking(b);
  if (!v) return true;
  if (v.madeBy === "booking") deleteVisit(v.id);
  else if (v.madeBy === "link") saveVisit({ id: v.id, bookingId: "", reserved: false, madeBy: "" });
  else return false;
  return true;
}

/* ---------- 참석·미참 뒤: 다음 주에도 예약할까요? ----------
 * 누른 자리에 질문이 남아 있다가 같은 시간 / 다른 시간 / 안 잡기를 고르면 사라짐 (고르기 전에는 아무 예약도 안 생김)
 * 다음 주까지 이미 예약이 있는 분, 연속 미참으로 예약이 빠진 분은 묻지 않음 */
let nextAsks = [];            // { id: 예약 id, mode: "ask" | "other" | "done", date, time, msg, madeId }
const mondayOf = (s) => addDays(s, -((dow(s) + 6) % 7));

/* 이 예약의 다음 주 사정: 물어볼 분들, 이미 잡힌 예약, 같은 요일로 열려 있는 첫 날 */
function nextWeekInfo(b) {
  const week = mondayOf(addDays(b.date, 7)), cut = b.noShow ? b.noShowCut || [] : [];
  const later = loadSched().bookings.filter((x) => !x.deleted && !x.canceled && !x.noShow && x.date > b.date && x.date <= addDays(week, 6))
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
  const people = (b.people || []).filter((p) => !cut.includes(nameKey(p.name)) && !later.some((x) => hasPerson(x, p)));
  const open = [7, 14, 21, 28].map((n) => addDays(b.date, n)).find((d) => !blockOf(d)) || "";
  return { week, people, open, booked: later.find((x) => (b.people || []).some((p) => hasPerson(x, p))), fresh: addDays(b.date, 7) > todayStr() };
}
/* 참석·미참을 누른 뒤 부름. 질문을 남겼으면 true */
function askNextWeek(id) {
  nextAsks = nextAsks.filter((a) => a.id !== id && a.mode !== "done");
  const b = loadSched().bookings.find((x) => x.id === id), info = nextWeekInfo(b);
  if (!info.fresh || !info.people.length) return false;
  nextAsks.push({ id, mode: "ask", date: info.open, time: b.time, msg: "" });
  return true;
}
const dropNextAsk = (id) => { nextAsks = nextAsks.filter((a) => a.id !== id); };

/* 그날 예약 한 줄 (겹치는지 보라고) */
function nextDayText(date, time) {
  const list = date ? bookingsOn(date).filter((x) => !x.canceled) : [];
  if (!list.length) return date ? "그날은 아직 예약이 없어요" : "";
  return `그날 예약: ${list.map((x) => `${x.time === time ? "⚠️ " : ""}${fmtTime(x.time)} ${(x.people || []).map((p) => p.name).join(", ") || x.what}`).join(" · ")}`;
}
function nextAskHtml(id) {
  const a = nextAsks.find((x) => x.id === id), b = a && loadSched().bookings.find((x) => x.id === id);
  if (!b || b.deleted) return "";
  if (a.mode === "done") return `<div class="n-ask done" data-ask="${id}" role="status">✓ <b>${esc(b.people.map((p) => p.name).join(", "))}</b>님 ${dayLabel(a.date)} ${fmtTime(a.time)} 예약했어요 <button class="s-link" data-n="undo">취소</button></div>`;
  const info = nextWeekInfo(b), who = `<b>${esc(info.people.map((p) => p.name).join(", "))}</b>님`;
  if (a.mode === "other") {
    const days = [0, 1, 2, 3, 4].map((n) => addDays(info.week, n));
    return `<div class="n-ask" data-ask="${id}">
      <div class="n-q">${who}, 언제로 잡을까요?</div>
      <div class="c-presets">${days.map((d) => { const k = blockOf(d); return `<button type="button" data-nday="${d}" class="${a.date === d ? "on" : ""}" ${k ? `disabled title="${esc(k.reason)}"` : ""}>${dayLabel(d)}${k ? " 쉼" : ""}</button>`; }).join("")}</div>
      <div class="n-when"><label>날짜 <input type="date" class="n-in" data-n="date" min="${addDays(todayStr(), 1)}" value="${a.date}"></label>
        <label>시간 <input type="time" class="n-in" data-n="time" step="600" min="08:00" max="19:00" value="${a.time}"></label></div>
      <small data-n="info">${esc(nextDayText(a.date, a.time))}</small>
      <p class="s-msg">${esc(a.msg)}</p>
      <div class="n-btns"><button class="s-btn primary" data-n="save">이 시간으로 예약</button><button class="s-btn" data-n="back">뒤로</button></div>
    </div>`;
  }
  const next = addDays(b.date, 7), blk = blockOf(next), busy = info.open ? bookingsOn(info.open).filter((x) => !x.canceled && x.time === b.time) : [];
  return `<div class="n-ask" data-ask="${id}">
    <div class="n-q">${who}, ${blk ? "다음에도" : "다음 주에도"} 예약할까요?</div>
    ${blk ? `<small>다음 주 ${dayLabel(next)}은 쉬는 날이에요 (${esc(blk.reason)})</small>` : ""}
    ${busy.length ? `<small>⚠️ ${dayLabel(info.open)} ${fmtTime(b.time)}에 이미 예약이 있어요: ${esc(busy.map((x) => (x.people || []).map((p) => p.name).join(", ") || x.what).join(", "))}</small>` : ""}
    <div class="n-btns">
      ${info.open ? `<button class="s-btn primary" data-n="same">같은 시간 · ${dayLabel(info.open)} ${fmtTime(b.time)}</button>` : ""}
      <button class="s-btn" data-n="other">다른 시간</button>
      <button class="s-btn" data-n="no">안 잡기</button>
    </div></div>`;
}
/* 다음 예약 만들기. 메모는 그날 것이라 옮기지 않음. 끝나는 시간이 있으면 길이를 맞춤 */
function makeNextBooking(a, date, time) {
  const b = loadSched().bookings.find((x) => x.id === a.id);
  const min = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const e = b.end ? min(b.end) - min(b.time) + min(time) : 0;
  const made = saveBooking({
    date, time, end: e ? `${String(Math.floor(e / 60)).padStart(2, "0")}:${String(e % 60).padStart(2, "0")}` : "",
    people: nextWeekInfo(b).people.map(({ name, studentId }) => (studentId ? { name, studentId } : { name })), what: b.what || "", memo: "", test: b.test,
  });
  Object.assign(a, { mode: "done", date, time, madeId: made.id });
}
/* redraw: 지금 화면 다시 그리기 */
function bindNextAsks(redraw) {
  const sync = () => { if (sheetEnabled()) syncNow().then(afterSync); };
  document.querySelectorAll("[data-ask]").forEach((box) => {
    const a = nextAsks.find((x) => x.id === box.dataset.ask), el = (n) => box.querySelector(`[data-n="${n}"]`);
    const on = (n, fn) => { if (el(n)) el(n).onclick = fn; };
    on("no", () => { dropNextAsk(a.id); redraw(); });
    on("other", () => { a.mode = "other"; redraw(); });
    on("back", () => { const b = loadSched().bookings.find((x) => x.id === a.id); Object.assign(a, { mode: "ask", msg: "", time: b.time, date: nextWeekInfo(b).open }); redraw(); });
    on("same", () => { const b = loadSched().bookings.find((x) => x.id === a.id); makeNextBooking(a, nextWeekInfo(b).open, b.time); redraw(); sync(); });
    on("undo", () => { deleteBookings([a.madeId]); dropNextAsk(a.id); toast("예약을 취소했어요"); askNextWeek(a.id); redraw(); sync(); });
    box.querySelectorAll("[data-nday]").forEach((d) => (d.onclick = () => { a.date = d.dataset.nday; a.msg = ""; redraw(); }));
    // 치는 동안에는 칸을 다시 그리지 않고 안내 글과 버튼 표시만 바꿈
    box.querySelectorAll(".n-in").forEach((i) => (i.oninput = () => {
      a[i.dataset.n] = i.value;
      el("info").textContent = nextDayText(a.date, a.time);
      box.querySelectorAll("[data-nday]").forEach((d) => d.classList.toggle("on", d.dataset.nday === a.date));
    }));
    on("save", () => {
      const blk = a.date && blockOf(a.date), b = loadSched().bookings.find((x) => x.id === a.id);
      const dup = a.date && bookingsOn(a.date).find((x) => !x.canceled && nextWeekInfo(b).people.some((p) => hasPerson(x, p)));
      a.msg = !a.date ? "날짜를 골라 주세요" : !a.time ? "시간을 넣어 주세요" : a.date <= todayStr() ? "내일 이후 날짜로 골라 주세요"
        : [0, 6].includes(dow(a.date)) ? "주말에는 예약할 수 없어요" : blk ? `쉬는 날이에요 (${blk.reason})` : dup ? `그날 이미 예약이 있어요 (${fmtTime(dup.time)})` : "";
      if (a.msg) return (box.querySelector(".s-msg").textContent = a.msg);
      makeNextBooking(a, a.date, a.time); redraw(); sync();
    });
  });
}

/* 사람 이름 표시: "노단임, 김경준님" */
const peopleText = (b) => (b.people || []).length ? b.people.map((p) => p.name).join(", ") + "님" : "";
function bookingText(b) {
  return [fmtTime(b.time) + (b.end ? `-${fmtTime(b.end)}` : ""), peopleText(b), b.what, b.memo ? `(${b.memo})` : ""].filter(Boolean).join(" ");
}

/* 어르신 기록 화면에 보여줄 앞으로의 예약 */
function upcomingBookingsOf(student) {
  const today = todayStr();
  const sameName = loadDb().students.filter((x) => x.name === student.name).length === 1;
  return loadSched().bookings.filter((b) => !b.deleted && !b.canceled && !b.noShow && b.date >= today &&
    (b.people || []).some((p) => p.studentId === student.id || (!p.studentId && sameName && p.name === student.name)))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/* 이름 검색: 등록된 어르신 + 예약에만 적힌 이름 */
function personSuggestions(q, exclude) {
  const k = q.replace(/\s/g, "");
  if (!k) return [];
  const out = [];
  loadDb().students.forEach((s) => { if ((s.name || "").replace(/\s/g, "").includes(k)) out.push({ name: s.name, studentId: s.id, birthYear: s.birthYear || "" }); });
  const known = new Set(out.map((p) => p.name));
  loadSched().bookings.forEach((b) => (b.people || []).forEach((p) => {
    if (!p.studentId && !known.has(p.name) && p.name.replace(/\s/g, "").includes(k)) { known.add(p.name); out.push({ name: p.name }); }
  }));
  return out.filter((p) => !exclude.some((e) => (p.studentId ? e.studentId === p.studentId : !e.studentId && e.name === p.name))).slice(0, 6);
}

/* ---------- 시트 연동 ---------- */
function schedPendingCount() {
  const s = loadSched();
  return [...s.bookings, ...s.blocks].filter((x) => !x.synced && !x.test).length;
}
/* 한 번에 너무 많이 보내면 Apps Script가 시간 초과되므로 나눠 보냄. 중간에 끊겨도 보낸 것까지는 표시돼서 다음에 이어짐 */
const SYNC_CHUNK = 200;
async function pushSchedule() {
  const s = loadSched();
  const todo = [...s.bookings.map((x) => ["b", x]), ...s.blocks.map((x) => ["k", x])].filter(([, x]) => !x.synced && !x.test);
  let n = 0;
  for (let i = 0; i < todo.length; i += SYNC_CHUNK) {
    const part = todo.slice(i, i + SYNC_CHUNK);
    n += await pushScheduleChunk(part.filter(([k]) => k === "b").map(([, x]) => x), part.filter(([k]) => k === "k").map(([, x]) => x));
  }
  return n;
}
async function pushScheduleChunk(bookings, blocks) {
  const strip = ({ synced, ...x }) => x;
  await sheetPost({
    action: "saveSchedule",
    bookings: bookings.map((b) => ({ ...strip(b), display: { weekday: WEEKDAY[dow(b.date)], people: (b.people || []).map((p) => p.name).join(", ") } })),
    blocks: blocks.map(strip),
  });
  // 보내는 사이에 또 고친 것은 다음에 다시 보냄
  const now = loadSched();
  const sent = new Map([...bookings, ...blocks].map((x) => [x.id, x.updatedAt]));
  [...now.bookings, ...now.blocks].forEach((x) => { if (sent.get(x.id) === x.updatedAt) x.synced = true; });
  saveSched(now);
  showSyncProgress();
  return bookings.length + blocks.length;
}
/* 시트 것과 합치기: 이 기기에 안 보낸 변경이 있으면 기기 것 유지, 아니면 더 최근 것 */
function mergeSchedule(remote) {
  if (!remote) return 0;
  const s = loadSched();
  let n = 0;
  [["bookings", remote.bookings], ["blocks", remote.blocks]].forEach(([k, list]) => (list || []).forEach((r) => {
    const i = s[k].findIndex((x) => x.id === r.id);
    if (i < 0) { s[k].push({ ...r, synced: true }); n++; }
    else if (s[k][i].synced && (r.updatedAt || "") > (s[k][i].updatedAt || "")) { s[k][i] = { ...r, synced: true }; n++; }
  }));
  saveSched(s);
  return n;
}

/* =========================================================
 * 화면 1: 달력 (월~금)
 * ========================================================= */
let schedMonth = null;     // "YYYY-MM"
let schedQuery = "";

function renderSchedule() {
  nextAsks = [];                // 예약표로 나오면 남은 질문은 정리 (날짜에 들어가면 "＋ 다음 주 예약"으로 다시 열 수 있음)
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  if (!schedMonth) schedMonth = todayStr().slice(0, 7);
  const [y, m] = schedMonth.split("-").map(Number);
  const first = new Date(y, m - 1, 1), last = new Date(y, m, 0);
  // 첫 평일이 있는 주의 월요일부터, 마지막 날이 있는 주까지
  const start = new Date(first);
  while (start.getDay() === 0 || start.getDay() === 6) start.setDate(start.getDate() + 1);
  start.setDate(start.getDate() - (start.getDay() - 1));
  const weeks = [];
  for (let d = new Date(start); d <= last; d.setDate(d.getDate() + 7)) {
    weeks.push([0, 1, 2, 3, 4].map((i) => { const x = new Date(d); x.setDate(x.getDate() + i); return ymd(x); }));
  }
  const today = todayStr();
  let q = "";
  const hit = (b) => q && (b.people || []).some((p) => p.name.replace(/\s/g, "").includes(q));

  const cell = (date) => {
    if (+date.slice(5, 7) !== m) return `<div class="c-cell out"></div>`;
    const blk = blockOf(date);
    const list = bookingsOn(date);
    const st = Object.fromEntries(list.map((b) => [b.id, attendanceOf(b)]));
    return `<button class="c-cell ${blk ? "blocked" : ""} ${date === today ? "today" : ""}" data-day="${date}">
      <div class="c-num">${+date.slice(8)}</div>
      ${blk ? `<div class="c-block">${esc(blk.reason)}</div>` : ""}
      ${list.map((b) => `<div class="c-item ${b.canceled ? "canceled" : ""} ${ATT_CLASS[st[b.id]] || ""} ${hit(b) ? "hit" : q ? "dim" : ""}">${ATT_MARK[st[b.id]] || "-"} ${esc(bookingText(b))}</div>`).join("")}
    </button>`;
  };

  // 검색 결과 + 달력 (검색할 때는 이 부분만 다시 그림 — 입력칸을 다시 그리면 한글이 자모로 끊김)
  const body = () => {
    q = schedQuery.replace(/\s/g, "");
    // 이름 검색 결과: 이번 달 + 앞으로의 예약
    const found = q ? loadSched().bookings.filter((b) => !b.deleted && hit(b) && (b.date.slice(0, 7) === schedMonth || b.date >= today))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) : [];
    return `${q ? `<div class="c-found">${found.length ? found.map((b) => `<button class="s-link" data-day="${b.date}">${dayLabel(b.date)} ${esc(bookingText(b))}${b.canceled ? " (취소)" : { in: " (참석)", no: " (미참)" }[attendanceOf(b)] || ""}</button>`).join("") : `<span class="s-sub">예약이 없어요</span>`}</div>` : ""}
      <div class="c-grid">
        ${["월", "화", "수", "목", "금"].map((w) => `<div class="c-wd">${w}</div>`).join("")}
        ${weeks.map((w) => w.map(cell).join("")).join("")}
      </div>`;
  };
  const bindDays = () => document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => renderDay(b.dataset.day)));

  $app.innerHTML = `
    <section class="staff s-cal" data-view="schedule">
      ${staffNav("schedule")}
      <div class="s-head">
        <div class="c-month">
          <button class="s-icon" id="prev" title="지난달">‹</button>
          <b>${y}년 ${m}월</b>
          <button class="s-icon" id="next" title="다음 달">›</button>
          ${schedMonth !== today.slice(0, 7) ? `<button class="s-link" id="thism">이번 달</button>` : ""}
        </div>
        <button class="s-btn primary" id="add-today">＋ 오늘 예약</button>
      </div>
      <input id="sq" type="search" autocomplete="off" placeholder="🔍 이름으로 예약 찾기" value="${esc(schedQuery)}">
      <div id="cal-body">${body()}</div>
      <p class="s-sub s-hint">날짜를 누르면 예약을 넣거나 고치고, 오셨는지 <b>참석 / 미참</b>을 누를 수 있어요 (✓ 참석 · ✗ 미참). 행사·휴무 날은 날짜를 눌러 <b>🚫 이 날 막기</b>를 하면 빨갛게 표시되고 예약을 받지 않아요.</p>
    </section>`;

  const go = (delta) => { const d = new Date(y, m - 1 + delta, 1); schedMonth = ymd(d).slice(0, 7); renderSchedule(); };
  bindNav();
  document.getElementById("prev").onclick = () => go(-1);
  document.getElementById("next").onclick = () => go(1);
  const $t = document.getElementById("thism");
  if ($t) $t.onclick = () => { schedMonth = today.slice(0, 7); renderSchedule(); };
  document.getElementById("add-today").onclick = () => renderDay(today);
  bindDays();
  const $q = document.getElementById("sq");
  $q.oninput = () => { schedQuery = $q.value; document.getElementById("cal-body").innerHTML = body(); bindDays(); };
}

/* =========================================================
 * 화면 2: 하루 — 예약 넣기 / 고치기 / 취소 / 지우기 / 날 막기
 * ========================================================= */
function renderDay(date, editId = null) {
  if (!staffUnlocked) return openStaff();
  const blk = blockOf(date);
  const list = bookingsOn(date);
  const editing = editId ? list.find((b) => b.id === editId) : null;
  const f = editing
    ? { time: editing.time, end: editing.end || "", people: [...(editing.people || [])], what: editing.what || "", memo: editing.memo || "", repeat: "once" }
    : { time: "", end: "", people: [], what: WHAT_PRESETS[0], memo: "", repeat: "once" };
  // 예전 예약의 '스마트폰 교육' 같은 글은 '기타'로 보여 줌 (글은 그대로)
  f.kind = WHAT_PRESETS.slice(0, 2).includes(f.what) ? f.what : "기타";
  const wkend = dow(date) === 0 || dow(date) === 6;
  // 참석·미참은 오늘까지의 예약에만 (이름이 있고 취소가 아닌 것)
  const canMark = (b) => date <= todayStr() && (b.people || []).length && !b.canceled;
  const noShowNote = (b) => {
    const st = attendanceOf(b);
    if (st === "in") { const v = visitOfBooking(b); return `<button class="s-link c-more" data-visit="${v.id}">방문 기록 ${v.gender && v.age && v.dong ? "보기" : "— 빠진 칸 적기"}</button>`; }
    if (st !== "no") return "";
    const n = Math.max(...b.people.map((p) => noShowStreak(p, b))), gone = autoRemovedOf(b.id).length;
    return `${n > 1 ? `<small class="c-no">연속 ${n}번째 미참</small>` : ""}${gone ? `<small class="c-no">이후 예약 ${gone}건이 자동으로 빠졌어요 <button class="s-link" data-restore="${b.id}">되살리기</button></small>` : ""}`;
  };


  /* 참석·미참한 줄: 다음 주 예약이 있으면 알려 주고, 없으면 잡기 버튼 */
  const nextNote = (b) => {
    if (!attendanceOf(b) || nextAsks.some((a) => a.id === b.id)) return "";
    const i = nextWeekInfo(b);
    if (!i.fresh) return "";
    return i.people.length ? `<button class="s-link c-more" data-asknext="${b.id}">＋ 다음 주 예약</button>` : i.booked ? `<small>다음 예약 ${dayLabel(i.booked.date)} ${fmtTime(i.booked.time)}</small>` : "";
  };
  const redraw = () => { const at = window.scrollY; renderDay(date, editId); window.scrollTo(0, at); };

  const draw = () => {
    $app.innerHTML = `
      <section class="staff" data-view="day" data-date="${date}">
        ${staffNav("schedule")}
        <div class="s-head">
          <button class="s-icon" id="back" title="예약표">←</button>
          <button class="s-icon" id="dprev" title="전날">‹</button>
          <h1>${+date.slice(5, 7)}월 ${+date.slice(8)}일 <small>${WEEKDAY[dow(date)]}요일</small></h1>
          <button class="s-icon" id="dnext" title="다음 날">›</button>
          <input id="jump" type="date" value="${date}">
        </div>

        ${blk ? `<div class="c-blockbar">🚫 ${esc(blk.reason)} — 예약을 받지 않는 날이에요</div>` : ""}

        ${list.length ? `<div class="c-list">${list.map((b) => `
          <div class="c-row ${b.canceled ? "canceled" : ATT_CLASS[attendanceOf(b)] || ""} ${b.id === editId ? "editing" : ""}">
            <span class="t">${fmtTime(b.time)}${b.end ? `<small>~${fmtTime(b.end)}</small>` : ""}</span>
            <span class="w">
              ${(b.people || []).map((p) => p.studentId && getStudent(p.studentId) ? `<button class="s-link nm" data-stu="${p.studentId}">${esc(p.name)}</button>` : `<b>${esc(p.name)}</b>`).join(", ")}${(b.people || []).length ? "님 " : ""}${esc(b.what || "")}
              ${b.memo ? `<small>${esc(b.memo)}</small>` : ""}
              ${b.canceled ? `<i class="c-tag">취소</i>` : ""}
              ${noShowNote(b)}${nextNote(b)}
            </span>
            ${canMark(b) ? `<span class="att">
              <button class="in ${attendanceOf(b) === "in" ? "on" : ""}" data-in="${b.id}">✓ 참석</button>
              <button class="no ${attendanceOf(b) === "no" ? "on" : ""}" data-no="${b.id}">✗ 미참</button>
            </span>` : ""}
            ${nextAskHtml(b.id)}
            <span class="a">
              <button class="s-link" data-edit="${b.id}">고치기</button>
              <button class="s-link" data-cancel="${b.id}">${b.canceled ? "취소 풀기" : "취소"}</button>
              <button class="s-link del" data-del="${b.id}">지우기</button>
            </span>
          </div>`).join("")}</div>` : `<div class="s-empty">${blk ? "" : "아직 예약이 없어요"}</div>`}

        ${blk || wkend ? "" : `
        <div class="c-form">
          <div class="s-label">${editing ? "예약 고치기" : "＋ 예약 넣기"}</div>
          <label class="c-f c-time">시간<input id="time" type="time" step="600" min="08:00" max="19:00" value="${f.time}"></label>
          <div class="c-f">누구 <small>이름을 치면 찾아줘요 · 여러 분이면 계속 추가</small>
            <div class="c-people">
              ${f.people.map((p, i) => `<span class="c-chip ${p.studentId ? "linked" : ""}">${esc(p.name)}${p.birthYear ? `<small>${esc(p.birthYear)}</small>` : ""}<button data-rm="${i}" title="빼기">×</button></span>`).join("")}
              <input id="who" type="text" autocomplete="off" placeholder="${f.people.length ? "＋ 한 분 더" : "예: 김영희"}">
            </div>
            <div class="c-sugg" id="sugg"></div>
          </div>
          <div class="c-f">무슨 교육
            <div class="c-presets">${WHAT_PRESETS.map((w) => `<button type="button" class="${f.kind === w ? "on" : ""}" data-what="${esc(w)}">${esc(w)}</button>`).join("")}</div>
            ${f.kind === "기타" ? `<input id="what" type="text" placeholder="무슨 교육인지 적어 주세요 (예: 컴퓨터, 키오스크)" value="${esc(f.what === "기타" ? "" : f.what)}">` : ""}
          </div>
          <label class="c-f">메모 <small>예: 동행, 못 오실 수도 있음</small><input id="memo" type="text" value="${esc(f.memo)}"></label>
          ${editing ? "" : `
          <label class="c-f">반복
            <select id="repeat">
              <option value="once">한 번만</option>
              <option value="month">매주 같은 요일 · 이번 달 끝까지</option>
              <option value="4">매주 같은 요일 · 4번</option>
              <option value="8">매주 같은 요일 · 8번</option>
            </select>
          </label>`}
          <p class="s-msg" id="msg"></p>
          <div class="s-row-btns">
            <button class="s-btn primary" id="save">${editing ? "고친 내용 저장" : "예약 저장"}</button>
            ${editing ? `<button class="s-btn" id="stop-edit">그만 고치기</button>` : ""}
          </div>
        </div>`}

        ${wkend ? `<p class="s-sub">주말이에요.</p>` : `
        <div class="c-blockbox">
          ${blk && blk.stored ? `<button class="s-btn" id="unblock">${blk.holiday ? "공휴일에서 빼기" : "막기 풀기"}</button>`
            : blk ? `<span class="s-sub">공휴일은 자동으로 빨갛게 표시돼요.</span>`
            : `<input id="reason" type="text" placeholder="이유 (예: 복지관 행사, 휴관)"><button class="s-btn danger" id="block">🚫 이 날 막기</button>`}
        </div>`}
      </section>`;
    bind();
  };

  const keep = () => {
    const v = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ""; };
    if (!document.getElementById("time")) return;
    Object.assign(f, { time: v("time"), memo: v("memo"), repeat: v("repeat") || "once" });
    if (f.kind === "기타") f.what = v("what") || "기타";
  };
  /* 사람 추가: 등록된 어르신이 딱 한 분이면 자동으로 연결 */
  const addPerson = (p) => {
    if (!p.studentId) {
      const same = loadDb().students.filter((s) => s.name === p.name);
      if (same.length === 1) p = { name: same[0].name, studentId: same[0].id, birthYear: same[0].birthYear || "" };
    }
    if (!f.people.some((x) => (p.studentId ? x.studentId === p.studentId : x.name === p.name))) f.people.push(p);
  };
  const takeTyped = () => {
    const $w = document.getElementById("who");
    if (!$w) return;
    $w.value.split(/[,，、]/).map((x) => x.trim()).filter(Boolean).forEach((name) => addPerson({ name }));
    $w.value = "";
  };

  const bind = () => {
    bindNav();
    document.getElementById("back").onclick = () => { schedMonth = date.slice(0, 7); renderSchedule(); };
    document.getElementById("dprev").onclick = () => renderDay(addDays(date, dow(date) === 1 ? -3 : -1));
    document.getElementById("dnext").onclick = () => renderDay(addDays(date, dow(date) === 5 ? 3 : 1));
    document.getElementById("jump").onchange = (e) => { if (e.target.value) renderDay(e.target.value); };
    document.querySelectorAll("[data-stu]").forEach((b) => (b.onclick = () => renderStudent(b.dataset.stu)));
    document.querySelectorAll("[data-edit]").forEach((b) => (b.onclick = () => renderDay(date, b.dataset.edit)));
    const pick = (id) => loadSched().bookings.find((y) => y.id === id);
    const HAND = "수업 기록이나 직접 적은 방문 기록이 있어서 참석으로 나와요. 잘못된 기록이면 📋 방문 기록에서 지워 주세요.";
    document.querySelectorAll("[data-in]").forEach((b) => (b.onclick = () => {
      const x = pick(b.dataset.in);
      if (attendanceOf(x) === "in") {                       // 다시 누르면 풀기
        if (!["booking", "link"].includes(visitOfBooking(x).madeBy)) return alert(HAND);
        if (!confirm(`${peopleText(x)} 참석을 풀까요? 참석으로 남긴 방문 기록도 빠져요.`)) return;
        undoAttended(x); dropNextAsk(x.id); toast("참석을 풀었어요");
      } else {
        const v = markAttended(x);                          // 미참이었으면 saveVisit이 풀어 줌
        toast(v.madeBy === "link" ? "참석 — 이미 있던 방문 기록에 이어 줬어요" : "참석 — 방문 기록에 남겼어요");
        askNextWeek(x.id);
      }
      afterSchedChange(date, editId);
    }));
    document.querySelectorAll("[data-no]").forEach((b) => (b.onclick = () => {
      const x = pick(b.dataset.no), st = attendanceOf(x);
      if (st === "no") {
        const n = clearNoShow(x.id);
        dropNextAsk(x.id);
        toast(n ? `미참을 풀고 빠졌던 예약 ${n}건을 되살렸어요` : "미참을 풀었어요");
      } else {
        if (st === "in") {
          if (!["booking", "link"].includes(visitOfBooking(x).madeBy)) return alert(HAND);
          if (!confirm(`${peopleText(x)} 참석으로 남긴 방문 기록을 빼고 미참으로 바꿀까요?`)) return;
          undoAttended(x);
        }
        const n = markNoShow(x.id);
        toast(n ? `연속 ${NO_SHOW_LIMIT}번 미참이라 이후 예약 ${n}건을 자동으로 뺐어요` : "미참으로 남겼어요");
        askNextWeek(x.id);
      }
      afterSchedChange(date, editId);
    }));
    document.querySelectorAll("[data-asknext]").forEach((b) => (b.onclick = () => { askNextWeek(b.dataset.asknext); redraw(); }));
    bindNextAsks(redraw);
    document.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = () => { toast(`예약 ${restoreAutoRemoved(b.dataset.restore)}건을 되살렸어요`); afterSchedChange(date, editId); }));
    document.querySelectorAll("[data-visit]").forEach((b) => (b.onclick = () => renderVisitForm(b.dataset.visit)));
    document.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = () => {
      const x = list.find((y) => y.id === b.dataset.cancel);
      saveBooking({ id: x.id, canceled: !x.canceled });
      toast(x.canceled ? "취소를 풀었어요" : "취소로 표시했어요");
      afterSchedChange(date, editId);
    }));
    document.querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
      const x = list.find((y) => y.id === b.dataset.del);
      if (!confirm(`${fmtTime(x.time)} ${peopleText(x)} ${x.what} 예약을 지울까요?`)) return;
      const ids = [x.id];
      const later = x.seriesId ? loadSched().bookings.filter((y) => y.seriesId === x.seriesId && !y.deleted && y.date > x.date) : [];
      if (later.length && confirm(`매주 반복으로 넣은 이후 예약 ${later.length}건(${later.map((y) => dayLabel(y.date)).join(", ")})도 같이 지울까요?\n[취소]를 누르면 이 날 것만 지워요.`)) ids.push(...later.map((y) => y.id));
      deleteBookings(ids);
      toast(`${ids.length}건 지웠어요`);
      afterSchedChange(date, null);
    }));

    const $block = document.getElementById("block");
    if ($block) $block.onclick = () => {
      const reason = document.getElementById("reason").value.trim() || "예약 불가";
      const live = list.filter((x) => !x.canceled);
      if (live.length && !confirm(`이 날 예약이 ${live.length}건 있어요. 막아도 예약은 지워지지 않으니 따로 연락해 주세요.\n막을까요?`)) return;
      setBlock(date, reason);
      toast("이 날을 막았어요");
      afterSchedChange(date, null);
    };
    const $unblock = document.getElementById("unblock");
    if ($unblock) $unblock.onclick = () => { clearBlock(date); toast("막기를 풀었어요"); afterSchedChange(date, null); };

    if (!document.getElementById("time")) return;
    const $rep = document.getElementById("repeat");
    if ($rep) $rep.value = f.repeat;
    document.querySelectorAll("[data-what]").forEach((b) => (b.onclick = () => {
      keep();
      const was = f.kind;
      f.kind = b.dataset.what;
      if (f.kind !== "기타") f.what = f.kind;
      else if (was !== "기타") f.what = "기타";
      draw();
      if (f.kind === "기타") document.getElementById("what").focus();
    }));
    document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); keep(); f.people.splice(+b.dataset.rm, 1); draw(); document.getElementById("who").focus(); }));

    const $who = document.getElementById("who");
    const $sugg = document.getElementById("sugg");
    const showSugg = () => {
      const list = personSuggestions($who.value, f.people);
      $sugg.innerHTML = list.map((p, i) => `<button type="button" data-sg="${i}" class="${p.studentId ? "linked" : ""}">${esc(p.name)} ${p.birthYear ? `<small>${esc(p.birthYear)}</small>` : ""}${p.studentId ? "" : `<small>예약에만 있음</small>`}</button>`).join("")
        + ($who.value.trim() && !list.some((p) => p.name === $who.value.trim()) ? `<button type="button" data-new="1">＋ "${esc($who.value.trim())}" 새 이름으로 넣기</button>` : "");
      $sugg.querySelectorAll("[data-sg]").forEach((b) => (b.onclick = (e) => { e.preventDefault(); keep(); addPerson(list[+b.dataset.sg]); $who.value = ""; draw(); document.getElementById("who").focus(); }));
      const $n = $sugg.querySelector("[data-new]");
      if ($n) $n.onclick = (e) => { e.preventDefault(); keep(); f.people.push({ name: $who.value.trim() }); $who.value = ""; draw(); document.getElementById("who").focus(); };
    };
    $who.oninput = showSugg;
    $who.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault(); keep();
        const first = $sugg.querySelector("[data-sg]");
        // 검색 결과가 한 분뿐이면 그분을, 아니면 친 이름 그대로
        if (first && $sugg.querySelectorAll("[data-sg]").length === 1) first.click();
        else { takeTyped(); draw(); document.getElementById("who").focus(); }
      } else if (e.key === "Backspace" && !$who.value && f.people.length) { keep(); f.people.pop(); draw(); document.getElementById("who").focus(); }
    };

    const $stop = document.getElementById("stop-edit");
    if ($stop) $stop.onclick = () => renderDay(date);
    document.getElementById("save").onclick = () => {
      keep(); takeTyped();
      const msg = (t) => (document.getElementById("msg").textContent = t);
      if (!f.time) return msg("시간을 넣어주세요");
      if (!f.people.length && !f.what) return msg("누구인지 또는 무슨 교육인지 넣어주세요");

      // 같은 분이 그날 이미 예약돼 있으면 한 번 물어봄
      const same = (p, q) => (p.studentId && q.studentId ? p.studentId === q.studentId : p.name === q.name);
      const dup = list.filter((b) => b.id !== editId && !b.canceled && (b.people || []).some((p) => f.people.some((q) => same(p, q))));
      if (dup.length && !confirm(`이 날 이미 예약이 있어요:\n${dup.map((b) => "· " + bookingText(b)).join("\n")}\n그래도 저장할까요?`)) return;

      const data = { date, time: f.time, end: f.end, people: f.people.map(({ name, studentId }) => (studentId ? { name, studentId } : { name })), what: f.what, memo: f.memo };
      if (editing) {
        saveBooking({ id: editing.id, ...data });
        toast("고쳤어요");
        return afterSchedChange(date, null);
      }
      // 반복: 같은 요일로 매주. 막은 날은 건너뜀
      const dates = [date];
      if (f.repeat !== "once") {
        for (let d = addDays(date, 7); ; d = addDays(d, 7)) {
          if (f.repeat === "month" ? d.slice(0, 7) !== date.slice(0, 7) : dates.length >= +f.repeat) break;
          dates.push(d);
        }
      }
      const skipped = dates.slice(1).filter((d) => blockOf(d));
      const seriesId = dates.length > 1 ? uid("ser") : undefined;
      const test = f.people.some((p) => p.studentId && (getStudent(p.studentId) || {}).test) || undefined;
      dates.filter((d) => d === date || !blockOf(d)).forEach((d) => saveBooking({ ...data, date: d, seriesId, test }));
      const n = dates.length - skipped.length;
      toast(n > 1 ? `${n}주 예약했어요${skipped.length ? ` (막은 날 ${skipped.map(dayLabel).join(", ")} 건너뜀)` : ""}` : "예약했어요");
      afterSchedChange(date, null);
    };
  };

  draw();
  window.scrollTo(0, 0);
  if (!editing && document.getElementById("time") && !list.length) document.getElementById("time").focus();
}

function afterSchedChange(date, editId) {
  const at = document.querySelector(`[data-view="day"][data-date="${date}"]`) ? window.scrollY : 0;   // 같은 날이면 보던 자리 그대로
  renderDay(date, editId);
  window.scrollTo(0, at);
  if (sheetEnabled()) syncNow().then(afterSync);
}

/* ---------- 테스트 어르신용 예약 (이번 주·다음 주) ---------- */
function loadSampleSchedule() {
  clearSampleSchedule();
  const s = loadSched();
  const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const day = (week, wd) => { const d = new Date(mon); d.setDate(d.getDate() + week * 7 + wd); return ymd(d); };
  const t = nowIso();
  const who = (...ids) => ids.map((i) => { const st = getStudent(`s_test_${i}`); return st ? { name: st.name, studentId: st.id } : null; }).filter(Boolean);
  const add = (date, time, people, what, extra = {}) => s.bookings.push({ id: uid("r"), date, time, end: "", people, what, memo: "", canceled: false, updatedAt: t, synced: false, test: true, ...extra });
  for (let w = 0; w < 3; w++) {
    add(day(w, 1), "10:00", who(1), "기초교육", { seriesId: "ser_test_1" });
    add(day(w, 2), "14:30", who(4), "기초교육", { seriesId: "ser_test_2" });
    add(day(w, 0), "14:30", [], "심화교육", { seriesId: "ser_test_3" });
  }
  add(day(0, 3), "14:00", who(2, 3), "기초교육", { memo: "동행" });
  add(day(0, 4), "11:00", who(5), "심화교육");
  add(day(1, 0), "10:30", who(6), "기초교육", { canceled: true });
  add(day(1, 3), "15:00", [{ name: "테스트손님" }], "컴퓨터 교육", { memo: "오실 수도 있고 못 오실 수도" });
  // 미참 연습: 지난 2번 미참 → 오늘 예약에서 미참을 누르면 이후 예약이 자동으로 빠짐
  const guest = [{ name: "테스트미참" }];
  [-14, -7].forEach((n) => add(addDays(todayStr(), n), "16:00", guest, "기초교육", { noShow: true }));
  [0, 7, 14].forEach((n) => add(addDays(todayStr(), n), "16:00", guest, "기초교육"));
  s.blocks.push({ id: `blk_${day(1, 2)}`, date: day(1, 2), reason: "복지관 행사 (테스트)", updatedAt: t, synced: false, test: true });
  saveSched(s);
}
function clearSampleSchedule() {
  const s = loadSched();
  s.bookings = s.bookings.filter((b) => !b.test);
  s.blocks = s.blocks.filter((b) => !b.test);
  saveSched(s);
}
