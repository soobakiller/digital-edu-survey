/* =========================================================
 * 선생님 화면 (PIN 잠금) — 앱을 열면 바로 여기
 * 원칙: 누가 봐도 바로 쓸 수 있게 — 찾기 → 체크 → 저장
 *  - 위 메뉴: 어르신 / 설문 / 예약표 / 교육 내용 / 설정
 *  - 홈: 이름 검색 + 목록
 *  - 어르신: 다음 수업 / 진행표(체크) / 방문 기록
 *  - 오늘 수업: 주차 고르기 → 배운 내용 체크 → 메모 → 저장
 * ========================================================= */

const PIN_KEY = "digital_edu_staff_pin";
let staffUnlocked = false;

/* PIN은 화면 잠금용. 기기에 확인값(해시)으로 저장하고,
 * 구글 시트가 연결돼 있으면 시트(스크립트 속성)와 맞춰서 모든 기기가 같은 PIN을 씀 — 더 최근에 바꾼 것이 이김 */
const pinHash = (p) => { let h = 5381; for (const c of "edu:" + p) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return String(h >>> 0); };
const PIN_META_KEY = "digital_edu_staff_pin_meta";      // { updatedAt, synced }
const PIN_OLD_SCRIPT_KEY = "digital_edu_pin_old_script"; // 시트의 Code.gs가 공용 PIN을 모르는 예전 버전이면 "1"
const pinMeta = () => { try { return JSON.parse(localStorage.getItem(PIN_META_KEY)) || null; } catch { return null; } };
function setPin(hash, updatedAt, synced) {
  localStorage.setItem(PIN_KEY, hash);
  localStorage.setItem(PIN_META_KEY, JSON.stringify({ updatedAt, synced }));
}
async function sendPin(hash, updatedAt) {
  try {
    await sheetPost({ action: "savePin", hash, updatedAt });
  } catch (e) {
    if (/알 수 없는 요청/.test(e.message)) { localStorage.setItem(PIN_OLD_SCRIPT_KEY, "1"); return false; }
    throw e;
  }
  const m = pinMeta();
  if (m && m.updatedAt === updatedAt) setPin(hash, updatedAt, true);
  return true;
}
/* 시트의 공용 PIN과 맞추기. remote: 시트 값 (null = 아직 없음, undefined = 예전 Code.gs)
 * 결과: "adopted"(시트 PIN으로 바뀜) | "sent"(이 기기 PIN을 시트로 보냄) | "old" | "" */
async function syncPin(remote) {
  if (remote === undefined) { localStorage.setItem(PIN_OLD_SCRIPT_KEY, "1"); return "old"; }
  localStorage.removeItem(PIN_OLD_SCRIPT_KEY);
  const local = localStorage.getItem(PIN_KEY), meta = pinMeta();
  if (remote && remote.hash && (!meta || String(remote.updatedAt) > String(meta.updatedAt || ""))) {
    setPin(String(remote.hash), String(remote.updatedAt), true);
    return local === String(remote.hash) ? "" : "adopted";
  }
  if (local && (!remote || !meta || !meta.synced)) {
    const at = (meta && meta.updatedAt) || nowIso();
    if (!meta) setPin(local, at, false);
    return (await sendPin(local, at)) ? "sent" : "old";
  }
  return "";
}
/* 잠금 화면에서: 다른 기기에서 PIN을 바꿨으면 미리 받아 둠 */
async function refreshPin() {
  if (!sheetEnabled() || !navigator.onLine) return "";
  try { return await syncPin((await sheetGet({ action: "pin" })).pin); } catch { return ""; }
}

function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.className = "show";
  clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.className = ""), 2400);
}

/* 날짜 표시: 12/2, 오늘·어제·N일 전 */
const md = (s) => { if (!s) return ""; const [, m, d] = s.slice(0, 10).split("-"); return `${+m}/${+d}`; };
function ago(s) {
  if (!s) return "";
  const [y, m, d] = s.slice(0, 10).split("-").map(Number);
  const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(y, m - 1, d)) / 86400000);
  return n <= 0 ? "오늘" : n === 1 ? "어제" : n < 100 ? `${n}일 전` : md(s);
}
const sessionText = (s, c) => c.checked
  ? [...c.checked.map((k) => itemTitle(s, k)), ...(c.unchecked || []).map((k) => `(체크 취소) ${itemTitle(s, k)}`),
     ...(c.hard || []).map((k) => `😓 ${itemTitle(s, k)}`)].join(", ")
  : (c.modules || []).map((m) => (MODULE_BY_ID[m] || { title: m }).title).join(", ");   // 예전 기록

/* =========================================================
 * 위 메뉴 (모든 화면 공통)
 * ========================================================= */
const NAV = [
  ["home", "👥 어르신 · 설문", () => renderStaffHome(), "👥 어르신"],
  ["edu", "🎓 교육 · 예약", () => openEdu(), "🎓 교육"],
  ["visits", "📋 방문 기록", () => renderVisits(), "📋 방문"],
  ["settings", "⚙️ 설정", () => renderStaffSettings(), "⚙️"],
];   // 4번째 = 좁은 화면(휴대폰)에서 보이는 짧은 이름
/* 🎓 교육 · 예약 안의 작은 탭 */
const EDU_SUBS = [
  ["schedule", "📅 예약표", () => renderSchedule()],
  ["stats", "📊 통계", () => renderStats()],
  ["curriculum", "📚 교육 내용", () => renderCurriculum()],
];
const NAV_PARENT = { survey: "home", schedule: "edu", stats: "edu", curriculum: "edu" };
let eduSub = "schedule";                 // 교육 · 예약을 누르면 마지막에 보던 작은 탭으로
function openEdu() { (EDU_SUBS.find(([k]) => k === eduSub) || EDU_SUBS[0])[2](); }
const surveyInProgress = () => !!(survey && (survey.name || Object.keys(survey.answers).length));

function staffNav(active) {
  const top = NAV_PARENT[active] || active;
  if (top === "edu") eduSub = active;
  const dot = (k) => (k === "home" && active !== "survey" && surveyInProgress() ? ` <i class="s-dot" title="작성 중인 설문"></i>` : "");
  return `<nav class="s-nav">${NAV.map(([k, label, , short]) => `<button class="${k === top ? "on" : ""}" data-nav="${k}" title="${label}"><span class="nl">${label}</span><span class="ns">${short}</span>${dot(k)}</button>`).join("")}
    <button class="s-lock" data-nav="lock" title="잠그기">🔒</button></nav>
    ${top === "edu" ? `<nav class="s-subnav">${EDU_SUBS.map(([k, label]) => `<button class="${k === active ? "on" : ""}" data-sub="${k}">${label}</button>`).join("")}</nav>` : ""}`;
}
function bindNav() {
  document.querySelectorAll("[data-nav]").forEach((b) => (b.onclick = () => {
    if (b.dataset.nav === "lock") return lockStaff();
    NAV.find(([k]) => k === b.dataset.nav)[2]();
  }));
  document.querySelectorAll("[data-sub]").forEach((b) => (b.onclick = () => EDU_SUBS.find(([k]) => k === b.dataset.sub)[2]()));
}

