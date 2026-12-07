/* =========================================================
 * 🧪 테스트 어르신 데이터
 * - 선생님 화면 → ⚙️ 설정 → "테스트 어르신 넣기"로 이 기기에 넣고, "지우기"로 한 번에 지움
 * - test: true 표시가 붙어 구글 시트로는 보내지 않음
 * - 설문 답만 정해 두고, 6주 계획은 실제 앱과 똑같이 planner.js로 계산
 * - 수업 기록은 오늘 기준 며칠 전으로 날짜를 만들고, 주차·배운 내용은 계산된 계획을 따라감
 * ========================================================= */

const T_MAIN = "박지수";      // 담당 선생님
const T_SUB = "이민호";       // 대체 선생님

/* 능력 문항 답: Q6~Q20 순서대로 (null = 묻지 않음) */
const abilities = (list) => Object.fromEntries(
  ["Q6", "Q7", "Q8", "Q9", "Q10", "Q11", "Q12", "Q13", "Q14", "Q15", "Q16", "Q17", "Q18", "Q19", "Q20"]
    .map((q, i) => [q, list[i]]).filter(([, v]) => v)
);

/* lessons: [며칠 전, 결과, 메모, 다음에 할 것(비우면 자동), 선생님]
 * 주차는 결과에 따라 자동으로 진행 (✅·🔸 → 다음 주차, ❌ → 같은 주차 다시) */
const SAMPLE_PEOPLE = [
  {
    name: "김영희", birthYear: "1952", consent: true, surveyDaysAgo: 14,
    story: "기본형 — 4주차 진행 중, 카톡 사진 보내기가 목표",
    answers: {
      Q1: 0, Q2: [1, 0], Q3: [0, 3], Q4: { pick: 1, text: "" }, Q5: 0,
      ...abilities(["can", "help", "unknown", "can", "help", "help", "help", "cannot", "unknown", "help", "cannot", "can", "unknown", "notneeded", "help"]),
    },
    lessons: [
      [12, "ok", "받침 넣기를 어려워하셨지만 이름 쓰기 성공. 글씨 크기도 최대로 바꿔 드림.", "", T_MAIN],
      [9, "helped", "카톡 답장은 도와드려서 성공. 채팅방 찾아 들어가기를 헷갈려 하심.", "", T_MAIN],
      [5, "ok", "사진 찍고 갤러리에서 찾기 혼자 하심. 손녀 사진 보여주시며 기뻐하심.", "", T_SUB],
    ],
  },
  {
    name: "박철수", birthYear: "1948", consent: true, surveyDaysAgo: 10,
    story: "왕초보 — 앱 열기·글자 입력부터. 1주차를 한 번 다시 함",
    answers: {
      Q1: 0, Q2: [0], Q3: [0, 7], Q4: { pick: 0, text: "" }, Q5: 0,
      // Q6·Q7이 '못 함'이라 Q11~Q19는 묻지 않음 (실제 설문과 동일)
      ...abilities(["cannot", "cannot", "unknown", "help", "cannot", null, null, null, null, null, null, null, null, null, "cannot"]),
      checks: { T1: "helped" },
    },
    lessons: [
      [8, "retry", "화면 켜기·잠금 풀기에서 시간이 많이 걸림. 손 떨림 있으셔서 길게 누르기가 어려움.", "1주차 다시: 화면 켜기, 잠금 풀기 천천히 반복", T_MAIN],
      [4, "ok", "잠금 풀기 혼자 하심. 집에서 하루 3번 연습하셨다고 함.", "", T_MAIN],
    ],
  },
  {
    name: "이순자", birthYear: "1955", consent: true, surveyDaysAgo: 0,
    story: "방금 설문만 마침 — 첫 수업 기록 테스트용, 여러 가지 두루 배우기",
    answers: {
      Q1: 1, Q2: [9, 3, 8], Q3: [6], Q4: { pick: 9, text: "" }, Q5: 1,
      ...abilities(["can", "can", "can", "can", "can", "can", "can", "help", "help", "can", "help", "unknown", "help", "cannot", "can"]),
    },
    lessons: [],
  },
  {
    name: "최만복", birthYear: "1950", consent: true, surveyDaysAgo: 24,
    story: "직접 말한 목표(손주와 영상통화), 카톡을 모름 — 5주차, 대체 선생님이 이어받음",
    answers: {
      Q1: 0, Q2: [0, 4], Q3: [5], Q4: { pick: null, text: "손주랑 영상통화하기" }, Q5: 0,
      ...abilities(["can", "help", "can", "can", "help", "can", "unknown", null, null, "can", "help", "can", "unknown", "notneeded", "can"]),
    },
    lessons: [
      [22, "ok", "", "", T_MAIN],
      [19, "ok", "카톡 설치는 아드님이 해두셨음. 친구 목록 보는 법 알려드림.", "", T_MAIN],
      [15, "helped", "영상통화 버튼 위치를 자꾸 잊으심. 스티커로 표시해 드림.", "", T_MAIN],
      [12, "retry", "가짜 택배 문자 예시에서 링크를 누르려고 하심. 다음에 같은 내용 다시.", "4주차 다시: 사기 문자 구별 연습부터", T_MAIN],
      [5, "ok", "가짜 문자 골라내기 성공. 박지수 선생님 휴가로 대신 진행함.", "5주차: 앱 설치하고 지우기 + 영상통화 5분 복습 (박지수 선생님 복귀 전까지 이민호가 진행)", T_SUB],
    ],
  },
  {
    name: "정옥순", birthYear: "1946", consent: true, surveyDaysAgo: 30,
    story: "6주 과정 모두 마침 — 수료 화면 테스트용",
    answers: {
      Q1: 4, Q2: [13, 6], Q3: [7, 2], Q4: { pick: 13, text: "" }, Q5: 1,
      ...abilities(["can", "can", "can", "can", "can", "can", "can", "can", "help", "can", "help", "help", "help", "help", "cannot"]),
    },
    lessons: [
      [28, "ok", "", "", T_MAIN],
      [24, "helped", "스팸 차단 설정은 따님 폰과 기종이 달라 헷갈려 하심.", "", T_MAIN],
      [21, "ok", "", "", T_MAIN],
      [17, "ok", "", "", T_MAIN],
      [10, "ok", "", "", T_SUB],
      [3, "ok", "미션 성공: 가짜 택배 문자 보고 바로 지우고 차단까지 하심. 수료!", "", T_MAIN],
    ],
  },
  {
    name: "김영희", birthYear: "1958", consent: true, surveyDaysAgo: 45,
    story: "동명이인(1958년생) — 한 달 넘게 안 오심, 은행 일 배우기",
    answers: {
      Q1: 1, Q2: [12, 11], Q3: [5], Q4: { pick: 12, text: "" }, Q5: 0,
      ...abilities(["can", "can", "notneeded", "can", "can", "can", "can", "can", "help", "can", "can", "can", "help", "help", "help"]),
    },
    lessons: [
      [43, "ok", "사기 문자 구별은 잘 하심. 은행 앱 설치는 다음 시간에.", "", T_MAIN],
    ],
  },
  {
    name: "참여자-0427", birthYear: "", consent: false, surveyDaysAgo: 7,
    story: "개인정보 미동의 — 이름 대신 번호로 기록",
    answers: {
      Q1: 3, Q2: [4, 5], Q3: [8], Q4: { pick: 4, text: "" }, Q5: 1,
      ...abilities(["can", "help", "can", "can", "can", "notneeded", "help", "notneeded", "notneeded", "can", "cannot", "can", "cannot", "help", "unknown"]),
    },
    lessons: [
      [3, "helped", "성함 밝히기 원치 않으심. 자판은 익숙하신데 띄어쓰기·글자 지우기를 어려워하심.", "", T_SUB],
    ],
  },
];

