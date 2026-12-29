/* 오프라인에서도 설문이 열리도록 앱 파일을 기기에 저장해 두는 서비스 워커
 * - 인터넷이 되면 항상 최신 파일을 받아 쓰고(그리고 저장), 안 되면 저장해 둔 파일을 씀
 * - CACHE 이름은 배포할 때 GitHub가 자동으로 바꿔요 (.github/workflows/pages.yml) — 손으로 올릴 필요 없음
 * - 새 .js 파일을 만들면 아래 FILES 목록에만 추가해 주세요
 */
const CACHE = "survey-app-v17";
const FILES = [
  "./", "./index.html", "./style.css", "./config.js", "./data.js", "./curriculum.js", "./planner.js", "./store.js", "./sample.js", "./holidays.js", "./schedule.js", "./kiosk-admin.js", "./visits.js", "./stats.js", "./guide.js", "./login.js", "./app.js", "./staff.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png",
  "./kiosk/", "./kiosk/index.html", "./kiosk/kiosk.css", "./kiosk/kiosk.js", "./kiosk/manifest.webmanifest",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  // 구글 시트 전송 등 다른 사이트 요청과 POST는 건드리지 않음
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    // no-cache: 브라우저에 남은 예전 파일 대신 항상 서버에 새 버전이 있는지 확인
    fetch(req, { cache: "no-cache" })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || caches.match(new URL(req.url).pathname.includes("/kiosk/") ? "./kiosk/index.html" : "./index.html")))
  );
});
