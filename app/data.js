/* =========================================================
 * 설문 문항, 응답 보기, 교육 모듈 데이터
 * - 문구나 모듈을 바꿀 때는 이 파일만 고치면 됩니다.
 * - 코드(A1, E3 등)는 스마트폰_활용능력_분류표.md 와 같습니다.
 * ========================================================= */

/* ---------- 개인정보 수집·이용 동의 ----------
 * ※ 복지관 개인정보 처리 규정에 맞게 문구(특히 보관 기간)를 꼭 확인·수정하세요.
 */
const CONSENT = {
  title: "시작하기 전에 알려드려요",
  items: [
    { k: "무엇을 적나요", v: "성함, 태어난 해, 이 설문의 답, 그리고 수업 때마다 배운 내용과 선생님 메모" },
    { k: "왜 적나요", v: "어르신께 맞는 교육 계획을 짜고, 어느 선생님이 오셔도 이어서 가르쳐 드리기 위해서예요" },
    { k: "누가 보나요", v: "교육을 맡은 선생님들만 봐요" },
    { k: "어디에 두나요", v: "복지관 태블릿과 복지관 구글 문서에 보관해요" },
    { k: "언제 지우나요", v: "교육이 끝나면 복지관 규정에 따라 지워요" },
  ],
  note: "동의하지 않으셔도 교육은 똑같이 받으실 수 있어요. 이때는 성함 없이 번호로만 기록해요.",
};

/* ---------- 교육 모듈 ----------
 * minutes  : 새 내용 교육 시간(분). 한 회 = 복습 5 + 새 내용(최대 20) + 정리 5
 * prereq   : 먼저 배워야 하는 모듈 (아직 못 하는 경우에만 자동으로 앞에 넣음)
 * area     : 영역 (가중치 계산용)
 * goal     : 이걸 배우면 할 수 있는 것
 * homework : 집에서 해볼 것 (어르신용 결과지에 인쇄)
 * mission  : 6주차 실전 미션
 * 배열 순서 = 교육 순서 (기초 → 응용)
 */
