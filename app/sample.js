/* =========================================================
 * 🧪 테스트 어르신 데이터
 * - 선생님 화면 → ⚙️ 설정 → "테스트 어르신 넣기"로 이 기기에 넣고, "지우기"로 한 번에 지움
 * - test: true 표시가 붙어 구글 시트로는 보내지 않음
 * - 설문 답만 정해 두고, 6주 계획은 실제 앱과 똑같이 planner.js로 계산
 * - 수업 기록은 오늘 기준 며칠 전으로 날짜를 만들고, 주차·배운 내용은 계산된 계획을 따라감
 * ========================================================= */

/* 능력 문항 답: Q6~Q20 순서대로 (null = 묻지 않음) */
const abilities = (list) => Object.fromEntries(
  ["Q6", "Q7", "Q8", "Q9", "Q10", "Q11", "Q12", "Q13", "Q14", "Q15", "Q16", "Q17", "Q18", "Q19", "Q20"]
    .map((q, i) => [q, list[i]]).filter(([, v]) => v)
);

/* lessons: [며칠 전, 주차, 체크한 내용, 메모]
 *   주차 1~6: 체크한 내용 = "all" 또는 그 주차 항목 번호 [0, 1…]
 *   주차 0(심화): 체크한 내용 = ADVANCED id 목록 ["X1"] */
