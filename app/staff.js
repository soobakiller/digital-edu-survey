/* =========================================================
 * 선생님 화면 — 로그인(login.js)하면 바로 여기
 * 원칙: 누가 봐도 바로 쓸 수 있게 — 찾기 → 체크 → 저장
 *  - 위 메뉴: 어르신 / 설문 / 예약표 / 교육 내용 / 설정
 *  - 홈: 이름 검색 + 목록
 *  - 어르신: 다음 수업 / 진행표(체크) / 방문 기록
 *  - 오늘 수업: 주차 고르기 → 배운 내용 체크 → 메모 → 저장
 * ========================================================= */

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
  ["visits", "📋 방문 기록", () => openVisits(), "📋 방문"],
  ["settings", "⚙️ 설정", () => renderStaffSettings(), "⚙️"],
];   // 4번째 = 좁은 화면(휴대폰)에서 보이는 짧은 이름
/* 🎓 교육 · 예약 안의 작은 탭 */
const EDU_SUBS = [
  ["schedule", "📅 예약표", () => renderSchedule()],
  ["stats", "📊 통계", () => renderStats()],
  ["curriculum", "📚 교육 내용", () => renderCurriculum()],
];
const NAV_PARENT = { survey: "home", schedule: "edu", stats: "edu", curriculum: "edu", people: "visits" };
const NAV_SUBS = () => ({ edu: EDU_SUBS, visits: VISIT_SUBS });
let eduSub = "schedule";                 // 교육 · 예약을 누르면 마지막에 보던 작은 탭으로
function openEdu() { (EDU_SUBS.find(([k]) => k === eduSub) || EDU_SUBS[0])[2](); }
const surveyInProgress = () => !!(survey && (survey.name || Object.keys(survey.answers).length));

function staffNav(active) {
  const top = NAV_PARENT[active] || active;
  if (top === "edu") eduSub = active;
  const dot = (k) => (k === "home" && active !== "survey" && surveyInProgress() ? ` <i class="s-dot" title="작성 중인 설문"></i>` : "");
  return `<nav class="s-nav">${NAV.map(([k, label, , short]) => `<button class="${k === top ? "on" : ""}" data-nav="${k}" title="${label}"><span class="nl">${label}</span><span class="ns">${short}</span>${dot(k)}</button>`).join("")}
    <button class="s-help" data-nav="help" title="사용법" aria-label="사용법"><span>?</span></button>
    <button class="s-lock" data-nav="lock" title="로그아웃" aria-label="로그아웃">🔒</button></nav>
    ${NAV_SUBS()[top] ? `<nav class="s-subnav">${NAV_SUBS()[top].map(([k, label]) => `<button class="${k === active ? "on" : ""}" data-sub="${k}">${label}</button>`).join("")}</nav>` : ""}`;
}
function bindNav() {
  document.querySelectorAll("[data-nav]").forEach((b) => (b.onclick = () => {
    if (b.dataset.nav === "help") return openGuide();
    if (b.dataset.nav === "lock") return lockStaff();
    NAV.find(([k]) => k === b.dataset.nav)[2]();
  }));
  document.querySelectorAll("[data-sub]").forEach((b) => (b.onclick = () => [...EDU_SUBS, ...VISIT_SUBS].find(([k]) => k === b.dataset.sub)[2]()));
}

