/* =========================================================
 * ❓ 사용법 — 담당 선생님이 안 계실 때 잠깐 맡은 분이 보는 안내
 *  - 앱 튜토리얼처럼 카드 한 장에 할 일 하나. 로그인 화면과 위 메뉴의 ? 에서 열림
 *  - 로그인 전에도 보이니 실제 이름·연락처·비밀번호는 적지 말 것 (그림 속 이름은 가짜)
 *  - 카드를 바꾸려면 아래 GUIDE 만 고치면 됨: title 제목 / text 설명 / pic 그림 / go [버튼 글, 열 화면]
 * ========================================================= */
const gRow = (time, name, what, att = "") => `<div class="c-row"><span class="t">${time}</span><span class="w"><b>${name}</b>님 ${what}</span>${att}</div>`;
const gTap = `<i class="g-tap">👆</i>`;
const GUIDE = [
  { title: "처음이셔도 괜찮아요", text: "오늘 하루 맡으셨다면 <b>이 세 가지</b>만 하시면 돼요.",
    pic: `<ol class="g-steps"><li><b>오신 분</b> 표시하기</li><li><b>새 예약</b> 받기</li><li>끝나면 <b>로그아웃</b></li></ol>` },
  { title: "예약하신 분이 오셨나요?", text: "<b>📋 방문 기록</b>을 열면 오늘 예약이 보여요. 오셨으면 <b>참석</b>, 안 오셨으면 <b>미참</b>을 누르세요.",
    pic: `<div class="c-list">${gRow("2:00", "김영희", "기초교육", `<span class="att"><span class="g-b in">✓ 참석${gTap}</span><span class="g-b">✗ 미참</span></span>`)}</div>`,
    go: ["오늘 예약 보기", () => openVisits()] },
  { title: "다음 주 예약도 바로", text: "참석이나 미참을 누르면 바로 물어봐요. 어르신께 여쭤보고 고르세요. 잘 모르겠으면 <b>안 잡기</b>를 누르세요.",
    pic: `<div class="n-ask"><div class="n-q"><b>김영희</b>님, 다음 주에도 예약할까요?</div><div class="n-btns"><span class="g-b main">같은 시간${gTap}</span><span class="g-b">다른 시간</span><span class="g-b">안 잡기</span></div></div>` },
  { title: "예약 없이 오셨나요?", text: "<b>📋 방문 기록</b>에서 <b>성별</b>과 <b>인원수</b>를 고르고 <b>저장</b>을 누르세요. 시간은 지금 시각으로 들어가 있어요. 이름은 몰라도 돼요.",
    pic: `<div class="g-flow"><div class="g-chips"><span class="g-b main">여</span><span class="g-b">남</span><span class="g-in">1명</span></div><i>▼</i><span class="g-b main">저장${gTap}</span><i>▼</i><span class="g-ok">✓ 저장했어요</span></div>`,
    go: ["방문 기록 열기", () => openVisits()] },
  { title: "예약 전화가 왔나요?", text: "<b>🎓 교육 · 예약</b>의 예약표에서 <b>날짜</b>를 누르고, 시간과 이름을 넣어 <b>예약 저장</b>을 누르세요. 빨간 날은 쉬는 날이에요.",
    pic: `<div class="g-flow"><div class="g-days"><span>15</span><span>16</span><span class="on">17${gTap}</span><span>18</span><span class="off">19</span></div><i>▼</i><div class="g-chips"><span class="g-in">오후 2:00</span><span class="g-in">이순자</span></div><span class="g-b main">예약 저장</span></div>`,
    go: ["예약표 열기", () => { schedMonth = null; renderSchedule(); }] },
  { title: "수업을 하셨나요?", text: "<b>👥 어르신 · 설문</b>에서 이름을 찾아 <b>✏️ 오늘 수업 기록</b>을 누르세요. 배운 것에 체크하고 저장하면 참석도 자동으로 표시돼요.",
    pic: `<div class="g-flow"><span class="g-b main">✏️ 오늘 수업 기록${gTap}</span><i>▼</i><div class="g-check"><span>☑ 글자 입력하기</span><span>☑ 카카오톡 대화하기</span><span>☐ 사진 찍기</span></div></div>`,
    go: ["어르신 찾기", () => renderStaffHome()] },
  { title: "잘못 눌렀어도 괜찮아요", text: "방금 한 일은 <b>취소</b>를 누르세요. 참석·미참은 <b>예약표의 그 날짜</b>에서 한 번 더 누르면 풀려요. 나머지는 <b>그 줄을 눌러</b> 고치면 돼요.",
    pic: `<div class="g-flow"><span class="g-ok">✓ 박철수 · 휴대폰 문의 <u>취소</u>${gTap}</span><small>헷갈리면 지우지 말고<br>담당 선생님께 전해 주세요</small></div>` },
  { title: "끝나면 로그아웃", text: "기록은 자동으로 저장돼요. 자리를 뜨기 전에 오른쪽 위 <b>🔒</b>만 꼭 눌러 주세요. 메모에는 비밀번호·계좌번호를 적지 마세요.",
    pic: `<div class="g-flow"><span class="g-lock">🔒${gTap}</span><small>이 안내는 위의 <b class="g-q">?</b> 를 누르면<br>언제든 다시 볼 수 있어요</small></div>` },
];