const MODULES = [
  { id: "A1", area: "A", minutes: 20, prereq: [],          title: "스마트폰 기본 조작",       goal: "전원 켜기·끄기, 화면 잠금 풀기, 앱 열고 홈·뒤로 가기",
    homework: "하루 세 번, 휴대폰을 켜고 앱 하나를 열었다가 홈 화면으로 돌아오기", mission: "휴대폰을 켜고 원하는 앱을 열었다가 홈 화면으로 돌아오기" },
  { id: "B1", area: "B", minutes: 10, prereq: ["A1"],      title: "글씨 크게, 화면 밝게",     goal: "글자 크기·화면 밝기·소리 크기를 보기 편하게 바꾸기",
    homework: "글씨 크기를 한 단계씩 바꿔 보고, 제일 편한 크기로 정하기", mission: "글씨를 보기 편한 크기로 직접 바꾸기" },
  { id: "A6", area: "A", minutes: 20, prereq: ["A1"],      title: "글자 입력하기",           goal: "한글·숫자 입력, 지우기, 마이크 눌러 말로 입력하기",
    homework: "메모장에 매일 오늘 날씨 한 줄 써 보기", mission: "메모장에 내 이름과 전화번호 쓰기" },
  { id: "C3", area: "C", minutes: 10, prereq: ["A1"],      title: "전화 걸고 받기",          goal: "연락처에서 찾아 걸기, 받기, 스피커폰",
    homework: "연락처에서 가족 한 명을 찾아 전화 걸기", mission: "연락처에서 가족을 찾아 전화 걸기" },
  { id: "C4", area: "C", minutes: 10, prereq: ["A6"],      title: "연락처 저장하기",         goal: "새 번호 저장하기, 이름으로 찾기, 이름 고치기",
    homework: "자주 연락하는 사람 3명을 연락처에 저장하기", mission: "선생님 전화번호를 연락처에 저장하기" },
  { id: "I6", area: "I", minutes: 10, prereq: ["A1"],      title: "알람·약 먹을 시간 알림",    goal: "알람 맞추기, 끄기, 매일 반복 알람 만들기",
    homework: "약 먹는 시간이나 아침 기상 알람을 매일 반복으로 맞추기", mission: "매일 약 먹을 시간에 울리는 알람 맞추기" },
  { id: "B2", area: "B", minutes: 10, prereq: ["A1"],      title: "와이파이 연결하기",        goal: "와이파이에 연결해 데이터 요금 아끼기, 연결됐는지 확인하기",
    homework: "집이나 경로당 와이파이에 연결해 보기", mission: "복지관 와이파이에 혼자 연결하기" },
  { id: "D2", area: "D", minutes: 15, prereq: ["A6"],      title: "문자 보내기",             goal: "문자 읽기·쓰기·답장하기 (인증번호 문자는 남에게 알려주지 않기)",
    homework: "가족에게 하루 한 번 안부 문자 보내기", mission: "가족에게 안부 문자 보내기" },
  { id: "E1", area: "E", minutes: 15, prereq: ["A6"],      title: "카카오톡 대화하기",        goal: "카톡 읽기, 답장, 이모티콘, 단체방 보기",
    homework: "가족 단체방에 하루 한 번 인사 남기기", mission: "가족 단체방에 안부 인사 남기기" },
  { id: "F1", area: "F", minutes: 15, prereq: ["A1"],      title: "사진 찍고 찾아보기",       goal: "사진 찍기, 앞뒤 카메라 바꾸기, 갤러리에서 찾기",
    homework: "산책하면서 사진 3장 찍고 갤러리에서 다시 보기", mission: "꽃이나 풍경 사진 찍어서 다시 찾아보기" },
  { id: "E3", area: "E", minutes: 15, prereq: ["E1", "F1"], title: "카톡으로 사진 주고받기",   goal: "카톡으로 사진 보내기, 받은 사진 저장하기",
    homework: "찍은 사진 한 장을 가족에게 카톡으로 보내기", mission: "찍은 사진을 가족에게 카톡으로 보내기" },
  { id: "E5", area: "E", minutes: 10, prereq: ["E1"],      title: "카톡 영상통화",           goal: "보이스톡·페이스톡 걸고 받기",
    homework: "가족과 약속한 시간에 영상통화 한 번 하기", mission: "가족에게 카톡 영상통화 걸기" },
  { id: "E6", area: "E", minutes: 15, prereq: ["E1"],      title: "카톡 선물(기프티콘) 쓰기",  goal: "받은 선물 찾기, 가게에서 바코드 보여주기, 유효기간 확인",
    homework: "카톡 선물함에서 받은 선물과 유효기간 확인해 보기", mission: "받은 기프티콘을 열어 바코드 화면 띄우기" },
  { id: "K1", area: "K", minutes: 10, prereq: ["A1"],      title: "화면 잠금·비밀번호 관리",   goal: "화면 잠금 걸고 풀기 (비밀번호 또는 지문), 비밀번호 수첩에 적어 두기",
    homework: "정한 잠금 비밀번호를 수첩 안전한 곳에 적어 두기", mission: "화면 잠금을 직접 설정하고 풀기" },
  { id: "K2", area: "K", minutes: 20, prereq: [],          title: "사기 문자·전화 막기",      goal: "사기 문자 알아보기, 링크 누르지 않기, 번호 차단하기",
    homework: "모르는 번호 문자는 누르지 말고, 의심되면 가족이나 선생님께 보여주기", mission: "예시 문자 중 사기 문자를 골라내고, 그 번호 차단하기" },
  { id: "G1", area: "G", minutes: 15, prereq: ["A6"],      title: "인터넷 검색하기",          goal: "네이버에서 글자·말로 검색하기, 날씨·병원 전화번호 찾기",
    homework: "매일 아침 오늘 날씨 검색해 보기", mission: "오늘 날씨와 궁금한 것 하나 검색하기" },
  { id: "G7", area: "G", minutes: 15, prereq: ["A1"],      title: "말로 물어보기 (음성 비서·AI)", goal: "버튼 누르고 말로 질문하기, 날씨·전화 걸기·알람을 말로 시키기",
    homework: "\"오늘 날씨 알려줘\"를 말로 물어보기", mission: "말로 물어서 내일 날씨 알아보기" },
  { id: "G3", area: "G", minutes: 15, prereq: ["A1"],      title: "유튜브 보기",             goal: "영상 찾기, 전체 화면, 소리 조절",
    homework: "와이파이에 연결한 뒤 좋아하는 노래 영상 한 편 보기", mission: "좋아하는 노래 영상을 찾아서 보기" },
  { id: "G5", area: "G", minutes: 10, prereq: ["A1"],      title: "QR코드 찍기",            goal: "카메라로 QR코드 찍어서 열기",
    homework: "주변 안내문이나 전단지의 QR코드 찍어 보기", mission: "안내문의 QR코드를 찍어서 내용 열어 보기" },
  { id: "F3", area: "F", minutes: 15, prereq: ["F1"],      title: "사진 지우기, 동영상 찍기",    goal: "필요 없는 사진 지우기, 잘못 지운 사진 되살리기, 동영상 찍기",
    homework: "흔들린 사진 지우고 짧은 동영상 하나 찍어 보기", mission: "필요 없는 사진 지우고 짧은 동영상 찍기" },
  { id: "H1", area: "H", minutes: 20, prereq: ["A6"],      title: "앱 설치하고 지우기",       goal: "플레이스토어에서 앱 찾아 설치하고 지우기",
    homework: "안 쓰는 앱 하나 지워 보기", mission: "필요한 앱을 직접 찾아 설치하기" },
  { id: "I1", area: "I", minutes: 20, prereq: ["A6"],      title: "지도로 길찾기",           goal: "지도 앱으로 길찾기, 버스 도착 시간 확인",
    homework: "집 앞 버스 정류장 도착 시간 확인해 보기", mission: "복지관에서 집까지 가는 버스 찾기" },
  { id: "I3", area: "I", minutes: 20, prereq: ["A1"],      title: "키오스크 주문 연습",       goal: "무인 주문기로 메뉴 고르고 결제 단계까지 가기",
    homework: "키오스크 연습 앱으로 한 번 더 주문해 보기", mission: "연습 앱으로 커피 한 잔 주문해 보기" },
  { id: "I2", area: "I", minutes: 20, prereq: ["H1"],      title: "병원 예약, 택시 부르기",    goal: "병원 앱 예약, 택시 앱 호출",
    homework: "택시 앱에서 집 주소를 '자주 가는 곳'으로 저장하기", mission: "택시 앱에서 목적지까지 호출 화면 열어 보기" },
  { id: "J1", area: "J", minutes: 20, prereq: ["H1"],      title: "모바일뱅킹 조회",          goal: "은행 앱에서 잔액·거래내역 보기",
    homework: "은행 앱에서 이번 달 거래내역 확인해 보기", mission: "은행 앱에서 잔액 확인하기" },
  { id: "L1", area: "L", minutes: 15, prereq: ["A1"],      title: "휴대폰 문제 해결",         goal: "멈추면 껐다 켜기, 모르는 화면은 캡처해서 가족에게 보내기",
    homework: "모르는 화면이 나오면 캡처해서 가족에게 보내 보기", mission: "화면을 캡처해서 가족에게 보내기" },
];

