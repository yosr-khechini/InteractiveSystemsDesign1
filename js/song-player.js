(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root.document) root.SongPlayer = api;
})(typeof globalThis === "undefined" ? this : globalThis, function (root) {
  const FALLBACK_SYLLABLE_SECONDS = 1.2;
  const SYLLABLE_COUNT = 6;

  function createSequencer(items) {
    if (!Array.isArray(items)) throw new TypeError("Song items must be an array.");
    const sequence = items.slice();
    let index = 0;
    return {
      get index() {
        return index;
      },
      get length() {
        return sequence.length;
      },
      current() {
        return sequence[index] || null;
      },
      at(nextIndex) {
        if (!sequence.length) return null;
        index = Math.max(0, Math.min(sequence.length - 1, Number(nextIndex) || 0));
        return this.current();
      },
      previous() {
        return this.at(index - 1);
      },
      next() {
        return this.at(index + 1);
      },
      items() {
        return sequence.slice();
      },
    };
  }

  function getAlphabetClipQueue(item) {
    if (!item) return [];
    return [
      { kind: "letter", path: item.audioLetter },
      { kind: "word", path: item.audioWord },
    ];
  }

  function getHarakatClipQueue(item) {
    if (!item) return [];
    return [{ kind: "harakat", path: item.audioHarakat }];
  }

  function buildHarakatSyllables(letter) {
    if (["ا", "أ", "إ", "آ"].includes(letter)) {
      return ["أَ", "أُ", "إِ", "أَا", "أُو", "إِي"];
    }
    return [
      `${letter}\u064E`,
      `${letter}\u064F`,
      `${letter}\u0650`,
      `${letter}\u064Eا`,
      `${letter}\u064Fو`,
      `${letter}\u0650ي`,
    ];
  }

  function makeButton(text, className, label) {
    const button = root.document.createElement("button");
    button.type = "button";
    button.className = className;
    button.setAttribute("aria-label", label);
    button.textContent = text;
    return button;
  }

  function makePage(screen, title, pageClass) {
    const page = root.document.createElement("section");
    page.className = `song-page ${pageClass}`;
    page.dir = root.GameI18n.getLanguage() === "ar" ? "rtl" : "ltr";
    const heading = root.document.createElement("h1");
    heading.className = "song-page__title";
    heading.textContent = title;
    page.append(heading);
    screen.replaceChildren(page);
    return page;
  }

  function renderConnectedWord(text, className) {
    const span = root.document.createElement("span");
    span.className = className;
    span.lang = "ar";
    span.dir = "rtl";
    span.innerHTML = root.ArabicShaping.renderWord(text);
    return span;
  }

  function renderSyllable(text) {
    return root.ArabicShaping.getSegments(text)
      .map((_, index) => root.ArabicShaping.getSegmentHtml(text, index, {
        interactiveMarks: false,
      }))
      .join("");
  }

  function renderPicture(container, word) {
    const image = root.document.createElement("img");
    const placeholder = root.document.createElement("span");
    image.className = "song-current__image";
    image.alt = root.GameI18n.t("learningPictureAlt");
    image.src = word.image;
    placeholder.className = "song-current__placeholder";
    placeholder.textContent = "🖼️";
    placeholder.hidden = true;
    image.addEventListener("error", () => {
      image.hidden = true;
      placeholder.hidden = false;
    }, { once: true });
    container.replaceChildren(image, placeholder);
  }

  function renderLetterStrip(container, sequencer, onChoose) {
    container.replaceChildren();
    sequencer.items().forEach((word, index) => {
      const card = makeButton(
        word.letter,
        "song-letter-card",
        root.GameI18n.t("selectWord", { name: word.letterName }),
      );
      card.dataset.index = String(index);
      card.lang = "ar";
      card.dir = "rtl";
      card.addEventListener("click", () => onChoose(index));
      container.append(card);
    });
  }

  function setCurrentStripCard(container, index) {
    container.querySelectorAll(".song-letter-card").forEach((card, cardIndex) => {
      const active = cardIndex === index;
      card.classList.toggle("is-current", active);
      if (active) card.setAttribute("aria-current", "true");
      else card.removeAttribute("aria-current");
      if (active) card.scrollIntoView({ block: "nearest", inline: "nearest" });
    });
  }

  function mountAlphabetSong(screen, words, meanings) {
    const sequencer = createSequencer(words);
    const page = makePage(screen, root.GameI18n.t("alphabetTitle"), "alphabet-song");
    const legend = root.HarakatLegend.createHarakatLegend({ collapsed: true });
    const current = root.document.createElement("section");
    const media = root.document.createElement("div");
    const details = root.document.createElement("div");
    const letter = root.document.createElement("div");
    const word = root.document.createElement("div");
    const meaning = root.document.createElement("p");
    const controls = root.document.createElement("div");
    const strip = root.document.createElement("div");
    let isPlaying = false;
    let isPaused = false;
    let runId = 0;
    let resumeWaiters = [];

    legend.classList.add("song-legend");
    current.className = "song-current alphabet-song__current";
    media.className = "song-current__media";
    details.className = "song-current__details";
    letter.className = "song-current__letter";
    letter.lang = "ar";
    letter.dir = "rtl";
    word.className = "song-current__word";
    meaning.className = "learning-meaning";
    controls.className = "song-controls";
    strip.className = "song-letter-strip";
    strip.lang = "ar";
    strip.dir = "rtl";
    strip.setAttribute("aria-label", root.GameI18n.t("chooseLetter"));

    const playButton = makeButton("▶", "song-control song-control--primary", root.GameI18n.t("playAllLetters"));
    const previousButton = makeButton("◀", "song-control", root.GameI18n.t("previousLetter"));
    const pauseButton = makeButton("Ⅱ", "song-control", root.GameI18n.t("pause"));
    const nextButton = makeButton("▶", "song-control", root.GameI18n.t("nextLetterAction"));
    controls.append(previousButton, pauseButton, playButton, nextButton);
    media.append(letter);
    details.append(word, meaning);
    current.append(media, details);
    page.append(legend, current, controls, strip);

    function render() {
      const item = sequencer.current();
      if (!item) return;
      letter.textContent = item.letter;
      word.replaceChildren(renderConnectedWord(item.word, "song-connected-word"));
      meaning.textContent = root.GameI18n.isMeaningVisible()
        ? (root.GameI18n.getLanguage() === "pt"
          ? meanings.get(item.id).portuguese
          : meanings.get(item.id).english)
        : "";
      meaning.lang = root.GameI18n.getLanguage() === "pt" ? "pt" : "en";
      meaning.dir = "ltr";
      meaning.hidden = !root.GameI18n.isMeaningVisible();
      renderPicture(media, item);
      media.prepend(letter);
      setCurrentStripCard(strip, sequencer.index);
      previousButton.disabled = sequencer.index === 0;
      nextButton.disabled = sequencer.index === sequencer.length - 1;
    }

    function wakeResumeWaiters() {
      const waiters = resumeWaiters;
      resumeWaiters = [];
      waiters.forEach((resolve) => resolve());
    }

    function cancelRun() {
      runId += 1;
      isPlaying = false;
      isPaused = false;
      root.GameSpeech.stop();
      wakeResumeWaiters();
      pauseButton.textContent = "Ⅱ";
      pauseButton.setAttribute("aria-label", root.GameI18n.t("pause"));
      pauseButton.disabled = true;
      playButton.textContent = "▶";
    }

    async function waitUntilResumed(token) {
      if (!isPaused) return token === runId;
      await new Promise((resolve) => resumeWaiters.push(resolve));
      return token === runId && !isPaused;
    }

    async function playItem(item, token) {
      for (const clip of getAlphabetClipQueue(item)) {
        if (token !== runId) return false;
        try {
          const playback = clip.kind === "letter"
            ? root.GameSpeech.playLetter(item.id)
            : root.GameSpeech.playWord(item.id);
          await playback;
        } catch (error) {
          console.error("Alphabet song audio failed:", error);
        }
        if (token !== runId) return false;
        if (!await waitUntilResumed(token)) return false;
      }
      return token === runId;
    }

    async function playAll() {
      cancelRun();
      isPlaying = true;
      const token = runId;
      pauseButton.disabled = false;
      for (let index = sequencer.index; index < sequencer.length; index += 1) {
        if (token !== runId) return;
        sequencer.at(index);
        render();
        if (!await playItem(sequencer.current(), token)) {
          if (token !== runId) return;
        }
      }
      if (token === runId) {
        isPlaying = false;
        pauseButton.disabled = true;
        root.GameSfx.celebrate();
      }
    }

    async function playCurrentItem() {
      cancelRun();
      const token = runId;
      await playItem(sequencer.current(), token);
    }

    function navigate(index, playSelected) {
      const wasPlaying = isPlaying;
      cancelRun();
      sequencer.at(index);
      render();
      if (playSelected) {
        playCurrentItem();
      } else if (wasPlaying) {
        playAll();
      }
    }

    playButton.addEventListener("click", () => {
      if (isPlaying) {
        if (!isPaused) return;
        isPaused = false;
        root.GameSpeech.resume();
        wakeResumeWaiters();
        pauseButton.textContent = "Ⅱ";
        pauseButton.setAttribute("aria-label", root.GameI18n.t("pause"));
        return;
      }
      playAll();
    });
    pauseButton.addEventListener("click", () => {
      if (!isPlaying) return;
      if (isPaused) {
        isPaused = false;
        root.GameSpeech.resume();
        wakeResumeWaiters();
        pauseButton.textContent = "Ⅱ";
        pauseButton.setAttribute("aria-label", root.GameI18n.t("pause"));
      } else {
        isPaused = true;
        root.GameSpeech.pause();
        pauseButton.textContent = "▶";
        pauseButton.setAttribute("aria-label", root.GameI18n.t("resume"));
      }
    });
    previousButton.addEventListener("click", () => navigate(sequencer.index - 1, false));
    nextButton.addEventListener("click", () => navigate(sequencer.index + 1, false));
    renderLetterStrip(strip, sequencer, (index) => navigate(index, true));
    render();
    root.HarakatLegend.attachMarkHints(page);
    root.GameI18n.subscribe(() => {
      page.dir = root.GameI18n.getLanguage() === "ar" ? "rtl" : "ltr";
      page.querySelector(".song-page__title").textContent = root.GameI18n.t("alphabetTitle");
      strip.setAttribute("aria-label", root.GameI18n.t("chooseLetter"));
      playButton.setAttribute("aria-label", root.GameI18n.t("playAllLetters"));
      previousButton.setAttribute("aria-label", root.GameI18n.t("previousLetter"));
      pauseButton.setAttribute("aria-label", root.GameI18n.t(isPaused ? "resume" : "pause"));
      nextButton.setAttribute("aria-label", root.GameI18n.t("nextLetterAction"));
      renderLetterStrip(strip, sequencer, (index) => navigate(index, true));
      render();
    });
  }

  function mountHarakatSong(screen, words, meanings) {
    const sequencer = createSequencer(words);
    const page = makePage(screen, root.GameI18n.t("harakatTitle"), "harakat-song");
    const legend = root.HarakatLegend.createHarakatLegend({ collapsed: true });
    const current = root.document.createElement("section");
    const letter = root.document.createElement("div");
    const word = root.document.createElement("div");
    const meaning = root.document.createElement("p");
    const rows = root.document.createElement("div");
    const notice = root.document.createElement("p");
    const controls = root.document.createElement("div");
    const strip = root.document.createElement("div");
    let runId = 0;
    let isPlaying = false;
    let trackingCleanup = null;

    legend.classList.add("song-legend");
    current.className = "song-current harakat-song__current";
    letter.className = "song-current__letter";
    letter.lang = "ar";
    letter.dir = "rtl";
    word.className = "song-current__word";
    meaning.className = "learning-meaning";
    rows.className = "harakat-song__rows";
    notice.className = "harakat-song__audio-notice";
    notice.setAttribute("role", "status");
    controls.className = "song-controls";
    strip.className = "song-letter-strip";
    strip.lang = "ar";
    strip.dir = "rtl";
    strip.setAttribute("aria-label", root.GameI18n.t("chooseLetter"));

    const playAllButton = makeButton("▶", "song-control song-control--primary", root.GameI18n.t("playAllHarakat"));
    const previousButton = makeButton("◀", "song-control", root.GameI18n.t("previousLetter"));
    const playCurrentButton = makeButton("🔊", "song-control", root.GameI18n.t("playThisLetter"));
    const nextButton = makeButton("▶", "song-control", root.GameI18n.t("nextLetterAction"));
    controls.append(previousButton, playCurrentButton, playAllButton, nextButton);
    current.append(letter, word, meaning, rows, notice);
    page.append(legend, current, controls, strip);

    function stopTracking() {
      if (trackingCleanup) trackingCleanup();
      trackingCleanup = null;
    }

    function setActiveSyllable(buttons, activeIndex) {
      buttons.forEach((button, index) => {
        const active = index === activeIndex;
        button.classList.toggle("is-active", active);
        if (active) button.setAttribute("aria-pressed", "true");
        else button.setAttribute("aria-pressed", "false");
      });
    }

    function updateCurrent() {
      const item = sequencer.current();
      if (!item) return;
      letter.textContent = item.letter;
      word.replaceChildren(renderConnectedWord(item.word, "song-connected-word"));
      word.lang = "ar";
      word.dir = "rtl";
      meaning.textContent = root.GameI18n.isMeaningVisible()
        ? (root.GameI18n.getLanguage() === "pt"
          ? meanings.get(item.id).portuguese
          : meanings.get(item.id).english)
        : "";
      meaning.lang = root.GameI18n.getLanguage() === "pt" ? "pt" : "en";
      meaning.dir = "ltr";
      meaning.hidden = !root.GameI18n.isMeaningVisible();
      rows.replaceChildren();
      const syllables = buildHarakatSyllables(item.letter);
      const syllableButtons = [];
      [
        { label: root.GameI18n.t("shortSyllables"), startIndex: 0, syllables: syllables.slice(0, 3) },
        { label: root.GameI18n.t("longSyllables"), startIndex: 3, syllables: syllables.slice(3) },
      ].forEach((rowData) => {
        const row = root.document.createElement("div");
        const rowLabel = root.document.createElement("span");
        const rowItems = root.document.createElement("div");
        row.className = "harakat-song__row";
        rowLabel.className = "harakat-song__row-label";
        rowLabel.textContent = rowData.label;
        rowItems.className = "harakat-song__row-items";
        rowData.syllables.forEach((syllable, offset) => {
          const index = rowData.startIndex + offset;
          const button = makeButton("", "harakat-syllable", root.GameI18n.t("playSyllable", {
            number: index + 1,
          }));
          button.innerHTML = renderSyllable(syllable);
          button.lang = "ar";
          button.dir = "rtl";
          button.setAttribute("aria-pressed", "false");
          button.addEventListener("click", () => {
            stopRun();
            setActiveSyllable(syllableButtons, index);
            playHarakatClip(item, syllableButtons, index);
          });
          syllableButtons.push(button);
          rowItems.append(button);
        });
        row.append(rowLabel, rowItems);
        rows.append(row);
      });

      notice.hidden = Boolean(item.audioHarakat);
      notice.textContent = item.audioHarakat ? "" : root.GameI18n.t("audioNotReady");
      setCurrentStripCard(strip, sequencer.index);
      previousButton.disabled = sequencer.index === 0;
      nextButton.disabled = sequencer.index === sequencer.length - 1;
    }

    function trackSyllables(audio, buttons) {
      stopTracking();
      let frame = null;
      const startedAt = root.performance.now();
      const update = () => {
        frame = null;
        if (audio.ended) return;
        const duration = Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : FALLBACK_SYLLABLE_SECONDS * SYLLABLE_COUNT;
        const elapsed = Number.isFinite(audio.currentTime) && audio.currentTime > 0
          ? audio.currentTime
          : (root.performance.now() - startedAt) / 1000;
        const index = Math.min(SYLLABLE_COUNT - 1, Math.floor((elapsed / duration) * SYLLABLE_COUNT));
        setActiveSyllable(buttons, index);
        if (!audio.paused) frame = root.requestAnimationFrame(update);
      };
      const schedule = () => {
        if (frame === null && !audio.paused && !audio.ended) {
          frame = root.requestAnimationFrame(update);
        }
      };
      const finish = () => {
        setActiveSyllable(buttons, SYLLABLE_COUNT - 1);
        stopTracking();
      };
      audio.addEventListener("loadedmetadata", schedule);
      audio.addEventListener("timeupdate", schedule);
      audio.addEventListener("playing", schedule);
      audio.addEventListener("ended", finish, { once: true });
      audio.addEventListener("error", stopTracking, { once: true });
      trackingCleanup = () => {
        if (frame !== null) root.cancelAnimationFrame(frame);
        audio.removeEventListener("loadedmetadata", schedule);
        audio.removeEventListener("timeupdate", schedule);
        audio.removeEventListener("playing", schedule);
        audio.removeEventListener("ended", finish);
        audio.removeEventListener("error", stopTracking);
      };
      schedule();
    }

    // Clip progress is approximate: divide its duration by six, or use 1.2 seconds per syllable.
    async function playHarakatClip(item, syllableButtons, initialIndex) {
      stopTracking();
      setActiveSyllable(syllableButtons, initialIndex || 0);
      const clip = getHarakatClipQueue(item)[0];
      if (!clip) return false;
      try {
        return await root.GameSpeech.playAudioFile(clip.path, {
          text: buildHarakatSyllables(item.letter).join(" "),
          label: `harakat:${item.id}`,
          onAudio: (audio) => trackSyllables(audio, syllableButtons),
        });
      } catch (error) {
        console.error("Harakat song audio failed:", error);
        return false;
      } finally {
        stopTracking();
      }
    }

    function stopRun() {
      runId += 1;
      isPlaying = false;
      stopTracking();
      root.GameSpeech.stop();
    }

    async function playAll() {
      stopRun();
      isPlaying = true;
      const token = runId;
      for (let index = sequencer.index; index < sequencer.length; index += 1) {
        if (token !== runId) return;
        sequencer.at(index);
        updateCurrent();
        const item = sequencer.current();
        const buttons = [...rows.querySelectorAll(".harakat-syllable")];
        const clip = getHarakatClipQueue(item)[0];
        if (clip) await playHarakatClip(item, buttons);
        if (token !== runId) return;
      }
      if (token === runId) {
        isPlaying = false;
        root.GameSfx.celebrate();
      }
    }

    function navigate(index) {
      const wasPlaying = isPlaying;
      stopRun();
      sequencer.at(index);
      updateCurrent();
      if (wasPlaying) playAll();
    }

    playAllButton.addEventListener("click", playAll);
    playCurrentButton.addEventListener("click", () => {
      stopRun();
      const item = sequencer.current();
      const buttons = [...rows.querySelectorAll(".harakat-syllable")];
      playHarakatClip(item, buttons);
    });
    previousButton.addEventListener("click", () => navigate(sequencer.index - 1));
    nextButton.addEventListener("click", () => navigate(sequencer.index + 1));
    renderLetterStrip(strip, sequencer, (index) => {
      stopRun();
      sequencer.at(index);
      updateCurrent();
    });
    updateCurrent();
    root.HarakatLegend.attachMarkHints(page);
    root.GameI18n.subscribe(() => {
      page.dir = root.GameI18n.getLanguage() === "ar" ? "rtl" : "ltr";
      page.querySelector(".song-page__title").textContent = root.GameI18n.t("harakatTitle");
      strip.setAttribute("aria-label", root.GameI18n.t("chooseLetter"));
      playAllButton.setAttribute("aria-label", root.GameI18n.t("playAllHarakat"));
      previousButton.setAttribute("aria-label", root.GameI18n.t("previousLetter"));
      playCurrentButton.setAttribute("aria-label", root.GameI18n.t("playThisLetter"));
      nextButton.setAttribute("aria-label", root.GameI18n.t("nextLetterAction"));
      renderLetterStrip(strip, sequencer, (index) => {
        stopRun();
        sequencer.at(index);
        updateCurrent();
      });
      updateCurrent();
    });
  }

  async function mount(alphabetScreen, harakatScreen) {
    const response = await root.fetch("data/words.json");
    if (!response.ok) throw new Error(`Could not load song words (${response.status}).`);
    const words = await response.json();
    if (!Array.isArray(words) || words.length !== 28) {
      throw new Error("Song data must contain exactly 28 words.");
    }
    root.GameSpeech.setWords(words);
    const meaningsResponse = await root.fetch("data/meanings.json");
    if (!meaningsResponse.ok) {
      throw new Error(`Could not load song meanings (${meaningsResponse.status}).`);
    }
    const meanings = await meaningsResponse.json();
    if (!Array.isArray(meanings) || meanings.length !== 28) {
      throw new Error("Song meaning data must contain exactly 28 words.");
    }
    const meaningMap = new Map(meanings.map((meaning) => [meaning.id, meaning]));
    mountAlphabetSong(alphabetScreen, words, meaningMap);
    mountHarakatSong(harakatScreen, words, meaningMap);
  }

  return {
    buildHarakatSyllables,
    createSequencer,
    getAlphabetClipQueue,
    getHarakatClipQueue,
    mount,
  };
});