function daysAgo(n, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 0, 0, 0);
  return d;
}
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function sampleCount() { return loadDb().students.filter((s) => s.test).length; }

function loadSampleData() {
  clearSampleData();
  const db = loadDb();
  SAMPLE_PEOPLE.forEach((p, i) => {
    const plan = buildPlan(p.answers);
    const t = daysAgo(p.surveyDaysAgo, 9).toISOString();
    const id = `s_test_${i + 1}`;
    db.students.push({ id, name: p.name, birthYear: p.birthYear, consent: p.consent, createdAt: t, updatedAt: t,
      survey: { date: t, answers: p.answers, plan }, synced: false, test: true, story: p.story });

    let week = 1;
    p.lessons.forEach(([ago, result, memo, next, teacher], j) => {
      const w = plan.weeks[week - 1];
      const nw = plan.weeks[week];
      const auto = result === "retry" ? `${week}주차 다시: ${weekTitle(w)}`
        : result === "helped" ? (nw ? `${week}주차 복습 5분 → ${week + 1}주차: ${weekTitle(nw)}` : `${weekTitle(w)} 한 번 더 복습`)
        : (nw ? `${week + 1}주차: ${weekTitle(nw)}` : "6주 과정 마무리 — 다음 과정 안내");
      const d = daysAgo(ago, 10 + (j % 3));
      db.sessions.push({ id: `c_test_${i + 1}_${j + 1}`, studentId: id, date: localDay(d), week,
        modules: w.type === "final" ? [] : w.modules.slice(), result, memo, next: next || auto, teacher,
        createdAt: d.toISOString(), synced: false, test: true });
      if (result !== "retry" && week < plan.weeks.length) week++;
    });
  });
  saveDb(db);
  return SAMPLE_PEOPLE.length;
}

function clearSampleData() {
  const db = loadDb();
  const ids = new Set(db.students.filter((s) => s.test).map((s) => s.id));
  db.students = db.students.filter((s) => !s.test);
  db.sessions = db.sessions.filter((c) => !c.test && !ids.has(c.studentId));
  saveDb(db);
  return ids.size;
}