/* 영역 기본 가중치 (기초·안전은 우선) */
const AREA_WEIGHT = { A: 1.5, B: 1.5, C: 1.5, K: 1.5 };

/* ---------- 1부: 기대와 목표 ---------- */
const GOAL_QUESTIONS = [
  {
    id: "Q1", type: "single",
    text: "이번 교육을 받고 나면,\n어떤 점이 가장 좋아졌으면 하세요?",
    hint: "하나만 골라주세요",
    options: [
      { label: "가족·친구와 더 편하게 연락하고 싶어요", areas: ["C", "D", "E"] },
      { label: "병원 예약, 길찾기, 주문 같은 생활 일을 혼자 하고 싶어요", areas: ["I"] },
      { label: "유튜브, 사진처럼 휴대폰을 즐겁게 쓰고 싶어요", areas: ["F", "G"] },
      { label: "모르는 게 생겨도 당황하지 않고 혼자 해결하고 싶어요", areas: ["A", "B", "H", "L"] },
      { label: "사기 문자, 보이스피싱 피해를 당하지 않았으면 해요", areas: ["K"] },
    ],
  },
  {
    id: "Q2", type: "multi", max: 3,
    text: "휴대폰으로 꼭 배우고 싶은 것을\n골라주세요.",
    hint: "3개까지 고를 수 있어요",
    // modules의 첫 번째가 대표 모듈 (6주차 미션에 사용)
    options: [
      { label: "가족과 얼굴 보며 영상통화", modules: ["E5"] },
      { label: "카톡으로 사진 주고받기", modules: ["E3", "F1"] },
      { label: "사진·동영상 잘 찍고 정리하기", modules: ["F1", "F3"] },
      { label: "유튜브로 보고 싶은 영상 보기", modules: ["G3", "B2"] },
      { label: "궁금한 것 검색하기", modules: ["G1"] },
      { label: "말로 물어보기 (AI·음성 비서)", modules: ["G7"] },
      { label: "알람·약 먹을 시간 알림", modules: ["I6"] },
      { label: "카톡 선물(기프티콘) 쓰기", modules: ["E6"] },
      { label: "QR코드 찍기", modules: ["G5"] },
      { label: "길찾기·버스 시간 확인", modules: ["I1"] },
      { label: "키오스크(무인 주문기) 쓰기", modules: ["I3"] },
      { label: "병원 예약·택시 부르기", modules: ["I2"] },
      { label: "은행 일 보기", modules: ["J1"] },
      { label: "사기 문자·전화 구별하기", modules: ["K2"] },
    ],
  },
  {
    id: "Q3", type: "multi", max: 10,
    text: "요즘 휴대폰 때문에\n불편하거나 곤란한 일이 있으세요?",
    hint: "해당하는 것을 모두 골라주세요",
    options: [
      { label: "글씨가 작아서 잘 안 보여요", modules: ["B1"] },
      { label: "잠금 비밀번호를 자꾸 잊어버려요", modules: ["K1"] },
      { label: "이상한 광고나 알림이 자꾸 떠요", modules: ["K2", "L1"] },
      { label: "가족이 보낸 사진을 못 열거나 못 찾아요", modules: ["E3", "F1"] },
      { label: "선물 받은 기프티콘을 못 쓰겠어요", modules: ["E6"] },
      { label: "앱을 설치하라는데 할 줄 몰라요", modules: ["H1"] },
      { label: "가게나 병원에서 기계로 주문·접수하기가 어려워요", modules: ["I3"] },
      { label: "수상한 문자나 전화가 와서 불안해요", modules: ["K2"] },
      { label: "휴대폰이 느려지거나 멈춰요", modules: ["L1"] },
      { label: "특별히 없어요", modules: [], exclusive: true },
    ],
  },
  {
    // 보기는 Q2에서 고른 것으로 자동 구성 + '다른 것' 직접 입력
    id: "Q4", type: "mission",
    text: "고르신 것 중에서, 6주 뒤에\n꼭 혼자 해내고 싶은 것 하나는요?",
    hint: "하나를 고르시거나, 다른 목표가 있으면 말씀해 주세요",
    placeholder: "예: 손주한테 카톡으로 사진 보내기",
  },
  {
    id: "Q5", type: "single",
    text: "어떤 방식으로 배우고 싶으세요?",
    hint: "하나만 골라주세요",
    options: [
      { label: "몇 가지만 확실하게, 반복해서 익히고 싶어요", pace: "deep" },
      { label: "이것저것 여러 가지를 두루 배우고 싶어요", pace: "wide" },
    ],
  },
];

