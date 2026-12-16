/* =========================================================
 * 🔑 로그인 (모든 기기가 같은 비밀번호)
 *  - 비밀번호 확인은 구글 시트 쪽(Code.gs)에서 하고, 맞으면 기한이 있는 출입증을 받음
 *  - 출입증: 보통은 이 탭에서만(최대 12시간), '로그인 유지'를 고르면 이 기기에 30일
 *  - 로그아웃하면 이 기기의 기록을 지움 (시트에는 그대로). 아직 못 보낸 기록이 있으면 지우지 않고 남겨 둠
 * ========================================================= */

const DATA_PREFIX = "digital_edu";
const SHARED_KEY = "digital_edu_shared_device";   // "1" = '로그인 유지' 없이 로그인한 기기 → 탭을 닫으면 다음에 열 때 기록을 지움
const LOGOUT_KEY = "digital_edu_logout";          // 같은 기기의 다른 탭에도 로그아웃을 알림
let staffUnlocked = false;

/* 이 기기의 기록을 지움. 시트에 없는 기록이 남아 있거나, 다른 시트와 쓰던 기록이면 지우지 않음 */
function wipeLocal() {
  const st = loadSheetSettings();
  if (pendingCount() || !st.url || st.url !== sheetUrl()) return false;
  Object.keys(localStorage).filter((k) => k.startsWith(DATA_PREFIX)).forEach((k) => localStorage.removeItem(k));
  localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify({ url: st.url }));   // 주소는 남겨 둠
  applyCurriculum();
  return true;
}
/* 공용 기기에서 로그아웃하지 않고 닫았을 때: 앱이 열린 다른 탭이 없으면 기록을 지움 */
async function wipeIfAbandoned() {
  if (loadSession() || !localStorage.getItem(SHARED_KEY)) return;
  if (navigator.locks && (await navigator.locks.query()).held.some((l) => l.name === "eforest-open")) return;
  if (!loadSession()) wipeLocal();
}
function unlockStaff() {
  staffUnlocked = true;
  if (navigator.locks) navigator.locks.request("eforest-open", { mode: "shared" }, () => new Promise(() => {}));
}

/* ---------- 화면 ---------- */
function openStaff(note = "") {
  stopSpeak();
  if (staffUnlocked) return renderStaffHome();
  renderLogin(typeof note === "string" ? note : "");
}

const pwField = (id, label, kind) => `<label class="s-pw">${label}<input id="${id}" type="password" autocomplete="${kind}" autocapitalize="off" spellcheck="false" maxlength="100"></label>`;
const showBox = `<label class="s-check"><input id="pw-show" type="checkbox"> 글자 보기</label>`;
const keepBox = `<label class="s-check"><input id="pw-keep" type="checkbox"> 이 기기에서 로그인 유지 (30일)</label>
  <p class="s-sub">선생님만 쓰는 기기에서만 켜세요. 어르신도 쓰는 기기는 켜지 마세요.</p>`;
const urlField = () => (SHEET_URL ? "" : `<label class="s-pw">시트 주소 (처음 한 번)<input id="pw-url" type="url" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(loadSheetSettings().url)}"></label>`);
const pwVal = (id) => { const el = document.getElementById(id); return el ? el.value.normalize("NFC") : ""; };
function bindShow() {
  document.getElementById("pw-show").onchange = (e) => document.querySelectorAll("[data-pwform] input[autocomplete$=password], #pw-token").forEach((i) => (i.type = e.target.checked ? "text" : "password"));
}
/* 새 비밀번호 확인. 글자 수 기준은 Code.gs의 MIN_PASSWORD 에서 정함. 문제없으면 "" */
function badPassword(p, again) {
  if (!p) return "⚠ 새 비밀번호를 넣어 주세요";
  return p === again ? "" : "⚠ 새 비밀번호 두 번이 서로 달라요";
}
/* 로그인 화면에서 쓸 주소. 잘못됐으면 null */
function formUrl() {
  const el = document.getElementById("pw-url");
  const url = el ? el.value.trim() : sheetUrl();
  return /^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url) ? url : null;
}
const OLD_SCRIPT = "시트의 Code.gs가 예전 버전이에요. 새 Code.gs를 붙여 넣고 새 버전으로 배포해 주세요";
async function askServer(url, body) {
  try { return await sheetCall(url, body); }
  catch (e) { throw e.message === "비밀값이 맞지 않습니다" ? new Error(OLD_SCRIPT) : e; }   // 예전 Code.gs가 하는 답
}

