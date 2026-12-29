/* =========================================================
 * 설문 (선생님이 진행하는 한 화면 양식)
 * 선생님이 어르신께 여쭤보며 답을 누름 → 결과 만들기(=학생 등록) → 결과·인쇄
 * 답 형식(answers)은 planner.js 그대로
 * ========================================================= */

const QUESTIONS = [
  ...GOAL_QUESTIONS.map((q) => ({ ...q, part: 1 })),
  ...ABILITY_QUESTIONS.map((q) => ({ ...q, type: "ability", part: 2 })),
];

const $app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oneLine = (t) => String(t || "").replace(/\n/g, " ");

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
 * 설문 양식
 * ========================================================= */
let survey = null;   // { name, birthYear, consent, answers, existingId, otherOn }

function renderSurvey(pre) {
  if (!staffUnlocked) return openStaff();
  stopSpeak();
  // 작성 중인 설문이 있는데 새로 시작하려 하면 한 번 물어봄
  if (pre && survey && (Object.keys(survey.answers).length || survey.name) && !confirm("작성 중인 설문이 있어요. 지우고 새로 시작할까요?")) pre = null;
  if (pre || !survey) survey = { name: "", birthYear: "", consent: null, answers: {}, existingId: null, otherOn: false, ...(pre || {}) };
  const y = window.scrollY;
  $app.innerHTML = `
    <section class="staff sv" data-view="survey">
      ${staffNav("survey")}
      ${surveyHead()}
      <h2 class="sv-part">1부 · 배우고 싶은 것</h2>
      ${GOAL_QUESTIONS.map(qBlock).join("")}
      <h2 class="sv-part">2부 · 지금 할 수 있는 것 <small>어르신 답 그대로 눌러 주세요</small></h2>
      <div class="sv-legend">${ABILITY_KIND_ORDER.map((k) => `<span class="k ${ABILITY_KINDS[k].color}">${esc(ABILITY_KINDS[k].row)}</span>`).join("")}</div>
      ${ABILITY_QUESTIONS.map((q) => qBlock({ ...q, type: "ability" })).join("")}
      <div class="sv-foot" id="foot">${footHtml()}</div>
    </section>`;
  bindSurvey();
  if (pre) window.scrollTo(0, 0); else window.scrollTo(0, y);
}

function surveyHead() {
  const s = survey;
  const off = s.consent === false;
  return `
    <div class="sv-head">
      <div class="sv-who">
        <label>성함<input id="sv-name" type="text" autocomplete="off" placeholder="${off ? "번호로 기록돼요" : "예: 김영희"}" value="${esc(off ? "" : s.name)}" ${off ? "disabled" : ""}></label>
        <label>태어난 해<input id="sv-year" type="text" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="예: 1952" value="${esc(off ? "" : s.birthYear)}" ${off ? "disabled" : ""}></label>
        <div class="sv-consent"><span>개인정보 동의</span>
          <div class="sv-opts">
            <button class="chip ${s.consent === true ? "on" : ""}" data-consent="1">동의</button>
            <button class="chip ${s.consent === false ? "on" : ""}" data-consent="0">미동의 (번호로 기록)</button>
          </div>
        </div>
      </div>
      <details class="sv-consent-text"><summary>동의 내용 (어르신께 읽어 드리세요)</summary>
        <dl>${CONSENT.items.map((i) => `<dt>${esc(i.k)}</dt><dd>${esc(i.v)}</dd>`).join("")}</dl>
        <p>${esc(CONSENT.note)}</p>
        <button class="s-link" data-say="consent">🔊 읽어주기</button>
      </details>
      ${s.existingId ? `<p class="sv-note">다시 설문 — 결과를 만들면 교육 계획만 새로 바뀌고, 지금까지의 수업 기록은 그대로 남아요.</p>` : ""}
    </div>`;
}

