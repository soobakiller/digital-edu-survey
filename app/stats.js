/* =========================================================
 * 📊 통계 (선생님 화면)
 *  - 따로 입력하는 것 없음: 선생님이 남긴 기록(설문·수업 기록·예약·방문 기록)으로 자동 계산
 *  - 많이 배운 교육: 수업 기록에서 체크한 항목
 *  - 어려워하신 것: 수업 기록의 😓 표시 + 같은 주차를 3번 이상 수업한 항목(자동)
 *  - 처음 → 지금: 설문으로 필요했던 교육 중 몇 분이 배웠는지
 *  - 예약: 예약표의 교육 종류·취소
 *  이름은 나오지 않고 숫자만 (보고서용)
 * ========================================================= */

const HARD_AUTO_SESSIONS = 3;          // 같은 주차를 이만큼 수업하면 '어려워하심'으로 자동으로 셈
const STAT_PERIODS = [["month", "월별"], ["3m", "최근 3개월"], ["year", "올해"], ["all", "전체"]];
let statPeriod = "month";        // 처음 열면 이번 달
let statMonth = null;            // 월별에서 보는 달 "YYYY-MM"

/* 기간 → [시작일, 끝일] (YYYY-MM-DD). 끝은 이번 달 말(올해는 12/31) — 이번 달에 잡힌 예약도 세도록 */
function statRange(p) {
  const t = todayStr();
  const [y, m] = t.split("-").map(Number);
  const monthEnd = `${t.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
  if (p === "month") {
    const [my, mm] = (statMonth || t.slice(0, 7)).split("-").map(Number), ym = `${my}-${String(mm).padStart(2, "0")}`;
    return [`${ym}-01`, `${ym}-${String(new Date(my, mm, 0).getDate()).padStart(2, "0")}`];
  }
  if (p === "3m") { const d = new Date(y, m - 3, 1); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`, monthEnd]; }
  if (p === "year") return [`${y}-01-01`, `${y}-12-31`];
  return ["0000-00-00", "9999-99-99"];
}
const inRange = (d, [a, b]) => !!d && d.slice(0, 10) >= a && d.slice(0, 10) <= b;

/* 체크 항목 키 → 교육 하나 ("w3:C1" → C1, "adv:X1" → adv:X1, "w6:mission" → mission) */
function statItemOf(key) {
  if (key.startsWith("adv:")) return key;
  const m = /^w\d+:(.+)$/.exec(key);
  return m ? m[1] : key;
}
function statTitle(id) {
  if (id.startsWith("adv:")) { const a = ADVANCED.find((x) => `adv:${x.id}` === id); return a ? `[심화] ${a.title}` : id; }
  if (id === "review") return "총복습";
  if (id === "mission") return "6주차 실전 미션";
  return MODULE_BY_ID[id] ? MODULE_BY_ID[id].title : id;
}