/* =========================================================
 * PIN
 * ========================================================= */
function openStaff() {
  stopSpeak();
  if (staffUnlocked) return renderStaffHome();
  const hasPin = !!localStorage.getItem(PIN_KEY);
  $app.innerHTML = `
    <section class="staff s-pin">
      <h1>🌳 디지털 e숲</h1>
      <p class="s-pin-sub">관리자 페이지</p>
      <p>${hasPin ? "PIN 번호" : "이 기기에서 쓸 PIN 번호를 정하세요 (숫자 4~6자리)"}</p>
      <input id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="PIN">
      ${hasPin ? "" : `<input id="pin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="한 번 더">`}
      <p class="s-msg" id="pin-msg"></p>
      <button class="s-btn primary" id="ok">들어가기</button>
      ${hasPin ? `<button class="s-link" id="forgot">PIN을 잊었어요</button>` : ""}
    </section>`;
  const $forgot = document.getElementById("forgot");
  if ($forgot) $forgot.onclick = renderPinReset;
  const $pin = document.getElementById("pin");
  $pin.focus();
  const msg = (t) => (document.getElementById("pin-msg").textContent = t);
  if (hasPin) refreshPin();   // 다른 기기에서 바꾼 PIN을 미리 받아 둠 (안 되면 그냥 이 기기 PIN으로)
  const submit = async () => {
    const p = $pin.value.trim();
    if (!/^\d{4,6}$/.test(p)) return msg("숫자 4~6자리");
    if (hasPin) {
      if (pinHash(p) !== localStorage.getItem(PIN_KEY) && sheetEnabled()) {
        msg("확인하는 중…");
        await refreshPin();          // 방금 다른 기기에서 바꿨을 수도 있음
      }
      if (pinHash(p) !== localStorage.getItem(PIN_KEY)) { $pin.value = ""; return msg("PIN이 달라요"); }
    } else {
      if (p !== document.getElementById("pin2").value.trim()) return msg("두 번 입력한 PIN이 달라요");
      localStorage.setItem(PIN_KEY, pinHash(p));
    }
    staffUnlocked = true;
    renderStaffHome();
    if (sheetEnabled()) syncNow().then(afterSync);
  };
  document.getElementById("ok").onclick = submit;
  $pin.onkeydown = (e) => { if (e.key === "Enter") submit(); };
  const $p2 = document.getElementById("pin2");
  if ($p2) $p2.onkeydown = (e) => { if (e.key === "Enter") submit(); };
}

/* PIN을 잊었을 때: 구글 시트 비밀값(TOKEN)을 아는 사람이 새 PIN을 정함 → 모든 기기에 적용 */
function renderPinReset() {
  const on = sheetEnabled();
  $app.innerHTML = `
    <section class="staff s-pin">
      <h1>🔑 PIN 새로 정하기</h1>
      ${on ? `<p>구글 시트 연결에 쓰는 <b>비밀값</b>(Apps Script의 TOKEN)을 넣으면 새 PIN을 정할 수 있어요. 새 PIN은 시트에 연결된 모든 기기에 적용돼요.</p>
      <input id="rs-token" type="password" autocomplete="off" placeholder="시트 비밀값">
      <input id="rs-pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="새 PIN (숫자 4~6자리)">
      <input id="rs-pin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="새 PIN 한 번 더">
      <p class="s-msg" id="rs-msg"></p>
      <button class="s-btn primary" id="rs-ok">새 PIN으로 바꾸기</button>`
      : `<p>이 기기는 구글 시트에 연결돼 있지 않아서 여기서 PIN을 되살릴 수 없어요. 앱을 고치는 담당자에게 알려 주세요 (유지보수_안내.md의 "PIN만 초기화").</p>`}
      <button class="s-link" id="rs-back">← 돌아가기</button>
    </section>`;
  document.getElementById("rs-back").onclick = openStaff;
  if (!on) return;
  const msg = (t) => (document.getElementById("rs-msg").textContent = t);
  const val = (id) => document.getElementById(id).value.trim();
  document.getElementById("rs-ok").onclick = async () => {
    if (val("rs-token") !== loadSheetSettings().token) return msg("⚠ 비밀값이 맞지 않아요");
    const p = val("rs-pin");
    if (!/^\d{4,6}$/.test(p)) return msg("⚠ 새 PIN은 숫자 4~6자리");
    if (p !== val("rs-pin2")) return msg("⚠ 새 PIN 두 번이 서로 달라요");
    const at = nowIso();
    setPin(pinHash(p), at, false);
    msg("바꾸는 중…");
    let note = "";
    try { if (!(await sendPin(pinHash(p), at))) note = " (시트의 Code.gs가 예전 버전이라 이 기기만)"; }
    catch { note = " (인터넷이 연결되면 다른 기기에도 알려요)"; }
    toast("새 PIN으로 바꿨어요" + note);
    staffUnlocked = true;
    renderStaffHome();
  };
}

function lockStaff() { staffUnlocked = false; openStaff(); }

/* 동기화가 끝나면 보고 있던 화면을 새로 그림 (입력 중인 화면은 그대로) */
function afterSync(r) {
  if (r && r.error) toast(`⚠ 시트 동기화 실패: ${r.error}`);
  else if (r && r.pin === "adopted") toast("🔑 관리자 PIN이 다른 기기에서 정한 PIN으로 바뀌었어요");
  const v = document.querySelector("[data-view]");
  if (!v) return;
  if (v.dataset.view === "home") renderStaffHome(document.getElementById("q").value);
  if (v.dataset.view === "student") renderStudent(v.dataset.id);
  if (v.dataset.view === "curriculum" && !document.getElementById("edit")) renderCurriculum();
  if (v.dataset.view === "schedule" && document.activeElement?.id !== "sq") renderSchedule();
  if (v.dataset.view === "visits" && document.activeElement?.id !== "vq") renderVisits();
  if (v.dataset.view === "stats") renderStats();
}

/* =========================================================
 * 홈: 어르신 찾기 (수강중 / 수강완료 탭)
 * ========================================================= */
let homeTab = "ing";
function renderStaffHome(query = "") {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const n = sheetEnabled() ? pendingCount() : 0;
  $app.innerHTML = `
    <section class="staff" data-view="home">
      ${staffNav("home")}
      <div class="s-bar">
        <input id="q" type="search" autocomplete="off" placeholder="🔍 이름 또는 태어난 해" value="${esc(query)}">
        <button class="s-btn primary" id="new">＋ 새 어르신 설문</button>
      </div>
      ${surveyInProgress() ? `<div class="s-resume">📝 작성 중인 설문이 있어요${survey.name ? ` — <b>${esc(survey.name)}</b>` : ""} <button class="s-btn primary" id="resume">이어서 하기</button></div>` : ""}
      ${sheetEnabled() ? `<div class="s-sync">${n ? `시트로 보낼 기록 ${n}건` : "시트와 맞춰져 있어요"} <button class="s-link" id="sync">🔄 동기화</button></div>` : ""}
      <div class="s-tabs" id="tabs"></div>
      <div class="s-list" id="list"></div>
    </section>`;
  const $q = document.getElementById("q");
  const draw = () => {
    const all = searchStudents($q.value).map((s) => ({ s, p: progressOf(s) }));
    const groups = { ing: all.filter((x) => !x.p.finished), done: all.filter((x) => x.p.finished) };
    document.getElementById("tabs").innerHTML = `
      <button class="${homeTab === "ing" ? "on" : ""}" data-tab="ing">수강중 <b>${groups.ing.length}</b></button>
      <button class="${homeTab === "done" ? "on" : ""}" data-tab="done">수강완료 <b>${groups.done.length}</b></button>`;
    document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { homeTab = b.dataset.tab; draw(); }));
    const list = groups[homeTab];
    document.getElementById("list").innerHTML = list.length ? list.map(({ s, p }) => {
      const last = lastVisitOf(s);
      const advN = p.adv.filter((x) => x.done).length;
      return `<button class="s-row" data-id="${s.id}">
        <span class="nm">${esc(s.name)} <small>${esc(s.birthYear || "")}</small>${s.test ? ` <i class="s-test">테스트</i>` : ""}</span>
        <span class="wk">${p.finished ? (advN ? `심화 ${advN}` : "수료") : `${p.current}주차`}</span>
        <span class="lv">${last ? ago(last) : "수업 전"}</span>
      </button>`;
    }).join("") : `<div class="s-empty">${$q.value
      ? (groups[homeTab === "ing" ? "done" : "ing"].length ? `이 탭에는 없어요 — ${homeTab === "ing" ? "수강완료" : "수강중"} 탭을 보세요` : "찾는 분이 없어요")
      : homeTab === "ing" ? "수강중인 분이 없어요 — ＋ 새 어르신으로 설문을 시작하세요" : "아직 수료한 분이 없어요"}</div>`;
    document.querySelectorAll(".s-row").forEach((b) => (b.onclick = () => renderStudent(b.dataset.id)));
  };
  $q.oninput = draw;
  $q.onkeydown = (e) => { if (e.key === "Enter") { const first = document.querySelector(".s-row"); if (first) first.click(); } };
  draw();
  if (!query) $q.focus();

  document.getElementById("new").onclick = () => renderSurvey({});
  const $r = document.getElementById("resume");
  if ($r) $r.onclick = () => renderSurvey();
  bindNav();
  const $s = document.getElementById("sync");
  if ($s) $s.onclick = async () => { $s.disabled = true; $s.textContent = "동기화 중…"; afterSync(await syncNow()); };
}

/* =========================================================
 * 어르신 한 분: 다음 수업 / 진행표(보기만) / 방문 기록
 * 체크는 '오늘 수업 기록'에서만 → 진행표에 자동 반영
 * ========================================================= */
const weekLabel = (w) => (w === 0 ? "심화" : `${w}주차`);

function renderStudent(id) {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const s = getStudent(id);
  if (!s) return renderStaffHome();
  const p = progressOf(s);
  const next = nextTodoOf(s);
  const last = lastVisitOf(s);
  const lastMemo = p.sessions.find((c) => (c.memo || "").trim());
  const advDone = p.adv.filter((x) => x.done);
  const booked = upcomingBookingsOf(s);
  const mark = (x) => `<span class="s-mark ${x.done ? "on" : ""}">${x.done ? "✓" : ""}</span>`;
  const hardKeys = new Set(p.sessions.flatMap((c) => c.hard || []));
  const hardTag = (x) => (hardKeys.has(x.key) ? ` <i class="s-hardtag" title="어려워하심">😓</i>` : "");

  $app.innerHTML = `
    <section class="staff" data-view="student" data-id="${s.id}">
      ${staffNav("home")}
      <div class="s-head">
        <button class="s-icon" id="back" title="목록">←</button>
        <h1>${esc(s.name)} <small>${esc(s.birthYear || "")}</small></h1>
        ${p.finished ? `<span class="s-badge">수강완료</span>` : ""}
        <span class="s-sub">방문 ${p.sessions.length}회${last ? ` · 마지막 ${ago(last)}` : ""}</span>
      </div>
      ${s.test ? `<div class="s-testnote">테스트 어르신 — ${esc(s.story || "")}</div>` : ""}

      <div class="s-next">
        <div class="lbl">다음 수업</div>
        <div class="txt">${p.finished ? `<b>6주 과정 수료</b> · 원하시면 심화 교육` : `<b>${p.current}주차</b> ${next.items.map((x) => esc(x.title)).join(", ")}`}</div>
        ${lastMemo ? `<div class="memo">📝 ${md(lastMemo.date)} ${esc(lastMemo.memo)}</div>` : ""}
        ${booked.length ? `<div class="memo">📅 다음 예약 ${booked.slice(0, 3).map((b) => `<button class="s-link" data-day="${b.date}">${dayLabel(b.date)} ${fmtTime(b.time)}</button>`).join(" ")}</div>` : ""}
      </div>
      <button class="s-btn primary wide" id="log">✏️ 오늘 수업 기록</button>

      <h2>진행표 <small>${p.checked}/${p.total}</small></h2>
      <div class="s-weeks">${p.weeks.map((w) => `
        <div class="s-week ${w.no === p.current ? "cur" : ""}">
          <div class="wh">${w.no}주차</div>
          <div>${w.items.map((x) => `<div class="s-check">${mark(x)}<span>${esc(x.title)}${hardTag(x)}</span>${x.date ? `<small>${md(x.date)}</small>` : ""}</div>`).join("")}</div>
        </div>`).join("")}
        ${advDone.length ? `<div class="s-week adv"><div class="wh">심화</div><div>${advDone.map((x) => `<div class="s-check">${mark(x)}<span>${esc(x.title)}</span><small>${md(x.date)}</small></div>`).join("")}</div></div>` : ""}
      </div>

      <h2>방문 기록</h2>
      ${p.sessions.length ? `<ul class="s-log">${p.sessions.map((c) => `
        <li><b>${md(c.date)}</b> <span class="wk">${weekLabel(c.week)}</span> ${esc(sessionText(s, c)) || "—"}${c.memo ? `<div class="memo">${esc(c.memo)}</div>` : ""}</li>`).join("")}
      </ul>` : `<div class="s-empty">아직 없어요</div>`}

      <div class="s-foot">
        <button class="s-link" id="plan">설문 결과 보기·인쇄</button>
        <button class="s-link" id="resurvey">다시 설문하기</button>
      </div>
    </section>`;

  bindNav();
  document.getElementById("back").onclick = () => renderStaffHome();
  document.getElementById("log").onclick = () => renderSessionForm(s.id);
  document.querySelectorAll("[data-day]").forEach((b) => (b.onclick = () => renderDay(b.dataset.day)));
  document.getElementById("plan").onclick = () => renderResult(getStudent(s.id), {});
  document.getElementById("resurvey").onclick = () => {
    renderSurvey({ name: s.consent ? s.name : "", birthYear: s.birthYear || "", consent: s.consent ? true : null, existingId: s.id });
  };
  window.scrollTo(0, 0);
}

/* =========================================================
 * 오늘 수업 기록: 주차(또는 심화) → 체크 → 메모 → 저장
 * 이미 체크된 것을 풀면 '체크 취소'로 기록되고 진행표에서도 빠짐
 * ========================================================= */
function renderSessionForm(id) {
  const s = getStudent(id);
  const p = progressOf(s);
  const before = new Set([...p.weeks.flatMap((w) => w.items), ...p.adv].filter((x) => x.done).map((x) => x.key));
  const dateOf = Object.fromEntries([...p.weeks.flatMap((w) => w.items), ...p.adv].map((x) => [x.key, x.date]));
  const f = { date: todayStr(), week: p.finished ? 0 : p.current, on: new Set(before), hard: new Set(), memo: "" };

  const row = (x) => `
    <div class="s-row">
      <label class="s-item">
        <input type="checkbox" data-k="${x.key}" ${f.on.has(x.key) ? "checked" : ""}>
        <span>${esc(x.title)}${x.caution ? ` <i class="s-warn">⚠ 선생님 판단</i><em class="s-caution">${esc(x.caution)}</em>` : ""}</span>
        ${before.has(x.key) ? `<small>${md(dateOf[x.key])}</small>` : ""}
      </label>
      <button type="button" class="s-hard ${f.hard.has(x.key) ? "on" : ""}" data-h="${x.key}" title="어려워하셨으면 눌러 주세요">😓<span> 어려워하심</span></button>
    </div>`;

  const draw = () => {
    let body;
    if (f.week === 0) {
      const groups = [...new Set(p.adv.map((a) => a.group))];
      body = groups.map((g) => `<div class="s-group">${esc(g)}</div><div class="s-items">${p.adv.filter((x) => x.group === g).map(row).join("")}</div>`).join("");
    } else {
      body = `<div class="s-items">${p.weeks[f.week - 1].items.map(row).join("")}</div>`;
    }
    $app.innerHTML = `
      <section class="staff" data-view="form">
        <div class="s-head">
          <button class="s-icon" id="cancel" title="취소">←</button>
          <h1>${esc(s.name)} <small>오늘 수업</small></h1>
          <input id="date" type="date" value="${f.date}">
        </div>

        <div class="s-weekbtns">${p.weeks.map((x) => `
          <button class="${x.no === f.week ? "on" : ""} ${x.complete ? "done" : ""}" data-w="${x.no}">${x.no}주차${x.complete ? " ✓" : ""}</button>`).join("")}
          <button class="adv ${f.week === 0 ? "on" : ""}" data-w="0">심화</button>
        </div>

        <div class="s-label">배운 내용 체크 <small class="s-hint">어려워하신 항목은 😓를 눌러 주세요 → 📊 통계에 자동으로 모여요</small></div>
        ${body}

        <div class="s-label">메모</div>
        <textarea id="memo" placeholder="${f.week === 0 ? "목록에 없는 것을 배웠으면 여기에 적어주세요" : "추가로 배운 것, 특이사항 (비밀번호·인증번호·계좌는 적지 마세요)"}">${esc(f.memo)}</textarea>

        <p class="s-msg" id="msg"></p>
        <button class="s-btn primary wide" id="save">저장</button>
      </section>`;

    const keep = () => { f.date = document.getElementById("date").value; f.memo = document.getElementById("memo").value; };
    document.querySelectorAll("[data-w]").forEach((b) => (b.onclick = () => { keep(); f.week = +b.dataset.w; draw(); }));
    document.querySelectorAll("[data-k]").forEach((b) => (b.onchange = () => { b.checked ? f.on.add(b.dataset.k) : f.on.delete(b.dataset.k); }));
    document.querySelectorAll("[data-h]").forEach((b) => (b.onclick = () => {
      const k = b.dataset.h;
      f.hard.has(k) ? f.hard.delete(k) : f.hard.add(k);
      b.classList.toggle("on", f.hard.has(k));
    }));
    document.getElementById("cancel").onclick = () => renderStudent(s.id);
    document.getElementById("save").onclick = () => {
      keep();
      const checked = [...f.on].filter((k) => !before.has(k));
      const unchecked = [...before].filter((k) => !f.on.has(k));
      const msg = (t) => (document.getElementById("msg").textContent = t);
      if (!f.date) return msg("날짜를 넣어주세요");
      const hard = [...f.hard];
      if (!checked.length && !unchecked.length && !hard.length && !f.memo.trim()) return msg("배운 내용을 체크하거나 메모를 남겨주세요");
      if (unchecked.length && !confirm(`이미 체크된 ${unchecked.length}개를 체크 취소할까요?\n${unchecked.map((k) => "· " + itemTitle(s, k)).join("\n")}`)) return;
      // 기록할 주차: 체크한 주차 중 가장 앞 / 심화만 했으면 0
      const weeks = [...checked, ...unchecked].filter((k) => k.startsWith("w")).map((k) => +/^w(\d+):/.exec(k)[1]);
      const week = weeks.length ? Math.min(...weeks) : [...checked, ...unchecked].length ? 0 : f.week;
      const c = addSession({ studentId: s.id, date: f.date, week, checked, unchecked, ...(hard.length ? { hard } : {}), memo: f.memo.trim() });
      const av = autoVisitFromLesson(getStudent(s.id), c);     // 📋 방문 기록도 자동으로 (이미 있으면 그대로)
      const nowDone = progressOf(getStudent(s.id)).finished;
      toast((!p.finished && nowDone ? "🎉 6주 과정을 모두 마쳤어요 — 수강완료로 옮겼어요" : "저장했어요") + (av ? " · 방문 기록도 남겼어요" : ""));
      renderStudent(s.id);
      if (sheetEnabled()) syncNow().then(afterSync);
    };
  };
  draw();
  window.scrollTo(0, 0);
}

/* =========================================================
 * 📚 교육 내용: 기초·심화 목록 보기 / 고치기 / 추가 / 지우기(숨기기)
 * ========================================================= */
let curTab = "basic";
function renderCurriculum(openId = null) {
  if (!staffUnlocked) return openStaff();
  const basic = curTab === "basic";
  const list = basic ? MODULES : ADVANCED;
  const shown = list.filter((x) => !x.hidden);
  const hidden = list.filter((x) => x.hidden);
  const added = new Set([...loadCurriculum().added.basic, ...loadCurriculum().added.adv].map((x) => x.id));
  const groupOf = (x) => (basic ? AREA_NAMES[x.area] || x.area : x.group);
  const groups = [...new Set(shown.map(groupOf))];
  const advGroups = [...new Set(ADVANCED.map((a) => a.group))];

  const form = (x) => {
    const isNew = !x.id;
    const lock = basic && !isNew ? lockedReason(x.id) : "";
    const canMeta = basic && (isNew || added.has(x.id));      // 영역·선수는 새로 추가한 기초 항목만
    const prereqOpts = MODULES.filter((m) => !m.hidden && m.id !== x.id)
      .map((m) => `<option value="${m.id}" ${(x.prereq || ["A1"])[0] === m.id ? "selected" : ""}>${esc(m.title)}</option>`).join("");
    return `<div class="s-edit" id="edit">
      <label>제목<input id="f-title" type="text" value="${esc(x.title || "")}"></label>
      <label>배우는 것<input id="f-goal" type="text" value="${esc(x.goal || "")}"></label>
      ${basic ? `
        <label>집에서 해볼 것 <small>어르신 결과지에 인쇄</small><input id="f-homework" type="text" value="${esc(x.homework || "")}"></label>
        <label>6주차 미션 문장<input id="f-mission" type="text" value="${esc(x.mission || "")}"></label>
        <div class="s-edit-row">
          <label>시간(분)<input id="f-minutes" type="number" min="5" max="20" step="5" value="${x.minutes || 15}"></label>
          ${canMeta ? `
          <label>영역<select id="f-area">${Object.entries(AREA_NAMES).map(([k, v]) => `<option value="${k}" ${x.area === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
          <label>먼저 배울 것<select id="f-prereq"><option value="">없음</option>${prereqOpts}</select></label>` : ""}
        </div>` : `
        <label>묶음<input id="f-group" type="text" list="groups" value="${esc(x.group || advGroups[0])}"><datalist id="groups">${advGroups.map((g) => `<option value="${esc(g)}">`).join("")}</datalist></label>
        <label>⚠ 선생님 판단 문구 <small>돈·인증·개인정보가 걸리면 적어 주세요. 비우면 표시 안 함</small><textarea id="f-caution" rows="2">${esc(x.caution || "")}</textarea></label>`}
      <p class="s-msg" id="f-msg"></p>
      <div class="s-row-btns">
        <button class="s-btn primary" id="f-save">${isNew ? "추가" : "저장"}</button>
        <button class="s-btn" id="f-cancel">취소</button>
        ${isNew ? "" : lock ? `<span class="s-sub">🔒 지울 수 없음 — ${esc(lock)}</span>` : `<button class="s-btn danger" id="f-del">지우기</button>`}
      </div>
    </div>`;
  };

  const row = (x) => `
    <div class="s-cur ${openId === x.id ? "open" : ""}">
      <button class="s-cur-row" data-id="${x.id}">
        <span><b>${esc(x.title)}</b>${x.caution ? ` <i class="s-warn">⚠ 판단</i>` : ""}${added.has(x.id) ? ` <i class="s-test">추가함</i>` : ""}
          <small>${esc(x.goal || "")}</small></span>
        <span class="s-sub">${basic ? `${x.minutes}분` : ""}</span>
      </button>
      ${openId === x.id ? form(x) : ""}
    </div>`;

  $app.innerHTML = `
    <section class="staff" data-view="curriculum">
      ${staffNav("curriculum")}
      <div class="s-head">
        <h1>교육 내용</h1>
        <button class="s-btn primary" id="add" style="margin-left:auto">＋ 추가</button>
      </div>
      <div class="s-tabs">
        <button class="${basic ? "on" : ""}" data-t="basic">기초 <b>${MODULES.filter((x) => !x.hidden).length}</b></button>
        <button class="${!basic ? "on" : ""}" data-t="adv">심화 <b>${ADVANCED.filter((x) => !x.hidden).length}</b></button>
      </div>
      <p class="s-sub s-hint">${basic
        ? "설문 결과로 6주 시간표를 짤 때 쓰는 목록이에요. 고친 내용은 기존 기록에도 바로 보이고, 추가·삭제는 <b>새로 설문하는 분</b>부터 적용돼요."
        : "수강완료한 분의 '심화' 체크 목록이에요. 지워도 이미 배운 분의 기록에는 남아요."}</p>
      ${openId === "new" ? `<div class="s-cur open">${form(basic ? { area: "I", prereq: ["A1"], minutes: 15 } : {})}</div>` : ""}
      ${groups.map((g) => `<div class="s-group">${esc(g)}</div><div class="s-curlist">${shown.filter((x) => groupOf(x) === g).map(row).join("")}</div>`).join("")}
      ${hidden.length ? `
        <details class="s-hidden"><summary>지운 항목 ${hidden.length}개</summary>
          ${hidden.map((x) => `<div class="s-hidden-row"><span>${esc(x.title)}</span><button class="s-link" data-restore="${x.id}">되살리기</button></div>`).join("")}
        </details>` : ""}
    </section>`;

  bindNav();
  document.getElementById("add").onclick = () => renderCurriculum("new");
  document.querySelectorAll("[data-t]").forEach((b) => (b.onclick = () => { curTab = b.dataset.t; renderCurriculum(); }));
  document.querySelectorAll(".s-cur-row").forEach((b) => (b.onclick = () => renderCurriculum(openId === b.dataset.id ? null : b.dataset.id)));
  document.querySelectorAll("[data-restore]").forEach((b) => (b.onclick = () => {
    setCurriculumHidden(b.dataset.restore, false);
    toast("되살렸어요");
    renderCurriculum();
    if (sheetEnabled()) syncNow();
  }));

  const $edit = document.getElementById("edit");
  if (!$edit) return;
  $edit.scrollIntoView({ block: "nearest" });
  const v = (k) => { const el = document.getElementById("f-" + k); return el ? el.value.trim() : undefined; };
  document.getElementById("f-cancel").onclick = () => renderCurriculum();
  document.getElementById("f-save").onclick = () => {
    const msg = (t) => (document.getElementById("f-msg").textContent = t);
    const fields = { title: v("title"), goal: v("goal") };
    if (!fields.title) return msg("제목을 넣어주세요");
    if (basic) {
      Object.assign(fields, { homework: v("homework"), mission: v("mission") || `${fields.title} 혼자 해 보기`, minutes: +v("minutes") });
      if (!(fields.minutes >= 5 && fields.minutes <= 20)) return msg("시간은 5~20분 사이로 넣어주세요");
      if (v("area") !== undefined) { fields.area = v("area"); fields.prereq = v("prereq") ? [v("prereq")] : []; }
    } else {
      Object.assign(fields, { group: v("group") || "기타", caution: v("caution") });
      if (!fields.caution) fields.caution = "";
    }
    if (openId === "new") { addCurriculumItem(curTab, fields); toast("추가했어요"); }
    else { updateCurriculumItem(openId, fields); toast("저장했어요"); }
    renderCurriculum();
    if (sheetEnabled()) syncNow();
  };
  const $del = document.getElementById("f-del");
  if ($del) $del.onclick = () => {
    if (!confirm(`'${v("title")}'을(를) 목록에서 지울까요?\n이미 배운 분의 기록과 진행표에는 그대로 남아요. 아래 '지운 항목'에서 되살릴 수 있어요.`)) return;
    setCurriculumHidden(openId, true);
    toast("지웠어요");
    renderCurriculum();
    if (sheetEnabled()) syncNow();
  };
}

/* =========================================================
 * 설정
 * ========================================================= */
function renderStaffSettings() {
  if (!staffUnlocked) return openStaff();
  const st = loadSheetSettings();
  const nTest = sampleCount();
  $app.innerHTML = `
    <section class="staff s-settings" data-view="settings">
      ${staffNav("settings")}

      <h2>구글 시트 연결</h2>
      <p class="s-sub">연결하면 모든 기기에서 같은 기록을 봐요. 방법: sheets/시트_연동_안내.md</p>
      <input id="url" type="text" autocomplete="off" placeholder="웹 앱 주소 https://script.google.com/macros/s/…/exec" value="${esc(st.url)}">
      <input id="token" type="text" autocomplete="off" placeholder="비밀값 (스크립트의 TOKEN)" value="${esc(st.token)}">
      <p class="s-msg" id="test-msg"></p>
      <div class="s-row-btns">
        <button class="s-btn" id="test">연결 테스트</button>
        <button class="s-btn primary" id="save">저장</button>
        ${st.url ? `<button class="s-btn danger" id="off">연결 끊기</button>` : ""}
      </div>

      <h2>공휴일 넣기</h2>
      ${(() => {
        const years = holidayYears();
        const next = String(new Date().getFullYear() + 1);
        return `<p class="s-sub">매년 같은 날(신정·삼일절·어린이날·광복절·크리스마스 등)은 자동이에요. 설·추석·부처님오신날·대체공휴일처럼 해마다 바뀌는 날은
          <b>${years.length ? years.join("·") + "년" : "아직 없음"}</b>까지 들어 있어요.</p>
        ${years.includes(next) ? "" : `<p class="s-warn-box">⚠ <b>${next}년</b> 설·추석 등이 아직 없어요. 매년 6월쯤 나오는 다음 해 <b>월력요항</b>(우주항공청, '${next}년 공휴일'로 검색)을 보고 아래에 넣어 주세요.</p>`}`;
      })()}
      <textarea id="hol" rows="4" placeholder="한 줄에 하루씩 — 날짜 이름&#10;2029-02-12 설날&#10;2029-02-13 설 연휴&#10;2029-09-21 추석"></textarea>
      <p class="s-msg" id="hol-msg"></p>
      <div class="s-row-btns"><button class="s-btn primary" id="hol-add">공휴일로 넣기</button></div>
      <p class="s-sub">넣은 날은 예약표에 빨갛게 표시되고 예약을 받지 않아요. 잘못 넣었으면 예약표에서 그 날짜를 눌러 <b>공휴일에서 빼기</b>. 시트를 연결하면 모든 기기에 같이 들어가요.</p>

      <h2>테스트 어르신</h2>
      <p class="s-sub">연습용 가상 어르신 ${SAMPLE_PEOPLE.length}분과 예약·방문 기록 몇 건 (이 기기에만, 시트로 안 보냄)${nTest ? ` — 지금 ${nTest}분 들어 있음` : ""}</p>
      <div class="s-row-btns">
        <button class="s-btn" id="sample-add">${nTest ? "처음 상태로 다시 넣기" : "넣기"}</button>
        ${nTest ? `<button class="s-btn danger" id="sample-del">지우기</button>` : ""}
      </div>

      <h2>예전 기록 불러오기</h2>
      <p class="s-sub">예전 예약·방문 기록을 앱 양식으로 바꾼 파일(.json)을 넣어요. 이미 있는 기록은 건너뛰어요. <b>한 기기에서만</b> 하면 시트로 다른 기기에도 들어가요.</p>
      <input id="imp-file" type="file" accept=".json,application/json" aria-label="불러올 기록 파일">
      <p class="s-msg" id="imp-msg" role="status"></p>
      <div class="s-row-btns"><button class="s-btn primary" id="imp-ok" hidden>기록 넣기</button></div>

      <h2>내려받기</h2>
      <div class="s-row-btns"><button class="s-btn" id="csv">엑셀(CSV) 내려받기</button></div>

      <h2>관리자 PIN 바꾸기</h2>
      <p class="s-sub">${!st.url ? "지금은 <b>이 기기에서만</b> 쓰는 PIN이에요. 구글 시트를 연결하면 모든 기기가 같은 PIN을 써요."
        : localStorage.getItem(PIN_OLD_SCRIPT_KEY) ? "⚠ 시트의 Code.gs가 예전 버전이라 PIN이 이 기기에만 바뀌어요. 새 Code.gs를 Apps Script에 붙여 넣고 <b>새 버전으로 배포</b>해 주세요."
        : "시트에 연결된 <b>모든 기기가 같은 PIN</b>을 써요 (숫자 4~6자리). 여기서 바꾸면 다른 기기도 다음에 열 때 바뀌어요."}</p>
      <div class="s-pinrow">
        <input id="curpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="지금 PIN">
        <input id="newpin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="새 PIN">
        <input id="newpin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="새 PIN 한 번 더">
      </div>
      <p class="s-msg" id="pin-msg"></p>
      <div class="s-row-btns"><button class="s-btn primary" id="pin">바꾸기</button></div>
    </section>`;
  const read = () => ({ url: document.getElementById("url").value.trim(), token: document.getElementById("token").value.trim() });
  const msg = (t) => (document.getElementById("test-msg").textContent = t);
  const valid = (v) => /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(v.url);

  bindNav();
  document.getElementById("test").onclick = async () => {
    const v = read();
    if (!valid(v)) return msg("⚠ 주소는 https://script.google.com/macros/s/…/exec 형태여야 해요");
    msg("확인하는 중…");
    try {
      const out = await (await fetch(`${v.url}?${new URLSearchParams({ token: v.token, action: "ping" })}`)).json();
      msg(out.ok ? `✓ 연결됨 — ${out.sheet}` : `⚠ ${out.error}`);
    } catch (e) {
      msg("⚠ 연결 실패 — 인터넷과 배포 설정(액세스: 모든 사용자)을 확인하세요");
    }
  };
  document.getElementById("save").onclick = async () => {
    const v = read();
    if (!valid(v) || !v.token) return msg("⚠ 주소와 비밀값을 모두 넣어주세요");
    localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify(v));
    msg("저장했어요. 시트와 맞추는 중…");
    const r = await syncNow();
    msg(r.error ? `⚠ 동기화 실패: ${r.error}` : `✓ 완료 — 보냄 ${r.pushed}건, 받음 ${r.pulled}건`
      + (r.pin === "adopted" ? " · 🔑 관리자 PIN이 시트의 공용 PIN으로 바뀌었어요 (다음에 열 때 그 PIN으로)" : r.pin === "sent" ? " · 🔑 이 기기 PIN을 모든 기기 공용 PIN으로 정했어요" : ""));
  };
  const $off = document.getElementById("off");
  if ($off) $off.onclick = () => {
    if (!confirm("구글 시트 연결을 끊을까요? (시트와 이 기기의 기록은 그대로 남아요)")) return;
    localStorage.removeItem(SHEET_SETTINGS_KEY);
    renderStaffSettings();
  };
  document.getElementById("hol-add").onclick = () => {
    const $m = document.getElementById("hol-msg");
    const { ok, bad } = parseHolidayLines(document.getElementById("hol").value);
    if (!ok.length) return ($m.textContent = bad.length ? `⚠ 날짜를 못 읽었어요: ${bad.join(" / ")} — 예: 2029-02-12 설날` : "⚠ 넣을 날짜를 적어 주세요");
    ok.forEach((h) => setBlock(h.date, h.reason, true));
    if (sheetEnabled()) syncNow().then(afterSync);
    toast(`공휴일 ${ok.length}일을 넣었어요`);
    renderStaffSettings();
    if (bad.length) document.getElementById("hol-msg").textContent = `⚠ 이 줄은 못 읽어서 빼고 넣었어요: ${bad.join(" / ")}`;
  };
  document.getElementById("sample-add").onclick = () => { toast(`테스트 어르신 ${loadSampleData()}분을 넣었어요`); renderStaffHome(); };
  const $del = document.getElementById("sample-del");
  if ($del) $del.onclick = () => {
    if (!confirm("테스트 어르신을 모두 지울까요? (실제 어르신 기록은 그대로예요)")) return;
    toast(`테스트 어르신 ${clearSampleData()}분을 지웠어요`);
    renderStaffSettings();
  };
  document.getElementById("csv").onclick = downloadCsvs;
  bindImport();
  document.getElementById("pin").onclick = async () => {
    const $m = document.getElementById("pin-msg");
    const val = (id) => document.getElementById(id).value.trim();
    const cur = val("curpin"), p = val("newpin");
    if (pinHash(cur) !== localStorage.getItem(PIN_KEY)) return ($m.textContent = "⚠ 지금 PIN이 맞지 않아요");
    if (!/^\d{4,6}$/.test(p)) return ($m.textContent = "⚠ 새 PIN은 숫자 4~6자리");
    if (p !== val("newpin2")) return ($m.textContent = "⚠ 새 PIN 두 번이 서로 달라요");
    ["curpin", "newpin", "newpin2"].forEach((id) => (document.getElementById(id).value = ""));
    const at = nowIso();
    setPin(pinHash(p), at, false);
    if (!sheetEnabled()) return ($m.textContent = "✓ 바꿨어요 (이 기기)");
    $m.textContent = "바꿨어요. 시트에 알리는 중…";
    try {
      const ok = await sendPin(pinHash(p), at);
      $m.textContent = ok ? "✓ 바꿨어요 — 모든 기기에 같은 PIN으로 적용돼요"
        : "⚠ 이 기기만 바뀌었어요. 시트의 Code.gs를 새 버전으로 바꿔 주세요";
    } catch {
      $m.textContent = "✓ 이 기기는 바뀌었어요. 인터넷이 연결되면 시트에도 알려요";
    }
  };
}

