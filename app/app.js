/* =========================================================
 * 어르신 설문 화면
 * 시작 → 동의 → 1부(기대) → 2부(능력) → 선생님 확인(선택) → 결과(=학생 등록)
 * 선생님 화면(staff.js)에서 시작한 경우 결과 뒤 학생 기록으로 바로 이동
 * ========================================================= */

const QUESTIONS = [
  ...GOAL_QUESTIONS.map((q) => ({ ...q, part: 1 })),
  ...ABILITY_QUESTIONS.map((q) => ({ ...q, type: "ability", part: 2 })),
];
const AUTO_NEXT_MS = 800;   // 보기를 누른 뒤 다음 문항으로 넘어가기까지 (잘못 눌렀을 때 알아챌 시간)

const state = { name: "", birthYear: "", consent: null, answers: {}, idx: 0, existingId: null, fromStaff: false };
const $app = document.getElementById("app");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const visibleQuestions = () => QUESTIONS.filter((q) => q.type !== "ability" || !autoKind(q, state.answers));
const visibleChecks = () => PRACTICE_CHECKS.filter((c) => c.questions.some((qid) => !autoKind(Q_BY_ID[qid], state.answers)));

/* ---------- 음성 읽기 ---------- */
let koVoice = null;
function pickVoice() {
  if (!("speechSynthesis" in window)) return;
  koVoice = speechSynthesis.getVoices().find((v) => v.lang && v.lang.toLowerCase().startsWith("ko")) || null;
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

function speak(text) {
  if (!("speechSynthesis" in window)) { alert("이 기기에서는 읽어주기를 쓸 수 없어요."); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/\n/g, " "));
  u.lang = "ko-KR";
  if (koVoice) u.voice = koVoice;
  u.rate = 0.85;
  speechSynthesis.speak(u);
}
function stopSpeak() { if ("speechSynthesis" in window) speechSynthesis.cancel(); }

/* =========================================================
 * 시작 화면
 * ========================================================= */
function renderStart(opts = {}) {
  stopSpeak();
  if (!opts.keep) Object.assign(state, { name: "", birthYear: "", fromStaff: !!opts.fromStaff });
  $app.innerHTML = `
    <section class="start">
      <h1>📱 스마트폰 교육<br>시작 전 설문</h1>
      <p>지금 휴대폰으로 무엇을 할 수 있는지,<br>무엇을 배우고 싶은지 여쭤볼게요.<br>답에 맞춰 6주 교육 계획을 만들어 드려요.</p>
      <p>질문은 <b>20개</b>, 약 <b>10분</b> 걸려요. 정답은 없어요.</p>
      <div class="start-fields">
        <div><label for="name">성함</label>
          <input id="name" type="text" autocomplete="off" placeholder="예: 김영희" value="${esc(state.name)}"></div>
        <div><label for="year">태어난 해</label>
          <input id="year" type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="예: 1952" value="${esc(state.birthYear)}"></div>
      </div>
      <div class="nav"><button class="btn primary" id="go">시작하기</button></div>
      <p class="notice">📵 스마트폰이 없으시거나 버튼 누르는 휴대폰(폴더폰)을 쓰시면, 시작하기 전에 선생님께 말씀해 주세요.</p>
      ${state.fromStaff
        ? `<button class="btn ghost small records-link" id="staff">← 선생님 화면으로</button>`
        : `<button class="btn ghost small records-link" id="staff">👩‍🏫 선생님 화면</button>`}
    </section>`;
  const $name = document.getElementById("name");
  const $year = document.getElementById("year");
  $year.oninput = () => { $year.value = $year.value.replace(/\D/g, ""); };
  document.getElementById("go").onclick = () => {
    const name = $name.value.trim();
    const year = $year.value.trim();
    if (!name) { $name.focus(); $name.style.borderColor = "var(--red)"; return; }
    if (year && (year.length !== 4 || +year < 1900 || +year > new Date().getFullYear())) { $year.focus(); $year.style.borderColor = "var(--red)"; return; }
    const same = findSameStudent(name, year);
    if (same && !confirm(`${name}${year ? `(${year}년생)` : ""} 님은 이미 설문하신 기록이 있어요.\n새로 설문하면 교육 계획이 새로 만들어져요. (지금까지의 수업 기록은 그대로 남아요)\n\n새로 할까요?`)) return;
    Object.assign(state, { name, birthYear: year, answers: {}, idx: 0, consent: null, existingId: same ? same.id : null });
    renderConsent();
  };
  document.getElementById("staff").onclick = () => openStaff();
}

