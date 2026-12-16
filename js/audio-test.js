(function (root) {
  const STORAGE_KEY = "audioReview";
  const AUDIO_TYPES = [
    { key: "word", label: "Word" },
    { key: "letter", label: "Letter name" },
    { key: "sound", label: "Letter sound" },
  ];
  const STATUS_OPTIONS = [
    ["not-checked", "not checked"],
    ["ok", "OK"],
    ["needs-fix", "needs fix"],
  ];

  const list = root.document.querySelector("[data-review-list]");
  const summary = root.document.querySelector("[data-summary]");
  const errorMessage = root.document.querySelector("[data-error]");
  const exportButton = root.document.querySelector("[data-export]");
  let words = [];
  let reviews = {};

  function showError(message) {
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  function readReviews() {
    const saved = root.localStorage.getItem(STORAGE_KEY);
    if (saved === null) return {};

    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("Saved audio reviews must be a JSON object.");
    }

    Object.entries(parsed).forEach(([key, review]) => {
      if (
        !review ||
        !STATUS_OPTIONS.some(([status]) => status === review.status) ||
        typeof review.notes !== "string"
      ) {
        throw new Error(`Saved audio review "${key}" is invalid.`);
      }
    });
    return parsed;
  }

  function entryKey(wordId, type) {
    return `${wordId}:${type}`;
  }

  function getReview(wordId, type) {
    return reviews[entryKey(wordId, type)] || { status: "not-checked", notes: "" };
  }

  function updateSummary() {
    const counts = { ok: 0, "needs-fix": 0, "not-checked": 0 };
    words.forEach((word) => {
      AUDIO_TYPES.forEach((type) => {
        counts[getReview(word.id, type).status] += 1;
      });
    });
    summary.textContent =
      `OK: ${counts.ok} | needs fix: ${counts["needs-fix"]} | not checked: ${counts["not-checked"]}`;
  }

  function createStatusControl(word, type) {
    const label = root.document.createElement("label");
    const select = root.document.createElement("select");
    const caption = root.document.createElement("span");
    const key = entryKey(word.id, type.key);

    label.htmlFor = `review-status-${key}`;
    caption.textContent = "Status";
    select.id = label.htmlFor;
    select.className = "audio-review__status";
    select.dataset.reviewStatus = key;
    select.setAttribute("aria-label", `${type.label} status for ${word.word}`);
    STATUS_OPTIONS.forEach(([value, text]) => {
      const option = root.document.createElement("option");
      option.value = value;
      option.textContent = text;
      select.append(option);
    });
    select.value = getReview(word.id, type.key).status;
    label.append(caption, select);
    return label;
  }

  function createNotesControl(word, type) {
    const label = root.document.createElement("label");
    const notes = root.document.createElement("textarea");
    const caption = root.document.createElement("span");
    const key = entryKey(word.id, type.key);

    label.htmlFor = `review-notes-${key}`;
    caption.textContent = "Notes";
    notes.id = label.htmlFor;
    notes.className = "audio-review__notes";
    notes.dataset.reviewNotes = key;
    notes.rows = 2;
    notes.value = getReview(word.id, type.key).notes;
    notes.setAttribute("aria-label", `${type.label} notes for ${word.word}`);
    label.append(caption, notes);
    return label;
  }

  function createAudioItem(word, type) {
    const item = root.document.createElement("section");
    const heading = root.document.createElement("h3");
    const playButton = root.document.createElement("button");

    item.className = "audio-review__item";
    heading.textContent = type.label;
    playButton.className = "audio-review__play";
    playButton.type = "button";
    playButton.textContent = "Play";
    playButton.dataset.playAudio = type.key;
    playButton.dataset.wordId = String(word.id);
    playButton.setAttribute("aria-label", `Play ${type.label.toLowerCase()} for ${word.word}`);
    item.append(
      heading,
      playButton,
      createStatusControl(word, type),
      createNotesControl(word, type),
    );
    return item;
  }

  function renderWords() {
    const fragment = root.document.createDocumentFragment();
    words.forEach((word) => {
      const card = root.document.createElement("article");
      const heading = root.document.createElement("h2");
      const arabicWord = root.document.createElement("span");
      const id = root.document.createElement("small");
      const items = root.document.createElement("div");

      card.className = "audio-review__card";
      heading.className = "audio-review__heading";
      arabicWord.className = "audio-review__word";
      arabicWord.lang = "ar";
      arabicWord.dir = "rtl";
      arabicWord.textContent = word.word;
      id.textContent = `#${String(word.id).padStart(2, "0")} · ${word.letterName}`;
      items.className = "audio-review__item-list";
      AUDIO_TYPES.forEach((type) => items.append(createAudioItem(word, type)));
      heading.append(arabicWord, id);
      card.append(heading, items);
      fragment.append(card);
    });
    list.replaceChildren(fragment);
    updateSummary();
    exportButton.disabled = false;
  }

  function saveReview(key, update) {
    const previous = reviews[key] || { status: "not-checked", notes: "" };
    reviews[key] = { ...previous, ...update };
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(reviews));
    } catch (error) {
      showError(`Could not save audio review: ${error.message}`);
      console.error("Could not save audio review:", error);
    }
    updateSummary();
  }

  async function playAudio(button) {
    const wordId = Number(button.dataset.wordId);
    const type = button.dataset.playAudio;
    if (type === "word") return root.GameSpeech.playWord(wordId);
    if (type === "letter") return root.GameSpeech.playLetter(wordId);
    if (type === "sound") return root.GameSpeech.playSound(wordId);
    throw new Error(`Unknown audio review type "${type}".`);
  }

  function exportReview() {
    const results = words.flatMap((word) => AUDIO_TYPES.map((type) => ({
      wordId: word.id,
      word: word.word,
      letter: word.letter,
      audioType: type.key,
      audioFile: word[`audio${type.key[0].toUpperCase()}${type.key.slice(1)}`] || null,
      ...getReview(word.id, type.key),
    })));
    const exportData = {
      exportedAt: new Date().toISOString(),
      summary: {
        ok: results.filter((result) => result.status === "ok").length,
        needsFix: results.filter((result) => result.status === "needs-fix").length,
        notChecked: results.filter((result) => result.status === "not-checked").length,
      },
      reviews: results,
    };
    const url = root.URL.createObjectURL(
      new Blob([`${JSON.stringify(exportData, null, 2)}\n`], { type: "application/json" }),
    );
    const link = root.document.createElement("a");
    link.href = url;
    link.download = "arabic-audio-review.json";
    link.click();
    root.URL.revokeObjectURL(url);
  }

  async function initialize() {
    try {
      reviews = readReviews();
      const response = await root.fetch("data/words.json");
      if (!response.ok) throw new Error(`Could not load data/words.json (${response.status}).`);
      words = await response.json();
      if (!Array.isArray(words) || words.length !== 28) {
        throw new Error("data/words.json must contain exactly 28 words.");
      }
      root.GameSpeech.setWords(words);
      renderWords();
    } catch (error) {
      showError(error.message);
      console.error("Audio review page could not initialize:", error);
    }
  }

  root.document.addEventListener("change", (event) => {
    const select = event.target.closest("[data-review-status]");
    if (select) {
      saveReview(select.dataset.reviewStatus, { status: select.value });
    }
  });
  root.document.addEventListener("input", (event) => {
    const notes = event.target.closest("[data-review-notes]");
    if (notes) saveReview(notes.dataset.reviewNotes, { notes: notes.value });
  });
  root.document.addEventListener("click", (event) => {
    const playButton = event.target.closest("[data-play-audio]");
    if (playButton) {
      playAudio(playButton).catch((error) => {
        showError(`Audio playback failed: ${error.message}`);
        console.error("Audio review playback failed:", error);
      });
    }
    if (event.target.closest("[data-export]")) exportReview();
  });

  initialize();
})(window);
