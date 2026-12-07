/* =========================================================
 * 설문 응답 → 맞춤 6주 시간표 계산
 * answers = {
 *   Q1: 보기번호, Q2: [보기번호], Q3: [보기번호],
 *   Q4: { pick: Q2 보기번호 | null, text: "직접 말한 목표" },
 *   Q5: 보기번호,
 *   Q6~Q20: "can" | "help" | "cannot" | "unknown" | "notneeded"  (건너뛴 문항은 값 없음)
 *   checks: { T1: "ok" | "helped" | "fail" }   (선생님 실습 확인, 선택)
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

function buildPlan(answers) {
  const { kinds, source } = finalKinds(answers);
  const pace = Q_BY_ID.Q5.options[answers.Q5 ?? 0].pace;
  const cap = SCHEDULE.capacity;
  const perWeek = SCHEDULE.perWeek[pace];
  const pack = (set) => packWeeks(set, cap, perWeek);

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
  const interestModules = new Set();
  for (const qid of ["Q2", "Q3"]) {
    for (const idx of answers[qid] || []) for (const m of Q_BY_ID[qid].options[idx].modules) interestModules.add(m);
  }
  for (const m of interestModules) {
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
      * (interestModules.has(m.id) ? SCHEDULE.interestWeightModule : 1);
  }
  const isFiller = (id) => !asked.has(id) && !interestModules.has(id);

  // 4) 선정
  const selected = new Set();
  const withPrereqs = (id, acc = new Set()) => {
    if (acc.has(id) || selected.has(id)) return acc;
    acc.add(id);
    for (const p of MODULE_BY_ID[id].prereq) if (need[p] > 0 && !notNeeded.has(p)) withPrereqs(p, acc);
    return acc;
  };
  const bundleCost = (id) => [...withPrereqs(id)].reduce((s, x) => s + MODULE_BY_ID[x].minutes, 0);
  const tryAdd = (id) => {
    const trial = new Set([...selected, ...withPrereqs(id)]);
    if (pack(trial).length <= SCHEDULE.totalWeeks) { trial.forEach((x) => selected.add(x)); return true; }
    return false;
  };

  // 4-1) 6주차 미션과 관련된 교육을 가장 먼저 (미션이 수업과 따로 놀지 않도록)
  const warnings = [];
  const pick = answers.Q4 && Number.isInteger(answers.Q4.pick) ? Q_BY_ID.Q2.options[answers.Q4.pick] : null;
  const missionText = ((answers.Q4 && answers.Q4.text) || "").trim();
  let missionId = null;
  if (pick) {
    missionId = pick.modules[0];
    const toLearn = pick.modules.filter((m) => need[m] > 0);
    const ok = toLearn.every((m) => selected.has(m) || tryAdd(m));
    if (!ok) warnings.push(`6주차 미션(${pick.label})에 필요한 교육이 6주 안에 다 들어가지 않았어요. 미션을 더 쉬운 것으로 바꾸거나 일부 교육을 빼 주세요.`);
  } else if (missionText) {
    warnings.push(`직접 말씀하신 목표 "${missionText}"에 필요한 교육이 시간표에 들어 있는지 선생님이 확인해 주세요.`);
  }

  // 4-2) 안전 교육은 반드시 포함
  tryAdd("K2");

  // 4-3) 나머지는 점수 순
  const candidates = MODULES.map((m) => m.id)
    .filter((id) => need[id] > 0 && !notNeeded.has(id) && !MODULE_BY_ID[id].hidden)   // 지운(숨긴) 교육은 새 시간표에 넣지 않음
    .filter((id) => pace === "wide" || !isFiller(id))   // '확실하게'는 관심·부족한 것만
    .sort((a, b) => score[b] - score[a] || bundleCost(a) - bundleCost(b) || MODULE_BY_ID[a].order - MODULE_BY_ID[b].order);
  const left = [];
  for (const id of candidates) {
    if (selected.has(id)) continue;
    if (!tryAdd(id)) left.push(id);
  }

  // 5) 미션 정하기: 고른 것 → 직접 말한 것 → 점수 가장 높은 교육
  const ranked = [...selected].sort((a, b) => score[b] - score[a]);
  if (!missionId && !missionText) missionId = ranked[0] || null;
  const mission = pick ? MODULE_BY_ID[missionId].mission
    : missionText || (missionId ? MODULE_BY_ID[missionId].mission : "배운 것 중 하나를 혼자서 처음부터 끝까지 해 보기");

  // 6) 주차 배치 + 남는 주는 반복 연습 (미션 관련 교육부터)
  const lessonWeeks = pack(selected).map((mods) => ({ type: "lesson", modules: mods }));
  const practiceScore = { ...score };
  if (missionId && selected.has(missionId)) practiceScore[missionId] = Infinity;
  const weeks = [...lessonWeeks];
  while (weeks.length < SCHEDULE.totalWeeks) {
    weeks.push({ type: "practice", modules: practiceTargets(lessonWeeks, practiceScore, weeks.length) });
  }
  weeks.push({ type: "final", modules: [], mission, missionFrom: pick ? "pick" : missionText ? "text" : "auto" });

  // 7) 다음에 배우면 좋은 것
  const next = left.filter((id) => !isFiller(id) || need[id] >= 1).slice(0, 5);

  return {
    pace, kinds, source, need, score, weeks, next, mission, warnings,
    notNeeded: [...notNeeded], unknownConcept: [...unknownConcept],
    gateFailed: basicGateFailed(answers),
  };
}

/* 교육 순서대로, 선수 모듈보다 늦은(또는 같은) 주 중 자리가 남는 가장 이른 주에 넣음 */
function packWeeks(idSet, cap, perWeek = 99) {
  const ordered = [...idSet].sort((a, b) => MODULE_BY_ID[a].order - MODULE_BY_ID[b].order);
  const weeks = [], used = [], weekOf = {};
  for (const id of ordered) {
    const m = MODULE_BY_ID[id];
    let w = Math.max(0, ...m.prereq.filter((p) => p in weekOf).map((p) => weekOf[p]));
    while (w < weeks.length && (used[w] + m.minutes > cap || weeks[w].length >= perWeek)) w++;
    if (w === weeks.length) { weeks.push([]); used.push(0); }
    weeks[w].push(id); used[w] += m.minutes; weekOf[id] = w;
  }
  return weeks;
}

/* 배울 내용이 5주보다 적을 때: 점수(부족함×관심) 높은 것부터 반복 연습 */
function practiceTargets(lessonWeeks, score, k) {
  const all = lessonWeeks.flatMap((w) => w.modules).sort((a, b) => score[b] - score[a] ||
    MODULE_BY_ID[a].order - MODULE_BY_ID[b].order);
  if (!all.length) return [];
  return [all[(k - lessonWeeks.length) % all.length]];
}
