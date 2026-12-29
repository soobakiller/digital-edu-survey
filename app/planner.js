/* =========================================================
 * 설문 응답 → 맞춤 6주 시간표 계산
 * answers = {
 *   Q1: 보기번호, Q2: [보기번호], Q3: [보기번호],
 *   Q4: { pick: Q2 보기번호 | null, text: "직접 말한 목표" },
 *   Q5: 보기번호,
 *   Q6~Q20: "can" | "help" | "cannot" | "unknown" | "notneeded"  (건너뛴 문항은 값 없음)
 *   checks: { T1: "ok" | "helped" | "fail" }   (예전 설문에만 있음)
 * }
 * ========================================================= */

const MODULE_BY_ID = Object.fromEntries(MODULES.map((m, i) => [m.id, { ...m, order: i }]));
const Q_BY_ID = Object.fromEntries([...GOAL_QUESTIONS, ...ABILITY_QUESTIONS].map((q) => [q.id, q]));

function basicGateFailed(answers) {
  return BASIC_GATE.questions.some((q) => BASIC_GATE.kinds.includes(answers[q]));
}

/* 묻지 않고 자동으로 정해지는 문항이면 그 답, 아니면 null */
function autoKind(q, answers) {
  if (q.skipIfBasicFail && basicGateFailed(answers)) return "cannot";
  for (const [other, kinds] of Object.entries(q.assumeIf || {})) {
    if (kinds.includes(answers[other])) return answers[other];
  }
  return null;
}

/* 문항별 최종 답: 자동 처리 → 선생님 확인 → 어르신 답 순으로 우선 */
function finalKinds(answers) {
  const out = {}, source = {};
  for (const q of ABILITY_QUESTIONS) {
    const auto = autoKind(q, answers);
    if (auto) { out[q.id] = auto; source[q.id] = "auto"; }
    else if (answers[q.id]) { out[q.id] = answers[q.id]; source[q.id] = "self"; }
  }
  for (const c of PRACTICE_CHECKS) {
    const res = CHECK_RESULTS.find((r) => r.value === (answers.checks || {})[c.id]);
    if (!res) continue;
    for (const qid of c.questions) {
      if (source[qid] === "auto") continue;          // 묻지도 않은 문항은 건드리지 않음
      if (out[qid] !== res.kind) source[qid] = "checked";
      out[qid] = res.kind;
    }
  }
  return { kinds: out, source };
}

/* 고른 것을 얼마나 여러 번 짚었나: 2·3번에서 고름(+1, 딸린 교육은 +0.5), 4번 목표(+1), 1번에서 바라는 분야(+1) */
function focusOf(answers) {
  const f = {};
  for (const qid of ["Q2", "Q3"]) for (const i of answers[qid] || [])
    Q_BY_ID[qid].options[i].modules.forEach((m, k) => (f[m] = (f[m] || 0) + (k ? 0.5 : 1)));
  const pick = answers.Q4 && Number.isInteger(answers.Q4.pick) ? Q_BY_ID.Q2.options[answers.Q4.pick] : null;
  if (pick) f[pick.modules[0]] = (f[pick.modules[0]] || 0) + 1;
  const q1 = Q_BY_ID.Q1.options[answers.Q1];
  for (const m of Object.keys(f)) if (q1 && MODULE_BY_ID[m] && q1.areas.includes(MODULE_BY_ID[m].area)) f[m]++;
  return f;
}

/* 이번 시간에 할 단계 번호 (MODULE_STEPS 의 몇 번째). need = 필요도, no/of = 몇 번째 시간 / 모두 몇 번 */
function stepsFor(need, no, of) {
  if (of === 1) return need >= 2 ? [0, 1, 2] : need >= 1 ? [1, 2, 3] : [2, 3];
  if (need >= 2) return no === 1 ? [0, 1] : [2, 3];
  return no === 1 ? [1, 2] : [3];
}
/* 단계 글. 선생님이 📚 교육 내용에서 설명을 고쳤거나 새로 추가한 교육이면 [] (고친 설명을 보여 줌) */
function stepTexts(id, part) {
  const m = MODULE_BY_ID[id], base = DEFAULT_MODULES.find((x) => x.id === id);
  if (!part || !m || !base || m.goal !== base.goal || !MODULE_STEPS[id]) return [];
  return part.steps.map((i) => MODULE_STEPS[id][i]).filter(Boolean);
}
const partMark = (part) => (part && part.of > 1 ? ` ${"①②③"[part.no - 1]}` : "");

