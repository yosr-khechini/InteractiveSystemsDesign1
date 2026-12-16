(function (root) {
  const status = root.document.querySelector("[data-status]");
  const errorOutput = root.document.querySelector("[data-error]");
  const voiceSelect = root.document.querySelector("[data-voice-select]");
  const selectedVoiceOutput = root.document.querySelector("[data-selected-voice]");
  const voiceList = root.document.querySelector("[data-voice-list]");
  const fileList = root.document.querySelector("[data-file-list]");
  const sampleButtons = [...root.document.querySelectorAll("[data-sample]")];
  const testAllButton = root.document.querySelector("[data-test-all]");
  const customPhraseInput = root.document.querySelector("[data-custom-phrase]");
  const playCustomButton = root.document.querySelector("[data-play-custom]");
  const checkedFiles = new Map();
  let words = [];
  let unsubscribeVoices = null;
  let testingAll = false;

  function showError(message) {
    errorOutput.textContent = message;
    errorOutput.hidden = false;
  }

  function setStatus(message) {
    status.textContent = message;
  }

  function updateSelectedVoice() {
    const voice = root.GameSpeech.getSelectedVoice();
    selectedVoiceOutput.textContent = voice
      ? `Selected Arabic voice: ${voice.name || "(unnamed)"} (${voice.lang}).`
      : "No Arabic voice found; the browser default voice will be used.";
  }

  function createCell(text, options) {
    const cell = root.document.createElement("td");
    cell.textContent = text;
    if (options && options.lang) cell.lang = options.lang;
    return cell;
  }

  function renderVoices(voices) {
    const selectedKey = voiceSelect.value;
    voiceList.replaceChildren();
    voiceSelect.replaceChildren();
    const automatic = root.document.createElement("option");
    automatic.value = "";
    automatic.textContent = "Automatic Arabic voice";
    voiceSelect.append(automatic);

    if (!voices.length) {
      const row = root.document.createElement("tr");
      const cell = createCell("No voices reported by this browser.");
      cell.colSpan = 3;
      row.append(cell);
      voiceList.append(row);
      updateSelectedVoice();
      return;
    }

    voices.forEach((voice) => {
      const arabic = /^ar/i.test(voice.lang || "");
      const key = root.GameSpeech.getVoiceKey(voice);
      const row = root.document.createElement("tr");
      row.append(
        createCell(voice.name || "(unnamed)"),
        createCell(voice.lang || "(no language)"),
        createCell(arabic ? "Yes" : "No"),
      );
      voiceList.append(row);
      if (arabic) {
        const option = root.document.createElement("option");
        option.value = key;
        option.textContent = `${voice.name || "(unnamed)"} (${voice.lang})`;
        voiceSelect.append(option);
      }
    });

    if ([...voiceSelect.options].some((option) => option.value === selectedKey)) {
      voiceSelect.value = selectedKey;
    }
    updateSelectedVoice();
  }

  function candidates(path) {
    if (typeof path !== "string" || !path) return [];
    const options = [path];
    if (/\.wav(?:[?#].*)?$/i.test(path)) options.push(path.replace(/\.wav(?=([?#]|$))/i, ".mp3"));
    if (/\.mp3(?:[?#].*)?$/i.test(path)) options.push(path.replace(/\.mp3(?=([?#]|$))/i, ".wav"));
    return [...new Set(options)];
  }

  async function fileExists(path) {
    if (checkedFiles.has(path)) return checkedFiles.get(path);
    const result = root.fetch(path, { method: "HEAD" }).then((response) => response.ok).catch(() => false);
    checkedFiles.set(path, result);
    return result;
  }

  async function describeFile(path) {
    if (!path) return "No file path";
    for (const candidate of candidates(path)) {
      if (await fileExists(candidate)) return `Exists: ${candidate}`;
    }
    return "Not found";
  }

  async function renderFileRows() {
    fileList.replaceChildren();
    await Promise.all(words.map(async (word) => {
      const row = root.document.createElement("tr");
      row.append(createCell(word.word, { lang: "ar" }));
      fileList.append(row);
      const fields = ["audioWord", "audioLetter", "audioSound"];
      const cells = fields.map(() => {
        const cell = root.document.createElement("td");
        cell.textContent = "Checking…";
        row.append(cell);
        return cell;
      });
      await Promise.all(fields.map(async (field, index) => {
        cells[index].textContent = await describeFile(word[field]);
      }));
    }));
  }

  async function playSample(text) {
    setStatus(`Playing ${text}…`);
    const source = await root.GameSpeech.playAudioOrSpeak({ text, lang: "ar" });
    setStatus(`Playback finished (${source}).`);
  }

  async function testAllWords() {
    if (testingAll) return;
    testingAll = true;
    testAllButton.disabled = true;
    try {
      for (let index = 0; index < words.length; index += 1) {
        setStatus(`Speaking word ${index + 1} of ${words.length}: ${words[index].word}`);
        const source = await root.GameSpeech.playAudioOrSpeak({
          text: words[index].word,
          lang: "ar",
        });
        if (source === "none") {
          setStatus(`No speech source available at word ${index + 1}.`);
          return;
        }
      }
      setStatus(`Finished testing ${words.length} words.`);
    } finally {
      testingAll = false;
      testAllButton.disabled = false;
    }
  }

  async function initialize() {
    try {
      const response = await root.fetch("data/words.json");
      if (!response.ok) throw new Error(`Could not load data/words.json (${response.status}).`);
      words = await response.json();
      if (!Array.isArray(words) || words.length !== 28) {
        throw new Error("data/words.json must contain exactly 28 words.");
      }
      root.GameSpeech.setWords(words);
      unsubscribeVoices = root.GameSpeech.subscribeVoices(renderVoices);
      await renderFileRows();
      setStatus("Ready. Choose an Arabic voice and play a sample.");
    } catch (error) {
      showError(error.message);
      setStatus("Diagnostics could not initialize.");
      console.error("Speech diagnostics could not initialize:", error);
    }
  }

  voiceSelect.addEventListener("change", () => {
    root.GameSpeech.setPreferredVoice(voiceSelect.value);
    updateSelectedVoice();
  });
  sampleButtons.forEach((button) => {
    button.addEventListener("click", () => {
      playSample(button.dataset.sample).catch((error) => {
        showError(`Speech sample failed: ${error.message}`);
        console.error("Speech sample failed:", error);
      });
    });
  });
  testAllButton.addEventListener("click", () => {
    testAllWords().catch((error) => {
      showError(`Word speech test failed: ${error.message}`);
      console.error("Word speech test failed:", error);
    });
    playCustomButton.addEventListener("click", () => {
      const text = customPhraseInput.value.trim();
      if (!text) {
        setStatus("Enter an Arabic phrase to test.");
        customPhraseInput.focus();
        return;
      }
      playSample(text).catch((error) => {
        showError(`Custom phrase playback failed: ${error.message}`);
        console.error("Custom phrase playback failed:", error);
      });
    });
  });
  root.addEventListener("beforeunload", () => {
    if (unsubscribeVoices) unsubscribeVoices();
  }, { once: true });

  initialize();
})(window);