/* 동기화가 끝나면 보고 있던 화면을 새로 그림 (입력 중인 화면은 그대로) */
function afterSync(r) {
  if (r && r.auth) return;                     // 로그인 화면으로 이미 바뀜
  if (!staffUnlocked) return;
  if (r && r.error) toast(`⚠ 시트 동기화 실패: ${r.error}`);
  const v = document.querySelector("[data-view]");
  if (!v) return;
  if (v.dataset.view === "home") renderStaffHome(document.getElementById("q").value);
  if (v.dataset.view === "student") renderStudent(v.dataset.id);
  if (v.dataset.view === "curriculum" && !document.getElementById("edit")) renderCurriculum();
  if (v.dataset.view === "schedule" && document.activeElement?.id !== "sq") renderSchedule();
  if (v.dataset.view === "visits" && !["vq", "vn"].includes(document.activeElement?.id) && !document.activeElement?.classList.contains("n-in")) { const at = window.scrollY; renderVisits(); window.scrollTo(0, at); }
  if (v.dataset.view === "people" && document.activeElement?.id !== "pq") renderPeople();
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
  const nTest = sampleCount();
  $app.innerHTML = `
    <section class="staff s-settings" data-view="settings">
      ${staffNav("settings")}

      <h2>로그인</h2>
      <p class="s-sub">이 기기는 구글 시트와 연결돼 있어요. 로그인한 모든 기기에서 같은 기록을 보고 고쳐요.
        ${lastSyncTime() ? `<br>마지막으로 맞춘 때: ${esc(new Date(lastSyncTime()).toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }))}` : ""}</p>
      <div class="s-row-btns">
        <button class="s-btn" id="sync2">🔄 지금 맞추기</button>
        <button class="s-btn danger" id="logout">🔒 로그아웃</button>
      </div>
      <p class="s-msg" id="sync-msg" role="status"></p>
      <p class="s-sub">로그아웃하면 이 기기에서 기록이 지워져요 (시트에는 그대로 있어요). 여럿이 쓰는 기기에서는 꼭 로그아웃해 주세요.</p>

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
      <p class="s-sub">넣은 날은 예약표에 빨갛게 표시되고 예약을 받지 않아요. 잘못 넣었으면 예약표에서 그 날짜를 눌러 <b>공휴일에서 빼기</b>. 로그인한 모든 기기에 같이 들어가요.</p>

      <h2>테스트 어르신</h2>
      <p class="s-sub">연습용 가상 어르신 ${SAMPLE_PEOPLE.length}분과 예약·방문 기록 몇 건 (이 기기에만, 시트로 안 보냄)${nTest ? ` — 지금 ${nTest}분 들어 있음` : ""}</p>
      <div class="s-row-btns">
        <button class="s-btn" id="sample-add">${nTest ? "처음 상태로 다시 넣기" : "넣기"}</button>
        ${nTest ? `<button class="s-btn danger" id="sample-del">지우기</button>` : ""}
      </div>

      ${sheetEnabled() ? oldSheetHtml() : ""}

      <h2>예전 기록 불러오기</h2>
      <p class="s-sub">예전 예약·방문 기록을 앱 양식으로 바꾼 파일(.json)을 넣어요. 이미 있는 기록은 건너뛰어요. <b>한 기기에서만</b> 하면 다른 기기에도 들어가요.</p>
      <input id="imp-file" type="file" accept=".json,application/json" aria-label="불러올 기록 파일">
      <p class="s-msg" id="imp-msg" role="status"></p>
      <div class="s-row-btns"><button class="s-btn primary" id="imp-ok" hidden>기록 넣기</button></div>

      <h2>내려받기</h2>
      <div class="s-row-btns"><button class="s-btn" id="csv">엑셀(CSV) 내려받기</button></div>

      <h2>비밀번호 바꾸기</h2>
      <p class="s-sub">모든 기기가 같은 비밀번호를 써요. 바꾸면 <b>다른 기기는 모두 다시 로그인</b>해야 해요. 담당자가 바뀌거나 기기를 잃어버렸을 때 꼭 바꿔 주세요.</p>
      <form id="pwc" data-pwform>
        ${pwField("pw", "지금 비밀번호", "current-password")}
        ${pwField("pw-new", "새 비밀번호 (PIN도 돼요)", "new-password")}
        ${pwField("pw-new2", "새 비밀번호 한 번 더", "new-password")}
        ${showBox}
        <p class="s-msg" id="pw-msg" role="status"></p>
        <button class="s-btn primary" id="pw-ok">바꾸기</button>
      </form>
    </section>`;
  bindNav();
  bindShow();
  document.getElementById("logout").onclick = lockStaff;
  document.getElementById("sync2").onclick = async (e) => {
    const $m = document.getElementById("sync-msg");
    e.target.disabled = true; $m.textContent = "맞추는 중…";
    const r = await syncNow();
    e.target.disabled = false;
    $m.textContent = r.error ? `⚠ ${r.error}` : `✓ 완료 — 보냄 ${r.pushed}건, 받음 ${r.pulled}건`;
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
  bindOldSheet();
  document.getElementById("pwc").onsubmit = async (e) => {
    e.preventDefault();
    const $m = document.getElementById("pw-msg"), $ok = document.getElementById("pw-ok");
    const bad = !pwVal("pw") ? "⚠ 지금 비밀번호를 넣어 주세요" : badPassword(pwVal("pw-new"), pwVal("pw-new2"));
    if (bad) return ($m.textContent = bad);
    $ok.disabled = true; $m.textContent = "바꾸는 중…";
    try {
      const keep = !!localStorage.getItem(SESSION_KEY);
      const out = await sheetPost({ action: "changePassword", password: pwVal("pw"), next: pwVal("pw-new"), remember: keep });
      saveSession({ key: out.pass, exp: out.exp }, keep);
      e.target.reset();
      document.querySelectorAll("#pwc .s-pw input").forEach((i) => (i.type = "password"));
      $m.textContent = "✓ 바꿨어요. 다른 기기에서는 새 비밀번호로 다시 로그인해 주세요";
    } catch (err) {
      $m.textContent = `⚠ ${err.message}`;
      if (err.code === "login") sessionEnded();
    } finally { $ok.disabled = false; }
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
      what: str(b.what), memo: str(b.memo), canceled: !!b.canceled, ...(b.noShow ? { noShow: true } : {}) }));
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
    $m.textContent = `${done}. 시트로 보내는 중이에요. 아래에 진행 상황이 나와요. 이 화면을 닫지 마세요…`;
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
if (loadSession() && loadSession().exp < Date.now()) clearSession();
if (sheetEnabled()) unlockStaff();
openStaff();
if (sheetEnabled()) syncNow().then(afterSync); else wipeIfAbandoned();
window.addEventListener("online", () => { if (staffUnlocked && sheetEnabled()) syncNow().then(afterSync); });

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