/* ---------- 2부: 응답 보기 ----------
 * 모든 능력 문항은 아래 3개 + (문항별로) '뭔지 몰라요' + '필요 없어요'
 * row : 시트·엑셀에 기록되는 표시
 */
const ABILITY_KINDS = {
  can:       { need: 0, color: "green",  label: "혼자 할 수 있어요",        row: "🟢 혼자 함" },
  help:      { need: 1, color: "yellow", label: "도와주면 할 수 있어요",     row: "🟡 도움 필요" },
  cannot:    { need: 2, color: "red",    label: "해본 적 없어요 / 못 해요",   row: "🔴 못 함" },
  unknown:   { need: 2, color: "gray",   label: "그게 뭔지 잘 몰라요",       row: "⚪ 뭔지 모름" },
  notneeded: { need: 0, color: "none",   label: "필요 없어요",             row: "➖ 필요 없음" },
};
const ABILITY_KIND_ORDER = ["can", "help", "cannot", "unknown", "notneeded"];

/* 문항별 보기 목록 만들기 */
function abilityOptionsFor(q) {
  if (q.options) return q.options.map((o) => ({ ...ABILITY_KINDS[o.kind], ...o }));
  const opts = ["can", "help", "cannot"].map((k) => ({ kind: k, ...ABILITY_KINDS[k] }));
  if (q.unknown) opts.push({ kind: "unknown", ...ABILITY_KINDS.unknown, label: q.unknown });
  if (q.notNeeded) opts.push({ kind: "notneeded", ...ABILITY_KINDS.notneeded, label: q.notNeeded === true ? ABILITY_KINDS.notneeded.label : q.notNeeded });
  return opts;
}

