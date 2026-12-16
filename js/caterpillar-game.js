(function (root) {
  const STRINGS = root.GameStrings;
  const State = root.CaterpillarGameState;
  const completedStorageKey = "completedWords";
  const meaningsPath = "data/meanings.json";

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function placeholderSvg() {
    return `
      <svg viewBox="0 0 48 48" aria-hidden="true">
        <rect x="5" y="7" width="38" height="34" rx="4"></rect>
        <circle cx="17" cy="19" r="3"></circle>
        <path d="m8 36 11-11 7 7 6-6 8 10"></path>
      </svg>
    `;
  }

  function imageFrame(imagePath, className) {
    return `
      <span class="${className}">
        <img class="game-image" data-image-src="${escapeHtml(imagePath)}"
          alt="${escapeHtml(root.GameI18n.t("learningPictureAlt"))}" hidden />
        <span class="game-image-placeholder">${placeholderSvg()}</span>
      </span>
    `;
  }

  function readCompletedIds(words) {
    const saved = root.localStorage.getItem(completedStorageKey);
    if (saved === null) return new Set();

    const completed = JSON.parse(saved);
    const wordIds = new Set(words.map((word) => word.id));
    if (
      !Array.isArray(completed) ||
      completed.some((id) => !Number.isInteger(id) || !wordIds.has(id))
    ) {
      throw new Error("Stored completedWords must be an array of known word IDs.");
    }
    return new Set(completed);
  }

  class CaterpillarGame {
    constructor(host, onExit) {
      this.host = host;
      this.onExit = onExit;
      this.words = [];
      this.meanings = new Map();
      this.completedIds = new Set();
      this.nextIndex = 0;
      this.wordIndex = -1;
      this.state = null;
      this.dragSession = null;
      this.suppressTileClickId = null;
      this.hintSlot = null;
      this.analysisCurrentSlot = null;
      this.analysisAutoRunId = 0;
      this.analysisAutoRunning = false;
      this.analysisHighlightId = 0;
      this.analysisSpeechGeneration = 0;
      this.analysisSpeechQueue = Promise.resolve();
    }

    async initialize() {
      const response = await root.fetch("data/words.json");
      if (!response.ok) {
        throw new Error(`Could not load data/words.json (${response.status}).`);
      }

      this.words = await response.json();
      const meaningsResponse = await root.fetch(meaningsPath);
      if (!meaningsResponse.ok) {
        throw new Error(`Could not load ${meaningsPath} (${meaningsResponse.status}).`);
      }
      const meanings = await meaningsResponse.json();
      if (!Array.isArray(meanings) || meanings.length !== 28) {
        throw new Error("Meaning data must contain exactly 28 words.");
      }
      this.meanings = new Map(meanings.map((meaning) => [meaning.id, meaning]));
      this.completedIds = readCompletedIds(this.words);
      root.GameSpeech.setWords(this.words);
      this.buildShell();
      this.renderPicker();
      root.HarakatLegend.attachMarkHints(this.host);
      this.bindEvents();
      root.GameI18n.subscribe(() => this.refreshLanguageText());
    }

    refreshLanguageText() {
      const active = this.stage && this.stage.querySelector(":focus");
      const action = active && active.dataset.action;
      const wordIndex = active && active.dataset.wordIndex;
      const tileId = active && active.dataset.tileId;
      const slotIndex = active && active.dataset.slotIndex;
      const selector = action
        ? `[data-action="${action}"]${wordIndex !== undefined ? `[data-word-index="${wordIndex}"]` : ""}${tileId !== undefined ? `[data-tile-id="${tileId}"]` : ""}${slotIndex !== undefined ? `[data-slot-index="${slotIndex}"]` : ""}`
        : null;
      const back = this.host.querySelector(".game-back");
      if (back) {
        back.textContent = STRINGS.back;
        back.setAttribute("aria-label", STRINGS.back);
      }
      if (this.state) this.renderGameStage(selector);
      else this.renderPicker();
    }

    renderMeaning(word) {
      if (!root.GameI18n.isMeaningVisible()) return "";
      const meaning = this.meanings.get(word.id);
      if (!meaning) throw new Error(`Missing meaning for word id "${word.id}".`);
      const language = root.GameI18n.getLanguage();
      const text = language === "pt" ? meaning.portuguese : meaning.english;
      return `<p class="learning-meaning" lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}">${escapeHtml(text)}</p>`;
    }

    buildShell() {
      this.host.innerHTML = `
        <div class="game-shell">
          <div class="game-toolbar">
            <button class="game-action game-back" type="button" data-action="back"
              aria-label="${escapeHtml(STRINGS.back)}"></button>
            <div class="game-legend-mount"></div>
          </div>
          <div class="game-stage" data-game-stage></div>
        </div>
      `;
      this.stage = this.host.querySelector("[data-game-stage]");
      this.host.querySelector(".game-back").textContent = STRINGS.back;

      const legend = root.HarakatLegend.createHarakatLegend({
        collapsed: true,
      });
      this.host.querySelector(".game-legend-mount").append(legend);
    }

    bindEvents() {
      this.host.addEventListener("click", (event) => this.handleClick(event));
      this.host.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
      this.host.addEventListener("pointermove", (event) => this.handlePointerMove(event));
      this.host.addEventListener("pointerup", (event) => this.handlePointerUp(event));
      this.host.addEventListener("pointercancel", () => {
        this.dragSession = null;
      });
      root.addEventListener("storage", (event) => {
        if (event.key === completedStorageKey && this.words.length > 0) {
          this.completedIds = readCompletedIds(this.words);
          if (!this.state) this.renderPicker();
        }
      });
    }

    handleClick(event) {
      const actionElement = event.target.closest("[data-action]");
      if (!actionElement || !this.host.contains(actionElement)) return;
      root.GameSfx.unlock();
      const action = actionElement.dataset.action;

      if (action === "back") {
        this.goBack();
      } else if (action === "pick-word") {
        this.startWord(Number(actionElement.dataset.wordIndex));
      } else if (action === "next-word") {
        this.startWord(this.nextIndex);
      } else if (action === "listen") {
        this.trackPlayback(root.GameSpeech.playWord(this.state.word.id));
      } else if (action === "next-analysis") {
        this.advanceAnalysis();
      } else if (action === "analysis-slot") {
        this.fillAnalysisSlot(Number(actionElement.dataset.slotIndex));
      } else if (action === "auto-analysis") {
        this.autoFillAnalysis();
      } else if (action === "select-tile") {
        const tileId = Number(actionElement.dataset.tileId);
        if (this.suppressTileClickId === tileId && event.detail !== 0) {
          this.suppressTileClickId = null;
          return;
        }
        this.suppressTileClickId = null;
        this.state = State.selectTile(this.state, tileId);
        this.renderGameStage(
          `[data-action="select-tile"][data-tile-id="${tileId}"]`,
        );
      } else if (action === "synthesis-slot") {
        this.placeSelectedTile(Number(actionElement.dataset.slotIndex));
      } else if (action === "again") {
        this.startWord(this.wordIndex);
      } else if (action === "next-completed-word") {
        this.startWord(this.nextIndex);
      }
    }

    handlePointerDown(event) {
      const tile = event.target.closest('[data-action="select-tile"]');
      if (!tile || !this.host.contains(tile) || event.button !== 0) return;
      this.suppressTileClickId = null;
      this.dragSession = {
        tileId: Number(tile.dataset.tileId),
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
      tile.setPointerCapture(event.pointerId);
    }

    handlePointerMove(event) {
      if (!this.dragSession || event.pointerId !== this.dragSession.pointerId) return;
      const deltaX = event.clientX - this.dragSession.startX;
      const deltaY = event.clientY - this.dragSession.startY;
      if (Math.hypot(deltaX, deltaY) > 8) {
        this.dragSession.moved = true;
      }
      const tile = this.host.querySelector(
        `[data-action="select-tile"][data-tile-id="${this.dragSession.tileId}"]`,
      );
      if (tile) tile.classList.toggle("is-dragging", this.dragSession.moved);
    }

    handlePointerUp(event) {
      if (!this.dragSession || event.pointerId !== this.dragSession.pointerId) return;
      const { tileId, moved } = this.dragSession;
      this.dragSession = null;
      if (!moved) return;

      this.suppressTileClickId = tileId;
      const dropTarget = root.document.elementFromPoint(event.clientX, event.clientY);
      const slot = dropTarget && dropTarget.closest('[data-action="synthesis-slot"]');
      if (slot && this.host.contains(slot)) {
        this.placeTile(tileId, Number(slot.dataset.slotIndex));
      } else {
        this.renderGameStage(`[data-action="select-tile"][data-tile-id="${tileId}"]`);
      }
    }

    goBack() {
      this.cancelGamePlayback();
      if (this.state) {
        this.state = null;
        this.hintSlot = null;
        this.renderPicker();
      } else {
        this.onExit();
      }
    }

    startWord(index) {
      const word = this.words[index];
      if (!word) return;
      this.cancelGamePlayback();
      this.wordIndex = index;
      this.nextIndex = (index + 1) % this.words.length;
      this.state = State.createState(word);
      this.hintSlot = null;
      root.GameSpeech.preloadForWord(word.id);
      this.renderGameStage('[data-action="next-analysis"]');
      this.trackPlayback(
        root.GameSpeech.playUi("lookAtWord").then((source) =>
          source !== "none" ? root.GameSpeech.playWord(word.id) : "none",
        ),
      );
    }

    renderPicker(focusIndex) {
      this.state = null;
      this.stage.innerHTML = `
        <section class="game-picker" aria-label="${escapeHtml(STRINGS.word)}">
          <div class="game-picker__header">
            <h1>${escapeHtml(STRINGS.word)}</h1>
            <button class="game-action game-action--primary" type="button" data-action="next-word"
              aria-label="${escapeHtml(STRINGS.nextWord)}">
              <span class="game-word-grid__next-icon" aria-hidden="true">➜</span>
              <span class="game-word-grid__next-label">${escapeHtml(STRINGS.nextWord)}</span>
            </button>
          </div>
          <div class="game-word-grid" lang="ar" dir="rtl" aria-label="${escapeHtml(STRINGS.word)}">
            ${this.words.map((word, index) => `
              <button
                class="game-word-card"
                type="button"
                data-action="pick-word"
                data-word-index="${index}"
                lang="ar"
                dir="rtl"
                aria-label="${escapeHtml(`${word.word} ${word.letterName}`)}"
              >
                ${imageFrame(word.image, "game-word-card__image")}
                <span class="game-word-card__letter">${escapeHtml(word.letter)}</span>
                ${this.completedIds.has(word.id)
                  ? '<span class="game-word-card__star" aria-hidden="true">★</span>'
                  : ""}
              </button>
            `).join("")}
          </div>
        </section>
      `;
      this.bindImages(this.stage);
      if (Number.isInteger(focusIndex)) {
        this.focus(`[data-action="pick-word"][data-word-index="${focusIndex}"]`);
      }
    }

    bindImages(container) {
      container.querySelectorAll("[data-image-src]").forEach((image) => {
        const placeholder = image.nextElementSibling;
        image.addEventListener("load", () => {
          if (image.naturalWidth > 0) {
            image.hidden = false;
            placeholder.hidden = true;
          }
        }, { once: true });
        image.addEventListener("error", () => {
          image.hidden = true;
          placeholder.hidden = false;
        }, { once: true });
        image.src = image.dataset.imageSrc;
        if (image.complete && image.naturalWidth > 0) {
          image.hidden = false;
          placeholder.hidden = true;
        }
      });
    }

    renderStepIndicator() {
      const steps = [
        [State.STEP.WORD, STRINGS.word],
        [State.STEP.ANALYSIS, STRINGS.analysis],
        [State.STEP.SYNTHESIS, STRINGS.synthesis],
      ];
      return `
        <ol class="game-step-indicator">
          ${steps.map(([step, label], index) => `
            <li class="${this.state.step === step ? "is-current" : ""}"
              ${this.state.step === step ? 'aria-current="step"' : ""}>
              <span class="game-step-indicator__number" aria-hidden="true">${index + 1}</span>
              <span>${escapeHtml(label)}</span>
            </li>
          `).join("")}
        </ol>
      `;
    }

    renderHead() {
      return `
        <span class="caterpillar__segment caterpillar__segment--head game-caterpillar__head" aria-hidden="true">
          <span class="caterpillar__face">
            <span class="caterpillar__eye caterpillar__eye--one"></span>
            <span class="caterpillar__eye caterpillar__eye--two"></span>
            <span class="caterpillar__smile"></span>
            <span class="caterpillar__antenna caterpillar__antenna--one"></span>
            <span class="caterpillar__antenna caterpillar__antenna--two"></span>
          </span>
        </span>
      `;
    }

    renderCaterpillar(mode) {
      const word = this.state.word;
      const slotMarkup = word.segments.map((_, index) => {
        const slotClass = ["blue", "purple", "green"][index % 3];
        let segment = "";
        let filled = false;
        const action = mode === "analysis" ? "analysis-slot" : "synthesis-slot";
        const currentClass = mode === "analysis" && this.analysisCurrentSlot === index
          ? " is-current"
          : "";

        if (mode === "analysis") {
          filled = this.state.analysisFilled[index];
          if (filled) {
            segment = root.ArabicShaping.getSegmentHtml(word.word, index, {
              interactiveMarks: false,
            });
          }
        } else if (this.state.slots[index] !== null) {
          filled = true;
          segment = root.ArabicShaping.getSegmentHtml(word.word, index, {
            interactiveMarks: false,
          });
        }

        const hintClass = this.hintSlot === index ? " is-hint" : "";
        const ariaLabel = mode === "analysis" ? STRINGS.tapCircle : STRINGS.placeLetter;
        return `
          <button
            class="caterpillar__segment game-caterpillar__slot game-caterpillar__slot--${slotClass}${filled ? " is-filled" : ""}${hintClass}${currentClass}"
            type="button"
            data-action="${action}"
            data-slot-index="${index}"
            lang="ar"
            dir="rtl"
            aria-label="${escapeHtml(ariaLabel)}"
          >${segment}</button>
        `;
      }).join("");

      return `
        <div class="game-caterpillar" lang="ar" dir="rtl">
          ${this.renderHead()}
          ${slotMarkup}
        </div>
      `;
    }

    renderWordStep() {
      const word = this.state.word;
      return `
        <section class="game-step game-step--word">
          ${this.renderStepIndicator()}
          <div class="game-word-content">
            ${imageFrame(word.image, "game-word-picture")}
            <div class="game-word-info">
              <div class="game-connected-word" lang="ar" dir="rtl">
                ${root.ArabicShaping.renderWord(word.word)}
              </div>
              ${this.renderMeaning(word)}
              <p class="game-letter-name" lang="ar" dir="rtl">${escapeHtml(word.letterName)}</p>
              <button class="game-action game-action--listen" type="button" data-action="listen"
                aria-label="${escapeHtml(STRINGS.listen)}">
                <span aria-hidden="true">🔊</span>
                <span>${escapeHtml(STRINGS.listen)}</span>
              </button>
            </div>
          </div>
          <div class="game-actions">
            <button class="game-action game-action--primary" type="button" data-action="next-analysis"
              aria-label="${escapeHtml(STRINGS.next)}">
              <span>${escapeHtml(STRINGS.next)}</span>
              <span aria-hidden="true">➜</span>
            </button>
          </div>
        </section>
      `;
    }

    renderAnalysisStep() {
      return `
        <section class="game-step game-step--analysis">
          ${this.renderStepIndicator()}
          <div class="game-analysis-area">
            <span class="game-guidance-icon" aria-hidden="true">👆</span>
            ${this.renderCaterpillar("analysis")}
          </div>
          <div class="game-actions">
            <button class="game-action game-action--primary game-action--auto" type="button"
              data-action="auto-analysis"
              aria-label="${escapeHtml(root.GameI18n.t("autoAnalysis"))}"
              ${this.analysisAutoRunning || State.isAnalysisComplete(this.state) ? "disabled" : ""}>
              <span aria-hidden="true">▶</span>
            </button>
            <button class="game-action game-action--primary" type="button" data-action="next-analysis"
              aria-label="${escapeHtml(STRINGS.next)}">
              <span>${escapeHtml(STRINGS.next)}</span>
              <span aria-hidden="true">➜</span>
            </button>
          </div>
        </section>
      `;
    }

    renderSynthesisStep() {
      const word = this.state.word;
      const availableTiles = this.state.tileOrder.filter((tileId) => !this.state.slots.includes(tileId));
      const tiles = availableTiles.map((tileId) => {
        const tile = this.state.tiles.find((item) => item.id === tileId);
        const selected = this.state.selectedTileId === tileId;
        const shaking = this.feedbackTileId === tileId ? " is-shaking" : "";
        return `
          <button
            class="game-tile${selected ? " is-selected" : ""}${shaking}"
            type="button"
            data-action="select-tile"
            data-tile-id="${tileId}"
            lang="ar"
            dir="rtl"
            aria-label="${escapeHtml(STRINGS.placeLetter)}"
            aria-pressed="${selected}"
          >${root.ArabicShaping.getSegmentHtml(word.word, tile.segmentIndex, {
            interactiveMarks: false,
          })}</button>
        `;
      }).join("");

      return `
        <section class="game-step game-step--synthesis${this.state.complete ? " is-complete" : ""}">
          ${this.renderStepIndicator()}
          <div class="game-synthesis-area">
            ${this.renderCaterpillar("synthesis")}
            ${this.state.complete
              ? `
                <div class="game-celebration" aria-hidden="true">
                  <span>✦</span><span>★</span><span>✦</span>
                </div>
                <div class="game-joined-word" lang="ar" dir="rtl">${root.ArabicShaping.renderWord(word.word)}</div>
              `
              : `<div class="game-tiles" lang="ar" dir="rtl" aria-label="${escapeHtml(STRINGS.placeLetter)}">${tiles}</div>`}
          </div>
          <div class="game-actions">
            ${this.state.complete
              ? `
                <button class="game-action" type="button" data-action="again"
                  aria-label="${escapeHtml(STRINGS.again)}">
                  <span aria-hidden="true">↻</span>
                  <span>${escapeHtml(STRINGS.again)}</span>
                </button>
                <button class="game-action game-action--primary" type="button" data-action="next-completed-word"
                  aria-label="${escapeHtml(STRINGS.nextWord)}">
                  <span>${escapeHtml(STRINGS.nextWord)}</span>
                  <span aria-hidden="true">➜</span>
                </button>
              `
              : ""}
          </div>
        </section>
      `;
    }

    renderGameStage(focusSelector) {
      if (!this.state) return;
      if (this.state.step === State.STEP.WORD) {
        this.stage.innerHTML = this.renderWordStep();
        this.bindImages(this.stage);
      } else if (this.state.step === State.STEP.ANALYSIS) {
        this.stage.innerHTML = this.renderAnalysisStep();
      } else {
        this.stage.innerHTML = this.renderSynthesisStep();
      }
      if (focusSelector) this.focus(focusSelector);
    }

    focus(selector) {
      const element = this.stage.querySelector(selector);
      if (element) element.focus({ preventScroll: true });
    }

    trackPlayback(playback) {
      playback.catch((error) => {
        console.error("Game audio playback failed:", error);
      });
    }

    playSegmentSound(index) {
      return root.GameSpeech.playSegment(this.state.word.id, index);
    }

    cancelAnalysisAuto() {
      this.analysisAutoRunId += 1;
      this.analysisAutoRunning = false;
      this.analysisCurrentSlot = null;
      this.analysisHighlightId += 1;
    }

    enqueueAnalysisSpeech(playback) {
      const generation = this.analysisSpeechGeneration;
      const queuedPlayback = this.analysisSpeechQueue.then(() => {
        if (generation !== this.analysisSpeechGeneration) return false;
        return playback();
      });
      this.analysisSpeechQueue = queuedPlayback.catch((error) => {
        console.error("Queued analysis playback failed:", error);
        return false;
      });
      return queuedPlayback;
    }

    cancelGamePlayback() {
      this.cancelAnalysisAuto();
      this.analysisSpeechGeneration += 1;
      this.analysisSpeechQueue = Promise.resolve();
      root.GameSpeech.stop();
    }

    playAnalysisSlot(slotIndex, playWordAfter, focusSelector) {
      const wordId = this.state.word.id;
      this.renderGameStage(focusSelector);
      const generation = this.analysisSpeechGeneration;
      const playback = this.enqueueAnalysisSpeech(async () => {
        if (
          generation !== this.analysisSpeechGeneration ||
          !this.state ||
          this.state.word.id !== wordId ||
          this.state.step !== State.STEP.ANALYSIS
        ) {
          return false;
        }
        const highlightId = ++this.analysisHighlightId;
        this.analysisCurrentSlot = slotIndex;
        this.renderGameStage();
        try {
          let source = await this.playSegmentSound(slotIndex);
          if (source !== "none" && playWordAfter) {
            source = await root.GameSpeech.playWord(wordId);
          }
          return source;
        } finally {
          if (
            highlightId === this.analysisHighlightId &&
            this.state &&
            this.state.step === State.STEP.ANALYSIS &&
            this.state.word.id === wordId
          ) {
            this.analysisCurrentSlot = null;
            this.renderGameStage();
          }
        }
      });
      this.trackPlayback(playback);
      return playback;
    }

    enterAnalysis() {
      this.cancelGamePlayback();
      this.state = State.enterAnalysis(this.state);
      this.renderGameStage('[data-action="next-analysis"]');
      this.trackPlayback(this.enqueueAnalysisSpeech(() => root.GameSpeech.playUi("tapCircle")));
    }

    advanceAnalysis() {
      this.cancelAnalysisAuto();
      if (this.state.step === State.STEP.WORD) {
        this.enterAnalysis();
        return;
      }
      if (State.isAnalysisComplete(this.state)) {
        this.cancelGamePlayback();
        this.state = State.enterSynthesis(this.state);
        this.renderGameStage('[data-action="select-tile"]');
        this.trackPlayback(root.GameSpeech.playUi("placeLetter"));
        return;
      }

      const result = State.advanceAnalysis(this.state);
      if (result.filledSlot === null) return;
      this.state = result.state;
      this.playAnalysisSlot(
        result.filledSlot,
        result.complete,
        '[data-action="next-analysis"]',
      );
    }

    fillAnalysisSlot(slotIndex) {
      if (!this.state || this.state.step !== State.STEP.ANALYSIS) return;
      this.cancelAnalysisAuto();
      if (this.state.analysisFilled[slotIndex]) {
        this.playAnalysisSlot(slotIndex, false);
        return;
      }
      const result = State.advanceAnalysis(this.state, slotIndex);
      if (result.filledSlot === null) return;
      this.state = result.state;
      this.playAnalysisSlot(
        slotIndex,
        result.complete,
        result.complete
          ? '[data-action="next-analysis"]'
          : `[data-action="analysis-slot"][data-slot-index="${slotIndex + 1}"]`,
      );
    }

    async autoFillAnalysis() {
      if (
        !this.state ||
        this.state.step !== State.STEP.ANALYSIS ||
        State.isAnalysisComplete(this.state) ||
        this.analysisAutoRunning
      ) {
        return;
      }

      this.cancelAnalysisAuto();
      this.analysisAutoRunning = true;
      const runId = this.analysisAutoRunId;
      const wordId = this.state.word.id;
      this.renderGameStage();

      try {
        for (let slotIndex = 0; slotIndex < this.state.analysisFilled.length; slotIndex += 1) {
          if (
            runId !== this.analysisAutoRunId ||
            !this.state ||
            this.state.step !== State.STEP.ANALYSIS
          ) {
            return;
          }
          if (this.state.analysisFilled[slotIndex]) continue;

          try {
            await this.enqueueAnalysisSpeech(async () => {
              if (runId !== this.analysisAutoRunId) return false;
              const highlightId = ++this.analysisHighlightId;
              this.analysisCurrentSlot = slotIndex;
              this.renderGameStage();
              try {
                return await this.playSegmentSound(slotIndex);
              } finally {
                if (
                  runId === this.analysisAutoRunId &&
                  highlightId === this.analysisHighlightId
                ) {
                  this.analysisCurrentSlot = null;
                  this.renderGameStage();
                }
              }
            });
          } catch (error) {
            console.error("Automatic analysis pronunciation failed:", error);
          }
          if (runId !== this.analysisAutoRunId) return;

          const result = State.advanceAnalysis(this.state, slotIndex);
          if (result.filledSlot !== null) {
            this.state = result.state;
            this.renderGameStage();
          }
        }

        if (
          runId === this.analysisAutoRunId &&
          this.state &&
          State.isAnalysisComplete(this.state)
        ) {
          this.analysisCurrentSlot = null;
          this.renderGameStage();
          try {
            await this.enqueueAnalysisSpeech(() => root.GameSpeech.playWord(wordId));
          } catch (error) {
            console.error("Automatic analysis word playback failed:", error);
          }
        }
      } catch (error) {
        console.error("Automatic analysis could not complete:", error);
      } finally {
        if (runId === this.analysisAutoRunId) {
          this.analysisAutoRunning = false;
          this.analysisCurrentSlot = null;
          if (this.state && this.state.step === State.STEP.ANALYSIS) {
            this.renderGameStage();
          }
        }
      }
    }

    placeSelectedTile(slotIndex) {
      if (this.state.selectedTileId === null) return;
      this.placeTile(this.state.selectedTileId, slotIndex);
    }

    placeTile(tileId, slotIndex) {
      const result = State.placeTile(this.state, tileId, slotIndex);
      if (result.kind === "ignored") return;
      this.state = result.state;
      this.hintSlot = result.hintSlot;
      this.feedbackTileId = result.kind === "retry" ? tileId : null;

      if (result.kind === "retry") {
        root.GameSfx.gentleRetry();
        this.trackPlayback(root.GameSpeech.playUi("tryAgain"));
        this.renderGameStage(`[data-action="select-tile"][data-tile-id="${tileId}"]`);
        return;
      }

      root.GameSfx.happy();
      if (result.completedNow) {
        this.completeWord(slotIndex);
        return;
      }

      const feedbackPlayback = this.playSegmentSound(slotIndex)
        .then((source) => source !== "none" ? root.GameSpeech.playUi("great") : "none");
      this.trackPlayback(feedbackPlayback);
      this.renderGameStage(
        `[data-action="synthesis-slot"][data-slot-index="${slotIndex + 1}"]`,
      );
    }

    completeWord(lastSlot) {
      this.completedIds.add(this.state.word.id);
      try {
        root.localStorage.setItem(
          completedStorageKey,
          JSON.stringify([...this.completedIds]),
        );
      } catch (error) {
        console.error("Could not save completed word:", error);
      }
      root.GameSfx.celebrate();
      const completionPlayback = this.playSegmentSound(lastSlot)
        .then((source) => source !== "none" ? root.GameSpeech.playWord(this.state.word.id) : "none")
        .then((source) => source !== "none" ? root.GameSpeech.playUi("builtWord") : "none");
      this.trackPlayback(completionPlayback);
      this.renderGameStage('[data-action="again"]');
    }

    open() {
      if (this.state) {
        this.renderGameStage();
      } else {
        this.renderPicker();
      }
    }

    close() {
      this.cancelGamePlayback();
    }
  }

  function mount(host, onExit) {
    const game = new CaterpillarGame(host, onExit);
    return game.initialize().then(() => game);
  }

  root.CaterpillarGame = Object.freeze({ mount });
})(window);