/* =========================================================
 * 예전 기록 불러오기 (.json 파일) — 예약 · 막은 날 · 방문 기록
 * 파일 모양: { app: "digital-eforest", kind: "records", bookings: [], blocks: [], visits: [] } (각 항목은 앱 저장 모양 그대로)
 *  - 이미 있는 것(같은 id, 또는 같은 날·시간·이름)은 건너뜀 → 같은 파일을 두 번 넣어도 안 늘어남
 *  - 실제 명단이 든 파일은 저장소에 넣지 말 것
 * ========================================================= */
function planImport(data) {
  if (!data || data.app !== "digital-eforest" || data.kind !== "records") throw new Error("디지털 e숲 기록 파일이 아니에요");
  const okId = (x) => /^[\w-]{3,60}$/.test(x.id || "");
  const okDate = (x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") && ymd(parseDay(x.date)) === x.date;
  const okTime = (t) => !t || /^\d{2}:\d{2}$/.test(t);
  const str = (s) => (s == null ? "" : String(s));
  const squash = (s) => str(s).replace(/\s/g, "");
  const out = { bookings: [], blocks: [], visits: [], skipped: 0, bad: 0 };
  const take = (kind, list, have, keyOf, clean) => {
    const ids = new Set(have.map((x) => x.id)), keys = new Set(have.filter((x) => !x.deleted && !x.test).map(keyOf));
    (Array.isArray(list) ? list : []).forEach((x) => {
      if (!x || !okId(x) || !okDate(x) || !okTime(x.time) || !okTime(x.end)) { out.bad++; return; }
      const v = { ...clean(x), id: x.id, date: x.date, updatedAt: str(x.updatedAt) || nowIso(), synced: false };
      if (ids.has(v.id) || keys.has(keyOf(v))) { out.skipped++; return; }
      ids.add(v.id); out[kind].push(v);
    });
  };
  const s = loadSched();
  take("bookings", data.bookings, s.bookings,
    (b) => `${b.date}|${b.time}|${squash((b.people || []).map((p) => p.name).join(",") || b.what)}`,
    (b) => ({ time: str(b.time), end: str(b.end), people: (Array.isArray(b.people) ? b.people : []).map((p) => ({ name: str(p.name) })).filter((p) => p.name),
      what: str(b.what), memo: str(b.memo), canceled: !!b.canceled }));
  take("blocks", (Array.isArray(data.blocks) ? data.blocks : []).map((b) => ({ ...b, id: `blk_${b && b.date}` })), s.blocks, (b) => b.date,
    (b) => ({ reason: str(b.reason), holiday: !!b.holiday, deleted: false }));
  take("visits", data.visits, loadVisits(), (v) => `${v.date}|${v.time}|${squash(v.name) || v.id}`,
    (v) => ({ time: str(v.time), name: str(v.name), extra: +v.extra || 0, gender: str(v.gender), age: str(v.age), dong: str(v.dong),
      what: str(v.what), reserved: !!v.reserved, note: str(v.note) }));
  return out;
}
function applyImport(plan) {
  const s = loadSched();
  s.bookings.push(...plan.bookings); s.blocks.push(...plan.blocks);
  saveSched(s);
  if (plan.visits.length) saveVisits([...loadVisits(), ...plan.visits]);
}
function bindImport() {
  const $f = document.getElementById("imp-file"), $m = document.getElementById("imp-msg"), $ok = document.getElementById("imp-ok");
  let plan = null;
  $f.onchange = async () => {
    plan = null; $ok.hidden = true;
    const file = $f.files[0];
    if (!file) return ($m.textContent = "");
    try {
      const p = planImport(JSON.parse(await file.text()));
      const dates = [...p.bookings, ...p.visits].map((x) => x.date).sort();
      const n = p.bookings.length + p.blocks.length + p.visits.length;
      $m.textContent = (n ? `넣을 기록: 예약 ${p.bookings.length}건 · 방문 기록 ${p.visits.length}건 · 쉬는 날 ${p.blocks.length}일` : "새로 넣을 기록이 없어요")
        + (dates.length ? ` (${dates[0]} ~ ${dates[dates.length - 1]})` : "")
        + (p.skipped ? ` · 이미 있어서 건너뜀 ${p.skipped}건` : "") + (p.bad ? ` · ⚠ 못 읽음 ${p.bad}건` : "");
      if (n) { plan = p; $ok.hidden = false; }
    } catch (e) {
      $m.textContent = `⚠ 불러올 수 없는 파일이에요 — ${e instanceof SyntaxError ? "파일 내용이 깨졌거나 다른 파일이에요" : e.message}`;
    }
  };
  $ok.onclick = async () => {
    if (!plan) return;
    const p = plan; plan = null; $ok.hidden = true;
    try { applyImport(p); } catch { return ($m.textContent = "⚠ 저장하지 못했어요. 기기 저장 공간이 부족할 수 있어요"); }
    $f.value = "";
    const done = `✓ 넣었어요 — 예약 ${p.bookings.length}건 · 방문 기록 ${p.visits.length}건 · 쉬는 날 ${p.blocks.length}일`;
    if (!sheetEnabled()) return ($m.textContent = `${done} (이 기기에만. 시트를 연결하면 다른 기기에도 들어가요)`);
    $m.textContent = `${done}. 시트로 보내는 중이에요. 많으면 10분 넘게 걸려요. 이 화면을 닫지 마세요…`;
    const r = await syncNow();
    if (!$m.isConnected) return afterSync(r);
    $m.textContent = r.error ? `${done}. ⚠ 시트로 다 못 보냈어요 (남은 기록 ${pendingCount()}건). 앱을 다시 열면 이어서 보내요: ${r.error}` : `${done}. 시트에도 다 들어갔어요`;
  };
}

/* =========================================================
 * 엑셀(CSV): 설문결과 + 수업기록
 * ========================================================= */
function downloadCsvs() {
  const db = loadDb();
  const day = todayStr();
  const toCsv = (rows) => rows.map((row) => row.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const save = (name, text) => {
    const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });   // BOM: 엑셀 한글 깨짐 방지
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  save(`설문결과_${day}.csv`, toCsv([ROW_HEADERS, ...db.students.map(surveyRow)]));
  const byId = Object.fromEntries(db.students.map((s) => [s.id, s]));
  const sess = db.sessions.filter((c) => byId[c.studentId]).sort((a, b) => a.date.localeCompare(b.date));
  setTimeout(() => save(`수업기록_${day}.csv`, toCsv([
    ["수업일", "이름", "태어난 해", "주차", "배운 내용", "메모"],
    ...sess.map((c) => { const s = byId[c.studentId]; return [c.date, cellSafe(s.name), s.birthYear || "", weekLabel(c.week), sessionText(s, c), cellSafe(c.memo || "")]; }),
  ])), 400);
}

/* =========================================================
 * 시작
 * ========================================================= */
openStaff();
if (sheetEnabled()) syncNow();
window.addEventListener("online", () => { if (sheetEnabled()) syncNow().then(afterSync); });

// 오프라인 사용 준비 (웹 주소로 열었을 때만)
let reloadedForUpdate = false;
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  // 새 버전이 배포되면 한 번 자동으로 새로고침 (설문·기록 입력 중이 아닐 때만)
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || reloadedForUpdate) return;
    const v = document.querySelector("[data-view]");
    const busy = v && ["form", "survey", "day", "visitform"].includes(v.dataset.view);
    if (busy) return toast("새 버전이 있어요. 지금 하던 일을 마치고 새로고침해 주세요.");
    reloadedForUpdate = true;
    location.reload();
  });
  navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {});
}