/* 이 교육이 들어간 까닭 (설문 답 그대로) */
function reasonsOf(answers, plan, id) {
  const out = [];
  const pick = answers.Q4 && Number.isInteger(answers.Q4.pick) ? Q_BY_ID.Q2.options[answers.Q4.pick] : null;
  if (pick && pick.modules[0] === id) out.push("6주 뒤 목표로 고르심");
  const said = (qid) => (answers[qid] || []).map((i) => Q_BY_ID[qid].options[i]).filter((o) => o.modules.includes(id)).map((o) => `"${o.label}"`);
  if (!out.length) said("Q2").slice(0, 1).forEach((t) => out.push(`${t} 배우고 싶어 하심`));
  said("Q3").slice(0, 1).forEach((t) => out.push(`${t} 곤란해하심`));
  const q = ABILITY_QUESTIONS.find((x) => x.modules.includes(id));
  if (q && plan.kinds[q.id]) out.push(`${q.short}: ${ABILITY_KINDS[plan.kinds[q.id]].row}`);
  const later = plan.weeks.flatMap((w) => w.modules || []).find((x) => MODULE_BY_ID[x] && MODULE_BY_ID[x].prereq.includes(id));
  if (later && out.length < 2) out.push(`'${MODULE_BY_ID[later].title}'에 필요함`);
  if (id === "K2" && out.length < 2) out.push("모든 분께 꼭 알려 드림");
  return out.slice(0, 3);
}