function qBlock(q) {
  const a = survey.answers;
  const auto = q.type === "ability" ? autoKind(q, a) : null;
  const no = q.id.slice(1);
  let opts = "";
  if (auto) {
    opts = `<span class="sv-auto">자동: ${esc(ABILITY_KINDS[auto].row)} ${basicGateFailed(a) && q.skipIfBasicFail ? "(기본 조작이 어려워 묻지 않음)" : "(앞 답에 따라)"}</span>`;
  } else if (q.type === "single") {
    opts = q.options.map((o, i) => `<button class="chip ${a[q.id] === i ? "on" : ""}" data-q="${q.id}" data-i="${i}">${esc(o.label)}</button>`).join("");
  } else if (q.type === "multi") {
    const sel = a[q.id] || [];
    const full = sel.length >= q.max;
    opts = q.options.map((o, i) => { const on = sel.includes(i); return `<button class="chip ${on ? "on" : ""}" data-q="${q.id}" data-i="${i}" ${!on && full && !o.exclusive ? "disabled" : ""}>${on ? "✓ " : ""}${esc(o.label)}</button>`; }).join("");
  } else if (q.type === "mission") {
    const cur = a.Q4 || { pick: null, text: "" };
    const picks = a.Q2 || [];
    opts = (picks.length ? picks.map((i) => `<button class="chip ${cur.pick === i ? "on" : ""}" data-pick="${i}">${esc(Q_BY_ID.Q2.options[i].label)}</button>`).join("") : `<span class="sv-auto">2번에서 고른 것이 여기 나와요</span>`)
      + `<button class="chip ${survey.otherOn ? "on" : ""}" id="sv-other">다른 목표 직접 적기</button>`
      + (survey.otherOn ? `<input id="sv-mission" type="text" placeholder="${esc(q.placeholder)}" value="${esc(cur.text || "")}">` : "");
  } else {
    opts = abilityOptionsFor(q).map((o) => `<button class="chip k ${o.color} ${a[q.id] === o.kind ? "on" : ""}" data-q="${q.id}" data-kind="${o.kind}"><i></i>${esc(o.label)}</button>`).join("");
  }
  const done = auto || q.type === "mission" ? true : q.type === "multi" ? (a[q.id] || []).length > 0 : a[q.id] !== undefined;
  return `
    <div class="sv-q ${done ? "done" : ""} ${auto ? "auto" : ""}" id="q-${q.id}">
      <div class="sv-qh">
        <span class="sv-no">${no}</span>
        <span class="sv-text">${esc(oneLine(q.text))}${q.short ? ` <b class="sv-short">${esc(q.short)}</b>` : ""}
          ${q.sub ? `<small>${esc(q.sub)}</small>` : ""}${q.hint ? `<small>${esc(q.hint)}</small>` : ""}</span>
        ${auto ? "" : `<button class="sv-say" data-say="${q.id}" title="읽어주기">🔊</button>`}
      </div>
      ${q.example && !auto ? `<pre class="sv-example">${esc(q.example)}</pre>` : ""}
      <div class="sv-opts">${opts}</div>
    </div>`;
}


/* 아직 안 한 것: [{ id, label }] */
function surveyMissing() {
  const s = survey, a = s.answers, out = [];
  if (s.consent === null) out.push({ id: "sv-head", label: "동의" });
  else if (s.consent && !s.name.trim()) out.push({ id: "sv-head", label: "성함" });
  for (const q of GOAL_QUESTIONS) {
    if (q.type === "mission") continue;
    const ok = q.type === "multi" ? (a[q.id] || []).length > 0 : a[q.id] !== undefined;
    if (!ok) out.push({ id: "q-" + q.id, label: q.id.slice(1) + "번" });
  }
  for (const q of ABILITY_QUESTIONS) if (!autoKind(q, a) && !a[q.id]) out.push({ id: "q-" + q.id, label: q.id.slice(1) + "번" });
  return out;
}

