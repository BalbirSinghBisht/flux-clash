const games = {
  aguas: { title: "Aguas! Crazy Traffic", id: "0v1a0r7v1ygt8vg255vo0t7btlfqjh8k", page: "https://gamemonetize.com/aguas-crazy-traffic-game" },
  keel: { title: "KEEL POP!", id: "jocgrr3kuq8wo62jejam9tcrhdnrh5ty", page: "https://gamemonetize.com/keel-pop-game" },
  rumble: { title: "Rumble Trail", id: "o1zgzbicoz4n678qgwstw2ndm8i8f87p", page: "https://gamemonetize.com/rumble-trail-game" },
  nitronight: { title: "Nitronight", id: "qfpwfz1tomnc0e5k7kl1g93p8bw16gzb", page: "https://gamemonetize.com/nitronight-game" },
  "rogue-coast": { title: "Rogue Coast Pursuit", id: "l5dpq42avjgk2zhc5k5lxudwze9slai7", page: "https://gamemonetize.com/rogue-coast-pursuit-game" }
};

const frame = document.querySelector("#arcade-frame");
const title = document.querySelector("#arcade-game-title");
const status = document.querySelector("#arcade-status");
const placeholder = document.querySelector("#arcade-placeholder");
const details = document.querySelector("#arcade-open-link");

document.querySelectorAll(".arcade-card").forEach(button => {
  button.addEventListener("click", () => {
    const game = games[button.dataset.game];
    if (!game) return;
    document.querySelectorAll(".arcade-card").forEach(card => card.setAttribute("aria-pressed", String(card === button)));
    title.textContent = game.title;
    status.textContent = `Loading ${game.title}…`;
    details.href = game.page;
    frame.title = `${game.title} game player`;
    placeholder.hidden = true;
    frame.hidden = false;
    frame.src = `https://html5.gamemonetize.co/${game.id}/`;
  });
});

frame.addEventListener("load", () => {
  if (!frame.hidden) status.textContent = `${title.textContent} is ready.`;
});
