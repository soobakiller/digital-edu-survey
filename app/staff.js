/* =========================================================
 * 선생님 화면 (PIN으로 잠금)
 * - 어르신 찾기 → 학생 기록(다음 할 것, 6주 진행표, 방문 기록) → 오늘 수업 기록
 * - 설정: 구글 시트 연결, PIN 변경 / 엑셀 내려받기
 * ========================================================= */

const PIN_KEY = "digital_edu_staff_pin";
const TEACHER_KEY = "digital_edu_last_teacher";
let staffUnlocked = false;

/* PIN은 화면 잠금용입니다 (기기 안에만 저장). 진짜 보안은 시트 공유 범위와 비밀값으로 지킵니다 */
const pinHash = (p) => { let h = 5381; for (const c of "edu:" + p) h = ((h << 5) + h + c.charCodeAt(0)) | 0; return String(h >>> 0); };

function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.className = "show";
  clearTimeout(toast.timer); toast.timer = setTimeout(() => (t.className = ""), 2600);
}

/* =========================================================
 * PIN 확인
 * ========================================================= */
function openStaff() {
  stopSpeak();
  if (staffUnlocked) return renderStaffHome();
  const hasPin = !!localStorage.getItem(PIN_KEY);
  $app.innerHTML = `
    <section class="records pin">
      <h1>👩‍🏫 선생님 화면</h1>
      <p class="q-hint">${hasPin ? "선생님 PIN 번호를 입력하세요." : "처음 사용하시네요. 이 기기에서 쓸 PIN 번호(숫자 4~6자리)를 정해주세요."}</p>
      <input id="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="PIN 번호">
      ${hasPin ? "" : `<input id="pin2" type="password" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="한 번 더 입력">`}
      <p class="q-hint" id="pin-msg"></p>
      <div class="nav">
        <button class="btn ghost" id="back">← 설문 화면</button>
        <button class="btn primary" id="ok">${hasPin ? "들어가기" : "PIN 정하고 들어가기"}</button>
      </div>
    </section>`;
  const $pin = document.getElementById("pin");
  $pin.focus();
  const msg = (t) => (document.getElementById("pin-msg").textContent = t);
  const submit = () => {
    const p = $pin.value.trim();
    if (!/^\d{4,6}$/.test(p)) return msg("숫자 4~6자리로 입력하세요.");
    if (hasPin) {
      if (pinHash(p) !== localStorage.getItem(PIN_KEY)) { $pin.value = ""; return msg("PIN이 맞지 않아요."); }
    } else {
      if (p !== document.getElementById("pin2").value.trim()) return msg("두 번 입력한 PIN이 달라요.");
      localStorage.setItem(PIN_KEY, pinHash(p));
    }
    staffUnlocked = true;
    renderStaffHome();
    if (sheetEnabled()) syncNow().then(afterSync);
  };
  document.getElementById("ok").onclick = submit;
  $pin.onkeydown = (e) => { if (e.key === "Enter") submit(); };
  document.getElementById("back").onclick = () => renderStart();
}

function lockStaff() { staffUnlocked = false; renderStart(); }

/* 동기화가 끝나면 지금 보고 있는 화면을 새로 그림 (입력 중인 화면은 건드리지 않음) */
function afterSync(r) {
  if (r && r.error) toast(`⚠ 시트 동기화 실패: ${r.error}`);
  else if (r && r.pulled) toast(`시트에서 새 기록 ${r.pulled}건을 받아왔어요`);
  const v = document.querySelector("[data-view]");
  if (!v) return;
  if (v.dataset.view === "home") renderStaffHome(document.getElementById("q") ? document.getElementById("q").value : "");
  if (v.dataset.view === "student") renderStudent(v.dataset.id);
}