function renderLogin(note = "") {
  $app.innerHTML = `
    <section class="staff s-pin">
      <h1>🌳 디지털 e숲</h1>
      <p class="s-pin-sub">관리자 페이지</p>
      <form data-pwform>
        ${urlField()}
        ${pwField("pw", "비밀번호", "current-password")}
        ${showBox}${keepBox}
        <p class="s-msg" id="pw-msg" role="status">${esc(note)}</p>
        <button class="s-btn primary" id="ok">로그인</button>
      </form>
      <button class="s-link" id="forgot">비밀번호를 처음 정하거나 잊었어요</button>
      <button class="s-btn s-guidebtn" id="guide-open">처음이신가요? 사용법 보기 (1분)</button>
    </section>`;
  bindShow();
  document.getElementById("pw").focus();
  document.getElementById("forgot").onclick = renderPasswordReset;
  document.getElementById("guide-open").onclick = openGuide;
  bindPwForm(async (url, keep) => {
    const password = pwVal("pw");
    if (!password) throw new Error("비밀번호를 넣어 주세요");
    try { return await askServer(url, { action: "login", password, remember: keep }); }
    catch (e) { if (e.code === "wrong") document.getElementById("pw").value = ""; throw e; }
  });
}

/* 처음 정하기 · 잊었을 때: 시트 비밀값(TOKEN)을 아는 사람이 새 비밀번호를 정함 → 다른 기기는 모두 다시 로그인 */
function renderPasswordReset() {
  $app.innerHTML = `
    <section class="staff s-pin">
      <h1>🔑 비밀번호 정하기</h1>
      <p>Apps Script의 <b>비밀값(TOKEN)</b>을 아는 담당자만 정할 수 있어요. 새로 정하면 다른 기기는 모두 다시 로그인해야 해요.</p>
      <form data-pwform>
        ${urlField()}
        <label class="s-pw">시트 비밀값 (TOKEN)<input id="pw-token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
        ${pwField("pw-new", "새 비밀번호 (PIN도 돼요)", "new-password")}
        ${pwField("pw-new2", "새 비밀번호 한 번 더", "new-password")}
        ${showBox}${keepBox}
        <p class="s-msg" id="pw-msg" role="status"></p>
        <button class="s-btn primary" id="ok">정하고 들어가기</button>
      </form>
      <button class="s-link" id="back">← 로그인으로</button>
    </section>`;
  bindShow();
  document.getElementById("back").onclick = () => renderLogin();
  bindPwForm((url, keep) => {
    const token = document.getElementById("pw-token").value.trim(), next = pwVal("pw-new");
    const bad = !token ? "비밀값을 넣어 주세요" : badPassword(next, pwVal("pw-new2"));
    if (bad) throw new Error(bad);
    return askServer(url, { action: "setPassword", token, next, remember: keep });
  });
}

function bindPwForm(send) {
  const $ok = document.getElementById("ok"), $m = document.getElementById("pw-msg");
  document.querySelector("[data-pwform]").onsubmit = async (e) => {
    e.preventDefault();
    if ($ok.disabled) return;
    const url = formUrl();
    if (!url) return ($m.textContent = "⚠ 시트 주소는 https://script.google.com/macros/s/…/exec 모양이어야 해요");
    if (!navigator.onLine) return ($m.textContent = "⚠ 로그인하려면 인터넷이 필요해요");
    const keep = document.getElementById("pw-keep").checked;
    $ok.disabled = true; $m.textContent = "확인하는 중…";
    try {
      const out = await send(url, keep);
      startSession(out, url, keep);
      $m.textContent = "기록을 받아오는 중…";
      const r = lastSyncTime() ? null : await syncNow();     // 처음 쓰는 기기는 기록을 받은 뒤에 엶
      if (!loadSession()) return;
      unlockStaff();
      renderStaffHome();
      if (r) afterSync(r); else syncNow().then(afterSync);
    } catch (err) {
      $m.textContent = err.code === "setup" ? "아직 비밀번호를 정하지 않았어요. 아래 '비밀번호를 처음 정하거나 잊었어요'를 눌러 주세요"
        : String(err.message).startsWith("⚠") ? err.message : `⚠ ${err.message}`;
    } finally { $ok.disabled = false; }
  };
}