/* =========================================================
 * 개인정보 동의
 * ========================================================= */
function renderConsent() {
  stopSpeak();
  const text = [CONSENT.title, ...CONSENT.items.map((i) => `${i.k}: ${i.v}`), CONSENT.note].join(". ");
  $app.innerHTML = `
    <section class="question consent">
      <div class="q-text">${esc(CONSENT.title)}</div>
      <button class="speak" id="speak">🔊 읽어주기</button>
      <dl class="consent-list">${CONSENT.items.map((i) => `<dt>${esc(i.k)}</dt><dd>${esc(i.v)}</dd>`).join("")}</dl>
      <p class="q-hint">${esc(CONSENT.note)}</p>
      <div class="options">
        <button class="opt green-solid" id="yes"><span class="mark"></span>네, 동의해요</button>
        <button class="opt" id="no"><span class="mark"></span>동의하지 않아요 (번호로만 기록)</button>
      </div>
    </section>
    <div class="nav"><button class="btn ghost" id="prev">← 이전</button></div>`;
  document.getElementById("speak").onclick = () => speak(text);
  document.getElementById("prev").onclick = () => renderStart({ keep: true });
  document.getElementById("yes").onclick = () => { state.consent = true; renderQuestion(); };
  document.getElementById("no").onclick = () => { state.consent = false; renderQuestion(); };
}

/* =========================================================
 * 질문 화면
 * ========================================================= */
