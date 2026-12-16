"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const speechSource = fs.readFileSync(
  path.join(__dirname, "..", "js", "speech.js"),
  "utf8",
);

function createSpeechHarness(options) {
  const settings = options || {};
  const attemptedPaths = [];
  const spoken = [];
  const warnings = [];
  const infoLogs = [];
  const listeners = new Map();
  const voices = settings.voices || [{ name: "Arabic voice", lang: "ar-SA", voiceURI: "ar-SA" }];
  const mockDocument = settings.document ? createDocumentHarness() : null;
  const synthesis = {
    getVoices: () => voices,
    addEventListener(name, callback) {
      listeners.set(name, callback);
      if (settings.onVoiceListener) settings.onVoiceListener();
    },
    removeEventListener(name, callback) {
      if (listeners.get(name) === callback) listeners.delete(name);
    },
    cancel() {},
    speak(utterance) {
      spoken.push(utterance);
      if (settings.onSpeak) settings.onSpeak(utterance);
      else if (utterance.onend) utterance.onend();
    },
    pause() {},
    resume() {},
  };
  class MockAudio {
    constructor(source) {
      this.src = source;
      this.listeners = new Map();
      this.currentTime = 0;
    }

    addEventListener(name, callback) {
      this.listeners.set(name, callback);
    }

    removeEventListener(name, callback) {
      if (this.listeners.get(name) === callback) this.listeners.delete(name);
    }

    play() {
      attemptedPaths.push(this.src);
      if (settings.onPlay) return settings.onPlay(this, attemptedPaths.length);
      const playable = settings.playablePath === this.src;
      queueMicrotask(() => {
        const handler = this.listeners.get(playable ? "ended" : "error");
        if (handler) handler();
      });
      return Promise.resolve();
    }

    pause() {}
  }
  class MockUtterance {
    constructor(text) {
      this.text = text;
    }
  }

  const window = {
    Audio: settings.disableAudio ? undefined : MockAudio,
    SpeechSynthesisUtterance: MockUtterance,
    speechSynthesis: settings.disableSynthesis ? undefined : synthesis,
    GameSfx: {
      isMuted: () => Boolean(settings.muted),
      subscribe(callback) {
        settings.muteListener = callback;
        return () => {};
      },
    },
    GameStrings: { listen: "استمع" },
    document: mockDocument,
  };
  vm.runInNewContext(speechSource, {
    window,
    console: {
      info(...args) {
        infoLogs.push(args.join(" "));
      },
      warn(...args) {
        warnings.push(args.join(" "));
      },
      error() {},
    },
  });
  window.GameSpeech.setWords([{
    id: 1,
    letter: "س",
    letterName: "سين",
    word: "سَمَكَة",
    audioWord: "assets/audio/words/01-samaka.wav",
    audioLetter: "assets/audio/letters/01-sin.wav",
    audioSound: "assets/audio/sounds/01-sin.wav",
  }]);

  return {
    attemptedPaths,
    spoken,
    warnings,
    infoLogs,
    listeners,
    speech: window.GameSpeech,
    window,
    triggerVoiceChange() {
      const callback = listeners.get("voiceschanged");
      if (callback) callback();
    },
    triggerPointerDown() {
      const callback = mockDocument.listeners.get("pointerdown");
      if (callback) callback();
    },
    triggerMute(muted) {
      settings.muted = muted;
      if (settings.muteListener) settings.muteListener(muted);
    },
  };
}

function createDocumentHarness() {
  const listeners = new Map();
  return {
    listeners,
    body: { append() {} },
    createElement() {
      return { type: "", className: "", textContent: "", hidden: false };
    },
    querySelector() {
      return null;
    },
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    removeEventListener(name, callback) {
      if (listeners.get(name) === callback) listeners.delete(name);
    },
  };
}

test("playback tries the alternate extension and resolves only after its ended event", async () => {
  const harness = createSpeechHarness({
    playablePath: "assets/audio/words/01-samaka.mp3",
  });

  assert.equal(await harness.speech.playWord(1), "file");
  assert.deepEqual(harness.attemptedPaths, [
    "assets/audio/words/01-samaka.wav",
    "assets/audio/words/01-samaka.mp3",
  ]);
  assert.equal(harness.spoken.length, 0);
  assert.ok(harness.infoLogs.some((entry) => entry.includes("file audio")));
});

test("missing files are cached and speech fallback uses the preferred Arabic voice", async () => {
  const arabicVoices = [
    { name: "Egyptian voice", lang: "ar-EG", voiceURI: "ar-EG" },
    { name: "Saudi voice", lang: "ar-SA", voiceURI: "ar-SA" },
  ];
  const harness = createSpeechHarness({ voices: arabicVoices });

  assert.equal(await harness.speech.playWord(1), "tts");
  assert.deepEqual(harness.attemptedPaths, [
    "assets/audio/words/01-samaka.wav",
    "assets/audio/words/01-samaka.mp3",
  ]);
  assert.equal(harness.spoken[0].text, "سَمَكَة");
  assert.equal(harness.spoken[0].lang, "ar");
  assert.equal(harness.spoken[0].rate, 0.8);
  assert.equal(harness.spoken[0].pitch, 1.1);
  assert.equal(harness.spoken[0].voice.name, "Saudi voice");

  assert.equal(await harness.speech.playWord(1), "tts");
  assert.equal(harness.attemptedPaths.length, 2);
});

