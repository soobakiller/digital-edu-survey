/* =========================================================
 * 📱 예약 태블릿 — 관리자 페이지 쪽 (태블릿 화면은 kiosk/ 폴더)
 *  - 새로 들어온 태블릿 예약 알림: 예약의 source "kiosk", 확인하면 seen: true (모든 기기에서 같이 사라짐)
 *  - ⚙️ 설정 → 예약 태블릿: 연결 번호 만들기, 잠시 멈추기, 연결 끊기
 * ========================================================= */
const KIOSK_WHAT = "태블릿 예약";      // Code.gs의 kioskBook_ 이 적는 '무슨 교육'. 선생님이 고치면 바뀜
const isKiosk = (b) => b.source === "kiosk";

function newKioskBookings() {
  const today = todayStr();
  return loadSched().bookings.filter((b) => isKiosk(b) && !b.seen && !b.deleted && !b.canceled && b.date >= today)
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}
/* 태블릿이 시트를 확인한 뒤에 다른 기기에서 늦게 올라온 예약과 겹쳤는지 */
function kioskClash(b) {
  const min = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const span = (x) => { const from = min(x.time), to = x.end ? min(x.end) : 0; return [from, to > from ? to : from + 30]; };
  const [s, e] = span(b);
  return bookingsOn(b.date).some((x) => x.id !== b.id && !x.canceled && x.time && span(x)[0] < e && s < span(x)[1]);
}
function kioskNoticeHtml() {
  const list = newKioskBookings();
  if (!list.length) return "";
  return `<div class="s-resume k-new" role="status"><div>📱 <b>새 태블릿 예약 ${list.length}건</b>
    ${list.slice(0, 6).map((b) => `<button class="s-link" data-kday="${b.date}">${dayLabel(b.date)} ${fmtTime(b.time)} ${esc(peopleText(b))}${kioskClash(b) ? " ⚠ 다른 예약과 겹쳐요" : ""}</button>`).join("")}
    ${list.length > 6 ? `<small>그 밖에 ${list.length - 6}건</small>` : ""}</div>
    <button class="s-btn primary" id="kiosk-seen">확인했어요</button></div>`;
}
function bindKioskNotice(redraw) {
  document.querySelectorAll("[data-kday]").forEach((b) => (b.onclick = () => renderDay(b.dataset.kday)));
  const $s = document.getElementById("kiosk-seen"), ids = newKioskBookings().map((b) => b.id);
  if ($s) $s.onclick = () => {
    ids.forEach((id) => saveBooking({ id, seen: true }));
    redraw();
    if (sheetEnabled()) syncNow().then(afterSync);
  };
}

/* ---------- 설정 ---------- */
const kioskSettingsHtml = () => `
  <h2>📱 예약 태블릿</h2>
  <p class="s-sub">어르신이 직접 예약하는 태블릿 전용 화면이에요. 들어온 예약은 예약표에 자동으로 나와요.
    <br>주소: <a href="kiosk/" target="_blank" rel="noopener">${esc(new URL("kiosk/", location.href).href)}</a></p>
  <div id="kiosk-box"><button class="s-btn" id="kiosk-load">연결 상태 보기</button></div>
  <p class="s-msg" id="kiosk-msg" role="status"></p>`;

function bindKioskSettings() {
  const $box = document.getElementById("kiosk-box"), $m = document.getElementById("kiosk-msg");
  const run = async (op, value) => {
    $box.querySelectorAll("button").forEach((b) => (b.disabled = true));
    $m.textContent = "확인하는 중…";
    try {
      const out = await sheetPost({ action: "kioskAdmin", op, value });
      if (!$box.isConnected) return;
      $m.textContent = "";
      draw(out);
    } catch (e) {
      if (e.code === "login") return sessionEnded();
      $m.textContent = /알 수 없는 요청/.test(e.message) ? "⚠ 시트의 Code.gs가 예전 버전이에요. 새 Code.gs를 붙여 넣고 새 버전으로 배포해 주세요" : `⚠ ${e.message}`;
      $box.querySelectorAll("button").forEach((b) => (b.disabled = false));
    }
  };
  const draw = (s) => {
    $box.innerHTML = `
      ${s.pair ? `<div class="k-code">연결 번호 <b>${esc(s.pair)}</b><small>태블릿에서 위 주소를 열고 이 번호를 넣어 주세요. 10분 동안 한 번만 쓸 수 있어요.</small></div>` : ""}
      <p class="s-sub">연결된 태블릿 <b>${s.linked.length}대</b> · ${s.paused ? "<b>잠시 멈춤</b> (태블릿에서 예약할 수 없어요)" : "예약 받는 중"}
        <br>받는 시간 ${fmtTime(s.rule.start)}~${fmtTime(s.rule.end)} · 한 분에 ${s.rule.minutes}분 · 하루 최대 ${s.rule.perDay}명 (직접 넣은 예약 포함)</p>
      <div class="s-row-btns">
        <button class="s-btn primary" data-kop="code">연결 번호 만들기</button>
        <button class="s-btn" data-kop="${s.paused ? "resume" : "pause"}">${s.paused ? "다시 받기" : "태블릿 예약 잠시 멈추기"}</button>
        ${s.linked.length ? `<button class="s-btn danger" data-kop="unlink">연결 모두 끊기</button>` : ""}
      </div>
      <p class="s-sub">아무도 안 누르면 처음 화면으로 돌아가기</p>
      <div class="c-presets">${s.idles.map((n) => `<button type="button" class="${n === s.idle ? "on" : ""}" data-kop="idle" data-v="${n}">${n}분</button>`).join("")}</div>`;
    $box.querySelectorAll("[data-kop]").forEach((b) => (b.onclick = () => {
      if (b.dataset.kop === "unlink" && !confirm("연결된 태블릿을 모두 끊을까요? 다시 쓰려면 연결 번호를 새로 넣어야 해요. (이미 들어온 예약은 그대로예요)")) return;
      run(b.dataset.kop, Number(b.dataset.v) || undefined);
    }));
  };
  document.getElementById("kiosk-load").onclick = () => run("status");
}
