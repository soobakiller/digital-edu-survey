/* =========================================================
 * 📱 예약 태블릿 (어르신이 직접 예약하는 화면)
 *  시작 → 날짜 → 시간 → 성함 → 성별 → 확인 → 확정
 *  - 관리자 페이지와 별도. 관리자 비밀번호로 로그인하지 않고, 연결 번호로 받은 전용 열쇠만 씀
 *  - 시트(Code.gs)에서 '된다/안 된다'만 받음. 다른 분의 이름은 오지 않음
 *  - 적은 성함은 태블릿에 저장하지 않음 (예약을 보내면 끝, 처음 화면으로 가면 지움)
 *  - 주소 뒤에 ?demo=1 을 붙이면 연습 화면 (시트와 연결하지 않고 저장도 안 됨)
 * ========================================================= */
const KEY_STORE = "eforest_kiosk_key";      // 'digital_edu'로 시작하면 관리자 로그아웃 때 같이 지워지므로 다른 이름
let idleMs = 2 * 60 * 1000;                 // 이만큼 안 누르면 처음 화면으로 (관리자 설정 → 예약 태블릿에서 바꿈)
const IDLE_ASK_MS = 20 * 1000;              // 돌아가기 이만큼 전에 "계속하시겠어요?"
const DONE_MS = 15 * 1000;                  // 확정 화면을 보여 주는 시간
const LOAD_DAYS = 42;                       // 한 번에 받아 오는 날짜 수 (달력 한 장 = 최대 6주)
const RELOAD_MS = 6 * 60 * 60 * 1000;       // 켜 둔 채로도 새 버전을 받도록, 처음 화면에서 가끔 새로고침
const DEMO = new URLSearchParams(location.search).get("demo") === "1";
const WD = ["일", "월", "화", "수", "목", "금", "토"];

const $k = document.getElementById("kiosk");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseDay = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const mondayOf = (s) => addDays(s, -((parseDay(s).getDay() + 6) % 7));
const dayText = (s) => { const d = parseDay(s); return `${d.getMonth() + 1}월 ${d.getDate()}일`; };
const wdText = (s) => `${WD[parseDay(s).getDay()]}요일`;
const timeText = (t) => { const [h, m] = t.split(":").map(Number); return `${h > 12 ? h - 12 : h}시${m ? ` ${m}분` : ""}`; };
const ampm = (t) => (Number(t.slice(0, 2)) < 12 ? "오전" : "오후");
const minOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const clockOf = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
const holiday = (s) => DATED_HOLIDAYS[s] || FIXED_HOLIDAYS[s.slice(5)];

let pick = {};            // { date, time, name, gender, id }
let days = {};            // 받아 온 날짜별 사정
let today = "", minutes = 30, month = "";   // month: 보고 있는 달 "YYYY-MM"
let step = 0;             // 화면을 옮길 때마다 +1 → 늦게 온 답이 다른 화면을 덮지 않게
let doneTimer = 0;
const openedAt = Date.now();

/* ---------- 시트와 주고받기 ---------- */
const getKey = () => localStorage.getItem(KEY_STORE);
async function call(body) {
  if (DEMO) return demoCall(body);
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 30000);
  let out;
  try {
    const res = await fetch(SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...body, key: getKey() }), signal: stop.signal });
    out = await res.json();
  } catch { throw Object.assign(new Error("인터넷 연결이 원활하지 않아요"), { code: "net" }); }
  finally { clearTimeout(timer); }
  if (!out.ok) throw Object.assign(new Error(out.error || "잠시 문제가 생겼어요"), { code: out.code || "server" });
  return out;
}
/* 연습 화면: 가짜 예약표 (이 화면을 닫으면 사라짐) */
const demoTaken = {};
async function demoCall(b) {
  await new Promise((r) => setTimeout(r, 500));
  if (b.action === "kioskBook") { (demoTaken[b.date] = demoTaken[b.date] || []).push(b.time); return { ok: true, date: b.date, time: b.time }; }
  const now = new Date(), t0 = ymd(now), clock = now.toTimeString().slice(0, 5), out = {};
  for (let i = 0; i < b.days; i++) {
    const d = addDays(b.from, i), wd = parseDay(d).getDay(), taken = [...(wd === 2 ? ["14:00"] : wd === 4 ? ["13:30", "15:30"] : []), ...(demoTaken[d] || [])];
    out[d] = !wd || wd === 6 || d < t0 ? { closed: true } : wd === 5 || taken.length >= 3 ? { full: true }
      : { times: Object.fromEntries(Array.from({ length: 19 }, (_, n) => clockOf(810 + n * 10)).map((t) => [t, d === t0 && t <= clock ? "past" : taken.some((x) => Math.abs(minOf(x) - minOf(t)) < 30) ? "busy" : "open"])) };
  }
  return { ok: true, today: t0, minutes: 30, days: out };
}
async function loadDays(from) {
  const out = await call({ action: "kioskSlots", from, days: LOAD_DAYS });
  if (out.paused) throw Object.assign(new Error("지금은 태블릿 예약을 쉬고 있어요"), { code: "paused" });
  today = out.today; minutes = out.minutes;
  if (out.idle) idleMs = out.idle * 60 * 1000;
  Object.assign(days, out.days);
}
/* open 예약할 수 있음 / full 자리 없음 / closed 쉬는 날 / past 지난 날 */
function stateOf(date) {
  const d = days[date] || {};
  if (date < today) return "past";
  if (holiday(date) || d.closed) return "closed";
  if (d.times && Object.values(d.times).includes("open")) return "open";
  return d.times && date === today && Object.values(d.times).every((x) => x === "past") ? "past" : "full";
}