function openGuide() {
  document.getElementById("guide")?.remove();
  let i = 0;
  const d = document.createElement("dialog");
  d.id = "guide";
  d.setAttribute("aria-labelledby", "g-title");
  d.innerHTML = `
    <div class="g-top"><span id="g-n"></span><button class="s-link" id="g-close">닫기 ✕</button></div>
    <div id="g-card" aria-live="polite"></div>
    <div class="g-dots">${GUIDE.map((_, n) => `<button data-g="${n}" aria-label="${n + 1}번째 안내"></button>`).join("")}</div>
    <div class="g-nav"><button class="s-btn" id="g-prev">이전</button><button class="s-btn primary" id="g-next"></button></div>`;
  document.body.append(d);
  const $ = (id) => d.querySelector(`#${id}`);
  const close = () => d.close();
  // 적는 중인 화면에서는 '열기' 버튼을 숨김 (적던 것이 사라지지 않게)
  const canGo = staffUnlocked && !["form", "survey", "visitform"].includes(document.querySelector("[data-view]")?.dataset.view);
  const show = (n) => {
    i = Math.max(0, Math.min(GUIDE.length - 1, n));
    const g = GUIDE[i], last = i === GUIDE.length - 1;
    $("g-card").innerHTML = `<div class="g-pic" aria-hidden="true">${g.pic}</div><h2 id="g-title">${g.title}</h2><p>${g.text}</p>
      ${g.go && canGo ? `<button class="s-link g-go">${g.go[0]} →</button>` : ""}`;
    if ($("g-card").querySelector(".g-go")) $("g-card").querySelector(".g-go").onclick = () => { close(); g.go[1](); };
    $("g-n").textContent = `${i + 1} / ${GUIDE.length}`;
    $("g-prev").style.visibility = i ? "" : "hidden";
    $("g-next").textContent = last ? "시작하기" : "다음";
    d.querySelectorAll("[data-g]").forEach((b, k) => b.classList.toggle("on", k === i));
    d.scrollTop = 0;
  };
  $("g-prev").onclick = () => show(i - 1);
  $("g-next").onclick = () => (i === GUIDE.length - 1 ? close() : show(i + 1));
  $("g-close").onclick = close;
  d.querySelectorAll("[data-g]").forEach((b) => (b.onclick = () => show(+b.dataset.g)));
  d.onkeydown = (e) => { if (e.key === "ArrowRight") show(i + 1); if (e.key === "ArrowLeft") show(i - 1); };
  // 손가락으로 옆으로 밀어서 넘기기
  let x = 0, y = 0;
  d.ontouchstart = (e) => { x = e.touches[0].clientX; y = e.touches[0].clientY; };
  d.ontouchend = (e) => { const dx = e.changedTouches[0].clientX - x, dy = e.changedTouches[0].clientY - y; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(i + (dx < 0 ? 1 : -1)); };
  d.onclose = () => d.remove();
  show(0);
  d.showModal();
  $("g-next").focus();
}