/* ---------- 들어가기 · 나가기 ---------- */
function startSession(out, url, keep) {
  saveSession({ key: out.pass, exp: out.exp }, keep);
  if (keep) localStorage.removeItem(SHARED_KEY); else localStorage.setItem(SHARED_KEY, "1");
  const old = loadSheetSettings();
  if (old.url && old.url !== url) resendAll();      // 다른 시트와 쓰던 기록 → 새 시트로 모두 보냄
  localStorage.setItem(SHEET_SETTINGS_KEY, JSON.stringify({ url }));   // 예전에 저장한 비밀값은 기기에서 지움
  // 예전 버전의 PIN은 이제 안 씀
  ["digital_edu_staff_pin", "digital_edu_staff_pin_meta", "digital_edu_pin_old_script"].forEach((k) => localStorage.removeItem(k));
}
function resendAll() {
  const db = loadDb(); [...db.students, ...db.sessions].forEach((x) => (x.synced = false)); saveDb(db);
  const s = loadSched(); [...s.bookings, ...s.blocks].forEach((x) => (x.synced = false)); saveSched(s);
  saveVisits(loadVisits().map((v) => ({ ...v, synced: false })));
  const c = loadCurriculum(); if (c.updatedAt) saveCurriculum({ ...c, synced: false });
  localStorage.removeItem(REV_KEY);
  localStorage.removeItem("digital_edu_last_sync");
}

/* 입력 중인 화면인가 (이럴 때는 화면을 바꾸지 않음) */
const busyView = () => ["form", "survey", "day", "visitform"].includes(document.querySelector("[data-view]")?.dataset.view);

/* 출입증이 끝났을 때 (기한이 지났거나, 다른 기기에서 비밀번호를 바꿈) */
function sessionEnded() {
  clearSession();
  staffUnlocked = false;
  const note = "로그인이 끝났어요. 다시 로그인해 주세요";
  if (busyView()) return toast("로그인이 끝났어요. 하던 일은 저장할 수 있고, 다시 로그인하면 시트로 보내요");
  wipeLocal();
  openStaff(note);
}

/* 🔒 로그아웃 */
async function lockStaff() {
  if (surveyInProgress() && !confirm("작성 중인 설문이 있어요. 로그아웃하면 지워져요. 로그아웃할까요?")) return;
  let n = pendingCount();
  if (n && navigator.onLine) {
    if (!confirm(`아직 시트로 못 보낸 기록이 ${n}건 있어요. 보내고 나서 로그아웃할게요.`)) return;
    toast("남은 기록을 보내는 중이에요…");
    const r = await syncNow();
    if (!loadSession()) return;
    n = pendingCount();
    if (n && !r.error) { await syncNow(); n = pendingCount(); }   // 보내는 사이에 새로 적은 것
  }
  if (n && !confirm(`${n}건을 시트로 못 보냈어요. 못 보낸 기록은 이 기기에 남아 있다가 다음에 로그인하면 보내요. 그래도 로그아웃할까요?`)) return;
  clearSession();
  wipeLocal();
  localStorage.setItem(LOGOUT_KEY, nowIso());
  location.reload();
}
window.addEventListener("storage", (e) => { if (e.key === LOGOUT_KEY && e.newValue && staffUnlocked) sessionEnded(); });

/* ---------- 다른 기기에서 고친 것 받아오기: 3분마다, 그리고 앱으로 돌아왔을 때 ---------- */
async function refreshQuietly() {
  if (!staffUnlocked || document.hidden || !navigator.onLine || !sheetEnabled() || isSyncing()) return;
  const r = await syncNow({ light: true });
  if (r.error || !(r.pulled || r.pushed) || busyView()) return;
  if (document.activeElement && document.activeElement.matches("input, textarea, select")) return;
  afterSync(r);
}
setInterval(refreshQuietly, 3 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (Date.now() - new Date(lastSyncTime() || 0) > 60000) refreshQuietly(); });