function renderQuestion() {
  stopSpeak();
  const list = visibleQuestions();
  if (state.idx >= list.length) state.idx = list.length - 1;
  const q = list[state.idx];
  const total = list.length;
  const partName = q.part === 1 ? "1부 · 배우고 싶은 것" : "2부 · 지금 할 수 있는 것";
  const a = state.answers[q.id];
  let speakOptions = [];
  let body = "";

  if (q.type === "single") {
    speakOptions = q.options.map((o) => o.label);
    body = `<div class="options">${q.options.map((o, i) => `
      <button class="opt ${a === i ? "selected" : ""}" data-i="${i}"><span class="mark">${a === i ? "✓" : ""}</span>${esc(o.label)}</button>`).join("")}</div>`;
  } else if (q.type === "multi") {
    const sel = a || [];
    const full = sel.length >= q.max;
    speakOptions = q.options.map((o) => o.label);
    body = `<div class="options ${q.options.length > 6 ? "two-col" : ""}">${q.options.map((o, i) => {
      const on = sel.includes(i);
      return `<button class="opt multi ${on ? "selected" : ""}" data-i="${i}" ${!on && full ? "disabled" : ""}><span class="mark">${on ? "✓" : ""}</span>${esc(o.label)}</button>`;
    }).join("")}</div>`;
  } else if (q.type === "mission") {
    const cur = a || { pick: null, text: "" };
    const picks = state.answers.Q2 || [];
    speakOptions = picks.map((i) => Q_BY_ID.Q2.options[i].label);
    const otherOn = cur.pick === null && (cur.text || state.missionOther);
    body = `<div class="options">${picks.map((i) => `
      <button class="opt ${cur.pick === i ? "selected" : ""}" data-pick="${i}"><span class="mark">${cur.pick === i ? "✓" : ""}</span>${esc(Q_BY_ID.Q2.options[i].label)}</button>`).join("")}
      <button class="opt ${otherOn ? "selected" : ""}" id="other"><span class="mark">${otherOn ? "✓" : ""}</span>다른 목표가 있어요 (말씀해 주세요)</button>
    </div>
    ${otherOn ? `<textarea id="txt" placeholder="${esc(q.placeholder)}">${esc(cur.text || "")}</textarea>` : ""}`;
  } else {
    const opts = abilityOptionsFor(q);
    speakOptions = opts.map((o) => o.label);
    body = `${q.example ? `<div class="example">${esc(q.example)}</div>` : ""}
      <div class="options ability-opts">${opts.map((o) => `
      <button class="opt ability ${o.color} ${a === o.kind ? "selected" : ""}" data-kind="${o.kind}"><span class="dot"></span>${esc(o.label)}</button>`).join("")}</div>`;
  }

  const hasNext = q.type === "multi" || q.type === "mission";
  const nextDisabled = q.type === "multi" && !(a && a.length);
  const missionEmpty = q.type === "mission" && !(a && (Number.isInteger(a.pick) || (a.text || "").trim()));
  $app.innerHTML = `
    <div class="topbar">
      <span class="part">${partName}</span>
      <div class="progress"><div style="width:${(state.idx / total) * 100}%"></div></div>
      <span class="count">${state.idx + 1} / ${total}</span>
    </div>
    <section class="question">
      <div class="q-text">${esc(q.text)}</div>
      ${q.sub ? `<p class="q-sub">${esc(q.sub)}</p>` : ""}
      ${q.hint ? `<p class="q-hint">${esc(q.hint)}</p>` : ""}
      <button class="speak" id="speak">🔊 읽어주기</button>
      ${body}
    </section>
    <div class="nav">
      <button class="btn ghost" id="prev">← 이전</button>
      ${hasNext ? `<button class="btn primary" id="next" ${nextDisabled ? "disabled" : ""}>${missionEmpty ? "건너뛰기" : "다음"} →</button>` : ""}
    </div>`;

  document.getElementById("speak").onclick = () => speak([q.text, q.sub, q.example, ...speakOptions].filter(Boolean).join(". "));
  document.getElementById("prev").onclick = () => { if (state.idx === 0) renderConsent(); else { state.idx--; renderQuestion(); } };

  if (q.type === "single") {
    $app.querySelectorAll(".opt").forEach((b) => b.onclick = () => { state.answers[q.id] = +b.dataset.i; autoNext(); });
  } else if (q.type === "ability") {
    $app.querySelectorAll(".opt").forEach((b) => b.onclick = () => { state.answers[q.id] = b.dataset.kind; autoNext(); });
  } else if (q.type === "multi") {
    $app.querySelectorAll(".opt").forEach((b) => b.onclick = () => {
      const i = +b.dataset.i;
      let sel = [...(state.answers[q.id] || [])];
      if (q.options[i].exclusive) sel = sel.includes(i) ? [] : [i];
      else {
        sel = sel.filter((x) => !q.options[x].exclusive);
        sel = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i];
      }
      state.answers[q.id] = sel;
      if (q.id === "Q2" && state.answers.Q4 && !sel.includes(state.answers.Q4.pick)) delete state.answers.Q4;  // 고른 목표가 빠지면 초기화
      renderQuestion();
    });
    document.getElementById("next").onclick = goNext;
  } else if (q.type === "mission") {
    $app.querySelectorAll("[data-pick]").forEach((b) => b.onclick = () => {
      state.answers.Q4 = { pick: +b.dataset.pick, text: "" }; state.missionOther = false; renderQuestion();
    });
    document.getElementById("other").onclick = () => {
      state.answers.Q4 = { pick: null, text: (state.answers.Q4 || {}).text || "" }; state.missionOther = true; renderQuestion();
      const t = document.getElementById("txt"); if (t) t.focus();
    };
    const $t = document.getElementById("txt");
    if ($t) $t.oninput = () => {
      state.answers.Q4 = { pick: null, text: $t.value };
      document.getElementById("next").textContent = ($t.value.trim() ? "다음" : "건너뛰기") + " →";
    };
    document.getElementById("next").onclick = goNext;
  }
}

function autoNext() {
  renderQuestion();
  $app.querySelectorAll(".opt, #prev, #speak").forEach((b) => (b.disabled = true));
  setTimeout(goNext, AUTO_NEXT_MS);
}

function goNext() {
  const list = visibleQuestions();      // 앞 답에 따라 문항 수가 바뀌므로 매번 다시 계산
  if (state.idx >= list.length - 1) return renderChecks();
  state.idx++;
  renderQuestion();
}