function buildPlan(answers) {
  const { kinds, source } = finalKinds(answers);
  const pace = Q_BY_ID.Q5.options[answers.Q5 ?? 0].pace;

  // 1) 모듈별 필요도
  const need = {}, asked = new Set(), notNeeded = new Set(), unknownConcept = new Set();
  for (const q of ABILITY_QUESTIONS) {
    const k = kinds[q.id];
    if (!k) continue;
    for (const m of q.modules) {
      need[m] = ABILITY_KINDS[k].need; asked.add(m);
      if (k === "notneeded") notNeeded.add(m);
      if (k === "unknown") unknownConcept.add(m);
    }
  }
  for (const m of MODULES) if (!asked.has(m.id)) need[m.id] = SCHEDULE.unaskedBaseNeed;

  // 2) 관심 반영 (배우고 싶다고 고른 것은 '필요 없어요'보다 우선)
  const q1 = Q_BY_ID.Q1.options[answers.Q1];
  const interestAreas = new Set(q1 ? q1.areas : []);
  const focus = focusOf(answers);
  const wished = (id) => id in focus;
  for (const m of Object.keys(focus)) {
    notNeeded.delete(m);
    if (!asked.has(m)) need[m] = 2;              // 묻지 않았지만 배우고 싶다고 함
    else if (need[m] === 0) need[m] = 0.5;       // 할 줄 알지만 더 배우고 싶다고 함
  }

  // 3) 점수
  const score = {};
  for (const m of MODULES) {
    score[m.id] = need[m.id]
      * (AREA_WEIGHT[m.area] || 1)
      * (interestAreas.has(m.area) ? SCHEDULE.interestWeightArea : 1)
      * (wished(m.id) ? SCHEDULE.interestWeightModule : 1);
  }
  const isFiller = (id) => !asked.has(id) && !wished(id);
  // 배우는 순서: 여러 번 고른 것 → 한 번 고른 것 → 바라는 분야 → 나머지(기초부터)
  const goalId = answers.Q4 && Number.isInteger(answers.Q4.pick) ? Q_BY_ID.Q2.options[answers.Q4.pick].modules[0] : null;   // 같으면 목표가 먼저
  const rank = (id) => (wished(id) ? 100 + focus[id] * 10 + (id === goalId ? 5 : 0) : interestAreas.has(MODULE_BY_ID[id].area) ? 10 : 0);
  const byRank = (a, b) => rank(b) - rank(a) || (wished(a) ? score[b] - score[a] : 0) || MODULE_BY_ID[a].order - MODULE_BY_ID[b].order;

  // 도와주면 하는 것(고르지 않은 것)과 이미 아는 안전 교육은 짧게 짚고 넘어감
  const light = (id) => !wished(id) && !isFiller(id) && need[id] < 2;
  const minutesOf = (id, no) => (no > 1 || light(id) ? Math.min(SCHEDULE.shortMinutes, MODULE_BY_ID[id].minutes) : MODULE_BY_ID[id].minutes);
  const opts = { cap: SCHEDULE.capacity, perWeek: SCHEDULE.perWeek[pace], light, minutesOf };

  // 4) 선정. parts = { 교육: 몇 번에 나눠 배우나 }
  let parts = {};
  const pack = (p) => packWeeks(lessonOrder(p, byRank, (id) => focus[id] >= SCHEDULE.strongFocus), opts);
  const withPrereqs = (id, acc = new Set()) => {
    if (acc.has(id) || parts[id]) return acc;
    acc.add(id);
    for (const p of MODULE_BY_ID[id].prereq) if (need[p] > 0 && !notNeeded.has(p)) withPrereqs(p, acc);
    return acc;
  };
  const bundleCost = (id) => [...withPrereqs(id)].reduce((s, x) => s + minutesOf(x, 1), 0);
  const fits = (trial) => { if (pack(trial).length > SCHEDULE.totalWeeks) return false; parts = trial; return true; };
  const tryAdd = (id) => { const t = { ...parts }; withPrereqs(id).forEach((x) => (t[x] = 1)); return fits(t); };
  const trySecond = (id) => parts[id] === 1 && need[id] >= 1 && fits({ ...parts, [id]: 2 });

  // 4-1) 6주차 미션과 관련된 교육을 가장 먼저 (미션이 수업과 따로 놀지 않도록)
  const warnings = [];
  const pick = answers.Q4 && Number.isInteger(answers.Q4.pick) ? Q_BY_ID.Q2.options[answers.Q4.pick] : null;
  const missionText = ((answers.Q4 && answers.Q4.text) || "").trim();
  let missionId = null;
  if (pick) {
    missionId = pick.modules[0];
    const toLearn = pick.modules.filter((m) => need[m] > 0);
    const ok = toLearn.every((m) => parts[m] || tryAdd(m));
    if (!ok) warnings.push(`6주차 미션(${pick.label})에 필요한 교육이 6주 안에 다 들어가지 않았어요. 미션을 더 쉬운 것으로 바꾸거나 일부 교육을 빼 주세요.`);
  } else if (missionText) {
    warnings.push(`직접 말씀하신 목표 "${missionText}"에 필요한 교육이 시간표에 들어 있는지 선생님이 확인해 주세요.`);
  }

  // 4-2) 안전 교육은 반드시 포함
  if (!parts.K2 && !tryAdd("K2")) warnings.push("시간표가 꽉 차서 사기 문자·전화 막기가 들어가지 못했어요. 복습 시간에 꼭 한 번 알려 드리세요.");

  // 4-3) 고르신 것: 여러 번 고른 것부터, 많이 고른 것은 두 번에 나눠 자세히
  const candidates = MODULES.map((m) => m.id)
    .filter((id) => need[id] > 0 && !notNeeded.has(id) && !MODULE_BY_ID[id].hidden);   // 지운(숨긴) 교육은 새 시간표에 넣지 않음
  const wishes = candidates.filter(wished).sort(byRank);
  for (const id of wishes) {
    if (!parts[id]) tryAdd(id);
    if (focus[id] >= SCHEDULE.strongFocus) trySecond(id);
  }
  // 4-4) 고르지 않았지만 부족한 것(점수 순), 고르신 것 한 번 더. '확실하게'는 한 번 더가 먼저
  const byScore = (a, b) => score[b] - score[a] || bundleCost(a) - bundleCost(b) || MODULE_BY_ID[a].order - MODULE_BY_ID[b].order;
  const addAll = (ids) => ids.sort(byScore).forEach((id) => { if (!parts[id]) tryAdd(id); });
  const lacking = () => addAll(candidates.filter((id) => !wished(id) && !isFiller(id)));
  const again = () => wishes.forEach(trySecond);
  if (pace === "deep") { again(); lacking(); }
  else { lacking(); again(); addAll(candidates.filter(isFiller)); }

  // 5) 미션 정하기: 고른 것 → 직접 말한 것 → 가장 먼저 배우는 관심 교육
  const ranked = Object.keys(parts).sort((a, b) => score[b] - score[a]);
  if (!missionId && !missionText) missionId = ranked[0] || null;
  const mission = pick ? MODULE_BY_ID[missionId].mission
    : missionText || (missionId ? MODULE_BY_ID[missionId].mission : "배운 것 중 하나를 혼자서 처음부터 끝까지 해 보기");

  // 6) 주차 배치 + 남는 주는 반복 연습 (미션 관련 교육부터)
  const lessonWeeks = pack(parts).map((units) => ({
    type: "lesson", modules: units.map((u) => u.id),
    parts: Object.fromEntries(units.map((u) => [u.id, { no: u.no, of: parts[u.id], min: minutesOf(u.id, u.no), steps: stepsFor(need[u.id], u.no, parts[u.id]) }])),
  }));
  const practiceScore = { ...score };
  if (missionId && parts[missionId]) practiceScore[missionId] = Infinity;
  const weeks = [...lessonWeeks];
  while (weeks.length < SCHEDULE.totalWeeks) {
    weeks.push({ type: "practice", modules: practiceTargets(lessonWeeks, practiceScore, weeks.length) });
  }
  weeks.push({ type: "final", modules: [], mission, missionFrom: pick ? "pick" : missionText ? "text" : "auto" });

  // 7) 다음에 배우면 좋은 것
  const next = candidates.filter((id) => !parts[id] && (!isFiller(id) || need[id] >= 1))
    .sort((a, b) => rank(b) - rank(a) || byScore(a, b)).slice(0, 5);

  return {
    pace, kinds, source, need, score, weeks, next, mission, warnings,
    notNeeded: [...notNeeded], unknownConcept: [...unknownConcept],
    gateFailed: basicGateFailed(answers),
  };
}