function footHtml() {
  const miss = surveyMissing();
  const total = GOAL_QUESTIONS.length - 1 + ABILITY_QUESTIONS.filter((q) => !autoKind(q, survey.answers)).length + 1;
  return `
    <div class="sv-progress"><b>${total - miss.length}</b> / ${total}
      ${miss.length ? `<span>남은 것: ${miss.slice(0, 5).map((m) => `<button class="s-link" data-jump="${m.id}">${esc(m.label)}</button>`).join("")}${miss.length > 5 ? ` 외 ${miss.length - 5}개` : ""}</span>` : `<span class="ok">모두 답했어요</span>`}
    </div>
    <button class="s-btn" id="sv-reset">처음부터</button>
    <button class="s-btn primary" id="sv-done" ${miss.length ? "disabled" : ""}>결과 만들기 →</button>`;
}

function bindSurvey() {
  bindNav();
  const s = survey, a = s.answers;
  const redraw = () => renderSurvey();
  const $n = document.getElementById("sv-name"), $y = document.getElementById("sv-year");
  const refreshFoot = () => { document.getElementById("foot").innerHTML = footHtml(); bindFoot(); };
  $n.oninput = () => { s.name = $n.value; refreshFoot(); };
  $y.oninput = () => { $y.value = $y.value.replace(/\D/g, ""); s.birthYear = $y.value; };
  document.querySelectorAll("[data-consent]").forEach((b) => (b.onclick = () => { s.consent = b.dataset.consent === "1"; redraw(); }));
  document.querySelectorAll("[data-say]").forEach((b) => (b.onclick = () => {
    if (b.dataset.say === "consent") return speak([CONSENT.title, ...CONSENT.items.map((i) => `${i.k}: ${i.v}`), CONSENT.note].join(". "));
    const q = QUESTIONS.find((x) => x.id === b.dataset.say);
    const opts = q.type === "ability" ? abilityOptionsFor(q).map((o) => o.label) : q.type === "mission" ? (a.Q2 || []).map((i) => Q_BY_ID.Q2.options[i].label) : q.options.map((o) => o.label);
    speak([q.text, q.sub, q.example, ...opts].filter(Boolean).join(". "));
  }));

  document.querySelectorAll("[data-q]").forEach((b) => (b.onclick = () => {
    const q = QUESTIONS.find((x) => x.id === b.dataset.q);
    if (q.type === "single") a[q.id] = a[q.id] === +b.dataset.i ? undefined : +b.dataset.i;
    else if (q.type === "ability") a[q.id] = a[q.id] === b.dataset.kind ? undefined : b.dataset.kind;
    else {
      const i = +b.dataset.i;
      let sel = [...(a[q.id] || [])];
      if (q.options[i].exclusive) sel = sel.includes(i) ? [] : [i];
      else { sel = sel.filter((x) => !q.options[x].exclusive); sel = sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]; }
      a[q.id] = sel;
      if (q.id === "Q2" && a.Q4 && Number.isInteger(a.Q4.pick) && !sel.includes(a.Q4.pick)) delete a.Q4;   // 고른 목표가 빠지면 초기화
    }
    if (a[q.id] === undefined) delete a[q.id];
    redraw();
  }));
  document.querySelectorAll("[data-pick]").forEach((b) => (b.onclick = () => {
    const i = +b.dataset.pick;
    a.Q4 = a.Q4 && a.Q4.pick === i ? undefined : { pick: i, text: "" };
    if (!a.Q4) delete a.Q4;
    s.otherOn = false; redraw();
  }));
  const $o = document.getElementById("sv-other");
  if ($o) $o.onclick = () => {
    s.otherOn = !s.otherOn;
    if (s.otherOn) a.Q4 = { pick: null, text: (a.Q4 && a.Q4.text) || "" }; else delete a.Q4;
    redraw();
    if (s.otherOn) document.getElementById("sv-mission").focus();
  };
  const $m = document.getElementById("sv-mission");
  if ($m) $m.oninput = () => { a.Q4 = { pick: null, text: $m.value }; };
  bindFoot();
}

function bindFoot() {
  document.querySelectorAll("[data-jump]").forEach((b) => (b.onclick = () => {
    const el = document.getElementById(b.dataset.jump) || document.querySelector(".sv-head");
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1200);
  }));
  document.getElementById("sv-reset").onclick = () => {
    if (Object.keys(survey.answers).length && !confirm("지금까지 누른 답을 모두 지우고 처음부터 할까요?")) return;
    const keep = { name: survey.name, birthYear: survey.birthYear, consent: survey.consent, existingId: survey.existingId };
    survey = null;
    renderSurvey(keep);
  };
  document.getElementById("sv-done").onclick = finish;
}