/* ---------- 2부: 지금 할 수 있는 것 ----------
 * unknown          : '뭔지 몰라요' 보기 문구 (없으면 보기 안 나옴)
 * notNeeded        : '필요 없어요' 보기 (true = 기본 문구)
 * skipIfBasicFail  : Q6·Q7이 '못 함/모름'이면 묻지 않고 '못 함'으로 처리
 * assumeIf         : 다른 문항 답에 따라 묻지 않고 같은 답으로 처리
 */
const ABILITY_QUESTIONS = [
  { id: "Q6",  short: "앱 열기", modules: ["A1"],
    text: "휴대폰 화면을 켜고,\n쓰고 싶은 앱을 눌러서 열 수 있으세요?", sub: "앱: 카카오톡, 카메라처럼 화면에 있는 그림 버튼",
    unknown: "'앱'이 뭔지 잘 몰라요" },
  { id: "Q7",  short: "글자 입력", modules: ["A6"],
    text: "휴대폰으로 글자를 쳐서 입력할 수 있으세요?", sub: "예: 내 이름 쓰기" },
  { id: "Q8",  short: "글씨 크기", modules: ["B1"],
    text: "휴대폰 글씨 크기를\n크게 바꿀 수 있으세요?",
    unknown: "글씨 크기를 바꿀 수 있는 줄 몰랐어요", notNeeded: "지금 글씨도 잘 보여서 괜찮아요" },
  { id: "Q9",  short: "전화 걸기", modules: ["C3"],
    text: "연락처에서 사람을 찾아\n전화를 걸 수 있으세요?" },
  { id: "Q10", short: "연락처 저장", modules: ["C4"],
    text: "새 전화번호를 연락처에\n저장할 수 있으세요?" },
  { id: "Q11", short: "문자 보내기", modules: ["D2"], skipIfBasicFail: true,
    text: "문자 메시지를 써서\n보낼 수 있으세요?", notNeeded: "문자는 안 써요" },
  { id: "Q12", short: "카톡 답장", modules: ["E1"], skipIfBasicFail: true,
    text: "카카오톡으로 온 메시지에\n답장을 보낼 수 있으세요?",
    unknown: "카카오톡이 뭔지 잘 몰라요 / 휴대폰에 없어요", notNeeded: true },
  { id: "Q13", short: "카톡 사진 보내기", modules: ["E3"], skipIfBasicFail: true, assumeIf: { Q12: ["unknown"] },
    text: "카카오톡으로 사진을\n보낼 수 있으세요?", notNeeded: true },
  { id: "Q14", short: "카톡 영상통화", modules: ["E5"], skipIfBasicFail: true, assumeIf: { Q12: ["unknown"] },
    text: "카카오톡으로 얼굴 보면서\n영상통화를 할 수 있으세요?",
    unknown: "카톡으로 영상통화가 되는 줄 몰랐어요", notNeeded: true },
  { id: "Q15", short: "사진 찍기", modules: ["F1"], skipIfBasicFail: true,
    text: "사진을 찍고, 찍은 사진을\n다시 찾아볼 수 있으세요?", notNeeded: true },
  { id: "Q16", short: "검색", modules: ["G1"], skipIfBasicFail: true,
    text: "네이버 같은 곳에서\n궁금한 것을 찾아볼(검색할) 수 있으세요?",
    unknown: "'검색'이 뭔지 잘 몰라요", notNeeded: true },
  { id: "Q17", short: "유튜브", modules: ["G3"], skipIfBasicFail: true,
    text: "유튜브에서 보고 싶은 영상을\n찾아볼 수 있으세요?",
    unknown: "유튜브가 뭔지 잘 몰라요", notNeeded: true },
  { id: "Q18", short: "앱 설치", modules: ["H1"], skipIfBasicFail: true,
    text: "필요한 앱을 직접 찾아서\n휴대폰에 설치할 수 있으세요?", sub: "갤럭시는 '플레이스토어', 아이폰은 '앱스토어'에서 설치해요",
    unknown: "플레이스토어(앱스토어)가 뭔지 몰라요", notNeeded: true },
  { id: "Q19", short: "지도·버스", modules: ["I1"], skipIfBasicFail: true,
    text: "휴대폰 지도로 가는 길이나\n버스 시간을 찾아볼 수 있으세요?",
    unknown: "휴대폰으로 길을 찾을 수 있는 줄 몰랐어요", notNeeded: true },
  { id: "Q20", short: "사기 문자 대처", modules: ["K2"],
    text: "이런 문자가 오면 어떻게 하세요?",
    example: "[국제발신]\n고객님 택배가 주소 불명으로 보관 중입니다.\n주소 확인 ▶ http://bit.ly/x7k2q",
    options: [
      { kind: "can",     label: "모르는 번호니까 누르지 않고 지워요" },
      { kind: "help",    label: "가족이나 주변에 먼저 물어봐요" },
      { kind: "cannot",  label: "택배가 있나 싶어서 눌러 봐요" },
      { kind: "unknown", label: "잘 모르겠어요" },
    ] },
];