/* 배우는 순서대로 [{ id, no }]: 관심 순으로 놓되, 먼저 배워야 하는 것은 그 앞에.
 * 두 번째 시간은 많이 고른 것이면 바로 다음에, 아니면 맨 뒤에 */
function lessonOrder(parts, byRank, isStrong) {
  const ids = Object.keys(parts).sort(byRank), seen = new Set(), out = [], tail = [];
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    MODULE_BY_ID[id].prereq.filter((p) => parts[p]).forEach(visit);
    out.push({ id, no: 1 });
    if (parts[id] > 1) (isStrong(id) ? out : tail).push({ id, no: 2 });
  };
  ids.forEach(visit);
  return [...out, ...tail];
}

/* 순서대로, 자리가 남는 가장 이른 주에 넣음. 먼저 배울 것과 같은 주까지는 괜찮고, 두 번째 시간은 다음 주부터.
 * '확실하게'(한 번에 하나)라도 10분짜리 짧은 준비 하나는 같이 넣을 수 있음 */
function packWeeks(units, { cap, perWeek, light, minutesOf }) {
  const weeks = [], used = [], weekOf = {};
  for (const u of units) {
    const min = minutesOf(u.id, u.no);
    let w = u.no > 1 ? weekOf[u.id] + 1 : Math.max(0, ...MODULE_BY_ID[u.id].prereq.filter((p) => p in weekOf).map((p) => weekOf[p]));
    const full = (k) => {
      const main = weeks[k].filter((x) => !light(x.id)).length + (light(u.id) ? 0 : 1);
      return used[k] + min > cap || main > perWeek || weeks[k].length >= Math.max(2, perWeek);
    };
    while (w < weeks.length && full(w)) w++;
    while (w >= weeks.length) { weeks.push([]); used.push(0); }
    weeks[w].push(u); used[w] += min;
    if (u.no === 1) weekOf[u.id] = w;
  }
  return weeks;
}

/* 배울 내용이 5주보다 적을 때: 점수(부족함×관심) 높은 것부터 반복 연습 */
function practiceTargets(lessonWeeks, score, k) {
  const all = [...new Set(lessonWeeks.flatMap((w) => w.modules))].sort((a, b) => score[b] - score[a] ||
    MODULE_BY_ID[a].order - MODULE_BY_ID[b].order);
  if (!all.length) return [];
  return [all[(k - lessonWeeks.length) % all.length]];
}
