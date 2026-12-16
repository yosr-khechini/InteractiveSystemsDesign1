(function (root) {
  const FATHA = "\u064E";
  const HARAKAT_MARKS = /[\u064B-\u065F\u0670\u06D6-\u06ED]/u;
  const missingFiles = new Set();
  const voiceSubscribers = new Set();
  let wordsById = new Map();
  let currentPlayback = null;
  let playbackQueue = Promise.resolve();
  let playbackGeneration = 0;
  let preferredVoiceKey = null;
  let blockedPlayback = null;
  let enableSoundPrompt = null;
  let voiceLogged = false;
  let defaultVoiceWarned = false;

  function uiText(key, fallback) {
    return root.GameI18n ? root.GameI18n.t(key) : fallback;
  }

  function getVoices() {
    try {
      return root.speechSynthesis && typeof root.speechSynthesis.getVoices === "function"
        ? root.speechSynthesis.getVoices()
        : [];
    } catch (error) {
      console.warn("Could not read speech synthesis voices:", error);
      return [];
    }
  }

  function isArabicVoice(voice) {
    return typeof voice.lang === "string" && /^ar/i.test(voice.lang);
  }

  function voiceKey(voice) {
    return voice.voiceURI || `${voice.name || ""}::${voice.lang || ""}`;
  }

  function notifyVoiceSubscribers(voices) {
    voiceSubscribers.forEach((subscriber) => subscriber(voices));
    const uiLanguage = root.GameI18n && root.GameI18n.getLanguage();
    if (uiLanguage && voices.some((voice) =>
      voice.lang && voice.lang.toLowerCase().startsWith(uiLanguage),
    )) {
      const fallback = root.document && root.document.querySelector("[data-ui-speech-text]");
      if (fallback) fallback.hidden = true;
    }
    if (voices.some(isArabicVoice)) {
      const notice = root.document && root.document.querySelector("[data-speech-voice-notice]");
      if (notice) notice.hidden = true;
    }
  }

  function handleVoicesChanged() {
    notifyVoiceSubscribers(getVoices());
  }

  const synthesis = root.speechSynthesis;
  if (synthesis && typeof synthesis.addEventListener === "function") {
    synthesis.addEventListener("voiceschanged", handleVoicesChanged);
  } else if (synthesis && "onvoiceschanged" in synthesis) {
    const previousHandler = synthesis.onvoiceschanged;
    synthesis.onvoiceschanged = function (event) {
      if (typeof previousHandler === "function") previousHandler.call(this, event);
      handleVoicesChanged();
    };
  }
  if (root.GameI18n) {
    root.GameI18n.subscribe(() => {
      const fallback = root.document && root.document.querySelector("[data-ui-speech-text]");
      if (fallback) {
        fallback.textContent = "";
        fallback.hidden = true;
      }
    });
  }

  function showVoiceNotice(message) {
    const notice = root.document && root.document.querySelector("[data-speech-voice-notice]");
    if (notice) {
      notice.textContent = message;
      notice.hidden = false;
    }
  }

  function setVoiceUnavailable() {
    showVoiceNotice(uiText(
      "teacherVoiceUnavailable",
      "Síntese de voz indisponível neste dispositivo.",
    ));
  }

  function warnDefaultVoice() {
    showVoiceNotice(uiText(
      "teacherArabicVoiceMissing",
      "Sem voz árabe neste dispositivo. Será usada a voz padrão do navegador; a pronúncia pode variar.",
    ));
    if (defaultVoiceWarned) return;
    defaultVoiceWarned = true;
    console.warn("[speech] No Arabic voice is available; using the browser default voice.");
  }

  function setArabicVoiceAvailable() {
    const notice = root.document && root.document.querySelector("[data-speech-voice-notice]");
    if (notice) notice.hidden = true;
  }

  function showEnableSoundPrompt() {
    if (!root.document) return;
    if (!enableSoundPrompt) {
      enableSoundPrompt = root.document.createElement("button");
      enableSoundPrompt.type = "button";
      enableSoundPrompt.className = "speech-enable-prompt";
      enableSoundPrompt.textContent = uiText("soundPrompt", "Toque para ativar o som");
      enableSoundPrompt.hidden = true;
      const host = root.document.querySelector(".site-header") || root.document.body;
      if (host) host.append(enableSoundPrompt);
    }
    enableSoundPrompt.hidden = false;
  }

  function hideEnableSoundPrompt() {
    if (enableSoundPrompt) enableSoundPrompt.hidden = true;
  }

  function clearBlockedPlayback(request) {
    if (!blockedPlayback || (request && blockedPlayback.request !== request)) return;
    blockedPlayback = null;
    hideEnableSoundPrompt();
    if (root.document) {
      root.document.removeEventListener("pointerdown", retryBlockedPlayback, true);
      root.document.removeEventListener("keydown", retryBlockedPlayback, true);
    }
  }

  function retryBlockedPlayback() {
    if (!blockedPlayback || blockedPlayback.retrying) return;
    blockedPlayback.retrying = true;
    blockedPlayback.retry();
  }

  function blockUntilGesture(request, retry) {
    blockedPlayback = { request, retry, retrying: false };
    showEnableSoundPrompt();
    if (root.document) {
      root.document.addEventListener("pointerdown", retryBlockedPlayback, true);
      root.document.addEventListener("keydown", retryBlockedPlayback, true);
    }
  }

  function isNotAllowed(error) {
    return Boolean(error && error.name === "NotAllowedError");
  }

  function isMuted() {
    return Boolean(root.GameSfx && typeof root.GameSfx.isMuted === "function" && root.GameSfx.isMuted());
  }

  function logSource(request, source) {
    const description = source === "file"
      ? "file audio"
      : source === "tts"
        ? "browser TTS fallback"
        : "no playback source";
    console.info(`[speech] ${request.label}: ${description}`);
  }

  function settle(request, source) {
    if (request.settled) return;
    request.settled = true;
    if (request.cleanup) {
      request.cleanup();
      request.cleanup = null;
    }
    if (currentPlayback === request) currentPlayback = null;
    clearBlockedPlayback(request);
    logSource(request, source);
    request.resolve(source);
  }

  function isActive(request) {
    return currentPlayback === request &&
      request.generation === playbackGeneration &&
      !request.settled;
  }

  function stopCurrentPlayback() {
    playbackGeneration += 1;
    if (!currentPlayback) {
      clearBlockedPlayback();
      return;
    }
    const previous = currentPlayback;
    currentPlayback = null;
    if (typeof previous.cancel === "function") previous.cancel();
    settle(previous, "none");
  }

  function audioCandidates(path) {
    if (typeof path !== "string" || !path.trim()) return [];
    const candidates = [path];
    if (/\.wav(?:[?#].*)?$/i.test(path)) candidates.push(path.replace(/\.wav(?=([?#]|$))/i, ".mp3"));
    if (/\.mp3(?:[?#].*)?$/i.test(path)) candidates.push(path.replace(/\.mp3(?=([?#]|$))/i, ".wav"));
    return [...new Set(candidates)];
  }

  function tryAudioFile(request, candidates, index, text) {
    if (!isActive(request)) return;
    if (index >= candidates.length || typeof root.Audio !== "function") {
      speakWithTts(request, text);
      return;
    }

    const path = candidates[index];
    if (missingFiles.has(path)) {
      tryAudioFile(request, candidates, index + 1, text);
      return;
    }

    let audio;
    try {
      audio = new root.Audio(path);
    } catch (error) {
      missingFiles.add(path);
      tryAudioFile(request, candidates, index + 1, text);
      return;
    }

    const cleanup = () => {
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
      audio.removeEventListener("loadedmetadata", onMetadata);
    };
    const notifyAudio = (activeAudio) => {
      if (typeof request.onAudio !== "function") return;
      try {
        request.onAudio(activeAudio);
      } catch (error) {
        console.error("Audio playback observer failed:", error);
      }
    };
    let completed = false;
    const onEnded = () => {
      if (completed) return;
      if (audio.duration === 0) {
        onError();
        return;
      }
      completed = true;
      clearBlockedPlayback(request);
      settle(request, "file");
    };
    const onError = () => {
      if (completed) return;
      completed = true;
      clearBlockedPlayback(request);
      missingFiles.add(path);
      cleanup();
      request.cleanup = null;
      tryAudioFile(request, candidates, index + 1, text);
    };
    const onMetadata = () => {
      if (audio.duration === 0) onError();
    };

    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    audio.addEventListener("loadedmetadata", onMetadata);
    request.cleanup = cleanup;
    request.cancel = () => {
      clearBlockedPlayback(request);
      cleanup();
      try {
        audio.pause();
        audio.currentTime = 0;
      } catch {
        // Some browsers reject resetting media that has not loaded yet.
      }
    };
    request.pause = () => audio.pause();
    request.resume = () => attemptPlay();
    notifyAudio(audio);

    function handlePlayFailure(error) {
      if (!isActive(request)) return;
      if (isNotAllowed(error)) {
        blockUntilGesture(request, () => {
          attemptPlay();
        });
        return;
      }
      clearBlockedPlayback(request);
      onError();
    }

    function attemptPlay() {
      if (!isActive(request)) return;
      let playback;
      try {
        playback = audio.play();
      } catch (error) {
        handlePlayFailure(error);
        return;
      }
      if (playback && typeof playback.then === "function") {
        playback.then(() => clearBlockedPlayback(request)).catch(handlePlayFailure);
      }
    }

    attemptPlay();
  }

  function chooseArabicVoice(voices) {
    const arabicVoices = voices.filter(isArabicVoice);
    if (preferredVoiceKey) {
      const preferred = arabicVoices.find((voice) => voiceKey(voice) === preferredVoiceKey);
      if (preferred) return preferred;
    }
    return arabicVoices.find((voice) => /^ar-sa(?:-|$)/i.test(voice.lang)) ||
      arabicVoices.find((voice) => /^ar-eg(?:-|$)/i.test(voice.lang)) ||
      arabicVoices[0] ||
      null;
  }

  function speakWithTts(request, text) {
    if (!isActive(request)) return;
    if (!text) {
      settle(request, "none");
      return;
    }
    if (!root.speechSynthesis || typeof root.SpeechSynthesisUtterance !== "function") {
      setVoiceUnavailable();
      settle(request, "none");
      return;
    }

    const voices = getVoices();
    const voice = /^ar(?:-|$)/i.test(request.lang)
      ? chooseArabicVoice(voices)
      : voices.find((candidate) =>
        candidate.lang && candidate.lang.toLowerCase().startsWith(request.lang.slice(0, 2).toLowerCase()),
      ) || null;
    if (request.requireVoice && !voice) {
      showVoiceNotice(uiText(
        "teacherVoiceUnavailable",
        "Síntese de voz indisponível neste dispositivo.",
      ));
      settle(request, "none");
      return;
    }
    if (/^ar(?:-|$)/i.test(request.lang)) {
      if (voice) setArabicVoiceAvailable();
      else warnDefaultVoice();
    }
    if (!voiceLogged) {
      voiceLogged = true;
      console.info(voice
        ? `[speech] Voice selected: ${voice.name} (${voice.lang})`
        : `[speech] Voice selected: browser default (${request.lang})`);
    }

    function startUtterance() {
      if (!isActive(request)) return;
      let utterance;
      try {
        utterance = new root.SpeechSynthesisUtterance(text);
      } catch (error) {
        console.warn("Could not create speech synthesis utterance:", error);
        setVoiceUnavailable();
        settle(request, "none");
        return;
      }
      utterance.lang = request.lang;
      utterance.rate = 0.8;
      utterance.pitch = 1.1;
      if (voice) utterance.voice = voice;

      const cleanup = () => {
        utterance.onend = null;
        utterance.onerror = null;
      };
      utterance.onend = () => settle(request, "tts");
      utterance.onerror = (event) => {
        if (event && event.error === "not-allowed") {
          blockUntilGesture(request, startUtterance);
          return;
        }
        setVoiceUnavailable();
        settle(request, "none");
      };
      request.cleanup = cleanup;
      request.cancel = () => {
        cleanup();
        try {
          root.speechSynthesis.cancel();
        } catch (error) {
          console.warn("Could not cancel speech synthesis:", error);
        }
      };
      request.pause = () => root.speechSynthesis.pause();
      request.resume = () => root.speechSynthesis.resume();

      try {
        root.speechSynthesis.speak(utterance);
      } catch (error) {
        console.warn("Could not start speech synthesis:", error);
        setVoiceUnavailable();
        settle(request, "none");
      }
    }

    startUtterance();
  }

  function playResource(path, text, label, options) {
    const generation = playbackGeneration;
    const startPlayback = () => new Promise((resolve) => {
      if (generation !== playbackGeneration) {
        resolve("none");
        return;
      }
      const request = {
        generation,
        label,
        lang: options && options.lang ? options.lang : "ar",
        resolve,
        settled: false,
        cleanup: null,
        cancel: null,
        pause: null,
        resume: null,
        onAudio: options && options.onAudio,
      };
      currentPlayback = request;
      if (isMuted()) {
        settle(request, "none");
        return;
      }
      tryAudioFile(request, audioCandidates(path), 0, text);
    });
    const playback = playbackQueue.then(startPlayback, startPlayback);
    playbackQueue = playback.then(() => undefined, () => undefined);
    return playback;
  }

  function playAudioOrSpeak(options) {
    const settings = options || {};
    const text = typeof settings.text === "string" ? settings.text : "";
    return playResource(
      settings.audioSrc,
      text,
      settings.label || "audio",
      settings,
    );
  }

  function getWord(id) {
    const word = wordsById.get(Number(id));
    if (!word) throw new RangeError(`Unknown word id "${id}".`);
    return word;
  }

  function playWord(id) {
    const word = getWord(id);
    return playAudioOrSpeak({
      audioSrc: word.audioWord,
      text: word.word,
      lang: "ar",
      label: `word:${word.id}`,
    });
  }

  function playLetter(id) {
    const word = getWord(id);
    return playAudioOrSpeak({
      audioSrc: word.audioLetter,
      text: word.letterName,
      lang: "ar",
      label: `letter:${word.id}`,
    });
  }

  function playSound(id) {
    const word = getWord(id);
    return playAudioOrSpeak({
      audioSrc: word.audioSound,
      text: `${word.letter}${FATHA}`,
      lang: "ar",
      label: `sound:${word.id}`,
    });
  }

  function playSegment(id, index) {
    const word = getWord(id);
    const segments = [];
    for (const character of Array.from(word.word || "")) {
      if (HARAKAT_MARKS.test(character) && segments.length) {
        segments[segments.length - 1] += character;
      } else {
        segments.push(character);
      }
    }
    const text = segments[index];
    if (!text) throw new RangeError(`Unknown segment index "${index}" for word "${id}".`);
    const soundPath = text === `${word.letter}${FATHA}` ? word.audioSound : null;
    return playAudioOrSpeak({
      audioSrc: soundPath,
      text,
      lang: "ar",
      label: `segment:${word.id}:${index}`,
    });
  }

  function playUi(key) {
    const text = root.GameI18n.t(key);
    const uiLanguage = root.GameI18n.getLanguage();
    const lang = { ar: "ar", pt: "pt-PT", en: "en-US" }[uiLanguage];
    const strings = root.GameStrings || {};
    const path = strings.audio && strings.audio[key];
    if (uiLanguage !== "ar") {
      const voiceExists = Boolean(
        root.speechSynthesis &&
        typeof root.SpeechSynthesisUtterance === "function" &&
        getVoices().some((voice) =>
          voice.lang && voice.lang.toLowerCase().startsWith(uiLanguage),
        ),
      );
      const fallback = root.document && root.document.querySelector("[data-ui-speech-text]");
      if (fallback) {
        fallback.textContent = voiceExists || isMuted() ? "" : text;
        fallback.hidden = !fallback.textContent;
      }
    }
    return playAudioOrSpeak({
      audioSrc: path,
      text,
      lang,
      requireVoice: lang !== "ar",
      label: `ui:${key}`,
    });
  }

  function speak(text) {
    return playAudioOrSpeak({
      text: typeof text === "string" ? text : "",
      lang: "ar",
      label: "text",
    });
  }

  function playAudioFile(path, options) {
    const settings = options || {};
    return playAudioOrSpeak({
      ...settings,
      audioSrc: path,
      text: settings.text || "",
      lang: settings.lang || "ar",
      label: settings.label || "audio-file",
    });
  }

  function setWords(words) {
    if (!Array.isArray(words)) throw new TypeError("Words must be an array.");
    wordsById = new Map(words.map((word) => [Number(word.id), word]));
  }

  function subscribeVoices(subscriber) {
    if (typeof subscriber !== "function") throw new TypeError("Voice subscriber must be a function.");
    voiceSubscribers.add(subscriber);
    subscriber(getVoices());
    return () => voiceSubscribers.delete(subscriber);
  }

  function setPreferredVoice(key) {
    preferredVoiceKey = key || null;
  }

  function getSelectedVoice() {
    return chooseArabicVoice(getVoices());
  }

  function preload() {
    if (typeof root.Audio !== "function") return;
    for (const word of wordsById.values()) {
      for (const path of [word.audioWord, word.audioLetter, word.audioSound, word.audioHarakat]) {
        if (typeof path !== "string" || !path || missingFiles.has(path)) continue;
        try {
          const audio = new root.Audio();
          audio.preload = "auto";
          audio.src = path;
        } catch (error) {
          console.warn(`Could not preload audio "${path}":`, error);
        }
      }
    }
  }

  function preloadForWord(id) {
    const word = getWord(id);
    if (typeof root.Audio !== "function") return;
    for (const path of [word.audioWord, word.audioLetter, word.audioSound, word.audioHarakat]) {
      if (typeof path !== "string" || !path || missingFiles.has(path)) continue;
      try {
        const audio = new root.Audio();
        audio.preload = "auto";
        audio.src = path;
      } catch (error) {
        console.warn(`Could not preload audio "${path}":`, error);
      }
    }
  }

  function cancel() {
    stopCurrentPlayback();
  }

  function pause() {
    if (currentPlayback && typeof currentPlayback.pause === "function") currentPlayback.pause();
  }

  function resume() {
    if (currentPlayback && typeof currentPlayback.resume === "function") currentPlayback.resume();
  }

  if (root.GameSfx && typeof root.GameSfx.subscribe === "function") {
    root.GameSfx.subscribe((muted) => {
      if (muted) stopCurrentPlayback();
    });
  }

  const api = {
    playAudioOrSpeak,
    playWord,
    playLetter,
    playSound,
    playSegment,
    playUi,
    speak,
    playAudioFile,
    setWords,
    set: setWords,
    setPreferredVoice,
    getSelectedVoice,
    getVoices,
    getVoiceKey: voiceKey,
    subscribeVoices,
    preload,
    preloadForWord,
    cancel,
    stop: cancel,
    pause,
    resume,
  };
  root.GameSpeech = api;
  root.Speech = api;
  root.playAudioOrSpeak = playAudioOrSpeak;
})(window);