/* Q6 또는 Q7이 이 답이면 skipIfBasicFail 문항은 묻지 않음 */
const BASIC_GATE = { questions: ["Q6", "Q7"], kinds: ["cannot", "unknown"] };

/* ---------- 3부(선택): 선생님 실습 확인 ----------
 * 결과가 있으면 어르신 자기 평가보다 우선 반영
 */
const PRACTICE_CHECKS = [
  { id: "T1", text: "선생님 번호로 전화 걸어보기", questions: ["Q9"] },
  { id: "T2", text: "'안녕하세요' 문자 써보기 (보내지 않아도 돼요)", questions: ["Q7", "Q11"] },
  { id: "T3", text: "선생님 사진 한 장 찍어보기", questions: ["Q15"] },
];
const CHECK_RESULTS = [
  { value: "ok",     label: "✅ 혼자 해냄",       kind: "can" },
  { value: "helped", label: "🔸 도와드려서 해냄",   kind: "help" },
  { value: "fail",   label: "❌ 못 함",          kind: "cannot" },
];

/* ---------- 시간표 설정 ---------- */
const SCHEDULE = {
  totalWeeks: 5,                      // 1~5주차 교육, 6주차는 총복습+미션
  perWeek: { deep: 1, wide: 3 },      // 한 회에 새로 배우는 내용 수 ('확실하게'는 한 번에 하나만, 남는 시간은 혼자 해보기)
  capacity: 20,                       // 한 회 새 내용 최대 시간(분)
  unaskedBaseNeed: 0.5,               // 설문에서 묻지 않은 모듈의 기본 필요도
  interestWeightArea: 1.3,            // Q1에서 고른 영역
  interestWeightModule: 1.5,          // Q2·Q3에서 고른 모듈
};

/* ---------- 심화 교육 (6주 과정을 마친 분) ----------
 * 기본 6주에서 배운 것을 한 단계 넓히는 내용. 프로그래밍 같은 고급 기술이 아니라 '생활에서 더 쓰기'
 * caution 이 있는 항목: 돈·본인인증·개인정보가 걸려 있음 → 선생님이 그분께 맞는지 먼저 판단
 *   - 실제 계좌·카드 번호·비밀번호는 수업에서 다루지 않음 (선생님이 대신 입력하지 않음)
 *   - 결제·이체 직전 화면까지만 연습하고, 실제 처리는 본인 또는 가족·창구와
 */