/* ---------- 화면 그리기 ----------
 * 글자를 아낌: 한 화면에 질문 하나, 도움말은 많아야 한 줄. 자세한 상태는 aria-label에만 */
const STAGES = ["날짜", "시간", "정보", "확인"];
function show(html, { back, stage = 0, home = true, top } = {}) {
  step++;
  clearTimeout(doneTimer);
  $k.innerHTML = `${DEMO ? `<div class="k-demo">연습 화면</div>` : ""}
    <div class="k-top">${back ? `<button id="back">← 뒤로</button>` : "<span></span>"}
      ${stage ? `<div class="k-steps" role="img" aria-label="${STAGES.length}단계 중 ${stage}단계, ${STAGES[stage - 1]}">${STAGES.map((_, i) => `<i class="${i < stage ? "on" : ""}"></i>`).join("")}</div>` : ""}
      ${home ? `<button id="home">처음으로</button>` : "<span></span>"}</div>
    <div class="k-body ${top ? "top" : ""}">${html}</div>`;
  if (back) on("back", back);
  if (home) on("home", start);
  window.scrollTo(0, 0);
}
const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
const warn = (note) => (note ? `<p class="k-warn" role="alert">${esc(note)}</p>` : "");
function wait(text) { show(`<div class="k-spin"></div><h1 role="status">${text}</h1>`, { home: false }); return step; }

/* 처음 화면. 적던 내용은 모두 지움 */
function start() {
  pick = {}; days = {}; month = "";
  if (!DEMO && !getKey()) return pairing();
  show(`<h1>디지털 e숲 교육</h1><button class="k-big k-start" id="go">예약하기</button>`, { home: false });
  on("go", begin);
}
/* 달력 한 장에 필요한 날짜 (1일이 있는 주의 월요일부터) */
const monthFrom = (m) => mondayOf(`${m}-01`);
const addMonth = (m, n) => { const [y, k] = m.split("-").map(Number); return ymd(new Date(y, k - 1 + n, 1)).slice(0, 7); };
const openIn = (m) => Object.keys(days).some((d) => d.startsWith(m) && stateOf(d) === "open");
async function begin() {
  const at = wait("잠시만 기다려 주세요");
  try {
    month = ymd(new Date()).slice(0, 7);
    await loadDays(monthFrom(month));
    // 월말이라 이번 달에 남은 자리가 없으면 다음 달부터 보여 줌
    if (!openIn(month)) { await loadDays(monthFrom(addMonth(month, 1))); if (openIn(addMonth(month, 1))) month = addMonth(month, 1); }
    if (at === step) chooseDay();
  } catch (e) { if (at === step) trouble(e, begin); }
}