const SAMPLE_PEOPLE = [
  {
    name: "김영희", birthYear: "1952", consent: true, surveyDaysAgo: 14,
    story: "기본형 — 4주차 진행 중, 카톡 사진 보내기가 목표",
    answers: {
      Q1: 0, Q2: [1, 0], Q3: [0, 3], Q4: { pick: 1, text: "" }, Q5: 0,
      ...abilities(["can", "help", "unknown", "can", "help", "help", "help", "cannot", "unknown", "help", "cannot", "can", "unknown", "notneeded", "help"]),
    },
    lessons: [
      [12, 1, "all", "받침 넣기를 어려워하셨지만 이름 쓰기 성공. 글씨 크기도 최대로 바꿔 드림."],
      [9, 2, "all", "카톡 답장 성공. 채팅방 찾아 들어가기를 헷갈려 하셔서 다음에 5분 복습."],
      [5, 3, "all", "사진 찍고 갤러리에서 찾기 혼자 하심. 손녀 사진 보여주시며 기뻐하심."],
      [2, 4, [], "카톡에서 사진 보내는 '+' 버튼 찾기를 어려워하심. 다음에 4주차 다시."],
    ],
  },
  {
    name: "박철수", birthYear: "1948", consent: true, surveyDaysAgo: 10,
    story: "왕초보 — 기본 조작부터. 1주차를 세 번 만에 마침 (통계: 같은 주차 3번 → 어려워하심 자동)",
    answers: {
      Q1: 0, Q2: [0], Q3: [0, 7], Q4: { pick: 0, text: "" }, Q5: 0,
      // Q6·Q7이 '못 함'이라 Q11~Q19는 묻지 않음 (실제 설문과 동일)
      ...abilities(["cannot", "cannot", "unknown", "help", "cannot", null, null, null, null, null, null, null, null, null, "cannot"]),
      checks: { T1: "helped" },
    },
    lessons: [
      [8, 1, [], "화면 켜기·잠금 풀기에서 시간이 많이 걸림. 손 떨림 있으셔서 길게 누르기가 어려움. 다음에 1주차 다시."],
      [6, 1, [], "잠금 풀기 아직 어려워하심. 길게 누르기 대신 두 번 누르기로 설정 바꿔 드림. 다음에 1주차 다시."],
      [4, 1, "all", "잠금 풀기 혼자 하심. 집에서 하루 3번 연습하셨다고 함."],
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
    story: "직접 말한 목표(손주와 영상통화), 카톡을 모름 — 5주차, 메모가 많은 분",
    answers: {
      Q1: 0, Q2: [0, 4], Q3: [5], Q4: { pick: null, text: "손주랑 영상통화하기" }, Q5: 0,
      ...abilities(["can", "help", "can", "can", "help", "can", "unknown", null, null, "can", "help", "can", "unknown", "notneeded", "can"]),
    },
    lessons: [
      [22, 1, "all", ""],
      [19, 2, "all", "카톡 설치는 아드님이 해두셨음. 친구 목록 보는 법도 알려드림."],
      [15, 3, "all", "영상통화 버튼 위치를 자꾸 잊으심. 스티커로 표시해 드림. 다음에 5분 복습."],
      [12, 4, [], "가짜 택배 문자 예시에서 링크를 누르려고 하심. 다음에 4주차 다시."],
      [5, 4, "all", "가짜 문자 골라내기 성공. 추가로 영상통화 복습함 — 이제 혼자 거심."],
    ],
  },
  {
    name: "정옥순", birthYear: "1946", consent: true, surveyDaysAgo: 30,
    story: "6주 과정 수료 후 심화 교육 중",
    answers: {
      Q1: 4, Q2: [13, 6], Q3: [7, 2], Q4: { pick: 13, text: "" }, Q5: 1,
      ...abilities(["can", "can", "can", "can", "can", "can", "can", "can", "help", "can", "help", "help", "help", "help", "cannot"]),
    },
    lessons: [
      [28, 1, [0], "알람 맞추기 성공. 영상통화는 시간이 모자라 다음에."],
      [24, 1, [1], "영상통화 성공. 추가로 스팸 차단 설정 미리 보여드림."],
      [21, 2, "all", "스팸 차단 설정은 따님 폰과 기종이 달라 헷갈려 하심."],
      [17, 3, "all", ""],
      [13, 4, "all", ""],
      [10, 5, "all", ""],
      [3, 6, "all", "미션 성공: 가짜 택배 문자 보고 바로 지우고 차단까지 하심. 수료!"],
      [1, 0, ["X1"], "수료 후 심화로 오심. 가족 단톡방 알림 끄기 배움. 다음엔 사진 꾸미기 원하심."],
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
      [43, 1, "all", "사기 문자 구별은 잘 하심. 은행 앱 설치는 다음 시간에."],
      [40, 2, [], "앱 설치 화면에서 헷갈려 하심. 다음에 2주차 다시."],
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
      [3, 1, [], "성함 밝히기 원치 않으심. 자판은 익숙하신데 띄어쓰기·글자 지우기를 어려워하심. 다음에 1주차 이어서."],
      [1, 1, [0], "글자 지우기는 이제 하심. 띄어쓰기는 아직 헷갈려 하심."],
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

    const done = {};
    p.lessons.forEach(([ago, week, which, memo], j) => {
      const items = week === 0 ? [] : weekItems(plan.weeks[week - 1], week);
      const checked = week === 0 ? which.map((x) => `adv:${x}`) : (which === "all" ? items : which.map((k) => items[k])).map((x) => x.key);
      const d = daysAgo(ago, 10 + (j % 3));
      checked.forEach((k) => (done[k] = localDay(d)));
      // 메모에 '어려워·헷갈려·잊으심·다시'가 있으면 그 주차 첫 항목을 😓로 (통계 테스트용)
      const hard = week > 0 && /어려|헷갈|잊으|다시/.test(memo) ? [items[0].key] : [];
      db.sessions.push({ id: `c_test_${i + 1}_${j + 1}`, studentId: id, date: localDay(d), week, checked, memo,
        ...(hard.length ? { hard } : {}), createdAt: d.toISOString(), synced: false, test: true });
    });
    db.students[db.students.length - 1].done = done;
  });
  saveDb(db);
  loadSampleSchedule();
  loadSampleVisits();
  return SAMPLE_PEOPLE.length;
}

function clearSampleData() {
  const db = loadDb();
  const ids = new Set(db.students.filter((s) => s.test).map((s) => s.id));
  db.students = db.students.filter((s) => !s.test);
  db.sessions = db.sessions.filter((c) => !c.test && !ids.has(c.studentId));
  saveDb(db);
  clearSampleSchedule();
  clearSampleVisits();
  return ids.size;
}
