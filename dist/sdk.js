let ready = false;

export async function initSdk() {
  try {
    if (!window.CrazyGames?.SDK) return false;
    await window.CrazyGames.SDK.init();
    ready = window.CrazyGames.SDK.environment !== "disabled";
  } catch (error) {
    console.warn("CrazyGames SDK unavailable; continuing in local mode.", error);
  }
  return ready;
}

export const gameplayStart = () => { if (ready) window.CrazyGames.SDK.game.gameplayStart(); };
export const gameplayStop = () => { if (ready) window.CrazyGames.SDK.game.gameplayStop(); };