function syncLine() {
  if (!sheetEnabled()) return `<span class="sync off">구글 시트 미연결 — 이 기기에만 저장돼요</span>`;
  const n = pendingCount();
  const t = lastSyncTime();
  return `<span class="sync ${n ? "wait" : "ok"}">${n ? `⏳ 시트로 보낼 기록 ${n}건` : "✓ 시트와 맞춰져 있어요"}</span>
    <span class="muted">${t ? `마지막 동기화 ${new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : ""}</span>`;
}

/* =========================================================
 * 선생님 홈: 어르신 찾기
 * ========================================================= */
function renderStaffHome(query = "") {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  $app.innerHTML = `
    <section class="records staff-home" data-view="home">
      <div class="staff-top">
        <h1>👩‍🏫 어르신 찾기</h1>
        <div class="sync-bar">${syncLine()} ${sheetEnabled() ? `<button class="btn ghost small" id="sync">🔄 지금 동기화</button>` : ""}</div>
      </div>
      <input id="q" type="search" autocomplete="off" placeholder="성함 일부나 태어난 해로 찾기 (예: 김영, 1952)" value="${esc(query)}">
      <div id="list"></div>
      <div class="nav">
        <button class="btn primary" id="new">＋ 새 어르신 설문 시작</button>
      </div>
      <div class="nav">
        <button class="btn ghost small" id="settings">⚙️ 설정 (시트 연결·PIN)</button>
        <button class="btn ghost small" id="csv">⬇️ 엑셀(CSV) 내려받기</button>
        <button class="btn ghost small" id="lock">🔒 잠그고 설문 화면으로</button>
      </div>
    </section>`;
  const $q = document.getElementById("q");
  const draw = () => {
    const list = searchStudents($q.value);
    document.getElementById("list").innerHTML = list.length ? list.map((s) => {
      const p = progressOf(s);
      const next = nextTodoOf(s);
      const last = lastVisitOf(s);
      return `<button class="stu-card" data-id="${s.id}">
        <div class="stu-name">${esc(s.name)} ${s.birthYear ? `<span class="muted">${esc(s.birthYear)}년생</span>` : ""}${s.test ? ` <span class="tag test">🧪 테스트</span>` : ""}</div>
        <div class="stu-meta">${p.current ? `<b>${p.current}주차</b> 진행 중` : "<b>6주 완료</b>"} · ${last ? `마지막 방문 ${fmtDate(last)}` : "아직 수업 전"} · 방문 ${p.sessions.length}회</div>
        <div class="stu-next">📌 ${esc(next.text)}</div>
      </button>`;
    }).join("") : `<div class="empty">${$q.value ? "찾는 분이 없어요. 성함을 다시 확인하거나 새로 설문해 주세요." : "아직 등록된 분이 없어요.<br>미리 써 보려면 ⚙️ 설정 → 🧪 테스트 어르신 넣기"}</div>`;
    document.querySelectorAll(".stu-card").forEach((b) => (b.onclick = () => renderStudent(b.dataset.id)));
  };
  $q.oninput = draw;
  draw();
  if (!query) $q.focus();

  document.getElementById("new").onclick = () => renderStart({ fromStaff: true });
  document.getElementById("settings").onclick = renderStaffSettings;
  document.getElementById("csv").onclick = downloadCsvs;
  document.getElementById("lock").onclick = lockStaff;
  const $s = document.getElementById("sync");
  if ($s) $s.onclick = async () => { $s.disabled = true; $s.textContent = "동기화 중…"; afterSync(await syncNow()); };
}

/* =========================================================
 * 학생 기록
 * ========================================================= */
const STATUS_ICON = { ok: "✅", helped: "🔸", retry: "❌", todo: "⬜" };

function renderStudent(id) {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  const s = getStudent(id);
  if (!s) return renderStaffHome();
  const p = progressOf(s);
  const next = nextTodoOf(s);
  const last = lastVisitOf(s);
  const a = s.survey.answers, plan = s.survey.plan;
  const goal = missionLabel(a);
  const q2 = (a.Q2 || []).map((i) => Q_BY_ID.Q2.options[i].label);
  const notNeeded = ABILITY_QUESTIONS.filter((q) => plan.kinds[q.id] === "notneeded").map((q) => q.short);

  $app.innerHTML = `
    <section class="records student" data-view="student" data-id="${s.id}">
      <button class="btn ghost small" id="back">← 어르신 찾기</button>
      <h1>${esc(s.name)} ${s.birthYear ? `<span class="muted">${esc(s.birthYear)}년생</span>` : ""}</h1>
      ${s.test ? `<div class="test-note">🧪 테스트용 어르신 — ${esc(s.story || "")} <span class="muted">(시트로 보내지 않아요)</span></div>` : ""}
      <div class="date">등록 ${fmtDate(s.createdAt)} · ${last ? `마지막 방문 ${fmtDate(last)}` : "아직 수업 전"} · 방문 ${p.sessions.length}회${s.synced || s.test ? "" : ` · <span class="sync wait">시트 전송 대기</span>`}</div>

      <div class="next-box">
        <div class="next-label">📌 다음 수업에 할 것</div>
        <div class="next-text">${esc(next.text)}</div>
        <div class="muted">${next.from === "memo" ? `${esc(next.by || "선생님")} · ${fmtDate(next.date)} 수업 메모` : "6주 계획 기준"}</div>
      </div>
      <div class="nav"><button class="btn primary" id="log">✏️ 오늘 수업 기록하기</button></div>

      <h2>6주 진행표</h2>
      <table class="prog">
        <tbody>${p.weeks.map((w) => `
          <tr class="${w.no === p.current ? "cur" : ""}">
            <th>${w.no}주차</th>
            <td>${esc(weekTitle(w))}${w.no === p.current ? ` <span class="tag star">지금</span>` : ""}</td>
            <td class="st">${STATUS_ICON[w.status]}</td>
            <td class="muted">${w.lastDate ? fmtDate(w.lastDate) : ""}</td>
          </tr>`).join("")}</tbody>
      </table>
      <p class="muted legend">✅ 혼자 해냄 · 🔸 도와드려서 해냄(복습 필요) · ❌ 다시 해야 함 · ⬜ 아직</p>

      <h2>목표</h2>
      ${goal ? `<p class="goal-line">🎯 6주 뒤 목표: <b>${esc(goal)}</b></p>` : ""}
      ${q2.length ? `<p class="goal-line">배우고 싶은 것: ${q2.map(esc).join(", ")}</p>` : ""}
      ${notNeeded.length ? `<p class="goal-line muted">필요 없다고 하신 것: ${notNeeded.map(esc).join(", ")}</p>` : ""}
      ${plan.warnings.length ? `<div class="warn">${plan.warnings.map((w) => `<p>⚠ ${esc(w)}</p>`).join("")}</div>` : ""}
      <div class="nav">
        <button class="btn ghost small" id="plan">📄 설문 결과·계획 전체 보기 / 인쇄</button>
        <button class="btn ghost small" id="resurvey">🔁 다시 설문하기</button>
      </div>

      <h2>방문 기록 (${p.sessions.length}회)</h2>
      ${p.sessions.length ? p.sessions.map((c) => {
        const r = SESSION_RESULTS.find((x) => x.value === c.result) || {};
        return `<div class="log-item">
          <div class="log-head"><b>${fmtDate(c.date)}</b> · ${c.week}주차 · ${esc(c.teacher || "선생님")} ${c.synced || c.test ? "" : `<span class="sync wait">전송 대기</span>`}</div>
          <div class="log-mod">${esc(c.modules.map((m) => (MODULE_BY_ID[m] || { title: m }).title).join(" + ") || "—")} <span class="log-res">${esc(r.label || "")}</span></div>
          ${c.memo ? `<div class="log-memo">📝 ${esc(c.memo)}</div>` : ""}
          ${c.next ? `<div class="log-next">➡ 다음에: ${esc(c.next)}</div>` : ""}
        </div>`;
      }).join("") : `<div class="empty">아직 수업 기록이 없어요.</div>`}
    </section>`;

  document.getElementById("back").onclick = () => renderStaffHome();
  document.getElementById("log").onclick = () => renderSessionForm(s.id);
  document.getElementById("plan").onclick = () => renderResult(getStudent(s.id), {});
  document.getElementById("resurvey").onclick = () => {
    Object.assign(state, { name: s.name, birthYear: s.birthYear || "", fromStaff: true });
    renderStart({ keep: true });
  };
  window.scrollTo(0, 0);
}

/* =========================================================
 * 오늘 수업 기록
 * ========================================================= */
function renderSessionForm(id) {
  const s = getStudent(id);
  const p = progressOf(s);
  const f = {
    date: todayStr(),
    week: p.current || p.weeks.length,
    modules: null,            // null = 그 주차 계획대로
    result: "",
    memo: "",
    next: "",
    nextEdited: false,
    teacher: localStorage.getItem(TEACHER_KEY) || "",
  };

  const suggestNext = () => {
    const w = p.weeks[f.week - 1];
    const nw = p.weeks[f.week];
    const title = weekTitle(w);
    if (f.result === "retry") return `${f.week}주차 다시: ${title}`;
    if (f.result === "helped") return nw ? `${f.week}주차 복습 5분 → ${f.week + 1}주차: ${weekTitle(nw)}` : `${title} 한 번 더 복습`;
    if (f.result === "ok") return nw ? `${f.week + 1}주차: ${weekTitle(nw)}` : "6주 과정 마무리 — 다음 과정 안내";
    return "";
  };

  const draw = () => {
    const w = p.weeks[f.week - 1];
    const planned = w.modules || [];
    const mods = f.modules || planned;
    const others = MODULES.filter((m) => !mods.includes(m.id));
    if (!f.nextEdited) f.next = suggestNext();
    $app.innerHTML = `
      <section class="records session-form" data-view="form">
        <h1>✏️ ${esc(s.name)} 님 오늘 수업</h1>
        <div class="form-grid">
          <label>수업 날짜<input id="date" type="date" value="${f.date}"></label>
          <label>주차
            <select id="week">${p.weeks.map((x) => `<option value="${x.no}" ${x.no === f.week ? "selected" : ""}>${x.no}주차 ${STATUS_ICON[x.status]} — ${esc(weekTitle(x)).slice(0, 30)}</option>`).join("")}</select>
          </label>
        </div>

        <div class="f-label">오늘 배운 내용 <span class="muted">(누르면 빼거나 넣을 수 있어요)</span></div>
        <div class="chips">${mods.map((m) => `<button class="chip on" data-rm="${m}">✓ ${esc(MODULE_BY_ID[m].title)}</button>`).join("")}
          ${w.type === "final" ? `<span class="muted">총복습 + 미션: ${esc(w.mission)}</span>` : ""}
          <select id="add"><option value="">＋ 다른 내용 추가</option>${others.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join("")}</select>
        </div>

        <div class="f-label">오늘 결과 <span class="req">*</span></div>
        <div class="res-btns">${SESSION_RESULTS.map((r) => `
          <button class="res ${f.result === r.value ? "on" : ""}" data-r="${r.value}"><b>${esc(r.label)}</b><small>${esc(r.desc)}</small></button>`).join("")}</div>

        <label class="f-label" for="memo">메모 <span class="muted">(어려워하신 부분, 기기 특이사항 등 — 키보드 마이크 버튼으로 말해서 적어도 돼요)</span></label>
        <textarea id="memo" placeholder="예: 사진 보내기에서 '+' 버튼을 못 찾으심. 글씨 크기 최대로 바꿔 드림.">${esc(f.memo)}</textarea>

        <label class="f-label" for="next">📌 다음 수업에 할 것 <span class="muted">(다른 선생님이 보고 이어서 하실 수 있게)</span></label>
        <input id="next" type="text" value="${esc(f.next)}">

        <label class="f-label" for="teacher">선생님 이름</label>
        <input id="teacher" type="text" value="${esc(f.teacher)}" placeholder="예: 박지수">

        <p class="q-hint" id="form-msg"></p>
        <div class="nav">
          <button class="btn ghost" id="cancel">취소</button>
          <button class="btn primary" id="save">저장</button>
        </div>
      </section>`;

    const keep = () => {   // 다시 그리기 전에 입력값 보존
      f.date = document.getElementById("date").value;
      f.memo = document.getElementById("memo").value;
      f.teacher = document.getElementById("teacher").value;
      const nv = document.getElementById("next").value;
      if (nv !== f.next) { f.next = nv; f.nextEdited = true; }
    };
    document.getElementById("week").onchange = (e) => { keep(); f.week = +e.target.value; f.modules = null; draw(); };
    document.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { keep(); f.modules = mods.filter((m) => m !== b.dataset.rm); draw(); }));
    document.getElementById("add").onchange = (e) => { if (!e.target.value) return; keep(); f.modules = [...mods, e.target.value]; draw(); };
    document.querySelectorAll("[data-r]").forEach((b) => (b.onclick = () => { keep(); f.result = b.dataset.r; draw(); }));
    document.getElementById("next").oninput = () => { f.nextEdited = true; };
    document.getElementById("cancel").onclick = () => renderStudent(s.id);
    document.getElementById("save").onclick = () => {
      keep();
      const msg = (t) => (document.getElementById("form-msg").textContent = t);
      if (!f.result) return msg("⚠ 오늘 결과를 골라주세요.");
      if (!f.date) return msg("⚠ 수업 날짜를 넣어주세요.");
      if (!f.teacher.trim()) return msg("⚠ 선생님 이름을 넣어주세요. (인수인계에 필요해요)");
      localStorage.setItem(TEACHER_KEY, f.teacher.trim());
      addSession({ studentId: s.id, date: f.date, week: f.week, modules: mods, result: f.result, memo: f.memo.trim(), next: f.next.trim(), teacher: f.teacher.trim() });
      toast("수업 기록을 저장했어요");
      renderStudent(s.id);
      if (sheetEnabled()) syncNow().then(afterSync);
    };
  };
  draw();
  window.scrollTo(0, 0);
}

/* =========================================================
 * 설정: 구글 시트 연결, PIN 변경
 * ========================================================= */
function renderStaffSettings() {
  if (!staffUnlocked) return openStaff();
  const s = loadSheetSettings();
  $app.innerHTML = `
    <section class="records settings" data-view="settings">
      <h1>⚙️ 설정</h1>
      <h2>구글 시트 연결</h2>
      <p class="q-hint">시트를 연결하면 모든 기기·선생님이 같은 기록을 봐요. 방법은 sheets/시트_연동_안내.md 를 보세요.</p>
      <label for="url">웹 앱 주소</label>
      <input id="url" type="text" autocomplete="off" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(s.url)}">
      <label for="token">비밀값 (스크립트의 TOKEN과 똑같이)</label>
      <input id="token" type="text" autocomplete="off" value="${esc(s.token)}">
      <p class="q-hint" id="test-msg"></p>
      <div class="nav">
        <button class="btn ghost" id="test">연결 테스트</button>
        <button class="btn primary" id="save">저장</button>
        ${s.url ? `<button class="btn danger small" id="off">연결 끊기</button>` : ""}
      </div>

      <h2>🧪 테스트 어르신</h2>
      <p class="q-hint">실제처럼 연습해 볼 수 있게 가상의 어르신 ${SAMPLE_PEOPLE.length}분(설문 결과·6주 계획·수업 기록)을 이 기기에 넣어요. 구글 시트로는 보내지 않아요.</p>
      <p class="q-hint" id="sample-msg">${sampleCount() ? `지금 테스트 어르신 ${sampleCount()}분이 들어 있어요.` : ""}</p>
      <div class="nav">
        <button class="btn ghost small" id="sample-add">🧪 테스트 어르신 ${sampleCount() ? "처음 상태로 다시 넣기" : "넣기"}</button>
        ${sampleCount() ? `<button class="btn danger small" id="sample-del">테스트 어르신 지우기</button>` : ""}
      </div>

      <h2>PIN 변경</h2>
      <input id="newpin" type="password" inputmode="numeric" maxlength="6" placeholder="새 PIN (숫자 4~6자리)">
      <div class="nav"><button class="btn ghost small" id="pin">PIN 바꾸기</button></div>

      <div class="nav"><button class="btn ghost" id="back">← 어르신 찾기</button></div>
    </section>`;
  const read = () => ({ url: document.getElementById("url").value.trim(), token: document.getElementById("token").value.trim() });
  const msg = (t) => (document.getElementById("test-msg").textContent = t);
  const valid = (v) => /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(v.url);

  document.getElementById("back").onclick = () => renderStaffHome();
  document.getElementById("test").onclick = async () => {
    const v = read();
    if (!valid(v)) return msg("⚠ 주소 형식이 달라요. https://script.google.com/macros/s/…/exec 형태여야 해요.");
    msg("확인하는 중…");
    try {
      const res = await fetch(`${v.url}?${new URLSearchParams({ token: v.token, action: "ping" })}`);
      const out = await res.json();
      msg(out.ok ? `✓ 연결됐어요 — 시트 이름: ${out.sheet}` : `⚠ ${out.error}`);
    } catch (e) {
      msg("⚠ 연결하지 못했어요. 인터넷 연결과 웹 앱 배포 설정(액세스: 모든 사용자)을 확인하세요.");
    }
  };
  document.getElementById("save").onclick = async () => {
    const v = read();
    if (!valid(v) || !v.token) return msg("⚠ 주소와 비밀값을 모두 올바르게 넣어주세요.");
    localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify(v));
    msg("저장했어요. 시트와 맞추는 중…");
    const r = await syncNow();
    msg(r.error ? `⚠ 저장은 됐지만 동기화에 실패했어요: ${r.error}` : `✓ 동기화 완료 — 보냄 ${r.pushed}건, 받음 ${r.pulled}건`);
  };
  const $off = document.getElementById("off");
  if ($off) $off.onclick = () => {
    if (!confirm("구글 시트 연결을 끊을까요? 시트에 저장된 내용은 그대로 남고, 이 기기에도 기록이 남아요.")) return;
    localStorage.removeItem(SHEET_SETTINGS_KEY);
    renderStaffSettings();
  };
  document.getElementById("sample-add").onclick = () => {
    const n = loadSampleData();
    toast(`테스트 어르신 ${n}분을 넣었어요`);
    renderStaffHome();
  };
  const $del = document.getElementById("sample-del");
  if ($del) $del.onclick = () => {
    if (!confirm("테스트 어르신과 그분들의 수업 기록을 모두 지울까요? (실제 어르신 기록은 그대로예요)")) return;
    toast(`테스트 어르신 ${clearSampleData()}분을 지웠어요`);
    renderStaffSettings();
  };
  document.getElementById("pin").onclick = () => {
    const p = document.getElementById("newpin").value.trim();
    if (!/^\d{4,6}$/.test(p)) return toast("PIN은 숫자 4~6자리로 정해주세요");
    localStorage.setItem(PIN_KEY, pinHash(p));
    document.getElementById("newpin").value = "";
    toast("PIN을 바꿨어요");
  };
}

/* =========================================================
 * 엑셀(CSV) 내려받기: 설문 결과 + 수업 기록 두 파일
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
  const name = Object.fromEntries(db.students.map((s) => [s.id, s.name]));
  const sess = db.sessions.slice().sort((a, b) => a.date.localeCompare(b.date));
  setTimeout(() => save(`수업기록_${day}.csv`, toCsv([
    ["수업일", "이름", "주차", "배운 내용", "결과", "메모", "다음에 할 것", "선생님"],
    ...sess.map((c) => [fmtDate(c.date), cellSafe(name[c.studentId] || ""), `${c.week}주차`,
      c.modules.map((m) => (MODULE_BY_ID[m] || { title: m }).title).join(" + "),
      (SESSION_RESULTS.find((r) => r.value === c.result) || {}).label || "", cellSafe(c.memo), cellSafe(c.next), cellSafe(c.teacher)]),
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