/* =========================================================
 * 결과 만들기 = 학생 등록
 * ========================================================= */
function finish() {
  const s = survey;
  if (surveyMissing().length) return;
  const name = s.name.trim(), year = s.birthYear.trim();
  if (s.consent && year && (year.length !== 4 || +year < 1900 || +year > new Date().getFullYear())) { alert("태어난 해를 4자리로 넣어주세요 (예: 1952)"); return; }
  if (s.consent && !s.existingId) {
    const same = findSameStudent(name, year);
    if (same) {
      if (!confirm(`${name}${year ? `(${year}년생)` : ""} 님은 이미 기록이 있어요.\n같은 분이면 [확인] — 교육 계획만 새로 바뀌고 수업 기록은 그대로 남아요.\n다른 분이면 [취소]를 누르고 태어난 해를 확인해 주세요.`)) return;
      s.existingId = same.id;
    }
  }
  const answers = JSON.parse(JSON.stringify(s.answers));
  for (const q of ABILITY_QUESTIONS) if (autoKind(q, answers)) delete answers[q.id];
  const plan = buildPlan(answers);
  let student;
  if (s.existingId) {
    // 다시 설문: 계획만 새로 (수업 기록은 그대로)
    const db = loadDb();
    student = db.students.find((x) => x.id === s.existingId);
    student.survey = { date: nowIso(), answers, plan };
    student.consent = !!s.consent;
    if (s.consent) { student.name = name; student.birthYear = year; }
    student.updatedAt = nowIso(); student.synced = false;
    saveDb(db);
  } else {
    student = createStudent({
      name: s.consent ? name : `참여자-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      birthYear: s.consent ? year : "", consent: !!s.consent, answers, plan,
    });
  }
  survey = null;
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
    const troubles = (answers.Q3 || []).map((i) => Q_BY_ID.Q3.options[i]).filter((o) => !o.exclusive).map((o) => o.label);
    const opening = no !== 1 ? "지난주 복습 5분" : troubles.length ? `곤란했던 일 먼저 살펴보기 5분 (${troubles.slice(0, 2).map(esc).join(", ")}${troubles.length > 2 ? " 등" : ""})` : "휴대폰 상태 확인 5분";
    if (w.type === "practice") {
      const m = mods[0];
      return `<div class="week"><div class="wk">${no}주차<small>반복 연습</small></div><div>
        <div class="mod">${m ? esc(m.title) + " 다시 연습" : "배운 것 반복 연습"}</div>
        <div class="goal">어려웠던 부분을 천천히 반복해서 혼자 할 수 있게 만들어요</div>
        <div class="flow">${opening} → 반복 연습 20분 → 정리·숙제 5분</div></div></div>`;
    }
    const partOf = (id) => (w.parts || {})[id];                 // 예전에 만든 시간표에는 없음
    const newMin = mods.reduce((s, m) => s + (partOf(m.id) ? partOf(m.id).min : m.minutes), 0);
    const extra = SCHEDULE.capacity - newMin;
    return `<div class="week"><div class="wk">${no}주차<small>약 30분</small></div><div>
      ${mods.map((m) => {
        const part = partOf(m.id), steps = stepTexts(m.id, part), again = part && part.no > 1;
        const why = part && !again ? reasonsOf(answers, plan, m.id) : [];      // 까닭은 처음 나올 때만
        return `<div class="mod">${esc(m.title)}${partMark(part)}${again ? `<span class="tag star">지난번에 이어서 더 자세히</span>` : modTag(m.id)}</div>
          ${why.length ? `<div class="why">💬 ${why.map(esc).join(" · ")}</div>` : ""}
          ${steps.length ? `<ul class="steps">${steps.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : `<div class="goal">${esc(m.goal)}</div>`}
          <div class="hw">🏠 숙제: ${esc(homeworkOf(m, part))}</div>`;
      }).join("")}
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
    return `<tr><th>${no}주차</th><td>${mods.map((m) => esc(m.title) + partMark((w.parts || {})[m.id])).join("<br>")}</td><td>${mods.map((m) => esc(homeworkOf(m, (w.parts || {})[m.id]))).join("<br>")}</td></tr>`;
  }).join("");

  // 예전 방식으로 만든 시간표이고 아직 수업을 시작하지 않았으면, 같은 답으로 다시 만들 수 있음
  const canRemake = !opts.fresh && !sessionsOf(student.id).length && !Object.keys(student.done || {}).length
    && !plan.weeks.some((w) => w.parts);
  const who = `${esc(student.name)}${student.birthYear ? ` <span class="muted">(${esc(student.birthYear)}년생)</span>` : ""}`;
  $app.innerHTML = `
    <section class="result staff" data-view="result">
      <div class="no-print">${staffNav("survey")}</div>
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
      ${canRemake ? `<div class="remake no-print"><p>시간표 만드는 방식이 바뀌었어요. 답은 그대로 두고 시간표만 새로 만들 수 있어요.</p><button class="s-btn primary" id="remake">🔄 시간표 새로 만들기</button></div>` : ""}
      ${weekHtml}

      <h2>다음에 배우면 좋은 것</h2>
      ${nextHtml}

      ${opts.fresh && sheetEnabled() ? `<p class="sync-line no-print" id="sync-status">⏳ 구글 시트로 보내는 중…</p>` : ""}
      <div class="nav no-print">
        <button class="btn primary" id="print-elder">🖨️ 어르신용 인쇄 (큰 글씨)</button>
        <button class="btn ghost" id="print-staff">🖨️ 선생님용 인쇄</button>
      </div>
      <div class="nav no-print">
        ${opts.fresh ? `<button class="btn primary" id="to-student">👩‍🏫 ${esc(student.name)} 님 기록 보기 →</button>
          <button class="btn ghost" id="home">새 설문</button>` : `<button class="btn ghost" id="back">← ${esc(student.name)} 님 기록으로</button>`}
      </div>
    </section>

    <section class="handout">
      <h1>${esc(student.name)} 님의 스마트폰 교실</h1>
      <p class="h-sub">디지털 e숲 · 한 번에 30분 · 6주 동안 함께 배워요</p>
      <table class="h-table">
        <thead><tr><th>주차</th><th>배울 것</th><th>집에서 해볼 것</th></tr></thead>
        <tbody>${handoutRows}</tbody>
      </table>
      <p class="h-foot">모르는 게 있으면 언제든 선생님께 물어보세요 😊<br>선생님 연락처: ______________________</p>
    </section>`;

  document.getElementById("print-elder").onclick = () => printAs("print-elder");
  document.getElementById("print-staff").onclick = () => printAs("print-staff");
  const on = (id, fn) => { const el = document.getElementById(id); if (el) el.onclick = fn; };
  on("home", () => renderSurvey({}));
  on("remake", () => {
    const db = loadDb(), s = db.students.find((x) => x.id === student.id);
    s.survey = { ...s.survey, plan: buildPlan(s.survey.answers) };
    s.updatedAt = nowIso(); s.synced = false;
    saveDb(db);
    toast("시간표를 새로 만들었어요");
    renderResult(getStudent(s.id), {});
    if (sheetEnabled()) syncNow().then(afterSync);
  });
  on("to-student", () => renderStudent(student.id));
  bindNav();
  on("back", () => renderStudent(student.id));
  window.scrollTo(0, 0);
}

/* 두 번째 시간의 숙제는 처음부터 끝까지 혼자 해보는 것으로 */
const homeworkOf = (m, part) => (part && part.no > 1 && m.mission ? `혼자서 처음부터: ${m.mission}` : m.homework);

function printAs(cls) {
  document.body.classList.remove("print-elder", "print-staff");
  document.body.classList.add(cls);
  window.addEventListener("afterprint", () => document.body.classList.remove(cls), { once: true });
  window.print();
}
