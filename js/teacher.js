(function (root) {
  const typeLabels = {
    multiple_choice: "multipleChoice",
    fill_blank: "fillBlank",
    matching: "matching",
    open_answer: "openAnswer",
  };
  function teacherText(key, params) {
    const language = root.GameI18n.getLanguage() === "ar"
      ? "pt"
      : root.GameI18n.getLanguage();
    const template = root.GameLocales[language][key];
    if (typeof template !== "string") {
      throw new RangeError(`Unknown teacher translation key "${key}".`);
    }
    return template.replace(/\{(\w+)\}/g, (placeholder, name) =>
      params && Object.prototype.hasOwnProperty.call(params, name)
        ? String(params[name])
        : placeholder,
    );
  }

  function setLocalizedText(element, key, params) {
    element.dataset.i18n = key;
    if (params) element.dataset.i18nParams = JSON.stringify(params);
    else delete element.dataset.i18nParams;
    element.textContent = teacherText(key, params);
  }

  function setLocalizedAria(element, key, params) {
    element.dataset.i18nAria = key;
    if (params) element.dataset.i18nParams = JSON.stringify(params);
    element.setAttribute("aria-label", teacherText(key, params));
  }
  const form = root.document.querySelector("[data-teacher-form]");
  const preview = root.document.querySelector("[data-teacher-preview]");
  const previewCard = root.document.querySelector("[data-preview-card]");
  const validationNote = root.document.querySelector("[data-validation-note]");
  const errorMessage = root.document.querySelector("[data-teacher-error]");
  const loadingMessage = root.document.querySelector("[data-teacher-loading]");
  const loadingLabel = root.document.querySelector("[data-teacher-loading-label]");
  const aiStatus = root.document.querySelector("[data-ai-status]");
  const serverNotice = root.document.querySelector("[data-server-notice]");
  const player = root.document.querySelector("[data-teacher-player]");
  const generateButton = form.querySelector('button[type="submit"]');
  let words = [];
  let currentResource = null;
  let acceptedQuestionIndices = new Set();
  let serverState = null;
  const fallbackResources = root.TeacherFallbackResources || {};
  const AI_FALLBACK_MESSAGE = () => teacherText("aiFallback");

  async function readJsonResponse(response) {
    const text = await response.text();
    if (!text.trim()) throw new Error("empty response");
    try {
      return JSON.parse(text);
    } catch {
      throw new Error("invalid JSON response");
    }
  }

  function createRequestId() {
    if (root.crypto && typeof root.crypto.randomUUID === "function") {
      return root.crypto.randomUUID();
    }
    return `teacher-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function watchProgress(requestId, onProgress) {
    const controller = new root.AbortController();
    const finished = (async () => {
      while (!controller.signal.aborted) {
        try {
          const response = await root.fetch(
            `/api/progress?id=${encodeURIComponent(requestId)}`,
            { cache: "no-store", signal: controller.signal },
          );
          const progress = await readJsonResponse(response);
          if (response.ok && progress && typeof progress.status === "string") {
            onProgress(progress);
          }
        } catch {
          if (controller.signal.aborted) return;
        }
        await new Promise((resolve) => root.setTimeout(resolve, 400));
      }
    })();
    return {
      async stop() {
        controller.abort();
        await finished;
      },
    };
  }

  function makeClientFallback(requestBody) {
    const type = Object.prototype.hasOwnProperty.call(fallbackResources, requestBody.type)
      ? requestBody.type
      : "multiple_choice";
    const theme = requestBody.theme || teacherText("teacherThemePlaceholder");
    const resource = JSON.parse(JSON.stringify(fallbackResources[type]));
    resource.theme = theme;
    resource.type = type;
    if (type === "multiple_choice") {
      const optionsCount = Number.isInteger(requestBody.optionsCount)
        ? Math.min(5, Math.max(2, requestBody.optionsCount))
        : 3;
      resource.questions.forEach((question) => {
        question.options = question.options.slice(0, optionsCount);
        if (question.correctIndex >= question.options.length) question.correctIndex = 0;
      });
    }
    return resource;
  }

  function showServerUnavailable() {
    serverState = false;
    setLocalizedText(aiStatus, "teacherServerDown");
    serverNotice.hidden = false;
  }

  async function checkServerHealth() {
    try {
      const response = await root.fetch("/api/health", { cache: "no-store" });
      const health = await readJsonResponse(response);
      if (!response.ok || !health || health.ok !== true || typeof health.hasKey !== "boolean") {
        throw new Error("health endpoint unavailable");
      }
      serverState = { online: true, hasKey: health.hasKey };
      setLocalizedText(aiStatus, "teacherServerOn", {
        keyStatus: teacherText(health.hasKey ? "keyPresent" : "keyAbsent"),
      });
      serverNotice.hidden = true;
    } catch {
      showServerUnavailable();
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function renderArabicText(text) {
    return String(text).split(/(\s+)/u).map((part) => {
      if (/^\s+$/u.test(part)) return escapeHtml(part);
      if (/\p{Script=Arabic}/u.test(part)) {
        return root.ArabicShaping.getSegments(part)
          .map((_, index) => root.ArabicShaping.getSegmentHtml(part, index, {
            interactiveMarks: false,
          }))
          .join("");
      }
      return escapeHtml(part);
    }).join("");
  }

  function arabicNode(text, className) {
    const node = root.document.createElement("span");
    node.className = className || "teacher-arabic";
    node.lang = "ar";
    node.dir = "rtl";
    node.innerHTML = renderArabicText(text);
    return node;
  }

  function appendPreviewItem(container, titleKey, values) {
    const section = root.document.createElement("section");
    const heading = root.document.createElement("h3");
    section.className = "teacher-preview__item";
    setLocalizedText(heading, titleKey);
    section.append(heading);
    values.forEach((value) => section.append(arabicNode(value)));
    container.append(section);
  }

  function updatePlayAvailability(resource) {
    const playButton = root.document.querySelector("[data-play-resource]");
    playButton.disabled = resource.type === "multiple_choice" &&
      acceptedQuestionIndices.size === 0;
  }

  function renderPreview(resource, source, validation, outcome) {
    previewCard.replaceChildren();
    const heading = root.document.createElement("div");
    const title = root.document.createElement("h2");
    const badge = root.document.createElement("span");
    heading.className = "teacher-preview__heading";
    const typeLabel = root.document.createElement("span");
    setLocalizedText(typeLabel, typeLabels[resource.type]);
    title.replaceChildren(typeLabel, ` — ${resource.theme}`);
    badge.className = `teacher-preview__badge${source === "fallback" ? " teacher-preview__badge--fallback" : ""}`;
    setLocalizedText(badge, source === "ai" ? "previewAi" : "previewFallback");
    heading.append(title, badge);
    previewCard.append(heading);

    if (resource.type === "multiple_choice") {
      appendPreviewItem(previewCard, "explanation", [resource.explanation_ar]);
      resource.questions.forEach((question, index) => {
        const section = root.document.createElement("section");
        const titleNode = root.document.createElement("h3");
        const options = root.document.createElement("ul");
        section.className = "teacher-preview__item";
        setLocalizedText(titleNode, "questionNumber", { number: index + 1 });
        options.className = "teacher-preview__options";
        question.options.forEach((option, optionIndex) => {
          const item = root.document.createElement("li");
          item.append(arabicNode(option));
          if (optionIndex === question.correctIndex) item.append(" ✓");
          options.append(item);
        });
        const review = root.document.createElement("div");
        review.className = "teacher-preview__review";
        if (question.verifiedByCode) {
          const verified = root.document.createElement("span");
          verified.className = "teacher-preview__verified";
          setLocalizedText(verified, "verified");
          review.append(verified);
        }
        const accept = makeButton(
          acceptedQuestionIndices.has(index) ? teacherText("accepted") : teacherText("accept"),
          "teacher-button teacher-button--secondary",
          teacherText("acceptQuestion", { number: index + 1 }),
        );
        setLocalizedText(accept, acceptedQuestionIndices.has(index) ? "accepted" : "accept");
        setLocalizedAria(accept, "acceptQuestion", { number: index + 1 });
        accept.disabled = acceptedQuestionIndices.has(index);
        accept.addEventListener("click", () => {
          acceptedQuestionIndices.add(index);
          setLocalizedText(accept, "accepted");
          accept.disabled = true;
          updatePlayAvailability(resource);
        });
        const regenerate = makeButton(
          teacherText("regenerate"),
          "teacher-button teacher-button--secondary",
          teacherText("regenerateQuestion", { number: index + 1 }),
        );
        setLocalizedText(regenerate, "regenerate");
        setLocalizedAria(regenerate, "regenerateQuestion", { number: index + 1 });
        regenerate.addEventListener("click", () => regenerateQuestion(index));
        review.append(accept, regenerate);
        section.append(titleNode, arabicNode(question.prompt_ar), options, review);
        previewCard.append(section);
      });
    } else if (resource.type === "fill_blank") {
      appendPreviewItem(previewCard, "wordLabel", [resource.word]);
      appendPreviewItem(previewCard, "lettersLabel", resource.letters);
      appendPreviewItem(previewCard, "extraOptions", resource.distractors);
    } else if (resource.type === "matching") {
      resource.pairs.forEach((pair, index) => {
        const label = root.document.createElement("h3");
        const section = root.document.createElement("section");
        section.className = "teacher-preview__item";
        setLocalizedText(label, "pairLabel", { number: index + 1 });
        section.append(label, arabicNode(pair.word_ar), arabicNode(pair.concept));
        previewCard.append(section);
      });
    } else {
      appendPreviewItem(previewCard, "question", [resource.prompt_ar]);
      appendPreviewItem(previewCard, "acceptedAnswers", resource.acceptedExamples);
    }

    const validationErrors = Array.isArray(validation.errors) ? validation.errors : [];
    if (outcome && outcome.source === "ai") {
      setLocalizedText(validationNote, "aiOutcome", {
        model: outcome.model,
        number: outcome.attempt,
      });
    } else if (outcome && outcome.source === "fallback") {
      const reason = outcome.reason || teacherText("generationUnavailable");
      setLocalizedText(validationNote, "fallbackOutcome", { reason });
    } else if (validationErrors.length > 0) {
      setLocalizedText(validationNote, "validationFallback", {
        errors: validationErrors.join(" "),
      });
    } else {
      setLocalizedText(validationNote, "validationConfirmed");
    }
    updatePlayAvailability(resource);
    preview.hidden = false;
  }

  function reportError(message, key, params) {
    if (key) setLocalizedText(errorMessage, key, params);
    else {
      delete errorMessage.dataset.i18n;
      errorMessage.textContent = message;
    }
    errorMessage.hidden = false;
  }

  function clearPlayer() {
    player.replaceChildren();
    player.hidden = true;
  }

  function makeButton(text, className, label) {
    const button = root.document.createElement("button");
    button.type = "button";
    button.className = className;
    button.setAttribute("aria-label", label);
    if (text) button.textContent = text;
    return button;
  }

  function makeTextButton(key, className, ariaKey, params) {
    const button = makeButton("", className, "");
    setLocalizedText(button, key, params);
    setLocalizedAria(button, ariaKey || key, params);
    return button;
  }

  function findWordForText(text) {
    const normalized = root.LocalGrader.normalizeArabic(text);
    return words.find((item) =>
      root.LocalGrader.normalizeArabic(item.word) === normalized ||
      root.LocalGrader.normalizeArabic(item.wordPlain) === normalized,
    );
  }

  function playText(text) {
    const normalized = root.LocalGrader.normalizeArabic(text);
    const word = findWordForText(text);
    const soundWord = words.find((item) =>
      root.LocalGrader.normalizeArabic(`${item.letter}\u064E`) === normalized,
    );
    const playback = word
      ? root.GameSpeech.playWord(word.id)
      : soundWord
        ? root.GameSpeech.playSound(soundWord.id)
        : root.GameSpeech.speak(text);
    playback.catch((error) => console.error("Teacher audio playback failed:", error));
    return playback;
  }

  function addSpeaker(container, text) {
    const speaker = makeButton("🔊", "teacher-button", teacherText("listenButton"));
    setLocalizedAria(speaker, "listenButton");
    speaker.addEventListener("click", () => {
      root.GameSfx.unlock();
      playText(text);
    });
    container.append(speaker);
  }

  function appendQuestionMedia(container, text) {
    const word = findWordForText(text);
    if (!word) return null;

    const media = root.document.createElement("div");
    const image = root.document.createElement("img");
    const placeholder = root.document.createElement("span");
    media.className = "teacher-player__question-media";
    image.className = "teacher-player__question-image";
    image.src = word.image;
    image.alt = "";
    placeholder.className = "teacher-player__question-placeholder";
    placeholder.textContent = "🖼️";
    placeholder.hidden = true;
    image.addEventListener("error", () => {
      image.hidden = true;
      placeholder.hidden = false;
    }, { once: true });
    media.append(image, placeholder);
    addSpeaker(media, word.word);
    container.append(media);
    return word;
  }

  function playUi(key) {
    root.GameSpeech.playUi(key).catch((error) => {
      console.error("Teacher feedback audio failed:", error);
    });
  }

  function speakThenFeedback(text, key) {
    playText(text).then(() => playUi(key)).catch((error) => {
      console.error("Teacher activity audio failed:", error);
    });
  }

  function renderMultipleChoice(resource) {
    let questionIndex = 0;
    const showQuestion = () => {
      player.replaceChildren();
      const question = resource.questions[questionIndex];
      let answered = false;
      const prompt = arabicNode(question.prompt_ar, "teacher-arabic game-connected-word");
      const options = root.document.createElement("div");
      options.className = "teacher-player__options";
      player.append(prompt);
      addSpeaker(player, question.prompt_ar);
      const illustratedWord = appendQuestionMedia(player, question.word);

      question.options.forEach((option, optionIndex) => {
        const button = makeButton("", "teacher-player__choice", teacherText("chooseOption", {
          number: optionIndex + 1,
        }));
        setLocalizedAria(button, "chooseOption", { number: optionIndex + 1 });
        button.append(arabicNode(option));
        button.addEventListener("click", () => {
          if (answered) return;
          root.GameSfx.unlock();
          if (optionIndex === question.correctIndex) {
            answered = true;
            button.classList.add("is-correct");
            root.GameSfx.happy();
            speakThenFeedback(option, "great");
            if (questionIndex < resource.questions.length - 1) {
              const next = makeButton("➜", "teacher-button teacher-button--primary", teacherText("nextAction"));
              setLocalizedAria(next, "nextAction");
              next.addEventListener("click", () => {
                questionIndex += 1;
                showQuestion();
              });
              player.append(next);
            } else {
              const done = makeButton("★", "teacher-button teacher-button--primary", teacherText("completed"));
              setLocalizedAria(done, "completed");
              player.append(done);
            }
          } else {
            root.GameSfx.gentleRetry();
            speakThenFeedback(option, "tryAgain");
          }
        });
        options.append(button);
      });
      player.append(options);
      if (illustratedWord) {
        playText(question.prompt_ar)
          .catch((error) => console.error("Teacher question audio failed:", error));
      } else {
        playText(question.prompt_ar);
      }
    };
    showQuestion();
  }

  function renderFillBlank(resource) {
    let completed = false;
    const word = arabicNode(resource.word, "teacher-arabic game-connected-word");
    const letters = root.document.createElement("div");
    const choices = root.document.createElement("div");
    const correctLetter = resource.letters[resource.missingIndex];
    letters.className = "teacher-player__letters";
    choices.className = "teacher-player__options";
    resource.letters.forEach((letter, index) => {
      const cell = root.document.createElement("span");
      cell.className = "teacher-player__letter";
      cell.append(index === resource.missingIndex ? "○" : arabicNode(letter));
      letters.append(cell);
    });
    [...resource.distractors, correctLetter].forEach((letter) => {
      const button = makeButton("", "teacher-player__choice", teacherText("chooseLetter"));
      setLocalizedAria(button, "chooseLetter");
      button.append(arabicNode(letter));
      button.addEventListener("click", () => {
        if (completed) return;
        root.GameSfx.unlock();
        if (root.LocalGrader.normalizeArabic(letter) === root.LocalGrader.normalizeArabic(correctLetter)) {
          completed = true;
          letters.children[resource.missingIndex].replaceChildren(arabicNode(letter));
          button.classList.add("is-correct");
          root.GameSfx.happy();
          speakThenFeedback(letter, "great");
        } else {
          root.GameSfx.gentleRetry();
          speakThenFeedback(letter, "tryAgain");
        }
      });
      choices.append(button);
    });
    player.replaceChildren(word, letters, choices);
  }

  function renderMatching(resource) {
    const columns = root.document.createElement("div");
    const wordsColumn = root.document.createElement("div");
    const conceptsColumn = root.document.createElement("div");
    const matched = new Set();
    const rightOrder = resource.pairs.map((_, index) => index).reverse();
    let selectedWord = null;
    columns.className = "teacher-player__match-columns";
    wordsColumn.className = "teacher-player__match-column";
    conceptsColumn.className = "teacher-player__match-column";

    function chooseConcept(index, button) {
      if (selectedWord === null || matched.has(index)) return null;
      root.GameSfx.unlock();
      if (selectedWord === index) {
        matched.add(index);
        wordsColumn.querySelector(`[data-pair="${index}"]`).classList.add("is-matched");
        button.classList.add("is-matched");
        root.GameSfx.happy();
      } else {
        root.GameSfx.gentleRetry();
      }
      wordsColumn.querySelectorAll(".is-selected").forEach((node) => node.classList.remove("is-selected"));
      selectedWord = null;
      return matched.has(index);
    }

    resource.pairs.forEach((pair, index) => {
      const wordButton = makeButton("", "teacher-player__match", teacherText("chooseWord", {
        number: index + 1,
      }));
      setLocalizedAria(wordButton, "chooseWord", { number: index + 1 });
      wordButton.dataset.pair = String(index);
      wordButton.append(arabicNode(pair.word_ar));
      wordButton.addEventListener("click", () => {
        if (matched.has(index)) return;
        selectedWord = index;
        wordsColumn.querySelectorAll(".is-selected").forEach((node) => node.classList.remove("is-selected"));
        wordButton.classList.add("is-selected");
        playText(pair.word_ar);
      });
      wordsColumn.append(wordButton);
    });
    rightOrder.forEach((index) => {
      const conceptButton = makeButton("", "teacher-player__match", teacherText("chooseConcept", {
        number: index + 1,
      }));
      setLocalizedAria(conceptButton, "chooseConcept", { number: index + 1 });
      const pair = resource.pairs[index];
      const pictureWord = words.find((word) =>
        root.LocalGrader.normalizeArabic(word.word) === root.LocalGrader.normalizeArabic(pair.word_ar),
      );
      const picture = root.document.createElement("img");
      const placeholder = root.document.createElement("span");
      const label = arabicNode(pair.concept);
      picture.className = "teacher-player__concept-image";
      picture.alt = "";
      picture.hidden = !pictureWord;
      placeholder.className = "teacher-player__concept-placeholder";
      placeholder.textContent = "🧩";
      placeholder.hidden = Boolean(pictureWord);
      if (pictureWord) {
        picture.src = pictureWord.image;
        picture.addEventListener("error", () => {
          picture.hidden = true;
          placeholder.hidden = false;
        }, { once: true });
      }
      conceptButton.append(picture, placeholder, label);
      conceptButton.addEventListener("click", () => {
        const correct = chooseConcept(index, conceptButton);
        if (correct === null) playText(pair.concept);
        else speakThenFeedback(pair.concept, correct ? "great" : "tryAgain");
      });
      conceptsColumn.append(conceptButton);
    });
    columns.append(wordsColumn, conceptsColumn);
    player.replaceChildren(columns);
  }

  function renderOpenAnswer(resource) {
    const prompt = arabicNode(resource.prompt_ar, "teacher-arabic game-connected-word");
    const area = root.document.createElement("div");
    const answer = root.document.createElement("input");
    const gradeButton = makeTextButton("gradeAnswer", "teacher-button teacher-button--primary");
    const feedback = root.document.createElement("p");
    const note = root.document.createElement("p");
    area.className = "teacher-player__answer-area";
    answer.className = "teacher-player__answer";
    answer.type = "text";
    answer.setAttribute("data-i18n-placeholder", "answerPlaceholder");
    answer.placeholder = teacherText("answerPlaceholder");
    setLocalizedAria(answer, "answerPlaceholder");
    feedback.className = "teacher-player__feedback";
    note.className = "teacher-player__feedback";

    gradeButton.addEventListener("click", async () => {
      root.GameSfx.unlock();
      if (!answer.value.trim()) {
        answer.focus();
        return;
      }
      gradeButton.disabled = true;
      const previousLoadingState = loadingMessage.hidden;
      loadingMessage.hidden = false;
      setLocalizedText(loadingLabel, "generatingAttempt", { number: 1 });
      try {
        const result = await root.aiGrade({
          question: resource.prompt_ar,
          expected: resource.acceptedExamples,
          answer: answer.value,
        }, (progress) => {
          setLocalizedText(loadingLabel, "generatingAttempt", { number: progress.attempt || 1 });
        });
        if (result.source === "fallback") checkServerHealth();
        feedback.replaceChildren(arabicNode(result.feedback_ar));
        const outcomeNote = root.document.createElement("span");
        const teacherNote = root.document.createElement("span");
        if (result.source === "ai" && result.outcome) {
          setLocalizedText(outcomeNote, "aiOutcome", {
            model: result.outcome.model,
            number: result.outcome.attempt,
          });
        } else {
          setLocalizedText(outcomeNote, "fallbackOutcome", {
            reason: result.reason || teacherText("generationUnavailable"),
          });
        }
        teacherNote.textContent = result.note_for_teacher;
        note.replaceChildren(outcomeNote, " ", teacherNote);
        playText(result.feedback_ar);
        if (result.correct) root.GameSfx.happy();
        else root.GameSfx.gentleRetry();
      } catch {
        reportError("", "gradeFallbackError");
      } finally {
        loadingMessage.hidden = previousLoadingState;
        gradeButton.disabled = false;
      }
    });

    addSpeaker(area, resource.prompt_ar);
    area.append(answer, gradeButton, feedback, note);
    player.replaceChildren(prompt, area);
    playText(resource.prompt_ar);
  }

  function playCurrentResource() {
    if (!currentResource) return;
    player.hidden = false;
    if (currentResource.type === "multiple_choice") {
      const acceptedResource = {
        ...currentResource,
        questions: currentResource.questions.filter((_, index) =>
          acceptedQuestionIndices.has(index),
        ),
      };
      if (acceptedResource.questions.length > 0) renderMultipleChoice(acceptedResource);
    }
    else if (currentResource.type === "fill_blank") renderFillBlank(currentResource);
    else if (currentResource.type === "matching") renderMatching(currentResource);
    else renderOpenAnswer(currentResource);
  }

  async function regenerateQuestion(index) {
    if (!currentResource || currentResource.type !== "multiple_choice") return;
    const requestBody = {
      theme: currentResource.theme,
      type: currentResource.type,
      optionsCount: Number(form.elements.optionsCount.value),
      replaceQuestionIndex: index,
      replaceQuestionKind: currentResource.questions[index].kind,
      excludeWords: currentResource.questions
        .filter((_, questionIndex) => questionIndex !== index)
        .map((question) => question.word),
      requestId: createRequestId(),
    };
    const reviewButtons = [...previewCard.querySelectorAll(".teacher-preview__review button")];
    const previousDisabledStates = reviewButtons.map((button) => button.disabled);
    reviewButtons.forEach((button) => { button.disabled = true; });
    const playButton = root.document.querySelector("[data-play-resource]");
    playButton.disabled = true;
    generateButton.disabled = true;
    loadingMessage.hidden = false;
    setLocalizedText(loadingLabel, "generatingAttempt", { number: 1 });
    const progressWatcher = watchProgress(requestBody.requestId, (progress) => {
      if (progress.status === "requesting" || progress.status === "retrying") {
        setLocalizedText(loadingLabel, "generatingAttempt", { number: progress.attempt || 1 });
      }
    });

    try {
      const response = await root.fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const result = await readJsonResponse(response);
      if (!response.ok || !result || !result.resource ||
        !Array.isArray(result.resource.questions) || !result.resource.questions[0]) {
        throw new Error("replacement unavailable");
      }
      const nextQuestions = currentResource.questions.slice();
      nextQuestions[index] = result.resource.questions[0];
      currentResource = { ...currentResource, questions: nextQuestions };
      acceptedQuestionIndices.delete(index);
      const source = result.source === "ai" ? "ai" : "fallback";
      renderPreview(
        currentResource,
        source,
        result.validation || { errors: [] },
        result.outcome || { source, reason: result.reason },
      );
      if (source === "fallback") reportError(AI_FALLBACK_MESSAGE(), "aiFallback");
      else errorMessage.hidden = true;
    } catch (error) {
      console.error("Could not regenerate teacher question:", error.message);
      reportError("", "aiQuestionFailed");
      reviewButtons.forEach((button, buttonIndex) => {
        button.disabled = previousDisabledStates[buttonIndex];
      });
      updatePlayAvailability(currentResource);
    } finally {
      await progressWatcher.stop();
      loadingMessage.hidden = true;
      generateButton.disabled = false;
    }
  }

  async function generateResource(event) {
    event.preventDefault();
    errorMessage.hidden = true;
    preview.hidden = true;
    clearPlayer();
    acceptedQuestionIndices = new Set();
    loadingMessage.hidden = false;
    generateButton.disabled = true;
    const formData = new FormData(form);
    const requestBody = {
      theme: String(formData.get("theme") || "").trim(),
      type: String(formData.get("type") || ""),
      optionsCount: Number(formData.get("optionsCount")),
    };
    const requestId = createRequestId();
    requestBody.requestId = requestId;
    setLocalizedText(loadingLabel, "generatingAttempt", { number: 1 });
    const progressWatcher = watchProgress(requestId, (progress) => {
      if (progress.status === "requesting" || progress.status === "retrying") {
        setLocalizedText(loadingLabel, "generatingAttempt", { number: progress.attempt || 1 });
      }
    });

    try {
      const response = await root.fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const result = await readJsonResponse(response);
      if (!response.ok) throw new Error("server returned a non-success status");
      if (
        !result ||
        !result.resource ||
        result.resource.type !== requestBody.type ||
        !result.resource.theme
      ) {
        throw new Error("server returned an invalid resource");
      }
      currentResource = result.resource;
      const source = result.source === "ai" ? "ai" : "fallback";
      renderPreview(
        currentResource,
        source,
        result.validation || { errors: [] },
        result.outcome || {
          source,
          reason: result.reason,
        },
      );
      if (source === "fallback") {
        reportError(AI_FALLBACK_MESSAGE(), "aiFallback");
      }
    } catch (error) {
      console.error("Teacher generation used client fallback:", error.message);
      checkServerHealth();
      try {
        currentResource = makeClientFallback(requestBody);
        renderPreview(currentResource, "fallback", {
          valid: false,
          errors: [teacherText("serverFallback")],
        }, {
          source: "fallback",
          reason: AI_FALLBACK_MESSAGE(),
        });
        reportError(AI_FALLBACK_MESSAGE(), "aiFallback");
      } catch (fallbackError) {
        currentResource = null;
        console.error("Client fallback could not be rendered:", fallbackError);
        reportError(AI_FALLBACK_MESSAGE(), "aiFallback");
      }
    } finally {
      await progressWatcher.stop();
      loadingMessage.hidden = true;
      generateButton.disabled = false;
    }
  }

  async function showLog(event) {
    event.preventDefault();
    const section = root.document.querySelector("[data-ai-log]");
    const output = root.document.querySelector("[data-call-log]");
    section.hidden = false;
    setLocalizedText(output, "loadingLog");
    try {
      const response = await root.fetch("/api/log");
      const entries = await readJsonResponse(response);
      if (!response.ok || !Array.isArray(entries)) throw new Error("invalid log response");
      delete output.dataset.i18n;
      delete output.dataset.i18nParams;
      output.textContent = JSON.stringify(entries, null, 2);
    } catch {
      setLocalizedText(output, "logUnavailable");
    }
  }

  async function initialize() {
    checkServerHealth();
    const response = await root.fetch("data/words.json");
    if (!response.ok) throw new Error(`Não foi possível carregar as palavras (${response.status}).`);
    words = await readJsonResponse(response);
    root.GameSpeech.setWords(words);
    const defaultSetting = root.document.querySelector("[data-harakat-default]");
    defaultSetting.value = root.HarakatSettings.get() ? "visible" : "hidden";
    defaultSetting.addEventListener("change", () => {
      root.setHarakatDefault(defaultSetting.value === "visible");
    });
    const typeSelect = form.elements.type;
    const optionsField = root.document.querySelector("[data-options-field]");
    const updateOptionAvailability = () => {
      optionsField.hidden = typeSelect.value !== "multiple_choice";
      form.elements.optionsCount.disabled = typeSelect.value !== "multiple_choice";
    };
    typeSelect.addEventListener("change", updateOptionAvailability);
    updateOptionAvailability();
    form.addEventListener("submit", generateResource);
    root.document.querySelector("[data-play-resource]").addEventListener("click", playCurrentResource);
    root.document.querySelector("[data-log-toggle]").addEventListener("click", showLog);
  }

  root.GameI18n.subscribe(() => {
    if (serverState === false) {
      setLocalizedText(aiStatus, "teacherServerDown");
    } else if (serverState) {
      setLocalizedText(aiStatus, "teacherServerOn", {
        keyStatus: teacherText(serverState.hasKey ? "keyPresent" : "keyAbsent"),
      });
    }
  });

  initialize().catch((error) => {
    reportError("", "teacherInitError", { reason: error.message });
    console.error("Teacher mode could not initialize:", error);
  });
})(window);