/* =========================================================
 * 선생님 실습 확인 (선택)
 * ========================================================= */
function renderChecks() {
  stopSpeak();
  const checks = visibleChecks();
  const cur = state.answers.checks || {};
  $app.innerHTML = `
    <div class="topbar"><span class="part">선생님 확인 (선택)</span><div class="progress"><div style="width:100%"></div></div><span class="count">마지막</span></div>
    <section class="question checks">
      <div class="q-text">직접 한번 해볼까요?</div>
      <p class="q-hint">선생님이 어르신께 직접 해보시게 하고 결과를 눌러주세요. 결과는 어르신 답보다 우선 반영돼요.<br>시간이 없으면 바로 '결과 보기'를 누르셔도 돼요.</p>
      ${checks.map((c) => `
        <div class="check-row">
          <div class="check-text">${esc(c.text)}</div>
          <div class="check-btns">${CHECK_RESULTS.map((r) => `
            <button class="chip ${cur[c.id] === r.value ? "on" : ""}" data-c="${c.id}" data-v="${r.value}">${esc(r.label)}</button>`).join("")}</div>
        </div>`).join("")}
    </section>
    <div class="nav">
      <button class="btn ghost" id="prev">← 이전</button>
      <button class="btn primary" id="done">결과 보기 →</button>
    </div>`;
  $app.querySelectorAll(".chip").forEach((b) => b.onclick = () => {
    const checksAns = { ...(state.answers.checks || {}) };
    checksAns[b.dataset.c] = checksAns[b.dataset.c] === b.dataset.v ? undefined : b.dataset.v;   // 다시 누르면 취소
    state.answers.checks = checksAns;
    renderChecks();
  });
  document.getElementById("prev").onclick = () => { state.idx = visibleQuestions().length - 1; renderQuestion(); };
  document.getElementById("done").onclick = finish;
}

/* =========================================================
 * 결과 = 학생 등록
 * ========================================================= */