/* 한 기간의 통계 계산 */
function computeStats(period, realOnly = false) {
  const range = statRange(period);
  const keep = (x) => !(realOnly && x.test);
  const raw = loadDb();
  const db = { students: raw.students.filter(keep), sessions: raw.sessions.filter(keep) };
  const byId = Object.fromEntries(db.students.map((s) => [s.id, s]));
  const sessions = db.sessions.filter((c) => byId[c.studentId] && inRange(c.date, range));
  const count = () => ({});
  const add = (map, id, who) => { (map[id] ||= new Set()).add(who); };

  // 1) 많이 배운 교육: 기간 안 수업에서 체크한 항목 (같은 분이 여러 번 해도 1명)
  const learned = count();
  sessions.forEach((c) => (c.checked || []).forEach((k) => add(learned, statItemOf(k), c.studentId)));

  // 2) 어려워하신 것
  const tapped = count(), auto = count(), notes = {};
  sessions.forEach((c) => (c.hard || []).forEach((k) => {
    const id = statItemOf(k);
    add(tapped, id, c.studentId);
    if ((c.memo || "").trim()) (notes[id] ||= []).push({ date: c.date, memo: c.memo.trim() });
  }));
  // 자동: 같은 주차 수업이 3번 이상이었던 항목 (그 주차의 마지막 수업이 기간 안일 때)
  db.students.forEach((s) => {
    if (!s.survey || !s.survey.plan) return;
    const done = doneOf(s);
    const mine = db.sessions.filter((c) => c.studentId === s.id);
    s.survey.plan.weeks.forEach((w, i) => {
      const no = i + 1;
      weekItems(w, no).forEach((x) => {
        const upTo = done[x.key] || "9999-99-99";
        const list = mine.filter((c) => c.week === no && c.date <= upTo);
        if (list.length < HARD_AUTO_SESSIONS) return;
        const last = list.map((c) => c.date).sort().pop();
        if (inRange(last, range)) add(auto, statItemOf(x.key), s.id);
      });
    });
  });
  const hardIds = [...new Set([...Object.keys(tapped), ...Object.keys(auto)])];
  const hard = hardIds.map((id) => {
    const people = new Set([...(tapped[id] || []), ...(auto[id] || [])]);
    return { id, title: statTitle(id), n: people.size, tapped: (tapped[id] || new Set()).size, auto: (auto[id] || new Set()).size,
      notes: (notes[id] || []).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3) };
  }).sort((a, b) => b.n - a.n || b.tapped - a.tapped);

  // 3) 처음 → 지금: 기간 안에 설문했거나 수업한 분 기준
  const active = db.students.filter((s) => s.survey && s.survey.plan &&
    (inRange(s.survey.date, range) || sessions.some((c) => c.studentId === s.id)));
  const need = {};
  active.forEach((s) => {
    const done = doneOf(s);
    const seen = {};
    s.survey.plan.weeks.forEach((w, i) => weekItems(w, i + 1).forEach((x) => {
      const id = statItemOf(x.key);
      if (id === "review" || id === "mission") return;
      seen[id] = seen[id] || !!done[x.key];
    }));
    Object.entries(seen).forEach(([id, ok]) => { const r = (need[id] ||= { need: 0, done: 0 }); r.need++; if (ok) r.done++; });
  });

  // 4) 예약
  const bookings = loadSched().bookings.filter((b) => keep(b) && !b.deleted && inRange(b.date, range));
  const kinds = {};
  bookings.filter((b) => !b.canceled).forEach((b) => {
    const k = WHAT_PRESETS.includes(b.what) ? b.what : b.what ? "기타" : "적지 않음";
    kinds[k] = (kinds[k] || 0) + 1;
  });
  const bookedPeople = new Set();
  bookings.filter((b) => !b.canceled).forEach((b) => b.people.forEach((p) => bookedPeople.add(p.studentId || p.name)));

  // 5) 방문 기록
  const visits = loadVisits().filter((v) => keep(v) && !v.deleted && inRange(v.date, range));
  const visitWhat = {};
  visits.forEach((v) => { if (v.what) visitWhat[v.what] = (visitWhat[v.what] || 0) + 1; });
  const tally = (key) => { const c = {}; visits.forEach((v) => { const k = v[key] || "미기록"; c[k] = (c[k] || 0) + 1; }); return c; };

  const top = (map) => Object.entries(map).map(([id, set]) => ({ id, title: statTitle(id), n: set.size })).sort((a, b) => b.n - a.n);
  return {
    range,
    lessons: sessions.length,
    learners: new Set(sessions.map((c) => c.studentId)).size,
    surveyed: db.students.filter((s) => s.survey && inRange(s.survey.date, range)).length,
    finished: db.students.filter((s) => s.survey && s.survey.plan && inRange(lastVisitOf(s), range) && progressOf(s).finished).length,
    learned: top(learned),
    hard,
    growth: Object.entries(need).map(([id, r]) => ({ id, title: statTitle(id), ...r })).sort((a, b) => b.need - a.need || b.done - a.done),
    booking: { total: bookings.filter((b) => !b.canceled).length, canceled: bookings.filter((b) => b.canceled).length, noShow: bookings.filter((b) => attendanceOf(b) === "no").length, people: bookedPeople.size,
      kinds: Object.entries(kinds).sort((a, b) => b[1] - a[1]) },
    visits: { total: visits.length, gender: tally("gender"), age: tally("age"), dong: Object.entries(tally("dong")).sort((a, b) => b[1] - a[1]), people: visits.reduce((n, v) => n + headCount(v), 0),
      what: Object.entries(visitWhat).sort((a, b) => b[1] - a[1]) },
    hasTest: raw.students.some((s) => s.test),
  };
}

