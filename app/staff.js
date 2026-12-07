/* =========================================================
 * 선생님 화면 (PIN 잠금)
 * 원칙: 누가 봐도 바로 쓸 수 있게 — 찾기 → 체크 → 저장
 *  - 홈: 이름 검색 + 목록
 *  - 어르신: 다음 수업 / 진행표(체크) / 방문 기록
 *  - 오늘 수업: 주차 고르기 → 배운 내용 체크 → 메모 → 저장
 * ========================================================= */

const PIN_KEY = "digital_edu_staff_pin";
let staffUnlocked = false;

/* PIN은 화면 잠금용 (기기 안에만 저장) */
const pinHash = (p) => { let h = 5381; for (const c of "edu:" + p) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return String(h >>> 0); };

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
  ? c.checked.map((k) => itemTitle(s, k)).join(", ")
  : (c.modules || []).map((m) => (MODULE_BY_ID[m] || { title: m }).title).join(", ");   // 예전 기록

/* =========================================================
 * PIN
 * ========================================================= */
function openStaff() {
  stopSpeak();
  if (staffUnlocked) return renderStaffHome();
  const hasPin = !!localStorage.getItem(PIN_KEY);
  $app.innerHTML = `
    <section class="staff s-pin">
      <h1>선생님 화면</h1>
      <p>${hasPin ? "PIN 번호" : "이 기기에서 쓸 PIN 번호를 정하세요 (숫자 4~6자리)"}</p>
      <input id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="PIN">
      ${hasPin ? "" : `<input id="pin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="한 번 더">`}
      <p class="s-msg" id="pin-msg"></p>
      <button class="s-btn primary" id="ok">들어가기</button>
      <button class="s-link" id="back">← 설문 화면</button>
    </section>`;
  const $pin = document.getElementById("pin");
  $pin.focus();
  const msg = (t) => (document.getElementById("pin-msg").textContent = t);
  const submit = () => {
    const p = $pin.value.trim();
    if (!/^\d{4,6}$/.test(p)) return msg("숫자 4~6자리");
    if (hasPin) {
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
  document.getElementById("back").onclick = () => renderStart();
}

function lockStaff() { staffUnlocked = false; renderStart(); }

/* 동기화가 끝나면 보고 있던 화면을 새로 그림 (입력 중인 화면은 그대로) */
function afterSync(r) {
  if (r && r.error) toast(`⚠ 시트 동기화 실패: ${r.error}`);
  const v = document.querySelector("[data-view]");
  if (!v) return;
  if (v.dataset.view === "home") renderStaffHome(document.getElementById("q").value);
  if (v.dataset.view === "student") renderStudent(v.dataset.id);
}

/* =========================================================
 * 홈: 어르신 찾기
 * ========================================================= */
function renderStaffHome(query = "") {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const n = sheetEnabled() ? pendingCount() : 0;
  $app.innerHTML = `
    <section class="staff" data-view="home">
      <div class="s-bar">
        <input id="q" type="search" autocomplete="off" placeholder="🔍 이름 또는 태어난 해" value="${esc(query)}">
        <button class="s-btn primary" id="new">＋ 새 어르신</button>
        <button class="s-icon" id="settings" title="설정">⚙️</button>
        <button class="s-icon" id="lock" title="잠그기">🔒</button>
      </div>
      ${sheetEnabled() ? `<div class="s-sync">${n ? `시트로 보낼 기록 ${n}건` : "시트와 맞춰져 있어요"} <button class="s-link" id="sync">🔄 동기화</button></div>` : ""}
      <div class="s-list" id="list"></div>
    </section>`;
  const $q = document.getElementById("q");
  const draw = () => {
    const list = searchStudents($q.value);
    document.getElementById("list").innerHTML = list.length ? list.map((s) => {
      const p = progressOf(s);
      const last = lastVisitOf(s);
      return `<button class="s-row" data-id="${s.id}">
        <span class="nm">${esc(s.name)} <small>${esc(s.birthYear || "")}</small>${s.test ? ` <i class="s-test">테스트</i>` : ""}</span>
        <span class="wk">${p.current ? `${p.current}주차` : "수료"}</span>
        <span class="lv">${last ? ago(last) : "수업 전"}</span>
      </button>`;
    }).join("") : `<div class="s-empty">${$q.value ? "찾는 분이 없어요" : "등록된 분이 없어요 — ＋ 새 어르신으로 설문을 시작하세요"}</div>`;
    document.querySelectorAll(".s-row").forEach((b) => (b.onclick = () => renderStudent(b.dataset.id)));
  };
  $q.oninput = draw;
  $q.onkeydown = (e) => { if (e.key === "Enter") { const first = document.querySelector(".s-row"); if (first) first.click(); } };
  draw();
  if (!query) $q.focus();

  document.getElementById("new").onclick = () => renderStart({ fromStaff: true });
  document.getElementById("settings").onclick = renderStaffSettings;
  document.getElementById("lock").onclick = lockStaff;
  const $s = document.getElementById("sync");
  if ($s) $s.onclick = async () => { $s.disabled = true; $s.textContent = "동기화 중…"; afterSync(await syncNow()); };
}

/* =========================================================
 * 어르신 한 분: 다음 수업 / 진행표 / 방문 기록
 * ========================================================= */
function renderStudent(id) {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const s = getStudent(id);
  if (!s) return renderStaffHome();
  const p = progressOf(s);
  const next = nextTodoOf(s);
  const last = lastVisitOf(s);
  const lastMemo = p.sessions.find((c) => (c.memo || "").trim());
  const y = window.scrollY;

  $app.innerHTML = `
    <section class="staff" data-view="student" data-id="${s.id}">
      <div class="s-head">
        <button class="s-icon" id="back" title="목록">←</button>
        <h1>${esc(s.name)} <small>${esc(s.birthYear || "")}</small></h1>
        <span class="s-sub">방문 ${p.sessions.length}회${last ? ` · 마지막 ${ago(last)}` : ""}</span>
      </div>
      ${s.test ? `<div class="s-testnote">테스트 어르신 — ${esc(s.story || "")}</div>` : ""}

      <div class="s-next">
        <div class="lbl">다음 수업</div>
        <div class="txt">${p.current ? `<b>${p.current}주차</b> ${next.items.map((x) => esc(x.title)).join(", ")}` : "<b>6주 과정 끝</b>"}</div>
        ${lastMemo ? `<div class="memo">📝 ${md(lastMemo.date)} ${esc(lastMemo.memo)}</div>` : ""}
      </div>
      <button class="s-btn primary wide" id="log">✏️ 오늘 수업 기록</button>

      <h2>진행표 <small>${p.checked}/${p.total}</small></h2>
      <div class="s-weeks">${p.weeks.map((w) => `
        <div class="s-week ${w.no === p.current ? "cur" : ""} ${w.complete ? "done" : ""}">
          <div class="wh">${w.no}주차</div>
          <div>${w.items.map((x) => `
            <label class="s-check"><input type="checkbox" data-k="${x.key}" ${x.done ? "checked" : ""}><span>${esc(x.title)}</span>${x.date ? `<small>${md(x.date)}</small>` : ""}</label>`).join("")}
          </div>
        </div>`).join("")}
      </div>

      <h2>방문 기록</h2>
      ${p.sessions.length ? `<ul class="s-log">${p.sessions.map((c) => `
        <li><b>${md(c.date)}</b> <span class="wk">${c.week}주차</span> ${esc(sessionText(s, c)) || "—"}${c.memo ? `<div class="memo">${esc(c.memo)}</div>` : ""}</li>`).join("")}
      </ul>` : `<div class="s-empty">아직 없어요</div>`}

      <div class="s-foot">
        <button class="s-link" id="plan">설문 결과 보기·인쇄</button>
        <button class="s-link" id="resurvey">다시 설문하기</button>
      </div>
    </section>`;

  document.getElementById("back").onclick = () => renderStaffHome();
  document.getElementById("log").onclick = () => renderSessionForm(s.id);
  document.querySelectorAll("[data-k]").forEach((b) => (b.onchange = () => {
    setDone(s.id, b.dataset.k, b.checked);
    renderStudent(s.id);
    if (sheetEnabled()) syncNow();
  }));
  document.getElementById("plan").onclick = () => renderResult(getStudent(s.id), {});
  document.getElementById("resurvey").onclick = () => {
    Object.assign(state, { name: s.name, birthYear: s.birthYear || "", fromStaff: true });
    renderStart({ keep: true });
  };
  window.scrollTo(0, y);
}

/* =========================================================
 * 오늘 수업 기록: 주차 → 체크 → 메모 → 저장
 * ========================================================= */
function renderSessionForm(id) {
  const s = getStudent(id);
  const p = progressOf(s);
  const f = { date: todayStr(), week: p.current || p.weeks.length, checked: new Set(), memo: "" };

  const draw = () => {
    const w = p.weeks[f.week - 1];
    $app.innerHTML = `
      <section class="staff" data-view="form">
        <div class="s-head">
          <button class="s-icon" id="cancel" title="취소">←</button>
          <h1>${esc(s.name)} <small>오늘 수업</small></h1>
          <input id="date" type="date" value="${f.date}">
        </div>

        <div class="s-label">주차</div>
        <div class="s-weekbtns">${p.weeks.map((x) => `
          <button class="${x.no === f.week ? "on" : ""} ${x.complete ? "done" : ""}" data-w="${x.no}">${x.no}주차${x.complete ? " ✓" : ""}</button>`).join("")}
        </div>

        <div class="s-label">배운 내용 체크</div>
        <div class="s-items">${w.items.map((x) => `
          <label class="s-item ${x.done ? "was" : ""}">
            <input type="checkbox" data-k="${x.key}" ${x.done || f.checked.has(x.key) ? "checked" : ""} ${x.done ? "disabled" : ""}>
            <span>${esc(x.title)}</span>${x.done ? `<small>${md(x.date)} 완료</small>` : ""}
          </label>`).join("")}
        </div>

        <div class="s-label">메모</div>
        <textarea id="memo" placeholder="추가로 배운 것, 특이사항">${esc(f.memo)}</textarea>

        <p class="s-msg" id="msg"></p>
        <button class="s-btn primary wide" id="save">저장</button>
      </section>`;

    const keep = () => { f.date = document.getElementById("date").value; f.memo = document.getElementById("memo").value; };
    document.querySelectorAll("[data-w]").forEach((b) => (b.onclick = () => { keep(); f.week = +b.dataset.w; draw(); }));
    document.querySelectorAll("[data-k]").forEach((b) => (b.onchange = () => { b.checked ? f.checked.add(b.dataset.k) : f.checked.delete(b.dataset.k); }));
    document.getElementById("cancel").onclick = () => renderStudent(s.id);
    document.getElementById("save").onclick = () => {
      keep();
      if (!f.date) return (document.getElementById("msg").textContent = "날짜를 넣어주세요");
      if (!f.checked.size && !f.memo.trim()) return (document.getElementById("msg").textContent = "배운 내용을 체크하거나 메모를 남겨주세요");
      // 여러 주차를 체크했으면 가장 앞 주차로 기록
      const weeks = [...f.checked].map((k) => +/^w(\d+):/.exec(k)[1]);
      addSession({ studentId: s.id, date: f.date, week: weeks.length ? Math.min(...weeks) : f.week, checked: [...f.checked], memo: f.memo.trim() });
      toast("저장했어요");
      renderStudent(s.id);
      window.scrollTo(0, 0);
      if (sheetEnabled()) syncNow().then(afterSync);
    };
  };
  draw();
  window.scrollTo(0, 0);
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
      <div class="s-head">
        <button class="s-icon" id="back" title="목록">←</button>
        <h1>설정</h1>
      </div>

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

      <h2>테스트 어르신</h2>
      <p class="s-sub">연습용 가상 어르신 ${SAMPLE_PEOPLE.length}분 (이 기기에만, 시트로 안 보냄)${nTest ? ` — 지금 ${nTest}분 들어 있음` : ""}</p>
      <div class="s-row-btns">
        <button class="s-btn" id="sample-add">${nTest ? "처음 상태로 다시 넣기" : "넣기"}</button>
        ${nTest ? `<button class="s-btn danger" id="sample-del">지우기</button>` : ""}
      </div>

      <h2>내려받기</h2>
      <div class="s-row-btns"><button class="s-btn" id="csv">엑셀(CSV) 내려받기</button></div>

      <h2>PIN 변경</h2>
      <div class="s-row-btns">
        <input id="newpin" type="password" inputmode="numeric" maxlength="6" placeholder="새 PIN">
        <button class="s-btn" id="pin">바꾸기</button>
      </div>
    </section>`;
  const read = () => ({ url: document.getElementById("url").value.trim(), token: document.getElementById("token").value.trim() });
  const msg = (t) => (document.getElementById("test-msg").textContent = t);
  const valid = (v) => /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(v.url);

  document.getElementById("back").onclick = () => renderStaffHome();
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
    msg(r.error ? `⚠ 동기화 실패: ${r.error}` : `✓ 완료 — 보냄 ${r.pushed}건, 받음 ${r.pulled}건`);
  };
  const $off = document.getElementById("off");
  if ($off) $off.onclick = () => {
    if (!confirm("구글 시트 연결을 끊을까요? (시트와 이 기기의 기록은 그대로 남아요)")) return;
    localStorage.removeItem(SHEET_SETTINGS_KEY);
    renderStaffSettings();
  };
  document.getElementById("sample-add").onclick = () => { toast(`테스트 어르신 ${loadSampleData()}분을 넣었어요`); renderStaffHome(); };
  const $del = document.getElementById("sample-del");
  if ($del) $del.onclick = () => {
    if (!confirm("테스트 어르신을 모두 지울까요? (실제 어르신 기록은 그대로예요)")) return;
    toast(`테스트 어르신 ${clearSampleData()}분을 지웠어요`);
    renderStaffSettings();
  };
  document.getElementById("csv").onclick = downloadCsvs;
  document.getElementById("pin").onclick = () => {
    const p = document.getElementById("newpin").value.trim();
    if (!/^\d{4,6}$/.test(p)) return toast("PIN은 숫자 4~6자리");
    localStorage.setItem(PIN_KEY, pinHash(p));
    document.getElementById("newpin").value = "";
    toast("PIN을 바꿨어요");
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
    ...sess.map((c) => { const s = byId[c.studentId]; return [c.date, cellSafe(s.name), s.birthYear || "", `${c.week}주차`, sessionText(s, c), cellSafe(c.memo || "")]; }),
  ])), 400);
}

/* =========================================================
 * 시작
 * ========================================================= */
renderStart();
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
    const busy = (v && v.dataset.view === "form") || document.querySelector(".q-text");
    if (busy) return toast("새 버전이 있어요. 지금 하던 일을 마치고 새로고침해 주세요.");
    reloadedForUpdate = true;
    location.reload();
  });
  navigator.serviceWorker.register("sw.js").then((r) => r.update()).catch(() => {});
}
