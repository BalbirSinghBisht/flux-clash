// Google AdSense loader for standalone site pages.
(() => {
  const { site, h5 } = document.currentScript.dataset;
  const standalone = location.hostname === site && window.top === window;
  if (!standalone || h5 !== "on") return;

  const clientMeta = document.querySelector('meta[name="google-adsense-account"]');
  if (!clientMeta?.content) return;

  let request, pending, timer, onPause, resume, pauseStyle;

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
    }
    onPause?.(paused);
  }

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
      const main = document.querySelector("main");
      if (main) main.inert = false;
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
    const main = document.querySelector("main");
    if (main) main.inert = true;
    timer = setTimeout(finish, 3000);
    try { request(); } catch { finish(); }
    return promise;
  };

  if (!document.querySelector('script[src*="adsbygoogle.js"]')) {
    const script = document.createElement("script");
    script.async = true;
    script.crossOrigin = "anonymous";
    script.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + clientMeta.content;
    document.head.append(script);
  }
  window.adsbygoogle ||= [];
  const placement = options => window.adsbygoogle.push(options);
  placement({
    onReady() {
      request = () => placement({
        type: "next",
        name: "between-rounds",
        beforeAd: pause,
        afterAd: finish,
        adBreakDone: finish
      });
    }
  });
})();