/* ---------- 화면 ---------- */
function renderStats() {
  if (!staffUnlocked) return openStaff();
  const st = computeStats(statPeriod);
  const bars = (list, max, cls = "") => list.length ? `<div class="t-bars ${cls}">${list.map((x) => `
      <div class="t-bar"><span class="t-name">${esc(x.title)}</span>
        <span class="t-track"><i style="width:${Math.max(4, Math.round((x.n / max) * 100))}%"></i></span>
        <b>${x.n}명</b>${x.sub ? `<small>${x.sub}</small>` : ""}</div>`).join("")}</div>`
    : `<div class="s-empty">이 기간에 기록이 없어요</div>`;
  const maxOf = (list) => Math.max(1, ...list.map((x) => x.n));
  const learned = st.learned.slice(0, 10);
  const hard = st.hard.slice(0, 10);
  const growth = st.growth.slice(0, 10);
  const [a, b] = st.range;
  // 길어질 수 있는 목록은 6개만 보여 주고 나머지는 접어 둠
  const kv = (pre, list, none) => {
    const line = ([k, n]) => `<div><span>${pre}${esc(k)}</span><b>${n}건</b></div>`;
    if (!list.length) return `<div class="t-kv"><div><span>${none}</span><b>없음</b></div></div>`;
    return `<div class="t-kv">${list.slice(0, 6).map(line).join("")}</div>${list.length > 6 ? `<details class="t-more"><summary>나머지 ${list.length - 6}가지 보기</summary><div class="t-kv">${list.slice(6).map(line).join("")}</div></details>` : ""}`;
  };
  const vis = st.visits, maxAge = Math.max(1, ...AGE_GROUPS.map((x) => vis.age[x] || 0));
  const [sy, sm] = a.split("-").map(Number);

  $app.innerHTML = `
    <section class="staff t-page" data-view="stats">
      ${staffNav("stats")}
      <div class="t-top">
        <div class="t-periods">${STAT_PERIODS.map(([k, l]) => `<button class="${k === statPeriod ? "on" : ""}" data-p="${k}">${l}</button>`).join("")}</div>
        ${statPeriod === "month" ? `<div class="c-month t-month"><button class="s-icon" id="tprev" title="지난달">‹</button><b>${sy}년 ${sm}월</b><button class="s-icon" id="tnext" title="다음 달">›</button></div>` : ""}
        <span class="s-sub">${statPeriod === "all" ? "모든 기록" : `${md(a)} ~ ${md(b)}`} · 선생님이 남긴 기록으로 자동 계산</span>
        <button class="s-btn" id="tcsv" style="margin-left:auto">엑셀 받기</button>
      </div>
      ${st.hasTest ? `<div class="s-testnote">테스트 어르신 기록도 같이 세고 있어요 (엑셀에는 실제 기록만 들어가요)</div>` : ""}

      <div class="t-cards">
        <div class="v-card big"><small>수업</small><b>${st.lessons}</b>회 · <b>${st.learners}</b>명</div>
        <div class="v-card big"><small>새로 설문</small><b>${st.surveyed}</b>명</div>
        <div class="v-card big"><small>6주 수료</small><b>${st.finished}</b>명</div>
        <div class="v-card big"><small>예약</small><b>${st.booking.total}</b>건 · <b>${st.booking.people}</b>명${st.booking.canceled || st.booking.noShow ? `<div>취소 ${st.booking.canceled}건 · 미참 ${st.booking.noShow}건</div>` : ""}</div>
        <div class="v-card big"><small>방문 기록</small><b>${st.visits.total}</b>건 · <b>${st.visits.people}</b>명</div>
      </div>

      <div class="t-box t-visitors">
        <h2>📋 오신 분들 <small>방문 ${vis.total}건 · ${vis.people}명 (같이 오신 분 포함)</small></h2>
        ${vis.total ? `<div class="v-sum">
          <div class="v-card"><small>성별</small>여 <b>${vis.gender["여"] || 0}</b> · 남 <b>${vis.gender["남"] || 0}</b>${vis.gender["남녀"] ? ` · 섞여서 <b>${vis.gender["남녀"]}</b>` : ""}</div>
          <div class="v-card"><small>많이 온 동네</small>${vis.dong.slice(0, 3).map(([k, n]) => `<div>${esc(k)} <b>${n}</b></div>`).join("")}</div>
          <div class="v-card wide"><small>연령대</small>
            <div class="v-bars">${AGE_GROUPS.map((x) => `<div title="${x} ${vis.age[x] || 0}건"><i style="height:${((vis.age[x] || 0) / maxAge) * 80}%"></i><span>${x.replace("대", "")}</span><em>${vis.age[x] || ""}</em></div>`).join("")}</div></div>
        </div>` : `<div class="s-empty">이 기간에 방문 기록이 없어요</div>`}
      </div>

      <div class="t-grid">
        <div class="t-box">
          <h2>📘 많이 배운 교육 <small>수업 기록에서 체크한 것 · 배운 분 수</small></h2>
          ${bars(learned, maxOf(learned))}
        </div>
        <div class="t-box">
          <h2>😓 어려워하신 것 <small>😓 표시 + 같은 주차 ${HARD_AUTO_SESSIONS}번 이상 수업</small></h2>
          ${hard.length ? `<div class="t-bars hard">${hard.map((x) => `
            <div class="t-bar"><span class="t-name">${esc(x.title)}</span>
              <span class="t-track"><i style="width:${Math.max(4, Math.round((x.n / maxOf(hard)) * 100))}%"></i></span>
              <b>${x.n}명</b><small>${[x.tapped ? `😓 ${x.tapped}` : "", x.auto ? `여러 번 ${x.auto}` : ""].filter(Boolean).join(" · ")}</small>
              ${x.notes.length ? `<div class="t-notes">${x.notes.map((n) => `<div>📝 ${md(n.date)} ${esc(n.memo)}</div>`).join("")}</div>` : ""}
            </div>`).join("")}</div>`
            : `<div class="s-empty">아직 없어요 — 수업 기록에서 어려워하신 항목에 😓를 눌러 주세요</div>`}
        </div>
        <div class="t-box">
          <h2>📈 처음 → 지금 <small>설문에서 필요했던 분 중 배운 분</small></h2>
          ${growth.length ? `<div class="t-bars growth">${growth.map((x) => `
            <div class="t-bar"><span class="t-name">${esc(x.title)}</span>
              <span class="t-track"><i style="width:${Math.round((x.done / x.need) * 100)}%"></i></span>
              <b>${x.done}/${x.need}명</b><small>${Math.round((x.done / x.need) * 100)}%</small></div>`).join("")}</div>`
            : `<div class="s-empty">이 기간에 설문·수업한 분이 없어요</div>`}
        </div>
        <div class="t-box">
          <h2>📅 예약 · 📋 방문 <small>교육 종류별</small></h2>
          ${kv("예약 · ", st.booking.kinds, "예약")}
          ${kv("방문 · ", vis.what, "방문 기록")}
        </div>
      </div>
    </section>`;

  bindNav();
  document.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => { statPeriod = b.dataset.p; statMonth = null; renderStats(); }));
  document.getElementById("tcsv").onclick = () => downloadStatsCsv();
  const goMonth = (d) => { statMonth = ymd(new Date(sy, sm - 1 + d, 1)).slice(0, 7); renderStats(); };
  if (statPeriod === "month") { document.getElementById("tprev").onclick = () => goMonth(-1); document.getElementById("tnext").onclick = () => goMonth(1); }
  window.scrollTo(0, 0);
}

