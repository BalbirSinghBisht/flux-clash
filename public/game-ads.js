// Shared source. Run node publishing/package.mjs to refresh the three standalone sites.
(() => {
  const { site, gameId, h5 } = document.currentScript.dataset;
  const script = document.createElement("script");
  let request, pending, timer, setMuted, showing = false;

  function finish() {
    if (!pending && !showing) return;
    clearTimeout(timer);
    if (showing) setMuted(false);
    showing = false;
    document.querySelector("main").inert = false;
    pending?.resolve();
    pending = null;
  }

  function pause() {
    // A slow video can start after the no-fill timeout released the round.
    if (!setMuted || showing) return;
    clearTimeout(timer);
    showing = true;
    document.querySelector("main").inert = true;
    setMuted(true);
    timer = setTimeout(finish, 120000);
  }

  // Called only with gameplay stopped, before starting the next round.
  window.betweenRounds = (mute) => {
    if (!request) return;
    if (pending) return pending.promise;
    setMuted = mute;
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
        if (name === "SDK_GAME_START") finish();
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