function finish() {
  for (const q of ABILITY_QUESTIONS) if (autoKind(q, state.answers)) delete state.answers[q.id];
  const answers = JSON.parse(JSON.stringify(state.answers));
  const plan = buildPlan(answers);
  let student;
  if (state.existingId) {
    // 다시 설문: 계획만 새로 (수업 기록은 그대로)
    const db = loadDb();
    student = db.students.find((s) => s.id === state.existingId);
    student.survey = { date: nowIso(), answers, plan };
    student.consent = !!state.consent;
    student.updatedAt = nowIso(); student.synced = false;
    saveDb(db);
  } else {
    const name = state.consent ? state.name : `참여자-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    student = createStudent({ name, birthYear: state.consent ? state.birthYear : "", consent: !!state.consent, answers, plan });
  }
  renderResult(student, { fresh: true });
  if (sheetEnabled()) syncNow().then((r) => {
    const el = document.getElementById("sync-status");
    if (el) el.textContent = r.error ? `⚠ 구글 시트로 보내지 못했어요 — 이 기기에 저장돼 있고, 나중에 다시 보내요 (${r.error})` : "✓ 구글 시트에 저장했어요";
  });
}

function renderResult(student, opts = {}) {
  stopSpeak();
  const { answers, plan } = student.survey;
  const groups = { can: [], help: [], cannot: [], unknown: [], notneeded: [] };
  for (const q of ABILITY_QUESTIONS) {
    const k = plan.kinds[q.id];
    if (k) groups[k].push(q.short + (plan.source[q.id] === "checked" ? " (선생님 확인)" : ""));
  }
  const li = (arr) => arr.length ? `<ul>${arr.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<div>—</div>`;

  const q1 = Q_BY_ID.Q1.options[answers.Q1];
  const q2 = (answers.Q2 || []).map((i) => Q_BY_ID.Q2.options[i].label);
  const q3 = (answers.Q3 || []).map((i) => Q_BY_ID.Q3.options[i].label);
  const q5 = Q_BY_ID.Q5.options[answers.Q5];
  const goal = missionLabel(answers);

  const interest = new Set();
  for (const qid of ["Q2", "Q3"]) for (const i of answers[qid] || []) Q_BY_ID[qid].options[i].modules.forEach((m) => interest.add(m));
  const concept = new Set(plan.unknownConcept);

  const modTag = (id) => {
    const n = plan.need[id];
    const tags = [];
    if (interest.has(id)) tags.push(`<span class="tag star">★ 배우고 싶은 것</span>`);
    if (concept.has(id)) tags.push(`<span class="tag gray">무엇인지부터 소개</span>`);
    else if (n >= 2) tags.push(`<span class="tag red">처음 배움</span>`);
    else if (n >= 1) tags.push(`<span class="tag yellow">혼자 하도록 연습</span>`);
    return tags.join("");
  };

  const weekHtml = plan.weeks.map((w, k) => {
    const no = k + 1;
    if (w.type === "final") {
      return `<div class="week final"><div class="wk">${no}주차<small>마무리</small></div><div>
        <div class="mod">총복습 + 실전 미션</div>
        <div class="goal">🎯 미션: <b>${esc(w.mission)}</b>${w.missionFrom === "text" ? " (직접 말씀하신 목표)" : w.missionFrom === "pick" ? " (직접 고르신 목표)" : ""}</div>
        <div class="flow">1~5주 배운 것 다시 해보기 15분 → 미션 혼자 해보기 10분 → 다음에 배울 것 안내 5분</div></div></div>`;
    }
    const mods = w.modules.map((id) => MODULE_BY_ID[id]);
    const opening = no === 1 ? "휴대폰 상태 확인 · 곤란했던 일 먼저 해결 5분" : "지난주 복습 5분";
    if (w.type === "practice") {
      const m = mods[0];
      return `<div class="week"><div class="wk">${no}주차<small>반복 연습</small></div><div>
        <div class="mod">${m ? esc(m.title) + " 다시 연습" : "배운 것 반복 연습"}</div>
        <div class="goal">어려웠던 부분을 천천히 반복해서 혼자 할 수 있게 만들어요</div>
        <div class="flow">${opening} → 반복 연습 20분 → 정리·숙제 5분</div></div></div>`;
    }
    const newMin = mods.reduce((s, m) => s + m.minutes, 0);
    const extra = SCHEDULE.capacity - newMin;
    return `<div class="week"><div class="wk">${no}주차<small>약 30분</small></div><div>
      ${mods.map((m) => `<div class="mod">${esc(m.title)}${modTag(m.id)}</div><div class="goal">${esc(m.goal)}</div><div class="hw">🏠 숙제: ${esc(m.homework)}</div>`).join("")}
      <div class="flow">${opening} → 새로 배우기 ${newMin}분${extra >= 5 ? ` → 혼자 해보기 ${extra}분` : ""} → 정리·숙제 5분</div></div></div>`;
  }).join("");

  const nextHtml = plan.next.length
    ? `<ul class="next-list">${plan.next.map((id) => `<li>${esc(MODULE_BY_ID[id].title)} — ${esc(MODULE_BY_ID[id].goal)}</li>`).join("")}</ul>`
    : `<p class="next-list">6주 안에 필요한 내용을 모두 담았어요.</p>`;

  const handoutRows = plan.weeks.map((w, k) => {
    const no = k + 1;
    if (w.type === "final") return `<tr class="h-final"><th>${no}주차</th><td><b>🎯 미션</b><br>${esc(w.mission)}</td><td>지금까지 배운 것 다시 해보기</td></tr>`;
    const mods = w.modules.map((id) => MODULE_BY_ID[id]);
    if (w.type === "practice") return `<tr><th>${no}주차</th><td>${mods[0] ? esc(mods[0].title) : "배운 것"} 다시 연습</td><td>어려웠던 것 한 번 더 해보기</td></tr>`;
    return `<tr><th>${no}주차</th><td>${mods.map((m) => esc(m.title)).join("<br>")}</td><td>${mods.map((m) => esc(m.homework)).join("<br>")}</td></tr>`;
  }).join("");

  const who = `${esc(student.name)}${student.birthYear ? ` <span class="muted">(${esc(student.birthYear)}년생)</span>` : ""}`;
  $app.innerHTML = `
    <section class="result staff">
      <h1>${who} 님 맞춤 교육 계획</h1>
      <div class="date">설문일 ${fmtDate(student.survey.date)} · 한 회 25~30분 · 6주${student.consent ? "" : " · 개인정보 미동의(번호로 기록)"}</div>

      ${plan.warnings.length ? `<div class="warn">${plan.warnings.map((w) => `<p>⚠ ${esc(w)}</p>`).join("")}</div>` : ""}

      <h2>배우고 싶은 것</h2>
      ${q1 ? `<p class="goal-line">가장 바라는 것: <b>${esc(q1.label)}</b></p>` : ""}
      ${q2.length ? `<p class="goal-line">꼭 배우고 싶은 것: <b>${q2.map(esc).join(", ")}</b></p>` : ""}
      ${q3.length ? `<p class="goal-line">요즘 곤란한 일: <b>${q3.map(esc).join(", ")}</b></p>` : ""}
      ${goal ? `<p class="goal-line">6주 뒤 목표: <b>${esc(goal)}</b></p>` : ""}
      ${q5 ? `<p class="goal-line">배우는 방식: <b>${esc(q5.label)}</b></p>` : ""}

      <h2>지금 할 수 있는 것</h2>
      <div class="summary">
        <div class="sbox green"><h3>🟢 혼자 할 수 있어요</h3>${li(groups.can)}</div>
        <div class="sbox yellow"><h3>🟡 도와주면 할 수 있어요</h3>${li(groups.help)}</div>
        <div class="sbox red"><h3>🔴 새로 배워요</h3>${li([...groups.cannot, ...groups.unknown.map((x) => x + " (처음 들어봄)")])}</div>
      </div>
      ${groups.notneeded.length ? `<p class="goal-line">➖ 필요 없다고 하신 것: ${groups.notneeded.map(esc).join(", ")} <span class="muted">(시간표에서 뺐어요)</span></p>` : ""}
      ${plan.gateFailed ? `<p class="goal-line muted">※ 기본 조작부터 차근차근 시작하기 위해 일부 질문은 건너뛰었어요.</p>` : ""}

      <h2>6주 교육 시간표</h2>
      ${weekHtml}

      <h2>다음에 배우면 좋은 것</h2>
      ${nextHtml}

      ${opts.fresh && sheetEnabled() ? `<p class="sync-line no-print" id="sync-status">⏳ 구글 시트로 보내는 중…</p>` : ""}
      <div class="nav no-print">
        <button class="btn primary" id="print-elder">🖨️ 어르신용 인쇄 (큰 글씨)</button>
        <button class="btn ghost" id="print-staff">🖨️ 선생님용 인쇄</button>
      </div>
      <div class="nav no-print">
        ${opts.fresh && !state.fromStaff ? `<button class="btn ghost" id="home">새 설문 시작</button>` : ""}
        ${opts.fresh && state.fromStaff ? `<button class="btn primary" id="to-student">👩‍🏫 ${esc(student.name)} 님 기록 보기 →</button>` : ""}
        ${!opts.fresh ? `<button class="btn ghost" id="back">← ${esc(student.name)} 님 기록으로</button>` : ""}
      </div>
    </section>

    <section class="handout">
      <h1>${esc(student.name)} 님의 스마트폰 교실</h1>
      <p class="h-sub">한 번에 30분 · 6주 동안 함께 배워요</p>
      <table class="h-table">
        <thead><tr><th>주차</th><th>배울 것</th><th>집에서 해볼 것</th></tr></thead>
        <tbody>${handoutRows}</tbody>
      </table>
      <p class="h-foot">모르는 게 있으면 언제든 선생님께 물어보세요 😊<br>선생님 연락처: ______________________</p>
    </section>`;

  document.getElementById("print-elder").onclick = () => printAs("print-elder");
  document.getElementById("print-staff").onclick = () => printAs("print-staff");
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on("home", () => renderStart());
  on("to-student", () => renderStudent(student.id));
  on("back", () => renderStudent(student.id));
  window.scrollTo(0, 0);
}

function printAs(cls) {
  document.body.classList.remove("print-elder", "print-staff");
  document.body.classList.add(cls);
  window.addEventListener("afterprint", () => document.body.classList.remove(cls), { once: true });
  window.print();
}