const ADVANCED = [
  { id: "X1",  group: "소통",       title: "카톡 단체방 잘 쓰기",            goal: "가족방에 사진 여러 장 보내기, 알림 끄기, 방 나가기" },
  { id: "X2",  group: "소통",       title: "카톡 프로필·차단",          goal: "프로필 사진 바꾸기, 모르는 사람 차단하기" },
  { id: "X19", group: "소통",       title: "광고 카톡 막기",           goal: "광고 보내는 채널 차단하기, 안 쓰는 채팅방 나가기" },
  { id: "X20", group: "소통",       title: "카톡으로 내 위치 보내기",       goal: "카톡으로 지금 있는 곳 보내기, 받은 위치 열어 보기" },
  { id: "X21", group: "소통",       title: "이메일 쓰기",                   goal: "받은 메일 읽기, 짧은 메일 보내기",
    caution: "계정 로그인이 필요해요. 비밀번호는 어르신이 직접 입력하세요." },
  { id: "X3",  group: "사진·영상",  title: "사진 꾸미기", goal: "사진 자르기, 밝게 하기" },
  { id: "X4",  group: "사진·영상",  title: "사진 백업 (구글 포토)",          goal: "휴대폰을 바꾸거나 잃어버려도 사진이 남게 하기",
    caution: "구글 계정 로그인이 필요해요. 비밀번호는 어르신이 직접 입력하세요." },
  { id: "X5",  group: "사진·영상",  title: "유튜브 더 잘 쓰기",              goal: "좋아하는 채널 구독하기, 자막 크게 보기" },
  { id: "X6",  group: "생활",       title: "달력에 일정 넣고 알림 받기",     goal: "병원·약속 날짜 넣기, 하루 전 알림 받기" },
  { id: "X7",  group: "생활",       title: "메모·녹음 하기",   goal: "메모 앱에 적어 두기, 말로 녹음해 두기" },
  { id: "X8",  group: "생활",       title: "카메라 돋보기",      goal: "카메라로 작은 글씨 크게 보기" },
  { id: "X22", group: "생활",       title: "글자 복사해서 붙여넣기",        goal: "글자 길게 눌러 복사하기, 문자·카톡에 붙여넣기" },
  { id: "X23", group: "생활",       title: "홈 화면 정리",                  goal: "자주 쓰는 앱을 첫 화면으로 옮기기" },
  { id: "X9",  group: "생활",       title: "자주 가는 곳 저장·버스 도착 시간", goal: "집·병원 즐겨찾기 저장하기, 버스 도착 시간 보기" },
  { id: "X10", group: "생활",       title: "걸음 수 보기",         goal: "오늘 걸은 걸음 수 확인하기" },
  { id: "X11", group: "생활",       title: "사진 찍어 AI에게 물어보기",      goal: "약 봉투·고지서·식물 사진을 찍어 무엇인지 물어보기",
    caution: "주민번호·계좌번호가 보이는 사진은 올리지 않도록 함께 알려주세요." },
  { id: "X12", group: "관리·안전",  title: "휴대폰 정리·업데이트",           goal: "안 쓰는 앱·사진 지우기, 업데이트 하기" },
  { id: "X13", group: "관리·안전",  title: "수상한 앱 지우기",              goal: "모르는 앱 지우기, '원격 조종 앱 깔아라'는 말에 속지 않기" },
  { id: "X14", group: "관리·안전",  title: "잃어버린 휴대폰 찾기 설정",      goal: "휴대폰 찾기 켜기, 가족에게 위치 공유하기",
    caution: "계정 로그인과 위치 공유가 필요해요. 가족과 함께 하길 권해요." },
  { id: "X26", group: "PC·문서",    title: "컴퓨터로 글 쓰기 (한글)",     goal: "한글 프로그램 열어 글 쓰고 저장하기" },
  { id: "X27", group: "PC·문서",    title: "USB 쓰기",             goal: "USB 꽂아 사진·파일 열어 보기" },
  { id: "X15", group: "신중하게",   title: "모바일 뱅킹 이체",               goal: "내 계좌끼리 소액 이체, 이체 전 받는 사람 확인하는 습관",
    caution: "돈이 오가요. 실제 계좌·비밀번호는 수업에서 다루지 말고, 은행의 체험 화면이나 창구 안내를 권해요." },
  { id: "X16", group: "신중하게",   title: "배달앱·쇼핑 둘러보기",     goal: "물건 찾아보기, 결제 직전 화면까지 연습",
    caution: "카드 등록·결제는 본인이 직접. 수업은 결제 직전 화면까지만 연습해요." },
  { id: "X17", group: "신중하게",   title: "기차표·고속버스 예매",           goal: "시간표 보기, 좌석 고르기까지 연습",
    caution: "결제가 포함돼요. 실제 예매는 가족과 함께 하거나 본인이 직접 하도록 해요." },
  { id: "X18", group: "신중하게",   title: "건강보험·정부24 앱 조회", goal: "건강검진 결과 보기, 증명서 조회",
    caution: "본인인증과 민감한 개인정보가 있어요. 화면 안내만 하고 입력은 본인이 직접 해요." },
];
