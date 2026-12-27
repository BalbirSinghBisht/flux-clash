// Shared source. Run node publishing/package.mjs to refresh the three standalone sites.
(() => {
  const { site, gameId, h5 } = document.currentScript.dataset;
  const script = document.createElement("script");
  let request, pending, timer, onPause, resume, notice;

  function setPaused(paused) {
    if (!document.body) return;
    for (const element of document.querySelectorAll("main, dialog")) element.inert = paused;
    if (paused) {
      notice = document.createElement("div");
      notice.setAttribute("role", "status");
      notice.textContent = "Game paused";
      notice.style.cssText = "position:fixed;inset:0;display:grid;place-items:center;background:#06091ac9;color:white;font:bold 22px system-ui;pointer-events:none;z-index:100";
      const style = document.createElement("style");
      style.textContent = "main[inert], main[inert] *, dialog[inert] * { animation-play-state: paused !important; }";
      notice.append(style);
      document.body.append(notice);
    } else {
      notice?.remove();
      notice = null;
    }
    onPause?.(paused);
  }

  // The portal can pause even before the first round or during startup.
  window.onPlatformPause = callback => {
    onPause = callback;
    if (resume) {
      if (notice) callback(true);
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
      onEvent({ name }) {
        if (name === "SDK_READY") request = () => window.sdk.showBanner();
        if (name === "SDK_GAME_PAUSE") pause();
        if (name === "SDK_GAME_START" || name === "AD_CANCELED") finish();
      }
    };
    script.id = "gamemonetize-sdk";
    script.src = "https://api.gamemonetize.com/sdk.js";
  } else if (location.hostname === site && window.top === window) {
    const client = document.querySelector('meta[name="google-adsense-account"]').content;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + client;
    if (h5 === "on") {
      window.adsbygoogle ||= [];
      const placement = options => window.adsbygoogle.push(options);
      placement({ onReady() {
        request = () => placement({ type: "next", name: "between-rounds",
          beforeAd: pause, afterAd: finish, adBreakDone: finish });
      } });
    }
  } else return;
  document.head.append(script);
})();