/* 1. 날짜: 벽걸이 달력 모양. 주말은 예약을 받지 않으므로 월~금만, 다 지난 주는 빼서 크게 */
function chooseDay(note = "") {
  const [y, m] = month.split("-").map(Number), thisMonth = today.slice(0, 7);
  const label = { full: "예약 끝", closed: "쉬는 날", past: "지난 날", open: "예약 가능" };
  const cells = [];
  for (let w = monthFrom(month); w.slice(0, 7) <= month; w = addDays(w, 7)) {
    const week = [0, 1, 2, 3, 4].map((n) => addDays(w, n));
    if (week.some((d) => d.startsWith(month)) && week[4] >= today) cells.push(...week);
  }
  show(`<h1>날짜를 골라 주세요</h1>
    ${warn(note) || `<p class="k-sub">일주일에 한 번을 권해 드려요</p>`}
    <div class="k-month"><button id="prev" aria-label="이전 달" ${month <= thisMonth ? "disabled" : ""}>‹</button>
      <b>${y !== Number(today.slice(0, 4)) ? `${y}년 ` : ""}${m}월</b>
      <button id="next" aria-label="다음 달">›</button></div>
    <div class="k-cal">${["월", "화", "수", "목", "금"].map((x) => `<div class="k-wd">${x}</div>`).join("")}
      ${cells.map((d) => (d.startsWith(month)
        ? `<button class="k-day" data-day="${d}" aria-label="${dayText(d)} ${wdText(d)} ${label[stateOf(d)]}" ${stateOf(d) === "open" ? "" : "disabled"}>${Number(d.slice(8))}${d === today ? "<small>오늘</small>" : ""}</button>` : "<div></div>")).join("")}</div>`,
  { back: start, stage: 1 });
  on("prev", () => goMonth(-1));
  on("next", () => goMonth(1));
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => { pick.date = b.dataset.day; pick.id = ""; chooseTime(); }));
}
async function goMonth(n) {
  const to = addMonth(month, n);
  if (!days[`${to}-01`] || !days[`${to}-28`]) {
    const at = wait("잠시만 기다려 주세요");
    try { await loadDays(monthFrom(to)); } catch (e) { if (at === step) trouble(e, () => goMonth(n)); return; }
    if (at !== step) return;
  }
  month = to;
  chooseDay();
}

/* 2. 시간: 30분 단위 큰 버튼 */
const timesOf = (date) => (days[date] || {}).times || {};
const setTime = (t) => { pick.time = t; pick.id = ""; askName(); };
const chosen = (text) => `<p class="k-sel">${text}</p>`;
const tile = (attr, text, state) => `<button class="k-pick" ${attr} aria-label="${text} ${{ open: "예약 가능", busy: "예약 끝", past: "지난 시간" }[state]}" ${state === "open" ? "" : "disabled"}>${text}</button>`;
function chooseTime(note = "") {
  const times = Object.entries(timesOf(pick.date)), first = times.length ? minOf(times[0][0]) : 0;
  show(`${chosen(`${dayText(pick.date)} ${wdText(pick.date)}`)}
    <h1>시간을 골라 주세요</h1>
    ${warn(note)}
    <div class="k-grid">${times.filter(([t]) => (minOf(t) - first) % minutes === 0).map(([t, s]) => tile(`data-time="${t}"`, timeText(t), s)).join("")}
      <button class="k-pick own" id="own">다른 시간</button></div>
    <p class="k-sub">오전에는 응대가 어려워 오후에만 받아요</p>`,
  { back: () => chooseDay(), stage: 2 });
  document.querySelectorAll("[data-time]").forEach((b) => (b.onclick = () => setTime(b.dataset.time)));
  on("own", () => ownHour());
}
/* 다른 시간: 몇 시 → 몇 분 (10분 단위). 앞뒤 예약과 겹치는 시간은 시트가 busy로 알려 줘서 누를 수 없음 */
function ownHour() {
  const times = timesOf(pick.date), hours = [...new Set(Object.keys(times).map((t) => t.slice(0, 2)))];
  show(`${chosen(`${dayText(pick.date)} ${wdText(pick.date)}`)}
    <h1>몇 시에 오시겠어요?</h1>
    <div class="k-grid">${hours.map((h) => tile(`data-h="${h}"`, timeText(`${h}:00`), Object.keys(times).some((t) => t.startsWith(h) && times[t] === "open") ? "open" : "busy")).join("")}</div>`,
  { back: () => chooseTime(), stage: 2 });
  document.querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => ownMinute(b.dataset.h)));
}
function ownMinute(h) {
  const times = Object.entries(timesOf(pick.date)).filter(([t]) => t.startsWith(h));
  show(`${chosen(`${dayText(pick.date)} ${ampm(`${h}:00`)} ${timeText(`${h}:00`)}`)}
    <h1>몇 분에 오시겠어요?</h1>
    <div class="k-grid three">${times.map(([t, s]) => tile(`data-time="${t}"`, t.endsWith(":00") ? "정각" : `${t.slice(3)}분`, s)).join("")}</div>`,
  { back: ownHour, stage: 2 });
  document.querySelectorAll("[data-time]").forEach((b) => (b.onclick = () => setTime(b.dataset.time)));
}