test("Arabic voice selection prefers ar-EG over other Arabic voices", async () => {
  const harness = createSpeechHarness({
    voices: [
      { name: "Moroccan voice", lang: "ar-MA", voiceURI: "ar-MA" },
      { name: "Egyptian voice", lang: "ar-EG", voiceURI: "ar-EG" },
    ],
    disableAudio: true,
  });

  assert.equal(await harness.speech.playAudioOrSpeak({ text: "بَ", lang: "ar" }), "tts");
  assert.equal(harness.spoken[0].voice.name, "Egyptian voice");
  assert.ok(harness.infoLogs.some((entry) => entry.includes("browser TTS fallback")));
});

test("zero-duration audio falls back to browser speech", async () => {
  const harness = createSpeechHarness({
    onPlay(audio) {
      audio.duration = 0;
      audio.listeners.get("loadedmetadata")();
      return Promise.resolve();
    },
  });

  assert.equal(await harness.speech.playAudioOrSpeak({
    audioSrc: "assets/audio/empty.wav",
    text: "سَ",
    lang: "ar",
  }), "tts");
  assert.equal(harness.spoken[0].text, "سَ");
});

test("queued playback waits for the current sound to end", async () => {
  const finishPlayback = [];
  const harness = createSpeechHarness({
    onPlay(audio) {
      return new Promise((resolve) => {
        finishPlayback.push(() => {
          audio.listeners.get("ended")();
          resolve();
        });
      });
    },
  });
  assert.equal(harness.window.playAudioOrSpeak, harness.speech.playAudioOrSpeak);

  const first = harness.speech.playAudioOrSpeak({
    audioSrc: "first.wav",
    text: "أَ",
    lang: "ar",
  });
  const second = harness.speech.playAudioOrSpeak({
    audioSrc: "second.wav",
    text: "بَ",
    lang: "ar",
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(harness.attemptedPaths, ["first.wav"]);

  finishPlayback[0]();
  assert.equal(await first, "file");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(harness.attemptedPaths, ["first.wav", "second.wav"]);

  finishPlayback[1]();
  assert.equal(await second, "file");
});

test("playSegment speaks the exact base letter and attached marks", async () => {
  const harness = createSpeechHarness({ disableAudio: true });

  assert.equal(await harness.speech.playSegment(1, 1), "tts");
  assert.equal(harness.spoken[0].text, "مَ");
});

test("playSegment preserves stacked marks in their original Unicode order", async () => {
  const harness = createSpeechHarness({ disableAudio: true });
  harness.speech.setWords([{
    id: 1,
    letter: "ب",
    letterName: "باء",
    word: "بَطَّة",
    audioSound: null,
  }]);

  assert.equal(await harness.speech.playSegment(1, 1), "tts");
  assert.equal(harness.spoken[0].text, "\u0637\u064E\u0651");
});

test("empty Arabic voice list uses the browser default and warns the teacher", async () => {
  const harness = createSpeechHarness({
    voices: [],
    disableAudio: true,
  });

  assert.equal(await harness.speech.playAudioOrSpeak({ text: "أَسَد", lang: "ar" }), "tts");
  assert.equal(harness.spoken[0].text, "أَسَد");
  assert.equal(harness.spoken[0].lang, "ar");
  assert.equal(harness.spoken[0].voice, undefined);
  assert.ok(harness.warnings.some((entry) => entry.includes("browser default voice")));
});

test("unavailable speech synthesis resolves to none without throwing", async () => {
  const harness = createSpeechHarness({
    voices: [],
    disableAudio: true,
    disableSynthesis: true,
  });

  assert.equal(await harness.speech.speak("أَسَد"), "none");
});

test("autoplay blocking shows a prompt and retries the file on a user gesture", async () => {
  let attempts = 0;
  const harness = createSpeechHarness({
    document: true,
    playablePath: "assets/audio/words/01-samaka.wav",
    onPlay(audio) {
      attempts += 1;
      if (attempts === 1) {
        return Promise.reject(Object.assign(new Error("blocked"), { name: "NotAllowedError" }));
      }
      queueMicrotask(() => {
        const handler = audio.listeners.get("ended");
        if (handler) handler();
      });
      return Promise.resolve();
    },
  });
  const playback = harness.speech.playWord(1);
  await new Promise((resolve) => setImmediate(resolve));
  harness.triggerPointerDown();
  assert.equal(await playback, "file");
  assert.equal(attempts, 2);
  assert.equal(harness.spoken.length, 0);
});

test("global mute cancels active playback and resolves none", async () => {
  let resolvePlay;
  const harness = createSpeechHarness({
    playablePath: "assets/audio/words/01-samaka.wav",
    onPlay() {
      return new Promise((resolve) => {
        resolvePlay = resolve;
      });
    },
  });
  const playback = harness.speech.playWord(1);
  await new Promise((resolve) => setImmediate(resolve));
  harness.triggerMute(true);

  assert.equal(await playback, "none");
  if (resolvePlay) resolvePlay();
});