/* ---------- 엑셀(CSV) — 테스트 기록은 빼고 계산 ---------- */
function downloadStatsCsv() {
  const st = computeStats(statPeriod, true);
  const label = STAT_PERIODS.find(([k]) => k === statPeriod)[1];
  const period = statPeriod === "all" ? "전체" : `${st.range[0]} ~ ${st.range[1]}`;
  const rows = [
    [`디지털 e숲 교육 통계 (${statPeriod === "all" ? "전체 기간" : `${label}: ${period}`})`],
    [],
    ["요약"],
    ["수업", `${st.lessons}회`, `${st.learners}명`],
    ["새로 설문", `${st.surveyed}명`],
    ["6주 수료", `${st.finished}명`],
    ["예약", `${st.booking.total}건`, `${st.booking.people}명`, `취소 ${st.booking.canceled}건`, `미참 ${st.booking.noShow}건`],
    ["방문 기록", `${st.visits.total}건`, `${st.visits.people}명`],
    [],
    ["많이 배운 교육", "배운 분(명)"],
    ...st.learned.map((x) => [x.title, x.n]),
    [],
    ["어려워하신 것", "어려워하신 분(명)", "😓 표시(명)", `같은 주차 ${HARD_AUTO_SESSIONS}번 이상(명)`],
    ...st.hard.map((x) => [x.title, x.n, x.tapped, x.auto]),
    [],
    ["처음 → 지금 (설문에서 필요했던 교육)", "필요했던 분(명)", "배운 분(명)", "비율"],
    ...st.growth.map((x) => [x.title, x.need, x.done, `${Math.round((x.done / x.need) * 100)}%`]),
    [],
    ["예약 교육 종류", "건수"],
    ...st.booking.kinds,
    [],
    ["방문자 성별", "건수"], ...Object.entries(st.visits.gender),
    [],
    ["방문자 연령대", "건수"], ...Object.entries(st.visits.age).sort((a, b) => a[0].localeCompare(b[0])),
    [],
    ["방문자 거주동", "건수"], ...st.visits.dong.map(([k, n]) => [cellSafe(k), n]),
    [],
    ["방문 진행 내용", "건수"],
    ...st.visits.what.map(([k, n]) => [cellSafe(k), n]),
  ];
  const csv = rows.map((r) => r.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  a.download = `디지털e숲_교육통계_${statPeriod === "all" ? "전체" : st.range[0].slice(0, 7)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