/* 3. 정보: 성함 → 성별 */
const cleanName = (s) => s.normalize("NFC").replace(/\s+/g, " ").trim();
function askName(note = "") {
  show(`<h1>성함을 적어 주세요</h1>
    <div class="k-name"><input id="name" type="text" lang="ko" maxlength="20" autocomplete="off" autocorrect="off" spellcheck="false" aria-label="성함">
      <button class="k-big" id="next">다음</button></div>
    <p class="k-warn" id="msg" role="alert">${esc(note)}</p>
    <p class="k-sub">교육 예약에만 써요</p>`, { back: () => chooseTime(), stage: 3, top: true });
  const $n = document.getElementById("name");
  $n.value = pick.name || "";
  $n.focus();
  // 치는 동안에는 칸을 다시 그리지 않음 (한글이 자모로 끊기지 않게)
  $n.oninput = () => (document.getElementById("msg").textContent = "");
  const go = () => {
    const name = cleanName($n.value);
    if (!/^[가-힣a-zA-Z ]{2,20}$/.test(name)) return (document.getElementById("msg").textContent = name ? "성함을 다시 확인해 주세요" : "성함을 적어 주세요");
    pick.name = name; pick.id = "";
    askGender();
  };
  on("next", go);
  $n.onkeydown = (e) => { if (e.key === "Enter" && !e.isComposing) go(); };
}
function askGender() {
  show(`<h1>성별을 골라 주세요</h1>
    <div class="k-pair"><button class="k-pick tall" data-g="여">여성</button><button class="k-pick tall" data-g="남">남성</button></div>`, { back: () => askName(), stage: 3 });
  document.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => { pick.gender = b.dataset.g; pick.id = ""; confirmPick(); }));
}

