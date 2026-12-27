// Shared source. Run node publishing/package.mjs to refresh the three standalone sites.
(() => {
  const { site, gameId: portalId, siteGameId, h5 } = document.currentScript.dataset;
  const standalone = location.hostname === site && window.top === window;
  const gameId = portalId || (standalone && h5 === "off" && siteGameId);
  const script = document.createElement("script");
  let request, pending, timer, onPause, resume, pauseStyle, notice;

  function setPaused(paused) {
    if (!document.body) return;
    for (const element of document.querySelectorAll("main, dialog")) element.inert = paused;
    if (paused) {
      pauseStyle = document.createElement("style");
      pauseStyle.textContent = "main[inert], main[inert] *, dialog[inert] * { animation-play-state: paused !important; }";
      document.head.append(pauseStyle);
    } else {
      pauseStyle?.remove();
      pauseStyle = null;
      notice?.remove();
      notice = null;
    }
    onPause?.(paused);
  }

  // The portal can pause even before the first round or during startup.
  window.onPlatformPause = callback => {
    onPause = callback;
    if (resume) {
      if (pauseStyle) callback(true);
      else setPaused(true);
    }
  };

  function finish() {
    if (!pending && !resume) return;
    clearTimeout(timer);
    if (resume) {
      setPaused(false);
      resume();
      resume = window.gamePaused = null;
    } else {
      document.querySelector("main").inert = false;
    }
    pending?.resolve();
    pending = null;
  }

  function pause() {
    if (resume) return;
    clearTimeout(timer);
    window.gamePaused = new Promise(resolve => { resume = resolve; });
    setPaused(true);
    if (pending) timer = setTimeout(finish, 120000);
  }

  window.betweenRounds = () => {
    if (pending) return pending.promise;
    if (resume) return window.gamePaused;
    if (!request) return;
    const promise = new Promise(resolve => { pending = { resolve }; });
    pending.promise = promise;
    document.querySelector("main").inert = true;
    // Some blocked or frequency-capped requests produce no callbacks.
    timer = setTimeout(finish, 3000);
    try { request(); } catch { finish(); }
    return promise;
  };

  if (gameId) {
    window.SDK_OPTIONS = {
      gameId,
      onEvent({ name, message }) {
        if (name === "SDK_READY") request = () => window.sdk.showBanner();
        if (name === "SDK_GAME_PAUSE") {
          pause();
          // Only the verifier's manual pause needs a label. Leave the ad player unobstructed.
          notice?.remove();
          if (message === "Pause game requested from debugger" && document.body) {
            notice = document.createElement("div");
            notice.setAttribute("role", "status");
            notice.textContent = "Game paused";
            notice.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;background:#06091ac9;color:white;font:bold 22px system-ui;pointer-events:none;z-index:100";
            document.body.append(notice);
          }
        }
        if (name === "SDK_GAME_START" || name === "AD_CANCELED") finish();
      }
    };
    script.id = "gamemonetize-sdk";
    script.src = "https://api.gamemonetize.com/sdk.js";
  } else if (standalone && h5 === "on") {
    const client = document.querySelector('meta[name="google-adsense-account"]').content;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + client;
    window.adsbygoogle ||= [];
    const placement = options => window.adsbygoogle.push(options);
    placement({ onReady() {
      request = () => placement({ type: "next", name: "between-rounds",
        beforeAd: pause, afterAd: finish, adBreakDone: finish });
    } });
  } else return;
  document.head.append(script);
})();
