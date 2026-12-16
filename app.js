class CaterpillarMascot extends HTMLElement {
  connectedCallback() {
    this.setAttribute("role", "img");
    this.dataset.i18nAria = "mascotAlt";
    this.setAttribute("aria-label", window.GameI18n.t("mascotAlt"));
    this.innerHTML = `
      <div class="caterpillar" aria-hidden="true">
        <div class="caterpillar__body">
          <span class="caterpillar__segment"></span>
          <span class="caterpillar__segment"></span>
          <span class="caterpillar__segment"></span>
          <span class="caterpillar__segment caterpillar__segment--head">
            <span class="caterpillar__face">
              <span class="caterpillar__eye caterpillar__eye--one"></span>
              <span class="caterpillar__eye caterpillar__eye--two"></span>
              <span class="caterpillar__smile"></span>
              <span class="caterpillar__antenna caterpillar__antenna--one"></span>
              <span class="caterpillar__antenna caterpillar__antenna--two"></span>
            </span>
          </span>
        </div>
        <span class="caterpillar__ground"></span>
      </div>
    `;
  }
}

customElements.define("caterpillar-mascot", CaterpillarMascot);

const navigationLinks = document.querySelectorAll(".main-nav__link");
const homeScreen = document.getElementById("home");
const alphabetSongScreen = document.getElementById("alphabet-song");
const vowelsSongScreen = document.getElementById("vowels-song");
const gameScreen = document.getElementById("game");
const teacherScreen = document.getElementById("teacher");
let gameInstance = null;
let gameReady = null;
let songsReady = null;

function closeActiveGame() {
  if (gameInstance && !gameScreen.hidden) gameInstance.close();
}

function updateActiveNavigation(target) {
  navigationLinks.forEach((link) => {
    link.classList.toggle("is-active", link.getAttribute("href") === target);
  });
}

function updateRouteHash(target, replace = false) {
  if (window.location.hash === target) return;
  const method = replace ? "replaceState" : "pushState";
  window.history[method](null, "", target);
}

function showHome(updateHash = true, activeTarget = "#home") {
  if (updateHash) updateRouteHash(activeTarget);
  closeActiveGame();
  alphabetSongScreen.hidden = true;
  vowelsSongScreen.hidden = true;
  gameScreen.hidden = true;
  teacherScreen.hidden = true;
  homeScreen.hidden = false;
  document.documentElement.classList.remove("is-game-active");
  document.documentElement.classList.remove("is-song-active");
  updateActiveNavigation(activeTarget);
}

async function showGame(updateHash = true) {
  if (updateHash) updateRouteHash("#game");
  homeScreen.hidden = true;
  alphabetSongScreen.hidden = true;
  vowelsSongScreen.hidden = true;
  teacherScreen.hidden = true;
  gameScreen.hidden = false;
  document.documentElement.classList.add("is-game-active");
  document.documentElement.classList.remove("is-song-active");
  updateActiveNavigation("#game");

  try {
    gameInstance = gameInstance || await loadGame();
    if (gameInstance) {
      gameInstance.open();
    } else {
      showGameLoadError();
    }
  } catch (error) {
    console.error("Caterpillar game could not initialize:", error);
    showGameLoadError();
  }
}

function showTeacher(updateHash = true) {
  if (updateHash) updateRouteHash("#teacher");
  closeActiveGame();
  homeScreen.hidden = true;
  alphabetSongScreen.hidden = true;
  vowelsSongScreen.hidden = true;
  gameScreen.hidden = true;
  teacherScreen.hidden = false;
  document.documentElement.classList.remove("is-game-active");
  document.documentElement.classList.remove("is-song-active");
  updateActiveNavigation("#teacher");
}

async function showSong(target, updateHash = true) {
  if (updateHash) updateRouteHash(target);
  closeActiveGame();
  homeScreen.hidden = true;
  gameScreen.hidden = true;
  teacherScreen.hidden = true;
  alphabetSongScreen.hidden = target !== "#alphabet-song";
  vowelsSongScreen.hidden = target !== "#vowels-song";
  document.documentElement.classList.remove("is-game-active");
  document.documentElement.classList.add("is-song-active");
  updateActiveNavigation(target);

  try {
    if (!songsReady) {
      songsReady = window.SongPlayer.mount(alphabetSongScreen, vowelsSongScreen);
    }
    await songsReady;
  } catch (error) {
    songsReady = null;
    console.error("Song pages could not initialize:", error);
    const activeScreen = target === "#alphabet-song" ? alphabetSongScreen : vowelsSongScreen;
    const message = document.createElement("p");
    message.dataset.i18n = "pageLoadError";
    message.setAttribute("role", "alert");
    message.textContent = window.GameI18n.t("pageLoadError");
    activeScreen.replaceChildren(message);
  }
}

function loadGame() {
  if (!gameReady) {
    gameReady = window.CaterpillarGame.mount(gameScreen, showHome).catch((error) => {
      console.error("Caterpillar game could not initialize:", error);
      return null;
    });
  }
  return gameReady;
}

function showGameLoadError() {
  gameScreen.innerHTML = `<p class="game-load-error" data-i18n="pageLoadError" role="alert">${window.GameI18n.t("pageLoadError")}</p>`;
}

function showRouteFromHash() {
  const hash = window.location.hash || "#home";
  const target = hash === "#letters-song" ? "#alphabet-song" : hash;
  if (target !== hash) updateRouteHash(target, true);
  if (!window.location.hash) updateRouteHash("#home", true);
  if (target === "#game") {
    showGame(false);
  } else if (target === "#teacher") {
    showTeacher(false);
  } else if (target === "#alphabet-song" || target === "#vowels-song") {
    showSong(target, false);
  } else {
    showHome(false, target);
  }
}

document.addEventListener("click", (event) => {
  const link = event.target.closest(".main-nav__link, .brand[href='#home'], .feature-card[href]");
  if (!link) return;
  event.preventDefault();
  showRouteFromTarget(link.getAttribute("href"));
});

function showRouteFromTarget(target) {
  if (target === "#game") {
    showGame();
  } else if (target === "#teacher") {
    showTeacher();
  } else if (target === "#alphabet-song" || target === "#letters-song" ||
    target === "#vowels-song") {
    showSong(target === "#letters-song" ? "#alphabet-song" : target);
  } else {
    showHome(true, target || "#home");
  }
}

window.addEventListener("popstate", showRouteFromHash);
showRouteFromHash();