/* 4. 확인 */
const card = (date, time) => `<div class="k-card"><b>${dayText(date)} ${wdText(date)}</b><b>${ampm(time)} ${timeText(time)}</b><span>${esc(pick.name)} 님 · ${pick.gender === "여" ? "여성" : "남성"}</span></div>`;
function confirmPick(note = "") {
  show(`<h1>이대로 예약할까요?</h1>
    ${warn(note)}
    ${card(pick.date, pick.time)}
    <div class="k-pair"><button class="k-big plain" id="no">다시 고르기</button><button class="k-big" id="yes">예약하기</button></div>
    <p class="k-sub">한 번에 ${minutes}분 이내로 도와드려요</p>`, { back: () => askGender(), stage: 4 });
  on("no", () => chooseDay());
  on("yes", book);
}
/* 답을 못 받고 다시 눌러도 같은 id라서 두 번 예약되지 않음 (내용을 고치면 id를 새로 만듦) */
async function book() {
  if (!pick.id) pick.id = `k_${Date.now().toString(36)}${[...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
  const { id, date, time, name, gender } = pick;
  const at = wait("예약하는 중이에요");
  try {
    const out = await call({ action: "kioskBook", id, date, time, name, gender });
    if (at === step) done(out);
  } catch (e) {
    if (at !== step) return;
    if (e.code === "name") return askName(e.message);
    if (e.code === "net") return confirmPick("연결이 끊겼어요. '예약하기'를 한 번 더 눌러 주세요");
    if (e.code !== "taken" && e.code !== "dup") return trouble(e, book);
    // 그사이 예약표가 바뀜 → 새로 받아서 다시 고르게
    try { await loadDays(monthFrom(month)); } catch (err) { if (at === step) trouble(err, begin); return; }
    if (at !== step) return;
    if (e.code === "dup") return chooseDay(e.message);
    if (stateOf(date) === "open") chooseTime(e.message); else chooseDay(e.message);
  }
}
function done(out) {
  show(`<div class="k-check" aria-hidden="true">✓</div>
    <h1 role="status">예약이 확정됐어요</h1>
    ${card(out.date, out.time)}
    <button class="k-big" id="end">확인</button>
    <p class="k-sub">바꾸실 때는 선생님께 말씀해 주세요</p>`, { home: false });
  on("end", start);
  doneTimer = setTimeout(start, DONE_MS);
}

/* 문제가 생겼을 때 */
function trouble(e, retry) {
  if (e.code === "kiosk") { localStorage.removeItem(KEY_STORE); return pairing("태블릿 연결이 끊겼어요. 다시 연결해 주세요"); }
  show(`<h1>${esc(e.message)}</h1>
    <p class="k-sub">선생님께 말씀해 주세요</p>
    ${e.code === "paused" ? "" : `<button class="k-big" id="again">다시 하기</button>`}`);
  on("again", retry);
}

/* ---------- 태블릿 연결 (선생님이 처음 한 번) ---------- */
function pairing(note = "") {
  show(`<h1>예약 태블릿 연결</h1>
    <p class="k-sub">선생님이 처음 한 번만 해요. 관리자 페이지 → ⚙️ 설정 → <b>예약 태블릿</b>에서<br>연결 번호를 만들어 여기에 넣어 주세요.</p>
    <div class="k-name"><input id="code" type="text" inputmode="numeric" maxlength="6" autocomplete="off" aria-label="연결 번호 6자리" placeholder="숫자 6자리"><button class="k-big" id="link">연결</button></div>
    <p class="k-warn" id="msg" role="alert">${esc(note)}</p>
    <button class="k-link" id="demo">연결하지 않고 연습 화면 보기</button>`, { home: false, top: true });
  on("demo", () => { location.search = "?demo=1"; });
  const $c = document.getElementById("code"), $b = document.getElementById("link"), $m = document.getElementById("msg");
  const go = async () => {
    const pair = $c.value.replace(/\D/g, "");
    if (pair.length !== 6) return ($m.textContent = "숫자 6자리를 넣어 주세요");
    $b.disabled = true; $m.textContent = "연결하는 중…";
    try {
      const out = await call({ action: "kioskPair", pair });
      localStorage.setItem(KEY_STORE, out.key);
      start();
    } catch (e) {
      $m.textContent = e.code === "login" ? "시트의 Code.gs가 예전 버전이에요. 새 Code.gs를 붙여 넣고 새 버전으로 배포해 주세요" : e.message;
      $b.disabled = false;
    }
  };
  $b.onclick = go;
  $c.onkeydown = (e) => { if (e.key === "Enter") go(); };
}

/* ---------- 자리를 비우셨을 때: 적던 내용을 지우고 처음으로 ---------- */
let touchedAt = Date.now();
["pointerdown", "keydown", "input"].forEach((ev) => document.addEventListener(ev, () => { touchedAt = Date.now(); }, true));
const onStart = () => !!document.getElementById("go");
setInterval(() => {
  const quiet = Date.now() - touchedAt, $ask = document.querySelector(".k-ask");
  if (onStart()) {
    if (Date.now() - openedAt > RELOAD_MS && quiet > 60 * 1000 && navigator.onLine) location.reload();
    return;
  }
  // 기다리는 중 · 확정 화면 · 연결 화면은 묻지 않음
  if (!document.getElementById("home")) { if ($ask) $ask.remove(); return; }
  if (quiet > idleMs) { if ($ask) $ask.remove(); return start(); }
  if (quiet > idleMs - IDLE_ASK_MS && !$ask) {
    if (document.activeElement) document.activeElement.blur();
    document.body.insertAdjacentHTML("beforeend", `<div class="k-ask" role="alertdialog" aria-label="계속하시겠어요?"><div><h1>계속하시겠어요?</h1><button class="k-big" id="stay">계속하기</button><button class="k-big plain" id="leave">그만하기</button></div></div>`);
    on("stay", () => document.querySelector(".k-ask").remove());
    on("leave", () => { document.querySelector(".k-ask").remove(); start(); });
  }
}, 1000);

/* 길게 눌러 메뉴가 뜨지 않게, 화면이 꺼지지 않게 */
document.addEventListener("contextmenu", (e) => e.preventDefault());
const keepAwake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request("screen").catch(() => {}); };
document.addEventListener("visibilitychange", keepAwake);
keepAwake();
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("../sw.js").catch(() => {});

start();
