let ready = false;
export const isCrazyGamesHost = (hostname) => /(^|\.)crazygames\.com$/i.test(hostname);

export async function initSdk() {
  try {
    if (!isCrazyGamesHost(location.hostname)) return false;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.crazygames.com/crazygames-sdk-v3.js";
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    await window.CrazyGames.SDK.init();
    ready = window.CrazyGames.SDK.environment !== "disabled";
  } catch (error) {
    console.warn("CrazyGames SDK unavailable; continuing in local mode.", error);
  }
  return ready;
}

export const gameplayStart = () => { if (ready) window.CrazyGames.SDK.game.gameplayStart(); };
export const gameplayStop = () => { if (ready) window.CrazyGames.SDK.game.gameplayStop(); };