/* =========================================================
 * 기존 예약표 자동 가져오기 (⚙️ 설정) — 실제 일은 Code.gs 의 oldSheet_ 가 함
 * 기존 시트 주소는 Apps Script 안에만 저장 (이 저장소·코드에 넣지 말 것)
 * ========================================================= */
function oldSheetHtml() {
  return `
      <h2>기존 예약표 자동 가져오기 <small>(담당자가 바뀔 때까지 잠깐)</small></h2>
      <p class="s-sub">예전에 쓰던 구글 시트 예약표에 적은 예약이 <b>10분쯤마다 앱 예약표로 들어와요</b>. 오늘 이후 예약만 가져오고, 앱에서 고치거나 지운 예약은 다시 덮어쓰지 않아요. 기존 시트에서 지운 예약은 앱에서도 빠져요.</p>
      <div id="old-box"><p class="s-sub">확인하는 중…</p></div>`;
}
function bindOldSheet() {
  const $box = document.getElementById("old-box");
  if (!$box) return;
  const when = (iso) => { const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const lastText = (l) => !l ? "" : l.error && l.total === undefined ? `⚠ ${when(l.at)} — ${l.error}`
    : `${when(l.at)}에 가져옴 — 새 예약 ${l.added}건 · 바뀜 ${l.updated}건 · 빠짐 ${l.removed}건${l.error ? ` · ⚠ ${l.error}` : ""}`;
  const draw = (o, msg = "") => {
    if (!$box.isConnected) return;
    $box.innerHTML = o.on ? `
        <p class="old-on">🟢 켜져 있어요 <a href="${esc(o.url)}" target="_blank" rel="noopener">기존 예약표 열기</a> · ${esc(String(o.year))}년 표</p>
        <p class="s-sub" role="status">${esc(lastText(o.last) || "아직 가져오지 않았어요")}</p>
        <p class="s-msg ${msg.startsWith("✓") ? "ok" : ""}">${esc(msg)}</p>
        <div class="s-row-btns"><button class="s-btn primary" id="old-run">지금 가져오기</button><button class="s-btn" id="old-off">끄기</button></div>`
      : `
        <label class="c-f">기존 예약표 주소 <small>기존 시트에서 예약표 탭을 누른 다음, 주소창의 주소를 복사해 붙여 넣으세요</small>
          <input id="old-url" type="url" autocomplete="off" placeholder="https://docs.google.com/spreadsheets/d/…/edit?gid=…" value="${esc(o.url || "")}"></label>
        <label class="c-f">몇 년도 표인가요? <input id="old-year" type="number" min="2020" max="2100" value="${esc(String(o.year || todayStr().slice(0, 4)))}"></label>
        <p class="s-msg ${msg.startsWith("✓") || msg.startsWith("껐") ? "ok" : ""}" role="status">${esc(msg)}</p>
        <div class="s-row-btns"><button class="s-btn primary" id="old-set">${o.url ? "다시 켜기" : "켜기"}</button></div>`;
    const go = async (btn, body, done) => {
      btn.disabled = true; btn.textContent = "가져오는 중…";
      try {
        const r = await sheetPost({ action: "oldSheet", ...body });
        draw(r.old, done(r));
        syncNow().then(afterSync);           // 들어온 예약 받아오기
      } catch (e) {
        draw(o, /알 수 없는 요청/.test(e.message) ? "Apps Script가 예전 버전이에요. Code.gs를 붙여 넣고 새 버전으로 배포해 주세요" : e.message);
      }
    };
    const $ = (id) => document.getElementById(id);
    if ($("old-run")) $("old-run").onclick = () => go($("old-run"), { op: "run" }, (r) => (r.result && r.result.error && r.result.total === undefined ? "" : "✓ 가져왔어요"));
    if ($("old-off")) $("old-off").onclick = () => { if (confirm("기존 예약표 자동 가져오기를 끌까요? 이미 들어온 예약은 그대로 남아요.")) go($("old-off"), { op: "off" }, () => "껐어요. 이제 예약은 앱 예약표에만 적어 주세요"); };
    if ($("old-set")) $("old-set").onclick = () => {
      const url = $("old-url").value.trim();
      if (!url) return ($box.querySelector(".s-msg").textContent = "주소를 붙여 넣어 주세요");
      go($("old-set"), { op: "set", url, year: $("old-year").value }, () => "✓ 켰어요");
    };
  };
  sheetPost({ action: "oldSheet", op: "status" })
    .then((r) => draw(r.old))
    .catch((e) => { if ($box.isConnected) $box.innerHTML = `<p class="s-sub">${esc(/알 수 없는 요청/.test(e.message) ? "이 기능을 쓰려면 Apps Script에 새 Code.gs를 붙여 넣고 새 버전으로 배포해야 해요" : `⚠ ${e.message}`)}</p>`; });
}
